/**
 * creature-import-audit.js: PROTOTYPE (Foundry v14, dnd5e 6.x, Neptunium 3.20)
 *
 * Imports homebrew creatures into a NEW compendium through Neptunium, then audits every
 * imported action against the printed numbers in the site entry, and patches what Neptunium
 * left out. Run it as a GM script macro, or paste it into the console of a GM client.
 *
 *   await HbmCreatures.run({ brew, names, packLabel: "My Bestiary (sample)", fix: true })
 *
 * `brew` is a parsed homebrew object ({ monster: [...], legendaryGroup: [...] }). `_copy` creatures
 * must be resolved first (Neptunium resolves copies only for files it loaded itself).
 *
 * Status: written after a single Neptunium dry run in the user's world (one creature: two attacks
 * plus a secondary save were imported correctly). The audit and fix passes have NOT run in-world yet.
 * Everything is reversible: it only writes into the new compendium it creates.
 */
(() => {
  const RX = {
    hit: /\{@hit (-?\d+)\}/,
    dc: /\{@dc (\d+)\}\s+(Strength|Dexterity|Constitution|Intelligence|Wisdom|Charisma)\s+saving throw/g,
    dmg: /\{@damage ([^}]+)\}\)?\s*(\w+)?/g,
    // only dice followed by a damage type are damage ("maximum hit points are reduced by 10 ({@damage 3d6})" is not)
    dmgType: /^(acid|bludgeoning|cold|fire|force|lightning|necrotic|piercing|poison|psychic|radiant|slashing|thunder)$/i,
    recharge: /\{@recharge ?(\d)?\}/,
    perDay: /\((\d+)\/Day(?: each)?\)/i,
    legendaryCost: /\(Costs (\d+) Actions?\)/i,
  };
  const ABIL = { Strength: "str", Dexterity: "dex", Constitution: "con", Intelligence: "int", Wisdom: "wis", Charisma: "cha" };
  const SECTION_ACTIVATION = { action: "action", bonus: "bonus", reaction: "reaction", legendary: "legendary" };

  const plain = s => String(s ?? "").replace(/\{@\w+ ?([^|}]*)[^}]*\}/g, "$1").replace(/\s+/g, " ").trim();
  const keyName = s => plain(String(s ?? "").replace(/\{@recharge[^}]*\}/g, "")).replace(/\(Recharge[^)]*\)|\(\d+\/Day[^)]*\)|\(Costs \d+ Actions?\)/gi, "").replace(/[^a-z0-9]/gi, "").toLowerCase();

  const baseName = s => plain(String(s ?? "").replace(/\{@recharge[^}]*\}/g, "")).replace(/\([^)]*\)/g, "").replace(/[^a-z0-9]/gi, "").toLowerCase();

  /** Match expectations to items. Same-named entries (an action re-listed as a legendary action) are paired in order,
   *  preferring an item whose activation fits the section. */
  function pairItems(items, exps) {
    const used = new Set();
    return exps.map(exp => {
      let cands = items.filter(i => !used.has(i.id) && keyName(i.name) === exp.key);
      // 2024 usage notes ("(1/Day; Bloodied Only)", "(1/Short Rest)"): the importer keeps only part of them in the name
      if (!cands.length) cands = items.filter(i => !used.has(i.id) && baseName(i.name) === baseName(exp.name));
      const fits = cands.find(i => [...(i.system.activities ?? [])].some(a => a.activation?.type === exp.activation));
      const it = fits ?? cands[0] ?? null;
      if (it) used.add(it.id);
      return [exp, it];
    });
  }

  /** What the printed entry promises, read from its site text. */
  function expectFromEntry(section, entry) {
    const text = (entry.entries ?? []).map(e => (typeof e === "string" ? e : JSON.stringify(e))).join(" ");
    const name = entry.name ?? "";
    const exp = { section, name, key: keyName(name), activation: SECTION_ACTIVATION[section] ?? null, entry };
    const h = text.match(RX.hit);
    if (h) exp.hit = Number(h[1]);
    // each save keeps the damage written after it (up to the next save), so option lists don't merge their damage
    const dcs = [...text.matchAll(RX.dc)];
    exp.saves = dcs.map((m, k) => {
      const seg = text.slice(m.index, k + 1 < dcs.length ? dcs[k + 1].index : m.index + 400);
      return { dc: Number(m[1]), ability: ABIL[m[2]], damage: [...seg.matchAll(RX.dmg)].filter(d => RX.dmgType.test(d[2] ?? "")).map(d => ({ formula: d[1].replace(/\s+/g, ""), type: d[2].toLowerCase() })) };
    });
    const sp = text.match(/\{@atk (\w+(?:,\w+)?)\}/);
    if (sp) exp.atkType = sp[1];
    exp.damage = [...text.matchAll(RX.dmg)].filter(m => RX.dmgType.test(m[2] ?? "")).map(m => ({ formula: m[1].replace(/\s+/g, ""), type: m[2].toLowerCase() }));
    // "regains 7 ({@damage 2d6}) hit points": healing, not damage (the earlier rule turned these into damage typed "hit")
    exp.healing = [...text.matchAll(/regains?\s+(?:\d+\s+)?\(?\{@(?:damage|dice) ([^}]+)\}\)?\s+hit points/gi)].map(m => ({ formula: m[1].replace(/\s+/g, ""), type: "healing" }));
    const r = name.match(RX.recharge);
    if (r) exp.recharge = Number(r[1] ?? 6);
    const d = name.match(RX.perDay);
    if (d) exp.perDay = Number(d[1]);
    const c = name.match(RX.legendaryCost);
    if (section === "legendary") exp.legendaryCost = c ? Number(c[1]) : 1;
    return exp;
  }

  function expectations(mon) {
    const out = [];
    for (const sec of ["trait", "action", "bonus", "reaction", "legendary"]) for (const e of mon[sec] ?? []) if (e.name) out.push(expectFromEntry(sec, e));
    return out;
  }

  /** Compare one imported item (prepared, embedded in a prepared actor) with its expectation. */
  function auditItem(item, exp) {
    const issues = [];
    const acts = [...(item.system.activities ?? [])];
    if (exp.hit !== undefined) {
      const atk = acts.find(a => a.type === "attack");
      if (!atk) issues.push({ code: "no-attack", msg: `printed +${exp.hit} to hit, no attack activity` });
      else {
        const toHit = Number(String(atk.labels?.toHit ?? "").replace("+", ""));
        if (Number.isFinite(toHit) && toHit !== exp.hit) issues.push({ code: "to-hit", msg: `to hit ${atk.labels?.toHit} vs printed +${exp.hit}`, activity: atk.id, want: exp.hit, got: toHit });
      }
    }
    for (const s of exp.saves) {
      // one item can print several saves with the same ability and different DCs (option lists): prefer the exact match
      const same = acts.filter(a => a.type === "save" && [...(a.save?.ability ?? [])].includes(s.ability));
      const sv = same.find(a => Number(a.save?.dc?.value) === s.dc) ?? same[0];
      if (!sv) issues.push({ code: "no-save", msg: `printed DC ${s.dc} ${s.ability} save, no save activity`, want: s });
      else if (Number(sv.save?.dc?.value) !== s.dc) issues.push({ code: "save-dc", msg: `save DC ${sv.save?.dc?.value} vs printed ${s.dc}`, activity: sv.id, want: s });
    }
    if (exp.recharge) {
      const rec = (item.system.uses?.recovery ?? []).find(r => r.period === "recharge");
      if (!rec) issues.push({ code: "no-recharge", msg: `printed Recharge ${exp.recharge}-6, item has no recharge`, want: exp.recharge });
      else if (Number(rec.formula) !== exp.recharge) issues.push({ code: "recharge", msg: `recharge ${rec.formula} vs printed ${exp.recharge}`, want: exp.recharge });
    }
    const isLegRes = /^legendaryresistance/.test(exp.key);
    if (isLegRes) {
      const max = Number(item.actor?.system?.resources?.legres?.max ?? 0);
      if (max !== exp.perDay) issues.push({ code: "legres", msg: `legendary resistances ${max} vs printed ${exp.perDay}/day`, want: exp.perDay });
    } else if (exp.perDay && Number(item.system.uses?.max) !== exp.perDay) issues.push({ code: "per-day", msg: `uses ${item.system.uses?.max || "none"} vs printed ${exp.perDay}/day`, want: exp.perDay });
    if (exp.activation && acts.length && !acts.some(a => a.activation?.type === exp.activation)) {
      issues.push({ code: "activation", msg: `activation ${acts.map(a => a.activation?.type).join("/")} vs section ${exp.activation}`, want: exp.activation });
    }
    if (exp.legendaryCost && acts.length && !acts.some(a => a.activation?.type === "legendary" && Number(a.activation?.value || 1) === exp.legendaryCost)) {
      issues.push({ code: "legendary-cost", msg: `legendary cost not ${exp.legendaryCost}`, want: exp.legendaryCost });
    }
    if (exp.damage.length && !acts.some(a => (a.damage?.parts ?? []).length) && !acts.some(a => a.type === "damage")) {
      issues.push({ code: "no-damage", msg: `printed damage ${exp.damage.map(d => d.formula).join(", ")}, no damage parts` });
    }
    if (exp.healing?.length && !acts.some(a => a.type === "heal")) {
      issues.push({ code: "no-heal", msg: `printed healing ${exp.healing.map(d => d.formula).join(", ")}, no heal activity` });
    }
    return issues;
  }

  /** Item-level update for the safe, mechanical fixes. Activity additions get their own pass. */
  function fixUpdate(item, issues) {
    const upd = {};
    for (const i of issues) {
      if (i.code === "no-recharge" || i.code === "recharge") {
        upd["system.uses.max"] = "1";
        upd["system.uses.recovery"] = [{ period: "recharge", formula: String(i.want), type: "recoverAll" }];
      }
      if (i.code === "per-day") {
        upd["system.uses.max"] = String(i.want);
        upd["system.uses.recovery"] = [{ period: "day", type: "recoverAll" }];
      }
      if (i.code === "to-hit" && i.activity) {
        // Pin the printed bonus: flat attack bonus instead of ability + proficiency.
        upd[`system.activities.${i.activity}.attack.flat`] = true;
        upd[`system.activities.${i.activity}.attack.bonus`] = String(i.want);
      }
      if (i.code === "save-dc" && i.activity) {
        upd[`system.activities.${i.activity}.save.dc.calculation`] = "";
        upd[`system.activities.${i.activity}.save.dc.formula`] = String(i.want.dc);
      }
      if (i.code === "legendary-cost" || i.code === "activation") {
        for (const a of item.system.activities ?? []) {
          upd[`system.activities.${a.id}.activation.type`] = i.code === "legendary-cost" ? "legendary" : i.want;
          if (i.code === "legendary-cost") upd[`system.activities.${a.id}.activation.value`] = i.want;
        }
      }
    }
    // Recharge / per-day items: every activity consumes one use.
    if (upd["system.uses.max"]) {
      for (const a of item.system.activities ?? []) upd[`system.activities.${a.id}.consumption.targets`] = [{ type: "itemUses", value: "1" }];
    }
    return upd;
  }

  /** A save activity the importer missed (e.g. a save inside a trait or a recharge breath). */
  const toPart = d => {
    const m = d.formula.match(/^(\d+)d(\d+)([+-]\d+)?$/);
    return m ? { number: Number(m[1]), denomination: Number(m[2]), bonus: (m[3] ?? "").replace(/^\+/, ""), types: d.type ? [d.type] : [] }
      : { custom: { enabled: true, formula: d.formula }, types: d.type ? [d.type] : [] };
  };

  /** An attack activity pinned to the printed bonus (gaze/spell attacks the importer left as text). */
  function attackActivity(exp) {
    const id = foundry.utils.randomID();
    const ranged = /r/.test(exp.atkType ?? "");
    const spell = /s/.test(exp.atkType ?? "");
    return [id, { _id: id, type: "attack", activation: { type: exp.activation ?? "action", value: 1 },
      attack: { flat: true, bonus: String(exp.hit), type: { value: ranged ? "ranged" : "melee", classification: spell ? "spell" : "weapon" } },
      damage: { parts: exp.damage.map(toPart) } }];
  }

  /** Healing the importer left in the prose ("regains N (XdY) hit points"). */
  function healActivity(exp) {
    const id = foundry.utils.randomID();
    return [id, { _id: id, type: "heal", activation: { type: exp.activation ?? "action", value: 1 }, healing: toPart(exp.healing[0]) }];
  }

  /** A plain damage roll the importer left in the prose. */
  function damageActivity(exp) {
    const id = foundry.utils.randomID();
    return [id, { _id: id, type: "damage", activation: { type: exp.activation ?? "action", value: 1 }, damage: { parts: exp.damage.map(toPart) } }];
  }

  function saveActivity(want, exp) {
    const id = foundry.utils.randomID();
    const parts = (want.damage ?? exp.damage).map(d => {
      const m = d.formula.match(/^(\d+)d(\d+)([+-]\d+)?$/);
      return m ? { number: Number(m[1]), denomination: Number(m[2]), bonus: m[3] ?? "", types: d.type ? [d.type] : [] } : { custom: { enabled: true, formula: d.formula }, types: d.type ? [d.type] : [] };
    });
    return [id, { _id: id, type: "save", activation: { type: exp.activation ?? "action", value: 1 },
      save: { ability: [want.ability], dc: { calculation: "", formula: String(want.dc) } },
      damage: { onSave: "half", parts } }];
  }

  async function legendaryAndLairs(actor, mon, brew) {
    const upd = {};
    if (mon.legendary?.length) upd["system.resources.legact.max"] = mon.legendaryActions ?? 3;
    const lr = (mon.trait ?? []).find(t => /Legendary Resistance \((\d+)\/Day\)/i.test(t.name));
    if (lr) upd["system.resources.legres.max"] = Number(lr.name.match(/\((\d+)\/Day\)/i)[1]);
    const lg = mon.legendaryGroup && (brew.legendaryGroup ?? []).find(g => g.name === mon.legendaryGroup.name && g.source === mon.legendaryGroup.source);
    if (lg?.lairActions && !actor.items.some(i => i.name === "Lair Actions")) {
      upd["system.resources.lair.value"] = true;
      upd["system.resources.lair.initiative"] = 20;
      const lairId = foundry.utils.randomID();   // document ids must be 16 characters
      const html = await globalThis.Renderer?.get?.().render?.({ type: "entries", entries: lg.lairActions }) ?? JSON.stringify(lg.lairActions);
      await actor.createEmbeddedDocuments("Item", [{ name: "Lair Actions", type: "feat",
        system: { description: { value: html }, type: { value: "monster" },
          activities: { [lairId]: { _id: lairId, type: "utility", activation: { type: "lair", value: 1 } } } } }]);
    }
    if (Object.keys(upd).length) await actor.update(upd);
  }

  /** Audit an existing Actor compendium against the brew without importing. */
  async function audit({ brew, pack }) {
    pack = typeof pack === "string" ? game.packs.get(pack) ?? game.packs.find(p => p.metadata.label === pack) : pack;
    const idx = await pack.getIndex();
    const report = [];
    for (const mon of brew.monster ?? []) {
      const e = idx.find(x => x.name === mon.name);
      if (!e) { report.push({ name: mon.name, missing: true }); continue; }
      const actor = await pack.getDocument(e._id);
      const pairs = pairItems(actor.items.contents, expectations(mon));
      const unmatched = pairs.filter(([, it]) => !it).map(([exp]) => plain(exp.name));
      // a printed entry with no item is an issue, not a footnote: refine once deleted every legendary action and
      // the audit stayed "clean" because unmatched entries were reported on the side
      report.push({ name: mon.name, unmatched,
        issues: [...pairs.flatMap(([exp, it]) => it ? auditItem(it, exp).map(i => `${plain(exp.name)}: ${i.msg}`) : []),
          ...unmatched.map(n => `${n}: no item for this printed entry`)] });
    }
    return report;
  }

  async function run({ brew, names, packLabel = "Converted Creatures", fix = true, existingPack = null, onProgress = null } = {}) {
    const api = globalThis.HbmNeptunium.api();
    const mons = (brew.monster ?? []).filter(m => !names || names.includes(m.name));
    if (mons.some(m => m._copy)) throw new Error("Resolve _copy creatures before import");
    let pack = existingPack?.collection ? existingPack
      : existingPack ? (game.packs.get(existingPack) ?? game.packs.find(p => p.metadata.label === existingPack)) : null;
    if (existingPack && !pack) throw new Error(`No compendium "${existingPack}"`);
    if (!pack) pack = await foundry.documents.collections.CompendiumCollection.createCompendium({ label: packLabel, type: "Actor" });
    const have = new Set((await pack.getIndex()).map(e => e.name));
    const importer = await api.importer.pGetImporter({ page: "bestiary.html" });
    const report = [];
    for (const mon of mons) {
      if (have.has(mon.name)) continue;   // re-runs only add what is missing
      const row = { name: mon.name, issues: [], fixed: [], unmatched: [] };
      onProgress?.(mon.name, report.length);
      try {
        await importer.pImportEntry(foundry.utils.deepClone(mon), new api.importer.ImportOpts({ pack }));
        const idx = await pack.getIndex();
        const entry = idx.find(e => e.name === mon.name);
        const actor = await pack.getDocument(entry._id);
        const items = actor.items.contents;
        for (const [exp, item] of pairItems(items, expectations(mon))) {
          if (!item) { row.unmatched.push(exp.name); continue; }
          const issues = auditItem(item, exp);
          row.issues.push(...issues.map(i => `${plain(exp.name)}: ${i.msg}`));
          if (!fix || !issues.length) continue;
          const upd = fixUpdate(item, issues);
          for (const i of issues.filter(i => i.code === "no-save")) {
            const [id, data] = saveActivity(i.want, exp);
            upd[`system.activities.${id}`] = data;
          }
          if (issues.some(i => i.code === "no-attack")) {
            const [id, data] = attackActivity(exp);
            upd[`system.activities.${id}`] = data;
          } else if (issues.some(i => i.code === "no-damage")) {
            const [id, data] = damageActivity(exp);
            upd[`system.activities.${id}`] = data;
          }
          if (issues.some(i => i.code === "no-heal")) {
            const [id, data] = healActivity(exp);
            upd[`system.activities.${id}`] = data;
          }
          if (Object.keys(upd).length) { await item.update(upd); row.fixed.push(plain(exp.name)); }
        }
        if (fix) await legendaryAndLairs(actor, mon, brew);
        // Re-audit after fixes so the report shows what is still wrong.
        const after = await pack.getDocument(entry._id);
        row.remaining = pairItems(after.items.contents, expectations(mon)).flatMap(([exp, it]) =>
          it ? auditItem(it, exp).map(i => `${plain(exp.name)}: ${i.msg}`) : []);
      } catch (err) {
        row.error = String(err?.message ?? err);
        console.error("HbmCreatures |", mon.name, err);
      }
      report.push(row);
    }
    console.table(report.map(r => ({ name: r.name, issues: r.issues.length, fixed: r.fixed.length, remaining: r.remaining?.length, unmatched: r.unmatched.length, error: r.error ?? "" })));
    return { pack: pack.collection, report };
  }

  // ---------------------------------------------------------------------------------------------
  // Enrichment: what hand-built compendia have that the Neptunium import lacks.
  const TEMPLATE = { cone: "cone", cube: "cube", line: "line", sphere: "sphere", radius: "radius", emanation: "radius", cylinder: "cylinder", square: "square" };

  /** AoE template / target count from the item's own text, for activities that have none. */
  function targetPatch(item) {
    const text = plain(item.system.description?.value?.replace(/<[^>]+>/g, " ") ?? "");
    const upd = {};
    if (item.type === "spell") return upd;   // spells come from the compendium (linkSpells)
    const aoe = text.match(/(\d+)-foot(?:-radius)?[ -](cone|cube|line|sphere|radius|emanation|cylinder|square)/i)
      ?? text.match(/(\d+)-foot-(radius) (?:sphere|circle)/i);
    const width = text.match(/(\d+) feet wide/i);
    const single = /\b(one target|one creature|target creature)\b/i.test(text);
    for (const a of item.system.activities ?? []) {
      if (!["attack", "save", "damage", "utility", "heal"].includes(a.type)) continue;
      const hasTpl = !!a.target?.template?.type, hasAff = !!a.target?.affects?.type;
      if (aoe && !hasTpl && a.type !== "attack") {
        upd[`system.activities.${a.id}.target.template`] = { type: TEMPLATE[aoe[2].toLowerCase()], size: aoe[1], units: "ft",
          ...(aoe[2].toLowerCase() === "line" ? { width: width?.[1] ?? "5" } : {}) };
        if (!hasAff) upd[`system.activities.${a.id}.target.affects`] = { type: /each creature|any creature/i.test(text) ? "creature" : "", count: "" };
      } else if (!hasAff && (single || a.type === "attack")) {
        upd[`system.activities.${a.id}.target.affects`] = { type: "creature", count: "1" };
      }
    }
    return upd;
  }

  /** Spells the statblock prints, with their per-day limit: [{name, perDay|null, method}] */
  function expectedSpells(mon) {
    const out = [];
    const names = arr => (arr ?? []).map(x => typeof x === "string" ? x : x.entry ?? "").map(x => x.match(/\{@spell ([^|}]+)/i)?.[1]).filter(Boolean);
    for (const sc of mon.spellcasting ?? []) {
      for (const n of names(sc.will)) out.push({ name: n, perDay: null, method: "innate" });
      for (const [k, arr] of Object.entries(sc.daily ?? {})) for (const n of names(arr)) out.push({ name: n, perDay: parseInt(k), method: "innate" });
      for (const lvl of Object.values(sc.spells ?? {})) for (const n of names(lvl.spells)) out.push({ name: n, perDay: null, method: "spell" });
    }
    return out;
  }

  /** World spell substitutions (Homebrew Manager Bridge "replacement rules"): original name -> replacement name. */
  function bridgeReplacements() {
    try {
      const rules = JSON.parse(game.settings.get("foundry-homebrew-bridge", "replacement-rules") || "[]");
      return new Map(rules.map(r => [r.originalName.toLowerCase(), r.replacementName.toLowerCase()]));
    } catch { return new Map(); }
  }

  /**
   * Make the creature's spells compendium spells, and make each one carry the limit the statblock prints.
   * - importer-made spells (no compendium source) are swapped for the compendium copy, keeping method/uses;
   * - if the world substitutes spells (Homebrew Manager Bridge), the substitute is accepted, but its
   *   per-day limit is re-applied: the substitution replaces the item data and drops "1/day" etc.;
   * - printed spells missing from the actor are created from spellPackIds.
   */
  async function linkSpells(actor, spellPackIds = ["dnd5e.spells"], expected = []) {
    const indexes = [];
    for (const id of spellPackIds) { const pk = game.packs.get(id); if (pk) indexes.push([pk, await pk.getIndex()]); }
    const find = async name => {
      for (const [pk, idx] of indexes) { const e = idx.find(x => x.name.toLowerCase() === name.toLowerCase()); if (e) return pk.getDocument(e._id); }
      return null;
    };
    const create = [], del = [];
    for (const sp of actor.items.filter(i => i.type === "spell" && !i._stats?.compendiumSource)) {
      const doc = await find(sp.name);
      if (!doc) continue;
      const data = game.items.fromCompendium(doc);
      for (const k of ["method", "prepared", "preparation", "uses"]) if (sp.system._source?.[k] !== undefined) data.system[k] = foundry.utils.deepClone(sp.system._source[k]);
      data.sort = sp.sort;
      data._id = sp.id;   // same id: the Spellcasting item's cast activities and @UUID[.id] links keep pointing at it
      create.push(data); del.push(sp.id);
    }
    const repl = bridgeReplacements();
    // The bridge marks each substitute with system.source.custom = "Replaces <Name> <Source>" (its rules may live
    // only in the Homebrew Manager, not in the world setting): read the substitutions off the items themselves.
    // An importer can also leave the original next to its substitute; the substitute keeps the original's id
    // (cast activities point at it), so the stray original is the one to remove.
    const stray = [];
    for (const sub of actor.items.filter(i => i.type === "spell" && /^Replaces /.test(i.system.source?.custom ?? ""))) {
      const orig = sub.system.source.custom.replace(/^Replaces /, "").toLowerCase();
      const name = [...actor.items.filter(i => i.type === "spell").map(i => i.name.toLowerCase())].find(n => orig === n || orig.startsWith(n + " ")) ??
        orig.split(" ").slice(0, -1).join(" ");
      repl.set(name, sub.name.toLowerCase());
      for (const o of actor.items.filter(i => i.type === "spell" && i.id !== sub.id && i.name.toLowerCase() === name)) stray.push(o.id);
    }
    if (stray.length) { await actor.deleteEmbeddedDocuments("Item", stray); del.push(...stray.filter(id => !del.includes(id))); }
    for (let k = create.length - 1; k >= 0; k--) if (stray.includes(create[k]._id)) { create.splice(k, 1); }
    // Neptunium resolves a 2014 spell tag to its 2024 reprint when that is what it has loaded ("branding smite" ->
    // Shining Smite, "feeblemind" -> Befuddlement): either name counts as the printed spell
    // a name that leads with its inventor ("<name>'s acid arrow") is the same spell as the name without it
    const R24 = { "branding smite": "shining smite", "feeblemind": "befuddlement" };
    for (const [a, b] of Object.entries(R24)) { if (!repl.has(a)) repl.set(a, b); }
    const onActor = () => new Map(actor.items.filter(i => i.type === "spell" && !del.includes(i.id)).map(i => [i.name.toLowerCase(), i]));
    let have = onActor();
    for (const ex of expected) {
      const n = ex.name.toLowerCase();
      if (have.has(n) || have.has(repl.get(n)) || have.has(n.replace(/^[a-z]+'s /, "")) || create.some(c => c.name.toLowerCase() === n)) continue;
      const doc = await find(ex.name);
      if (doc) create.push(game.items.fromCompendium(doc));
    }
    const delNow = del.filter(id => !stray.includes(id) && actor.items.get(id));
    if (delNow.length) await actor.deleteEmbeddedDocuments("Item", delNow);
    if (create.length) await actor.createEmbeddedDocuments("Item", create, { keepId: true });
    // reconcile method and per-day limit with the statblock (after any substitution has happened)
    have = onActor();
    const fix = [];
    for (const ex of expected) {
      const it = have.get(ex.name.toLowerCase()) ?? have.get(repl.get(ex.name.toLowerCase()));
      if (!it) continue;
      const u = {};
      if (it.system.method !== undefined && it.system.method !== ex.method) u["system.method"] = ex.method;
      const max = ex.perDay ? String(ex.perDay) : "";
      if (String(it.system._source.uses?.max ?? "") !== max)
        u["system.uses"] = max ? { max, spent: 0, recovery: [{ period: "day", type: "recoverAll" }] } : { max: "", spent: 0, recovery: [] };
      if (Object.keys(u).length) fix.push({ _id: it.id, ...u });
    }
    if (fix.length) await actor.updateEmbeddedDocuments("Item", fix);
    return create.length + fix.length;
  }

  async function enrich({ brew, pack, artMap = {}, spellPacks = ["dnd5e.spells"] }) {
    pack = typeof pack === "string" ? game.packs.get(pack) ?? game.packs.find(p => p.metadata.label === pack) : pack;
    const idx = await pack.getIndex();
    const fluff = Object.fromEntries((brew.monsterFluff ?? []).map(f => [f.name, f]));
    const tally = { bio: 0, art: 0, targets: 0, spells: 0 };
    for (const mon of brew.monster ?? []) {
      const e = idx.find(x => x.name === mon.name);
      if (!e) continue;
      const actor = await pack.getDocument(e._id);
      const upd = {};
      const fl = mon.fluff ?? fluff[mon.name];
      if (fl?.entries && !(actor.system.details?.biography?.value ?? "").trim()) {
        upd["system.details.biography.value"] = globalThis.Renderer.get().setFirstSection(true).render({ type: "entries", entries: fl.entries });
        tally.bio++;
      }
      const art = artMap[mon.name];
      if (art && /blank|mystery-man/.test(actor.img ?? "blank")) {
        upd.img = art.img;
        upd["prototypeToken.texture.src"] = art.token;
        tally.art++;
      }
      if (Object.keys(upd).length) await actor.update(upd);
      for (const item of actor.items) {
        const t = targetPatch(item);
        if (Object.keys(t).length) { await item.update(t); tally.targets += Object.keys(t).length; }
      }
      tally.spells += await linkSpells(actor, spellPacks, expectedSpells(mon));
    }
    return tally;
  }

  /** Feature profile of a creature actor: what a hand-built Foundry creature carries, for baseline comparison. */
  function profile(actor) {
    const items = actor.items.contents;
    const acts = items.flatMap(i => [...(i.system.activities ?? [])].map(a => ({ a, i })));
    const by = (arr, f) => arr.reduce((m, x) => (m[f(x)] = (m[f(x)] ?? 0) + 1, m), {});
    const actEffects = acts.filter(({ a }) => (a.effects ?? []).length).length;
    return {
      name: actor.name,
      items: items.length,
      itemTypes: by(items, i => i.type),
      activities: acts.length,
      activityTypes: by(acts, ({ a }) => a.type),
      withTemplate: acts.filter(({ a }) => a.target?.template?.type).length,
      withRange: acts.filter(({ a }) => a.range?.value || a.range?.units === "touch" || a.range?.units === "self").length,
      withTargetCount: acts.filter(({ a }) => a.target?.affects?.count || a.target?.affects?.type).length,
      activityEffects: actEffects,
      itemEffects: items.reduce((n, i) => n + i.effects.size, 0),
      actorEffects: actor.effects.size,
      usesSet: items.filter(i => i.system.uses?.max).length,
      recharge: items.filter(i => (i.system.uses?.recovery ?? []).some(r => r.period === "recharge")).length,
      consumes: acts.filter(({ a }) => (a.consumption?.targets ?? []).length).length,
      saveOnSave: acts.filter(({ a }) => a.type === "save" && a.damage?.onSave).length,
      damageTyped: acts.reduce((n, { a }) => n + (a.damage?.parts ?? []).filter(p => [...(p.types ?? [])].length).length, 0),
      damageParts: acts.reduce((n, { a }) => n + (a.damage?.parts ?? []).length, 0),
      spells: items.filter(i => i.type === "spell").length,
      spellsLinked: items.filter(i => i.type === "spell" && (i._stats?.compendiumSource || i.flags?.core?.sourceId)).length,
      legact: actor.system.resources?.legact?.max ?? 0,
      legres: actor.system.resources?.legres?.max ?? 0,
      lair: !!actor.system.resources?.lair?.value,
      bioChars: (actor.system.details?.biography?.value ?? "").replace(/<[^>]+>/g, "").length,
      img: actor.img && !/mystery-man|icons\/svg/.test(actor.img),
      tokenImg: actor.prototypeToken?.texture?.src && !/mystery-man/.test(actor.prototypeToken.texture.src),
      tokenRing: !!actor.prototypeToken?.ring?.enabled,
      senses: Object.entries(actor.system.attributes?.senses?.ranges ?? actor.system.attributes?.senses ?? {}).filter(([k, v]) => typeof v === "number" && v > 0).length,
      habitat: (actor.system.details?.habitat?.environments ?? []).length ?? 0,
      treasure: [...(actor.system.details?.treasure?.value ?? [])].length,
      sourceBook: actor.system.source?.book ?? "",
      flags: Object.keys(actor.flags ?? {}),
      itemFlags: [...new Set(items.flatMap(i => Object.keys(i.flags ?? {})))],
    };
  }

  async function profilePack(packId, { limit = 400, filter = null } = {}) {
    const pack = game.packs.get(packId) ?? game.packs.find(p => p.metadata.label === packId);
    const idx = await pack.getIndex();
    const out = [];
    for (const e of idx.contents.slice(0, limit)) {
      if (filter && !filter(e)) continue;
      const doc = await pack.getDocument(e._id);
      if (doc.type !== "npc") continue;
      out.push(profile(doc));
    }
    return out;
  }

  globalThis.HbmCreatures = { legendaryAndLairs, RX, plain, keyName, healActivity, enrich, targetPatch, linkSpells, expectedSpells, profile, profilePack, run, audit, expectations, auditItem, pairItems };
})();
