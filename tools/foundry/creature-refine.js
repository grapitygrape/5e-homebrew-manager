/**
 * Refine pass for Neptunium-imported creatures: brings a compendium up to the standard of a hand-built one
 * (measured against a publisher's own creature compendium). Load after creature-import-audit.js.
 *
 *   await HbmRefine.refinePack({ brew, pack, iconPacks })      // every creature in `pack` that is in `brew`
 *
 * What it does, per creature (each step is idempotent):
 *  1. mergeOptions   Neptunium splits option lists ("I See You: Terror.") into separate items linked from the parent.
 *                    Hand-built compendia keep one item: its activities and effects carry the options.
 *                    Children are merged into the parent (activities, effects, text) and deleted.
 *  2. conditions     A condition the statblock applies on a failed save or a hit becomes an effect on that activity
 *                    (status + duration from the text), so it can be applied from the chat card.
 *  3. activities     each activity is matched to the option/paragraph it performs; Neptunium's bare "Use" activity
 *                    hands its recharge consumption to the real ones and goes; duplicate damage activities go;
 *                    option activities are named after the option. Range, template and targets come from that text.
 *  4. descriptions   Re-rendered from the converted JSON with activity-linked enrichers:
 *                    [[/attack]], [[/damage average]], [[/save format=long]], [[/heal average]], [[/check]],
 *                    &Reference[condition], [[lookup @name lowercase]], links to spells and to other creatures.
 *                    The wording stays the book's; only the rolls and references become live.
 *  5. icons          Neptunium/system placeholder icons → icons learned from hand-built compendia (same item name,
 *                    then a distinctive word, then the most common icon for that kind of activity and damage type).
 *  6. identifiers    system.identifier = slug of the name (what dnd5e uses for references and advancement).
 *  7. token          prototype token sight off for NPCs, as in the hand-built compendia (option).
 */
(() => {
  const B = () => globalThis.HbmCreatures;
  const slug = s => String(s ?? "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  const ABIL = { Strength: "str", Dexterity: "dex", Constitution: "con", Intelligence: "int", Wisdom: "wis", Charisma: "cha" };
  const ABIL_RX = "Strength|Dexterity|Constitution|Intelligence|Wisdom|Charisma";
  const ATK = { mw: "Melee Weapon Attack", rw: "Ranged Weapon Attack", "mw,rw": "Melee or Ranged Weapon Attack", ms: "Melee Spell Attack",
    rs: "Ranged Spell Attack", "ms,rs": "Melee or Ranged Spell Attack", m: "Melee Attack", r: "Ranged Attack", "m,r": "Melee or Ranged Attack" };
  // conditions a 2014 statblock can apply (exhaustion has levels: left to the GM)
  const CONDITIONS = new Set(["blinded", "charmed", "deafened", "frightened", "grappled", "incapacitated", "invisible", "paralyzed",
    "petrified", "poisoned", "prone", "restrained", "stunned", "unconscious"]);
  // a condition mentioned in these contexts is not applied by the activity
  // (text before the condition; "while grappled in this way, the target is restrained" still applies restrained)
  const NOT_APPLIED = /(immune|immunity|against being|can't be|cannot be|isn't|is not|aren't|already|unless|instead of|if the [\w' ]+ is|if it is|no longer)[^.]{0,40}$|\bwhile\s*$/i;
  // a condition used as an adjective ("each grappled target") refers to an existing state
  const AS_ADJECTIVE = /^\s*(target|creature|creatures|one|ones|victim)\b/i;
  const FLAG = "dmm-creature-proto";

  /** Damage formulas of an activity with @mod and friends resolved ("3d12+@mod" → "3d12+6"), normalized. */
  function resolvedParts(act) {
    let data = {};
    try { data = act?.getRollData?.() ?? act?.item?.getRollData?.() ?? {}; } catch { /* compendium docs without roll data */ }
    return (act?.damage?.parts ?? []).map(p => {
      const f = partFormula(p);
      let r = f;
      try { r = Roll.replaceFormulaData(f, data, { missing: "0" }); r = r.replace(/\+\s*0\b(?!\s*d)/g, ""); } catch { /* keep */ }
      return normF(r).replace(/\+\+/g, "+");
    }).filter(f => f && f !== "d");
  }
  const sameSet = (a, b) => a.length === b.length && [...a].sort().join("|") === [...b].sort().join("|");
  const partFormula = p => p?.custom?.enabled ? String(p.custom.formula) : p ? `${p.number ?? ""}d${p.denomination ?? ""}${p.bonus ? `+${p.bonus}` : ""}` : "";
  const normF = f => String(f ?? "").replace(/\s+/g, "").replace(/\+-/g, "-").toLowerCase();
  const actData = a => (typeof a.toObject === "function" ? a.toObject() : foundry.utils.deepClone(a));

  /** Flatten an entry's text (strings, list items, nested entries) for parsing. */
  function flatText(e) {
    if (typeof e === "string") return e;
    if (Array.isArray(e)) return e.map(flatText).join(" ");
    if (!e || typeof e !== "object") return "";
    return [e.name ?? "", flatText(e.entries ?? []), flatText(e.entry ?? ""), flatText(e.items ?? []), flatText(e.rows ?? [])].join(" ");
  }

  // ---------------------------------------------------------------------------------------------------------
  // 1. Option lists
  // intro items whose text links the entries of a section: their links are not options
  const SECTION_INTRO = /^(Legendary|Mythic|Lair) Actions$/i;

  async function mergeOptions(actor, mon = null) {
    let merged = 0;
    // an item that is itself a statblock entry is never an option of another (Legendary Actions links every
    // legendary action; merging them deleted them, and nothing reported it)
    const own = new Set(mon ? B().pairItems(actor.items.contents, B().expectations(mon)).map(([, it]) => it?.id).filter(Boolean) : []);
    for (const parent of actor.items.contents) {
      if (!actor.items.has(parent.id) || SECTION_INTRO.test(parent.name)) continue;
      const desc = parent.system.description?.value ?? "";
      const kids = [...new Set([...desc.matchAll(/@UUID\[\.(\w{16})\]/g)].map(m => m[1]))]
        .map(id => actor.items.get(id)).filter(k => k && k.type !== "spell" && k.id !== parent.id && !own.has(k.id));
      if (kids.length) merged += await mergeKids(actor, parent, kids);
    }
    return merged;
  }

  /** Rows of a rolled table in an entry ("1–2 | Sick Limba ...") that Neptunium made into items named "1-2: Sick Limba". */
  async function mergeTableRows(actor, mon) {
    let merged = 0;
    const norm = x => String(x).replace(/[–—]/g, "-").replace(/\s+/g, "");
    for (const [exp, parent] of B().pairItems(actor.items.contents, B().expectations(mon))) {
      if (!parent || !actor.items.has(parent.id)) continue;
      const labels = [];
      const walk = e => {
        if (!e || typeof e !== "object") return;
        if (e.type === "table") for (const r of e.rows ?? []) { const c = r[0]; labels.push(norm(typeof c === "string" ? B().plain(c) : c?.roll ? (c.roll.exact ?? `${c.roll.min}-${c.roll.max}`) : "")); }
        for (const k of ["entries", "items"]) for (const x of e[k] ?? []) walk(x);
      };
      walk({ entries: exp.entry?.entries ?? [] });
      if (!labels.length) continue;
      const kids = actor.items.filter(i => i.id !== parent.id && i.type !== "spell" && labels.includes(norm(i.name.split(":")[0])) && /^\d/.test(i.name));
      if (kids.length) merged += await mergeKids(actor, parent, kids);
    }
    return merged;
  }

  async function mergeKids(actor, parent, kids) {
    const desc = parent.system.description?.value ?? "";
    const sig = a => [a.type, [...(a.save?.ability ?? [])].sort().join(), a.save?.dc?.value ?? "", a.attack?.bonus ?? "",
      (a.damage?.parts ?? []).map(partFormula).map(normF).join("|"), a.healing ? normF(partFormula(a.healing)) : ""].join("#");
    const pActs = parent.system.activities.contents;
    const actEffects = new Map(pActs.map(a => [a.id, (actData(a).effects ?? []).map(r => ({ _id: r._id, onSave: r.onSave ?? false }))]));
    const primary = pActs.find(a => a.type === "save") ?? pActs.find(a => a.type === "attack") ?? null;
    const upd = {}, newEffects = [];
    let newDesc = desc;
    for (const kid of kids) {
      const optName = kid.name.replace(/^.*?\s?:\s*/, "").replace(/\.$/, "").trim();
      const idMap = {};
      for (const e of kid.effects) {
        let id = e.id;
        if (parent.effects.has(id) || newEffects.some(x => x._id === id)) id = foundry.utils.randomID();
        idMap[e.id] = id;
        newEffects.push({ ...e.toObject(), _id: id });
      }
      for (const a of kid.system.activities) {
        const effs = (actData(a).effects ?? []).map(r => ({ _id: idMap[r._id] ?? r._id, onSave: r.onSave ?? false }));
        const twin = a.type !== "utility" ? pActs.find(p => sig(p) === sig(a)) : null;
        const hasRoll = a.type !== "utility" || !!a.roll?.formula;
        if (twin) actEffects.get(twin.id).push(...effs.filter(e => !actEffects.get(twin.id).some(x => x._id === e._id)));
        else if (hasRoll) {
          const data = actData(a);
          const id = parent.system.activities.has(a.id) || upd[`system.activities.${a.id}`] ? foundry.utils.randomID() : a.id;
          upd[`system.activities.${id}`] = { ...data, _id: id, name: optName, effects: effs };
        } else if (effs.length && primary) actEffects.get(primary.id).push(...effs);
        else if (effs.length) {   // a passive parent (a rolled table): the option keeps its own activity
          const id = parent.system.activities.has(a.id) || upd[`system.activities.${a.id}`] ? foundry.utils.randomID() : a.id;
          upd[`system.activities.${id}`] = { ...actData(a), _id: id, name: optName, effects: effs };
        }
      }
      // inline the option's text where the parent linked it
      const kidText = (kid.system.description?.value ?? "").replace(/^<div[^>]*>|<\/div>$/g, "").replace(/^\s*<p>|<\/p>\s*$/g, "");
      newDesc = newDesc.replace(new RegExp(`@UUID\\[\\.${kid.id}\\](\\{[^}]*\\})?`, "g"), (_, lbl) =>
        `<strong><em>${(lbl ? lbl.slice(1, -1) : kid.name.replace(/^.*?:\s*/, ""))}</em></strong> ${kidText}`);
    }
    for (const [id, effs] of actEffects) upd[`system.activities.${id}.effects`] = effs;
    upd["system.description.value"] = newDesc;
    if (newEffects.length) await parent.createEmbeddedDocuments("ActiveEffect", newEffects, { keepId: true });
    await parent.update(upd);
    await actor.deleteEmbeddedDocuments("Item", kids.map(k => k.id));
    return kids.length;
  }

  // ---------------------------------------------------------------------------------------------------------
  // 2. Condition effects
  function parseDuration(seg) {
    const n = w => (/^(a|an|one)$/i.test(w) ? 1 : Number(w));
    let m = seg.match(/for (\d+|one|a|an) (minute|hour|round|day)s?/i);
    if (m) return { value: n(m[1]), units: { minute: "minutes", hour: "hours", round: "rounds", day: "days" }[m[2].toLowerCase()] };
    m = seg.match(/until the (end|start) of (?:its|their|your|the [\w' ]+?'s) next turn/i);
    if (m) return { value: 1, units: "rounds", expiry: m[1].toLowerCase() === "end" ? "turnEnd" : "turnStart" };
    return null;
  }
  const ACT_DUR = { minutes: "minute", hours: "hour", rounds: "round", days: "day" };

  /** The part of an activity's text that describes its outcome: a save from its DC to the next DC; an attack from {@h} to the first DC. */
  function outcomeSegment(act, text) {
    const dcs = [...text.matchAll(new RegExp(`\\{@dc (\\d+)\\}\\s+(${ABIL_RX})\\s+saving throw`, "g"))];
    if (act.type === "save") {
      const ab = [...(act.save?.ability ?? [])][0], dc = Number(act.save?.dc?.value);
      const k = dcs.findIndex(m => ABIL[m[2]] === ab && Number(m[1]) === dc);
      const i = k >= 0 ? k : dcs.findIndex(m => ABIL[m[2]] === ab);
      if (i < 0) return null;
      return text.slice(dcs[i].index, dcs[i + 1]?.index);
    }
    if (act.type === "attack") {
      const h = text.indexOf("{@h}");
      return h < 0 ? null : text.slice(h, dcs.find(d => d.index > h)?.index);
    }
    return null;
  }

  async function conditionEffects(item, entry) {
    if (!entry || item.type === "spell") return 0;
    const au = actUnits(item, entry);
    const create = [], actEff = {};
    for (const act of item.system.activities) {
      const unit = au.get(act.id)?.text ?? "";
      const seg = outcomeSegment(act, unit);
      if (!seg) continue;
      // a save the creature itself makes ("the leviathan must succeed ... or regurgitate") doesn't apply its conditions to a target
      const before = unit.slice(0, unit.indexOf(seg)).split(/[.!?]\s/).pop() ?? "";
      const nm = (item.actor?.name ?? "").toLowerCase();
      if (act.type === "save" && nm && new RegExp(`\\bthe ${nm.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")} must\\b`, "i").test(before)) continue;
      const have = new Set((act.effects ?? []).flatMap(r => [...(item.effects.get(r._id)?.statuses ?? [])]));
      const found = [];
      for (const m of seg.matchAll(/\{@condition ([^}|]+)[^}]*\}/g)) {
        const c = m[1].trim().toLowerCase();
        if (!CONDITIONS.has(c) || have.has(c) || found.includes(c)) continue;
        if (NOT_APPLIED.test(seg.slice(Math.max(0, m.index - 60), m.index))) continue;
        if (AS_ADJECTIVE.test(seg.slice(m.index + m[0].length, m.index + m[0].length + 20))) continue;
        // a condition after "On a successful save" is the success outcome, not the failure
        if (/success(ful)? save[^.]*$/i.test(seg.slice(0, m.index)) && act.type === "save") continue;
        found.push(c);
      }
      if (!found.length) continue;
      const dur = parseDuration(seg);
      const refs = (actData(act).effects ?? []).map(r => ({ _id: r._id, onSave: r.onSave ?? false }));
      for (const c of found) {
        const ct = CONFIG.DND5E.conditionTypes[c];
        const id = foundry.utils.randomID();
        create.push({ _id: id, name: ct?.name ?? c, img: ct?.img ?? ct?.icon, statuses: [c], transfer: false,
          duration: dur ? { value: dur.value, units: dur.units, ...(dur.expiry ? { expiry: dur.expiry } : {}) } : {},
          flags: { [FLAG]: { auto: "condition" } } });
        refs.push({ _id: id, onSave: false });
      }
      actEff[act.id] = { refs, dur };
    }
    if (!create.length) return 0;
    await item.createEmbeddedDocuments("ActiveEffect", create, { keepId: true });
    const upd = {};
    for (const [id, { refs, dur }] of Object.entries(actEff)) {
      upd[`system.activities.${id}.effects`] = refs;
      const a = item.system.activities.get(id);
      if (dur && ACT_DUR[dur.units] && (!a.duration?.units || a.duration.units === "inst"))
        upd[`system.activities.${id}.duration`] = { value: String(dur.value), units: ACT_DUR[dur.units] };
    }
    await item.update(upd);
    return create.length;
  }

  // ---------------------------------------------------------------------------------------------------------
  // 3. Which part of the printed text each activity carries out
  const ABIL_NAME = Object.fromEntries(Object.entries(ABIL).map(([k, v]) => [v, k]));

  /** The entry split into units: each option of a list, each paragraph. */
  function units(entry) {
    const out = [];
    const walk = e => {
      if (typeof e === "string") out.push({ name: null, text: e });
      else if (e?.type === "list") for (const it of e.items ?? []) out.push(typeof it === "string" ? { name: null, text: it } : { name: it.name ?? null, text: flatText(it.entry ?? it.entries ?? "") });
      else if (e?.type === "table") return;
      else if (e && typeof e === "object") for (const x of e.entries ?? []) walk(x);
    };
    for (const e of entry?.entries ?? []) walk(e);
    return out;
  }

  /** activity id → { name, text, all }: the option/paragraph the activity performs (whole text when it can't tell). */
  function actUnits(item, entry) {
    const us = units(entry), all = us.map(u => u.text).join(" "), used = new Set(), map = new Map();
    const optName = u => B().plain(u.name ?? "").replace(/\.$/, "").trim();
    for (const a of item.system.activities) {
      let u = null;
      const nm = (a.name ?? "").toLowerCase();
      u = us.find(x => x.name && optName(x).toLowerCase() === nm);
      if (!u && a.type === "save") {
        const ab = ABIL_NAME[[...(a.save?.ability ?? [])][0]], dc = a.save?.dc?.value;
        const rx = new RegExp(`\\{@dc ${dc}\\}\\s+${ab}\\s+saving throw`);
        u = us.find((x, i) => !used.has(i) && rx.test(x.text)) ?? us.find(x => rx.test(x.text));
      }
      if (!u && a.type === "attack") u = us.find(x => /\{@hit/.test(x.text));
      if (!u && a.type === "damage") {
        const f = normF(partFormula(a.damage?.parts?.[0]));
        u = us.find(x => [...x.text.matchAll(/\{@damage ([^}]+)\}/g)].some(m => normF(m[1]) === f));
      }
      if (!u && a.type === "heal") u = us.find(x => /regains?/i.test(x.text));
      if (u) used.add(us.indexOf(u));
      map.set(a.id, { name: u?.name ? optName(u) : null, text: u?.text ?? all, all, options: us.filter(x => x.name).length });
    }
    return map;
  }

  /**
   * Activity clean-up Neptunium leaves on option lists:
   *  - a bare "Use" utility (no roll, no effect) next to real activities carries the recharge/uses consumption:
   *    the consumption moves to the real activities and the bare one goes;
   *  - a damage activity whose parts another activity already rolls is a duplicate;
   *  - option activities are named after their option ("Gust of Rust"), so the chooser reads like the book.
   */
  async function cleanActivities(item, entry) {
    if (item.type === "spell") return 0;
    const acts = item.system.activities.contents;
    const upd = {}, del = [];
    const real = acts.filter(a => a.type !== "utility" || a.roll?.formula || (a.effects ?? []).length);
    const bare = acts.filter(a => !real.includes(a));
    if (real.length && bare.length) {
      const cons = bare.flatMap(b => actData(b).consumption?.targets ?? []);
      for (const a of real) if (cons.length && !(actData(a).consumption?.targets ?? []).length) upd[`system.activities.${a.id}.consumption.targets`] = cons;
      del.push(...bare.map(b => b.id));
    }
    // a damage activity is a duplicate when the other activities already roll every one of its parts
    const fs = a => (a.damage?.parts ?? []).map(partFormula).map(normF);
    for (const d of real.filter(a => a.type === "damage")) {
      const pool = real.filter(o => o !== d && o.type !== "damage").flatMap(fs);
      const need = fs(d);
      if (need.length && need.every(f => { const i = pool.indexOf(f); if (i < 0) return false; pool.splice(i, 1); return true; })) del.push(d.id);
    }
    // Neptunium makes one attack activity per damage roll it finds after the hit. Printed, there is one attack:
    //  - a part written with "plus" in the hit's damage belongs to the attack (merged in);
    //  - "or N (XdY)" is an alternative (two-handed, a swarm at half hit points): it stays a separate attack;
    //  - anything else ("an extra 19 (3d12)", "plus 7 (2d6) damage if prone", "takes 21 (6d6) at the start of
    //    each turn") is rolled on its own: a damage activity, named after the rule that grants it.
    const text = flatText(entry?.entries ?? []);
    const atks = real.filter(a => a.type === "attack" && !del.includes(a.id));
    if ((text.match(/\{@hit /g) ?? []).length === 1 && atks.length > 1) {
      const occ = [...text.matchAll(/\{@damage ([^}]+)\}/g)].map(m => ({ f: normF(m[1]), before: text.slice(Math.max(0, m.index - 220), m.index), after: text.slice(m.index + m[0].length, m.index + m[0].length + 60) }));
      const kind = f => {
        const o = occ.find(x => x.f === f); if (!o) return "unknown";
        if (/\bor \d+ \($/.test(o.before)) return "alt";
        if (/(?:plus|and) \d+ \($/.test(o.before) && !/^\) \w+(?: damage)? if\b/.test(o.after)) return "plus";
        return "extra";
      };
      const label = f => {
        const o = occ.find(x => x.f === f);
        const sentence = (o?.before ?? "").split(/(?<=[.!?])\s+(?=[A-Z{])/).slice(-2).join(" ");
        const m = sentence.match(/(?:^|[.!?]\s)([A-Z][\w']+(?: [A-Za-z][\w']+){0,3})\. (?:If|When|While)\b[^.]*$/);
        if (m) return m[1];
        if (/start of each|end of each/i.test(o?.after ?? "")) return "Ongoing damage";
        return "Extra damage";
      };
      const [first, ...others] = atks;
      const mainLike = [first, ...others.filter(a => resolvedParts(a).length && resolvedParts(a).every(f => kind(f) === "alt"))];
      for (const a of others) {
        if (mainLike.includes(a)) continue;
        // dice only: the importer also reads "takes 45 damage or more" as a damage roll
        const rp = resolvedParts(a).filter(f => /\dd\d/.test(f)), raw = actData(a).damage?.parts ?? [];
        if (!rp.length) { del.push(a.id); continue; }   // a second roll of the same attack, no damage of its own
        if (rp.every(f => kind(f) === "plus")) {
          for (const m of mainLike) upd[`system.activities.${m.id}.damage.parts`] = [...(upd[`system.activities.${m.id}.damage.parts`] ?? actData(m).damage.parts), ...raw];
          del.push(a.id);
          continue;
        }
        const id = foundry.utils.randomID();
        upd[`system.activities.${id}`] = { _id: id, type: "damage", name: label(rp[0]), activation: actData(a).activation,
          range: actData(a).range, target: actData(a).target, damage: { parts: raw } };
        del.push(a.id);
      }
    }

    // a thrown weapon: one attack activity covers melee and thrown use (dnd5e offers the thrown mode from the
    // weapon's property, as its own monsters do); Neptunium adds a second, ranged attack with the same damage
    if (item.type === "weapon" && item.system.properties?.has?.("thr")) {
      const live = real.filter(a => a.type === "attack" && !del.includes(a.id));
      const mel = live.find(a => a.attack?.type?.value === "melee"), rng = live.find(a => a.attack?.type?.value === "ranged");
      if (live.length === 2 && mel && rng && fs(mel).join("|") === fs(rng).join("|")) {
        del.push(rng.id);   // the item keeps its thrown range (system.range); the activity uses it in thrown mode
      }
    }

    // one printed save split into several activities, one per damage type ("Save: 2d6 Poison", "Save: 2d6 Necrotic"):
    // one activity rolls all of it, as printed
    const auPre = actUnits(item, entry);
    const groups = new Map();
    for (const a of real.filter(x => x.type === "save" && !del.includes(x.id))) {
      const k = [[...(a.save?.ability ?? [])].sort().join(), a.save?.dc?.value, auPre.get(a.id)?.text].join("#");
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push(a);
    }
    for (const g of groups.values()) {
      if (g.length < 2 || !g.every(a => (a.damage?.parts ?? []).length)) continue;
      const [keep, ...rest] = g;
      const parts = g.flatMap(a => actData(a).damage.parts);
      const effs = [];
      for (const a of g) for (const r of actData(a).effects ?? []) if (!effs.some(e => e._id === r._id)) effs.push({ _id: r._id, onSave: r.onSave ?? false });
      upd[`system.activities.${keep.id}.damage.parts`] = parts;
      upd[`system.activities.${keep.id}.effects`] = effs;
      upd[`system.activities.${keep.id}.name`] = "";
      del.push(...rest.map(a => a.id));
    }
    // a save with no damage and a separate damage activity for the damage printed after that save ("must make a DC 15
    // Constitution saving throw. The creature takes 27 (6d8) necrotic damage on a failed save"): the importer split one
    // printed save in two (it does this for traits and for _copy-modified creatures). The save rolls the damage.
    const merged = new Set();
    for (const sv of real.filter(x => x.type === "save" && !del.includes(x.id) && !(x.damage?.parts ?? []).length)) {
      const dcRx = new RegExp(`\\{@dc ${sv.save?.dc?.value}\\}\\s+(${ABIL_RX})\\s+saving throw`);
      const m = text.match(dcRx); if (!m) continue;
      const after = text.slice(m.index + m[0].length);
      const seg = after.slice(0, (after.search(/\{@dc \d+\}/) + 1 || after.length + 1) - 1);
      const dm = real.filter(x => x.type === "damage" && !del.includes(x.id) && !merged.has(x.id) && resolvedParts(x).length &&
        resolvedParts(x).every(f => [...seg.matchAll(/\{@damage ([^}]+)\}/g)].some(q => normF(q[1]) === f)));
      if (!dm.length) continue;
      upd[`system.activities.${sv.id}.damage.parts`] = dm.flatMap(x => actData(x).damage.parts);
      upd[`system.activities.${sv.id}.damage.onSave`] = /half (as|such|that|the|this)\b|half damage/i.test(seg) ? "half" : "none";
      for (const x of dm) { merged.add(x.id); del.push(x.id); }
    }
    const au = actUnits(item, entry);
    for (const a of acts) {
      if (del.includes(a.id)) continue;
      // "or take 9 (2d8) damage" is no damage on a success; only "half as much" halves
      if (a.type === "save" && (a.damage?.parts ?? []).length) {
        const seg = outcomeSegment(a, au.get(a.id)?.text ?? "");
        const want = seg ? (/half (as|such|that|the|this)\b|half damage/i.test(seg) ? "half" : "none") : null;
        if (want && a.damage.onSave !== want) upd[`system.activities.${a.id}.damage.onSave`] = want;
      }
      const u = au.get(a.id);
      if (u?.name && u.options > 1 && a.name !== u.name) upd[`system.activities.${a.id}.name`] = u.name;
      // Neptunium's "Attack: 2d6 Piercing Damage" names: the only activity of its kind takes the default name
      else if (/^(Attack|Save|Damage|Heal|Use)\b/.test(a.name ?? "") && !upd[`system.activities.${a.id}.name`]
        && acts.filter(x => !del.includes(x.id) && x.type === a.type).length === 1) upd[`system.activities.${a.id}.name`] = "";
    }
    for (const id of del) upd[`system.activities.-=${id}`] = null;
    if (Object.keys(upd).length) await item.update(upd);
    return del.length;
  }

  /**
   * A printed save that no activity performs (lair actions, options the importer left as text) becomes a save
   * activity named after its option, with the printed damage. Targets, template and conditions follow in later steps.
   */
  async function addMissingSaves(item, entry) {
    if (item.type === "spell" || !entry) return 0;
    const acts = item.system.activities.contents;
    const proto = acts[0] ? actData(acts[0]) : null;
    const add = {};
    for (const u of units(entry)) {
      for (const m of u.text.matchAll(new RegExp(`\\{@dc (\\d+)\\}\\s+(${ABIL_RX})\\s+sav(?:ing throw|e\\b)`, "g"))) {
        const ab = ABIL[m[2]], dc = Number(m[1]);
        if (acts.some(a => a.type === "save" && [...(a.save?.ability ?? [])].includes(ab) && Number(a.save?.dc?.value) === dc)) continue;
        if (Object.values(add).some(a => a.save.ability[0] === ab && a.save.dc.formula === String(dc))) continue;
        const rest = u.text.slice(m.index);
        const seg = rest.slice(0, rest.slice(1).search(/\{@dc \d+\}/) + 1 || undefined);
        const parts = [...seg.matchAll(/\{@damage ([^}]+)\}\)? (\w+) damage/g)].filter(d => B().RX?.dmgType ? B().RX.dmgType.test(d[2]) : true)
          .map(d => { const f = d[1].replace(/\s+/g, "").match(/^(\d+)d(\d+)([+-]\d+)?$/);
            return f ? { number: +f[1], denomination: +f[2], bonus: (f[3] ?? "").replace(/^\+/, ""), types: [d[2].toLowerCase()] } : { custom: { enabled: true, formula: d[1] }, types: [d[2].toLowerCase()] }; });
        const id = foundry.utils.randomID();
        add[id] = { _id: id, type: "save", name: u.name ? B().plain(u.name).replace(/\.$/, "") : "",
          activation: proto?.activation ?? { type: "action", value: 1 },
          consumption: { targets: proto?.consumption?.targets ?? [] },
          save: { ability: [ab], dc: { calculation: "", formula: String(dc) } },
          damage: { onSave: /half/i.test(seg) ? "half" : "none", parts } };
      }
    }
    if (!Object.keys(add).length) return 0;
    await item.update(Object.fromEntries(Object.entries(add).map(([id, d]) => [`system.activities.${id}`, d])));
    return Object.keys(add).length;
  }

  const TEMPLATE = { cone: "cone", cube: "cube", line: "line", sphere: "sphere", radius: "radius", emanation: "radius", cylinder: "cylinder", square: "square", circle: "radius" };

  /** Range, area template and targets per activity, from the activity's own option text. */
  function targeting(item, entry) {
    if (item.type === "spell") return {};
    const au = actUnits(item, entry), upd = {};
    for (const a of item.system.activities) {
      if (!["save", "utility", "damage", "heal"].includes(a.type)) continue;
      const u = au.get(a.id);
      const text = B().plain(u.text);
      const perOption = u.options > 1 && u.text !== u.all;   // an option list: this activity's values come from its option only
      const aoe = text.match(/(\d+)(?:-foot|-ft\.?| ft\.?| feet)(?:-radius)?[ -](cone|cube|line|sphere|radius|emanation|cylinder|square|circle)/i)
        ?? text.match(/line that is (\d+) feet long/i)?.slice(0, 2).concat("line");
      const width = text.match(/(\d+) feet wide/i);
      const eman = text.match(/(?:each|every|all|any) (?:other )?creatures? (?:of [\w' ]+? choice )?(?:that is |who is |that are )?within (\d+) (?:feet|ft\.?) of (?:it|itself|him|her|them|the (?!target|point|spot|area|creature)[\w' -]+?)\b/i)
        ?? text.match(/(?:^|\. )creatures within (\d+) (?:feet|ft\.?) of (?:it|itself|him|her|the (?!target|point|spot|area|creature)[\w' -]+?) (?:must|take|are|have)\b/i);
      const within = text.match(/(?:within|up to) (\d+) (?:feet|ft\.?)/i);
      const one = /\b(one target|one creature|target creature|a creature|the target)\b/i.test(text);
      const each = /\beach (?:other )?creature\b|\bany creature\b|\bcreatures in\b/i.test(text);
      const hasTpl = !!a.target?.template?.type;
      const P = `system.activities.${a.id}`;
      if (aoe && (perOption || !hasTpl)) {
        upd[`${P}.target.template`] = { type: TEMPLATE[aoe[2].toLowerCase()], size: aoe[1], units: "ft", ...(aoe[2].toLowerCase() === "line" ? { width: width?.[1] ?? "5" } : {}) };
        upd[`${P}.target.affects`] = { type: "creature", count: "" };
        // an area placed at a point ("centered on a point ... within 60 feet") has that range; a breath or cone starts at the creature
        const at = text.match(/(?:point|spot|location|space)[^.]*?within (\d+) (?:feet|ft\.?)/i);
        upd[`${P}.range`] = at ? { value: at[1], units: "ft" } : { units: "self" };
      } else if (eman && (perOption || !hasTpl)) {
        upd[`${P}.target.template`] = { type: "radius", size: eman[1], units: "ft" };
        upd[`${P}.target.affects`] = { type: "creature", count: "" };
        upd[`${P}.range`] = { units: "self" };
      } else if (perOption || !hasTpl) {
        if (perOption && hasTpl) upd[`${P}.target.template`] = { type: "", size: "" };
        if (within && (perOption || !a.range?.units || a.range.units === "self")) upd[`${P}.range`] = { value: within[1], units: "ft" };
        if (one && !each && (perOption || !a.target?.affects?.type)) upd[`${P}.target.affects`] = { type: "creature", count: "1" };
        else if (each && (perOption || !a.target?.affects?.type)) upd[`${P}.target.affects`] = { type: "creature", count: "" };
      }
    }
    return upd;
  }

  // ---------------------------------------------------------------------------------------------------------
  // 4. Descriptions
  function skillKey(label) {
    const l = label.toLowerCase();
    return Object.entries(CONFIG.DND5E.skills).find(([, v]) => (v.label ?? v).toLowerCase() === l)?.[0];
  }

  function makeCtx(actor, item, creatureIndex) {
    const acts = item ? item.system.activities.contents : [];
    return { actor, item, acts, creatureIndex, attackIdx: 0, anchor: null, lastAttack: null, nameLower: actor.name.toLowerCase() };
  }

  function damageOf(act) { return resolvedParts(act); }

  function spellLink(name, ctx) {
    const n = name.toLowerCase();
    const repl = (() => { try { return new Map(JSON.parse(game.settings.get("foundry-homebrew-bridge", "replacement-rules") || "[]").map(r => [r.originalName.toLowerCase(), r.replacementName.toLowerCase()])); } catch { return new Map(); } })();
    const it = ctx.actor?.items?.find(i => i.type === "spell" && (i.name.toLowerCase() === n || i.name.toLowerCase() === repl.get(n)));
    if (it) return `@UUID[.${it.id}]{${it.name}}`;
    // items and spells outside an actor: link the compendium spell (the book's own spell pack first)
    const u = ctx.spellIndex?.get(n) ?? ctx.spellIndex?.get(repl.get(n));
    return u ? `@UUID[${u}]{${name}}` : `<em>${name}</em>`;
  }

  /** One site string → HTML with dnd5e enrichers. Walks left to right so damage knows which roll it follows. */
  function tagify(str, ctx) {
    let s = String(str);
    // creature's own name → lookup (statblock text uses "the thornhusk")
    if (ctx.nameLower.length > 2) s = s.replace(new RegExp(`\\b([Tt]he) ${ctx.nameLower.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\w])`, "g"), "$1 [[lookup @name lowercase]]");
    const acts = ctx.acts;
    const TOK = new RegExp([
      String.raw`\{@hit (-?\d+)\}(?: to hit)?`,                                                        // 1
      String.raw`\{@h\}`,
      String.raw`\{@atk ([^}]+)\}`,                                                                    // 2
      String.raw`\{@dc (\d+)\}\s+(${ABIL_RX})\s+saving throw`,                                         // 3,4
      String.raw`\{@dc (\d+)\}\s+(${ABIL_RX})\s+\(\{@skill ([^}|]+)[^}]*\}\)\s+check`,                 // 5,6,7
      String.raw`\{@dc (\d+)\}\s+(${ABIL_RX})\s+check`,                                                // 8,9
      String.raw`\d+ \(\{@damage ([^}]+)\}\) (\w+) damage((?:,? (?:plus|and) \d+ \(\{@damage [^}]+\}\) \w+\b(?: damage\b(?! if\b)|(?! damage\b)(?! if\b)))*)`, // 10,11,12
      String.raw`regains? \d+ \(\{@(?:damage|dice) ([^}]+)\}\) hit points`,                             // 13
      String.raw`\d+ \(\{@damage ([^}]+)\}\)`,                                                          // 14 (a count, "4 ({@dice 1d6}) bugbears", stays a roll)
      String.raw`\{@(\w+)(?: ([^}]*))?\}`,                                                             // 15,16
    ].join("|"), "g");
    return s.replace(TOK, (m, hit, atk, dc, ab, cdc, cab, csk, kdc, kab, f1, t1, more, heal, avg, tag, body) => {
      if (hit !== undefined) {
        const a = acts.filter(x => x.type === "attack")[ctx.attackIdx++] ?? acts.find(x => x.type === "attack");
        ctx.lastAttack = a;
        return a ? `[[/attack activity=${a.id}]]` : `+${hit} to hit`;
      }
      if (m === "{@h}") { ctx.anchor = ctx.lastAttack ?? acts.find(x => x.type === "attack") ?? null; return "<em>Hit:</em> "; }
      if (atk !== undefined) return `<em>${ATK[atk] ?? "Attack"}:</em>`;
      if (dc !== undefined) {
        const same = acts.filter(x => x.type === "save" && [...(x.save?.ability ?? [])].includes(ABIL[ab]));
        const a = same.find(x => Number(x.save?.dc?.value) === Number(dc)) ?? null;
        ctx.anchor = a;
        return a ? `[[/save activity=${a.id} format=long]]` : `[[/save ability=${ABIL[ab]} dc=${dc} format=long]]`;
      }
      if (cdc !== undefined) {
        const k = skillKey(csk);
        return k ? `[[/check ability=${ABIL[cab]} skill=${k} dc=${cdc} format=long]]` : `DC ${cdc} ${cab} (${csk}) check`;
      }
      if (kdc !== undefined) return `[[/check ability=${ABIL[kab]} dc=${kdc} format=long]]`;
      if (f1 !== undefined) {
        const parts = [[f1, t1], ...[...(more ?? "").matchAll(/\{@damage ([^}]+)\}\) (\w+)/g)].map(x => [x[1], x[2]])];
        const want = parts.map(([f]) => normF(f));
        // the activity this roll belongs to: the one just introduced (attack/save), else any activity that rolls exactly this
        const own = (ctx.anchor && sameSet(damageOf(ctx.anchor), want)) ? ctx.anchor : acts.find(a => sameSet(damageOf(a), want)) ?? null;
        if (own) return `[[/damage activity=${own.id} average]] damage`;
        return parts.map(([f, t]) => `[[/damage ${f.replace(/\s+/g, "")} type=${t.toLowerCase()} average]] damage`).join(" plus ");
      }
      if (heal !== undefined) {
        const h = acts.find(x => x.type === "heal" && normF(partFormula(x.healing)) === normF(heal));
        return h ? `regains [[/heal activity=${h.id} average]]` : `regains [[/heal ${heal.replace(/\s+/g, "")} average]]`;
      }
      if (avg !== undefined) return `[[/damage ${avg.replace(/\s+/g, "")} average]]`;
      const parts = (body ?? "").split("|");
      const disp = parts[2] || parts[0];
      switch (tag) {
        case "condition": return `&Reference[${parts[0].toLowerCase()}${ctx.noApply ? " apply=false" : ""}]`;
        case "spell": return spellLink(parts[0], ctx);
        case "creature": {
          const e = ctx.creatureIndex?.find(x => x.name.toLowerCase() === parts[0].toLowerCase());
          return e ? `@UUID[${e.uuid}]{${disp}}` : disp;
        }
        case "item": {
          const u = ctx.itemIndex?.get(parts[0].toLowerCase());
          return u ? `@UUID[${u}]{${disp}}` : disp;
        }
        case "table": {
          const u = ctx.tableIndex?.get(parts[0].toLowerCase());
          return u ? `@UUID[${u}]{${disp}}` : disp;
        }
        case "skill": case "action": case "sense": return `&Reference[${parts[0]}]`;
        case "damage": return `[[/damage ${parts[0].replace(/\s+/g, "")}]]`;
        case "dice": return `[[/r ${parts[0].replace(/\s+/g, "")}]]`;
        case "recharge": return `(Recharge ${parts[0] ? `${parts[0]}–6` : "6"})`;
        case "b": case "bold": return `<strong>${parts[0]}</strong>`;
        case "i": case "italic": return `<em>${parts[0]}</em>`;
        case "dc": return `DC ${parts[0]}`;
        case "chance": return `${parts[0]}%`;
        default: return disp;
      }
    });
  }

  /** &Reference conditions in "immune / can't be / while" contexts get apply=false. */
  function markNoApply(html) {
    return html.replace(/&Reference\[(\w+)\]/g, (m, c, off, all) =>
      NOT_APPLIED.test(all.slice(Math.max(0, off - 60), off).replace(/<[^>]+>/g, "")) || AS_ADJECTIVE.test(all.slice(off + m.length, off + m.length + 20))
        ? `&Reference[${c} apply=false]` : m);
  }

  function renderEntries(entries, ctx) {
    const out = [];
    for (const e of entries ?? []) {
      if (typeof e === "string") out.push(`<p>${tagify(e, ctx)}</p>`);
      else if (e?.type === "list") {
        out.push(`<ul>${(e.items ?? []).map(it => {
          if (typeof it === "string") return `<li><p>${tagify(it, ctx)}</p></li>`;
          const body = it.entry !== undefined ? tagify(it.entry, ctx) : renderEntries(it.entries, ctx).replace(/^<p>|<\/p>$/g, "");
          return `<li><p>${it.name ? `<strong><em>${tagify(it.name, ctx)}</em></strong> ` : ""}${body}</p></li>`;
        }).join("")}</ul>`);
      } else if (e?.type === "table") {
        const head = (e.colLabels ?? []).map(c => `<th>${tagify(c, ctx)}</th>`).join("");
        const rows = (e.rows ?? []).map(r => `<tr>${r.map(c => `<td>${typeof c === "string" ? tagify(c, ctx) : tagify(c?.roll ? `${c.roll.exact ?? `${c.roll.min}–${c.roll.max}`}` : flatText(c), ctx)}</td>`).join("")}</tr>`).join("");
        out.push(`<table>${e.caption ? `<caption>${e.caption}</caption>` : ""}${head ? `<thead><tr>${head}</tr></thead>` : ""}<tbody>${rows}</tbody></table>`);
      } else if (e && typeof e === "object") {
        const inner = renderEntries(e.entries ?? (e.entry ? [e.entry] : []), ctx);
        out.push(e.name ? inner.replace(/^<p>/, `<p><strong><em>${tagify(e.name, ctx)}.</em></strong> `) : inner);
      }
    }
    return markNoApply(out.join(""));
  }

  function renderSpellcasting(sc, ctx) {
    const links = arr => (arr ?? []).map(x => typeof x === "string" ? x : x.entry ?? "").map(x => tagify(x, ctx)).join(", ");
    const cap = t => String(t).replace(/^([a-z])/, c => c.toUpperCase());   // converted headers can start lowercase
    const out = (sc.headerEntries ?? []).map(h => `<p>${tagify(cap(h), ctx)}</p>`);
    const lines = [];
    if (sc.will?.length) lines.push(`At will: ${links(sc.will)}`);
    for (const [k, arr] of Object.entries(sc.daily ?? {}).sort((a, b) => parseInt(b[0]) - parseInt(a[0])))
      lines.push(`${parseInt(k)}/day${k.endsWith("e") ? " each" : ""}: ${links(arr)}`);
    const ORD = ["Cantrips", "1st", "2nd", "3rd", "4th", "5th", "6th", "7th", "8th", "9th"];
    for (const [lvl, v] of Object.entries(sc.spells ?? {}))
      lines.push(`${lvl === "0" ? "Cantrips (at will)" : `${ORD[lvl]} level${v.slots ? ` (${v.slots} slot${v.slots > 1 ? "s" : ""})` : ""}`}: ${links(v.spells)}`);
    if (lines.length) out.push(`<ul>${lines.map(l => `<li><p>${l}</p></li>`).join("")}</ul>`);
    out.push(...(sc.footerEntries ?? []).map(f => `<p>${tagify(f, ctx)}</p>`));
    return out.join("");
  }

  async function descriptions(actor, mon, creatureIndex, lair = null, { entries = true } = {}) {
    const upd = [];
    const lairItem = lair?.lairActions?.length ? actor.items.find(i => i.name === "Lair Actions") : null;
    if (lairItem) upd.push({ _id: lairItem.id, "system.description.value": renderEntries(lair.lairActions, makeCtx(actor, lairItem, creatureIndex)) });
    if (entries) for (const [exp, item] of B().pairItems(actor.items.contents, B().expectations(mon))) {
      if (!item || !exp.entry?.entries) continue;
      upd.push({ _id: item.id, "system.description.value": renderEntries(exp.entry.entries, makeCtx(actor, item, creatureIndex)) });
    }
    for (const sc of mon.spellcasting ?? []) {
      const item = actor.items.find(i => i.type !== "spell" && B().keyName(i.name) === B().keyName(sc.name ?? "Spellcasting"));
      if (item) upd.push({ _id: item.id, "system.description.value": renderSpellcasting(sc, makeCtx(actor, item, creatureIndex)) });
    }
    // the "Legendary Actions" intro item Neptunium writes from its own template
    const legItem = actor.items.find(i => i.type !== "spell" && i.name === "Legendary Actions");
    if (legItem && mon.legendary?.length) {
      const n = mon.legendaryActions ?? 3;
      const head = mon.legendaryHeader ?? [`The ${mon.name.toLowerCase()} can take ${n} legendary action${n === 1 ? "" : "s"}, choosing from the options below. Only one legendary action can be used at a time and only at the end of another creature's turn. The ${mon.name.toLowerCase()} regains spent legendary actions at the start of its turn.`];
      upd.push({ _id: legItem.id, "system.description.value": renderEntries(head, makeCtx(actor, legItem, creatureIndex)) });
    }
    // anything still carrying the site renderer's markup (equipment from the importer's item data): plain HTML
    const done = new Set(upd.map(u => u._id));
    for (const i of actor.items) {
      if (i.type === "spell" || done.has(i.id)) continue;
      const d = i.system.description?.value ?? "";
      if (!/ve-rd__/.test(d)) continue;
      upd.push({ _id: i.id, "system.description.value": d.replace(/<div[^>]*class="[^"]*ve-rd__[^"]*"[^>]*>/g, "").replace(/<\/div>/g, "")
        .replace(/\s(class|data-[\w-]+)="[^"]*"/g, "").replace(/<span>\s*<\/span>/g, "").replace(/<p>\s*<\/p>/g, "") });
    }
    // the importer copies the item text into each activity's own description, in site markup; a hand-built
    // compendium leaves it empty so the card shows the item description
    for (const i of actor.items) {
      if (i.type === "spell") continue;
      const stale = [...(i.system.activities ?? [])].filter(a => /ve-rd__|\[\[\/r /.test(a.description?.value ?? ""));
      if (!stale.length) continue;
      const u = upd.find(x => x._id === i.id) ?? (upd.push({ _id: i.id }), upd.at(-1));
      for (const a of stale) u[`system.activities.${a.id}.description.value`] = "";
    }
    if (upd.length) await actor.updateEmbeddedDocuments("Item", upd);
    return upd.length;
  }

  // ---------------------------------------------------------------------------------------------------------
  // 5. Icons
  const STOP = new Set(["of", "the", "a", "an", "and", "with", "its", "attack", "form", "only", "in", "to", "on", "or", "s", "1", "2", "3", "day", "recharge", "costs", "actions"]);
  const isPlaceholder = img => !img || img.includes(globalThis.HbmNeptunium.id) || /systems\/dnd5e\/icons\/svg\/items|mystery-man|blank/.test(img);

  async function buildIconIndex(packIds) {
    const byName = new Map(), byWord = new Map(), byKind = new Map(), iconNames = new Map();
    const bump = (map, k, img) => { if (!map.has(k)) map.set(k, new Map()); const m = map.get(k); m.set(img, (m.get(img) ?? 0) + 1); };
    for (const id of packIds) {
      const pk = game.packs.get(id); if (!pk) continue;
      for (const a of await pk.getDocuments()) for (const i of a.items) {
        if (i.type === "spell" || !i.img?.startsWith("icons/")) continue;
        bump(byName, B().keyName(i.name), i.img);
        bump(iconNames, i.img, B().keyName(i.name));
        for (const w of B().plain(i.name).toLowerCase().split(/[^a-z]+/)) if (w.length > 2 && !STOP.has(w)) bump(byWord, w, i.img);
        const act = i.system.activities?.contents?.[0];
        const dt = [...(act?.damage?.parts?.[0]?.types ?? [])][0] ?? "";
        bump(byKind, act ? `${act.type}:${dt}` : "passive:", i.img);
        for (const e of i.effects) for (const st of e.statuses ?? []) bump(byKind, `status:${st}`, i.img);
      }
    }
    // an icon that mostly belongs to one item name (Multiattack, Legendary Resistance) is not a generic icon for its kind
    const generic = img => { const m = iconNames.get(img); if (!m) return false; const t = top(m); const n = [...m.values()].reduce((x, y) => x + y, 0); return t[1] / n < 0.4; };
    for (const [k, m] of byKind) for (const img of [...m.keys()]) if (!generic(img)) m.delete(img);
    return { byName, byWord, byKind };
  }
  const top = m => m ? [...m.entries()].sort((a, b) => b[1] - a[1])[0] : null;

  function pickIcon(item, idx) {
    if (item.type === "spell") return null;
    const exact = top(idx.byName.get(B().keyName(item.name)));
    if (exact) return exact[0] === item.img ? null : exact[0];
    if (!isPlaceholder(item.img)) return null;
    let best = null;
    for (const w of B().plain(item.name).toLowerCase().split(/[^a-z]+/)) {
      if (w.length <= 2 || STOP.has(w)) continue;
      const m = idx.byWord.get(w); const t = top(m); if (!t || t[1] < (w.length >= 5 ? 1 : 2)) continue;
      const total = [...m.values()].reduce((x, y) => x + y, 0);
      const share = t[1] / total;
      if (!best || share > best.share) best = { img: t[0], share };
    }
    if (best) return best.img;
    // a condition it applies says what it is about (charmed → a charm icon from the corpus)
    const st = [...item.effects].flatMap(e => [...(e.statuses ?? [])])[0];
    if (st) { const t = top(idx.byKind.get(`status:${st}`)); if (t) return t[0]; }
    // last resort, only where the kind says something: an attack or save by its damage type, a heal
    const act = item.system.activities?.contents?.find(a => ["attack", "save", "damage", "heal"].includes(a.type));
    if (!act) return null;
    const dt = [...(act.damage?.parts?.[0]?.types ?? [])][0] ?? "";
    if (!dt && act.type !== "heal") return null;
    return top(idx.byKind.get(`${act.type}:${dt}`))?.[0] ?? null;
  }

  // ---------------------------------------------------------------------------------------------------------
  /** Lair actions: one save activity per printed option, with targeting and conditions. */
  async function refineLair(actor, lair, t = { added: 0, cleaned: 0, targeting: 0, conditions: 0 }) {
    const lairItem = lair?.lairActions?.length ? actor.items.find(i => i.name === "Lair Actions") : null;
    if (!lairItem) return t;
    const entry = { entries: lair.lairActions };
    t.added += await addMissingSaves(lairItem, entry);
    t.cleaned += await cleanActivities(lairItem, entry);
    const r = targeting(lairItem, entry);
    if (Object.keys(r).length) { await lairItem.update(r); t.targeting += Object.keys(r).length; }
    t.conditions += await conditionEffects(lairItem, entry);
    return t;
  }

  /** Spells last: a world substitution (Homebrew Manager Bridge) can land after the import, dropping per-day limits. */
  async function finishSpells(actor, mon, spellPacks = ["dnd5e.spells"]) {
    if (!mon.spellcasting?.length) return;
    // spellPacks: the book's own spells (imported to a compendium first) are found there, the SRD ones in dnd5e.spells
    await B().linkSpells(actor, spellPacks, B().expectedSpells(mon));
    for (const sc of actor.items.filter(i => i.type !== "spell" && i.system.activities?.some(a => a.type === "cast"))) {
      const u = {};
      for (const a of sc.system.activities) {
        if (a.type !== "cast") continue;
        const it = actor.items.get(a.spell?.uuid?.split(".").pop());
        if (it && a.name !== it.name) u[`system.activities.${a.id}.name`] = it.name;
      }
      if (Object.keys(u).length) await sc.update(u);
    }
  }

  /**
   * What side data can't carry, after a side-data replay (HbmSideData.apply): legendary and lair resources and the
   * Lair Actions item, its activities, the Spellcasting / Legendary Actions / Lair Actions descriptions, and spells.
   */
  async function finishActor(actor, mon, { brew, creatureIndex, lair = null, spellPacks, itemPacks } = {}) {
    await B().legendaryAndLairs(actor, mon, brew);
    if (await addGear(actor, mon, itemPacks)) await fixArmorClass(actor, mon);
    await refineLair(actor, lair);
    await descriptions(actor, mon, creatureIndex, lair, { entries: false });
    await finishSpells(actor, mon, spellPacks);
    // icons for Spellcasting / Legendary Actions / Lair Actions, carried in the creature's side-data flags
    const imgs = actor.flags?.["dmm-creature-proto"]?.itemImg ?? {};
    const u = actor.items.filter(i => imgs[i.name] && i.img !== imgs[i.name]).map(i => ({ _id: i.id, img: imgs[i.name] }));
    if (u.length) await actor.updateEmbeddedDocuments("Item", u);
    if (actor.flags?.["dmm-creature-proto"]?.itemImg) await actor.update({ "flags.dmm-creature-proto.-=itemImg": null });
  }

  /** The creature's gear (site `gear`: item UIDs read from its prose, "+3 rapier|dmg") as equipped items.
   *  Neptunium adds the ones it can resolve from the site's data and skips the book's own items, so each missing piece
   *  is copied from the item compendia, the book's own pack first ("+3 Rapier" is "Rapier +3" in dnd5e's SRD). */
  async function addGear(actor, mon, itemPacks = ["dnd5e.items"]) {
    if (!mon.gear?.length) return 0;
    const norm = s => s.toLowerCase().replace(/[’']/g, "'").replace(/[^a-z0-9'+ ]+/g, " ").replace(/\s+/g, " ").trim();
    const has = new Set(actor.items.map(i => norm(i.name)));
    const idx = [];
    for (const id of itemPacks) { const pk = game.packs.get(id) ?? game.packs.find(p => p.metadata.label === id); if (pk) idx.push([pk, await pk.getIndex()]); }
    const add = [];
    for (const uid of mon.gear) {
      const name = norm(String(uid.item ?? uid).split("|")[0]);
      const plus = name.match(/^\+(\d) (.+)$/);
      const forms = [name, plus && `${plus[2]} +${plus[1]}`, plus && `${plus[2]}, +${plus[1]}`].filter(Boolean);
      // a named variant of a base weapon ("holy avenger longsword"): the variant alone, then the base
      const words = name.split(" ");
      for (let n = words.length - 1; n > 1; n--) forms.push(words.slice(0, n).join(" "));
      if (forms.some(f => has.has(f))) continue;
      let doc = null;
      for (const f of forms) {
        for (const [pk, ix] of idx) { const e = ix.find(x => norm(x.name) === f); if (e) { doc = await pk.getDocument(e._id); break; } }
        if (doc) break;
      }
      if (!doc || !["weapon", "equipment", "consumable", "tool", "loot", "container"].includes(doc.type)) continue;
      const o = doc.toObject();
      delete o._id;
      // Neptunium cancels the creation of an item carrying its import flags and re-imports it from its own data, which
      // fails for a homebrew item; a plain copy keeps the compendium link in _stats instead
      if (o.flags) delete o.flags[globalThis.HbmNeptunium.id];
      if ("equipped" in (o.system ?? {})) o.system.equipped = true;
      if (o.system?.attunement) o.system.attuned = true;
      if ("proficient" in (o.system ?? {})) o.system.proficient = 1;
      foundry.utils.setProperty(o, "_stats.compendiumSource", doc.uuid);
      add.push(o);
      has.add(norm(o.name));
    }
    if (add.length) await actor.createEmbeddedDocuments("Item", add);
    // a gear weapon that is also one of the statblock's attacks ("+3 Longsword" beside the Longsword attack, "Holy Avenger
    // Longsword" beside Holy Avenger) is one sword: the attack keeps the printed numbers, the copy goes
    const gearNames = new Set(mon.gear.map(u => norm(String(u.item ?? u).split("|")[0])));
    const attacks = actor.items.filter(i => i.type === "weapon" && !gearNames.has(norm(i.name)) && i.system.activities.some(a => a.type === "attack"));
    const dup = actor.items.filter(i => i.type === "weapon" && gearNames.has(norm(i.name)) && attacks.some(a => {
      const an = norm(a.name), gn = norm(i.name).replace(/^\+\d /, "");
      return gn === an || gn.startsWith(an + " ") || gn.endsWith(" " + an) || (a.system.type?.baseItem && a.system.type.baseItem === i.system.type?.baseItem && gn.includes(a.system.type.baseItem));
    }));
    if (dup.length) await actor.deleteEmbeddedDocuments("Item", dup.map(i => i.id));
    return add.length;
  }

  /** The printed AC wins: an importer that equips the creature's magic items can add their bonuses on top of an AC
   *  that already includes them (one test creature: printed 17, computed 20). dnd5e 6 keeps an explicit override. */
  async function fixArmorClass(actor, mon) {
    const first = (mon.ac ?? [])[0];
    const printed = typeof first === "number" ? first : first?.ac;
    if (!printed || actor.system.attributes.ac.value === printed) return 0;
    // armour the creature now wears: the system's own calculation, when it gives the printed AC, stays live
    if (actor.items.some(i => i.type === "equipment" && i.system.equipped && ["light", "medium", "heavy", "natural"].includes(i.system.type?.value))) {
      await actor.update({ "system.attributes.ac.calc": "default", ...("override" in (actor.system._source.attributes.ac ?? {}) ? { "system.attributes.ac.override": null } : {}) });
      if (actor.system.attributes.ac.value === printed) return 1;
    }
    const field = "override" in (actor.system._source.attributes.ac ?? {}) ? "system.attributes.ac.override" : "system.attributes.ac.flat";
    await actor.update(field.endsWith("flat") ? { [field]: printed, "system.attributes.ac.calc": "flat" } : { [field]: printed });
    return 1;
  }

  /** dnd5e's own monsters keep a weapon's damage on the item (system.damage.base, the ability modifier added by the
   *  system) and the attack activity just includes it. Neptunium writes "2d8 + @mod" into the activity instead, which
   *  leaves the sheet's weapon damage blank. Move the first part over when it is plain dice + @mod. */
  async function weaponBaseDamage(item) {
    if (item.type !== "weapon" || item.system.damage?.base?.number) return 0;
    const atk = item.system.activities.contents.find(a => a.type === "attack" && a.damage?.includeBase !== false);
    const parts = atk ? actData(atk).damage?.parts ?? [] : [];
    const p = parts[0];
    const m = p && (p.custom?.enabled ? String(p.custom.formula) : "").replace(/\s+/g, "").match(/^(\d+)d(\d+)\+@mod$/i);
    const num = m ? +m[1] : (!p?.custom?.enabled && p?.number && /^@mod$|^$/.test(String(p.bonus ?? "").replace(/\s+/g, "")) && String(p.bonus ?? "") === "@mod" ? p.number : null);
    const den = m ? +m[2] : p?.denomination;
    if (!num || !den) return 0;
    await item.update({ "system.damage.base": { number: num, denomination: den, bonus: "", types: [...(p.types ?? [])] },
      [`system.activities.${atk.id}.damage.parts`]: parts.slice(1), [`system.activities.${atk.id}.damage.includeBase`]: true });
    return 1;
  }

  async function refineActor(actor, mon, { creatureIndex, iconIndex, tokenSight = false, lair = null, spellPacks, itemPacks } = {}) {
    const t = { merged: 0, added: 0, cleaned: 0, targeting: 0, conditions: 0, descriptions: 0, icons: 0, identifiers: 0, ac: 0, baseDamage: 0, gear: 0 };
    t.gear = await addGear(actor, mon, itemPacks);
    t.ac = await fixArmorClass(actor, mon);
    t.merged = await mergeOptions(actor, mon) + await mergeTableRows(actor, mon);
    for (const [exp, item] of B().pairItems(actor.items.contents, B().expectations(mon))) {
      if (!item) continue;
      t.added += await addMissingSaves(item, exp.entry);
      t.cleaned += await cleanActivities(item, exp.entry);
      const r = targeting(item, exp.entry);
      if (Object.keys(r).length) { await item.update(r); t.targeting += Object.keys(r).length; }
      t.conditions += await conditionEffects(item, exp.entry);
      t.baseDamage = (t.baseDamage ?? 0) + await weaponBaseDamage(item);
    }
    await refineLair(actor, lair, t);
    t.descriptions = await descriptions(actor, mon, creatureIndex, lair);
    await finishSpells(actor, mon, spellPacks);
    const upd = [];
    for (const i of actor.items) {
      const u = { _id: i.id };
      const img = iconIndex ? pickIcon(i, iconIndex) : null;
      if (img) { u.img = img; t.icons++; }
      if ("identifier" in (i.system ?? {}) && !i.system.identifier && i.type !== "spell") { u["system.identifier"] = slug(i.name); t.identifiers++; }
      if (Object.keys(u).length > 1) upd.push(u);
    }
    if (upd.length) await actor.updateEmbeddedDocuments("Item", upd);
    if (tokenSight !== null && actor.prototypeToken.sight.enabled !== tokenSight) await actor.update({ "prototypeToken.sight.enabled": tokenSight });
    return t;
  }

  async function refinePack({ brew, pack, iconPacks = ["dnd5e.actors24", "dnd5e.monsters"], tokenSight = false, names, onProgress, spellPacks, itemPacks } = {}) {
    pack = typeof pack === "string" ? game.packs.get(pack) ?? game.packs.find(p => p.metadata.label === pack) : pack;
    const iconIndex = await buildIconIndex(iconPacks);
    const idx = await pack.getIndex();
    const creatureIndex = idx.contents.map(e => ({ name: e.name, uuid: e.uuid ?? `Compendium.${pack.collection}.Actor.${e._id}` }));
    const total = { merged: 0, added: 0, cleaned: 0, targeting: 0, conditions: 0, descriptions: 0, icons: 0, identifiers: 0, ac: 0, baseDamage: 0, gear: 0, creatures: 0, errors: [] };
    for (const mon of brew.monster ?? []) {
      if (names && !names.includes(mon.name)) continue;
      const e = idx.find(x => x.name === mon.name); if (!e) continue;
      try {
        const lg = mon.legendaryGroup && (brew.legendaryGroup ?? []).find(g => g.name === mon.legendaryGroup.name);
        const t = await refineActor(await pack.getDocument(e._id), mon, { creatureIndex, iconIndex, tokenSight, lair: lg, spellPacks, itemPacks });
        for (const k of Object.keys(t)) total[k] += t[k];
        total.creatures++;
        onProgress?.(mon.name, t);
      } catch (err) { total.errors.push(`${mon.name}: ${err?.message ?? err}`); }
    }
    // spell substitution (Homebrew Manager Bridge with "enforce imports") re-creates some originals asynchronously
    // after a Spellcasting item changes; once everything has settled, remove an original that sits next to its substitute
    await new Promise(r => setTimeout(r, 1500));
    total.strays = 0;
    for (const e of (await pack.getIndex()).contents) total.strays += await dropReplacedOriginals(await pack.getDocument(e._id));
    return total;
  }

  /**
   * Items and spells imported from the same brew: the printed saves the importer missed become save activities
   * (with their damage and the "half" rule), split saves are joined, and "once per day" / "until the next dawn"
   * items get their uses. The item's entry is the reference, as for creatures.
   */
  async function refineItemPack({ brew, pack, onProgress, spellPacks = ["dnd5e.spells"], itemIconPacks = ["dnd5e.items", "dnd5e.equipment24"] } = {}) {
    pack = typeof pack === "string" ? game.packs.get(pack) ?? game.packs.find(p => p.metadata.label === pack) : pack;
    const spellIndex = new Map();
    for (const id of [...spellPacks].reverse()) { const pk = game.packs.get(id); if (pk) for (const e of await pk.getIndex()) spellIndex.set(e.name.toLowerCase(), e.uuid ?? `Compendium.${pk.collection}.Item.${e._id}`); }
    const iconIdx = await buildItemIconIndex(itemIconPacks);
    const byName = new Map([...(brew.item ?? []), ...(brew.spell ?? [])].map(e => [e.name.toLowerCase(), e]));
    const total = { items: 0, saves: 0, cleaned: 0, uses: 0, errors: [] };
    for (let doc of await pack.getDocuments()) {
      const ent = byName.get(doc.name.toLowerCase()); if (!ent) continue;
      onProgress?.(doc.name);
      try {
        const entry = { name: ent.name, entries: ent.entries ?? [] };
        total.saves += await addMissingSaves(doc, entry);
        if (doc.type === "spell") total.saves += await chosenAbilitySave(doc, flatText(entry.entries));
        // a document from pack.getDocuments() is not the cached instance, so an update doesn't show on it: re-read
        const fresh = async () => (await pack.getDocument(doc.id)) ?? doc;
        doc = await fresh();
        // the importer marks an attunement item attuned; in a compendium it can only require attunement (an actor attunes)
        if (doc.system.attuned) { await doc.update({ "system.attuned": false }); doc = await fresh(); total.unattuned = (total.unattuned ?? 0) + 1; }
        total.cleaned += doc.type === "spell" ? 0 : await cleanActivities(doc, entry);
        doc = await fresh();
        const text = flatText(entry.entries);
        if (doc.type === "equipment" && !["light", "medium", "heavy", "natural", "shield"].includes(doc.system.type?.value)
            && /\b(?:shatters|is destroyed|is consumed|crumbles|may be ingested|can be ingested|consume (?:a|the) full|single use)\b/i.test(text)) {
          doc = await toConsumable(doc, pack);
          total.consumables = (total.consumables ?? 0) + 1;
        }
        if (doc.type !== "spell") {
          // temporary hit points ("you gain 20 temporary hit points") are a heal activity of type temphp
          const th = text.match(/gains? (\d+|\{@(?:dice|damage) [^}]+\}) temporary hit points/i);
          if (th && !doc.system.activities.some(a => a.type === "heal")) {
            const id = foundry.utils.randomID(), f = th[1].replace(/\{@\w+ ([^}]+)\}/, "$1");
            await doc.update({ [`system.activities.${id}`]: { _id: id, type: "heal", activation: { type: /bonus action/i.test(text) ? "bonus" : "action", value: 1 },
              healing: { custom: { enabled: true, formula: f }, types: ["temphp"] }, target: { affects: { type: "self" } } } });
            total.heal = (total.heal ?? 0) + 1;
            doc = await fresh();
          }
          // a usable item the importer gave no activity ("As an action you can throw the orb", "drink this potion")
          if (!doc.system.activities.size) {
            const act = /\bbonus action\b/i.test(text) ? "bonus" : /\breaction\b/i.test(text) ? "reaction" : /\b(?:as an action|use an action|you can use an action|drink|ingest|consume|administer)\b/i.test(text) ? "action" : null;
            if (act) {
              const id = foundry.utils.randomID();
              await doc.update({ [`system.activities.${id}`]: { _id: id, type: "utility", activation: { type: act, value: 1 },
                consumption: { targets: doc.system.uses?.max ? [{ type: "itemUses", value: "1" }] : [] } } });
              total.utility = (total.utility ?? 0) + 1;
              doc = await fresh();
            }
          }
          const r = targeting(doc, entry);
          if (Object.keys(r).length) { await doc.update(r); total.targeting = (total.targeting ?? 0) + 1; }
          total.conditions = (total.conditions ?? 0) + await conditionEffects(doc, entry);
        }
        // descriptions with live rolls, saves, conditions and spell links, as on the creatures
        try {
          const ctx = { actor: null, item: doc, acts: doc.system.activities.contents, creatureIndex: [], attackIdx: 0, anchor: null, lastAttack: null, nameLower: "", spellIndex };
          const extra = [...(ent.entriesHigherLevel ?? [])];
          const html = renderEntries([...(ent.entries ?? []), ...extra], ctx);
          if (html && html !== doc.system.description?.value) { await doc.update({ "system.description.value": html }); total.descriptions = (total.descriptions ?? 0) + 1; }
        } catch (err) { total.errors.push(`${doc.name}: description ${err?.message ?? err}`); }
        if (doc.type !== "spell" && iconIdx && /icons\/svg|mystery-man/.test(doc.img ?? "")) {
          const img = pickItemIcon(doc, iconIdx);
          if (img) { await doc.update({ img }); total.icons = (total.icons ?? 0) + 1; }
        }
        if (doc.type !== "spell" && !doc.system.uses?.max) {
          const m = text.match(/\b(?:once|1\/day) (?:per|each) day|\bonce\b[^.]*?\buntil (?:the next )?dawn|can't (?:be used|use [^.]*) again until (?:the next )?dawn|\bonce per (long|short) rest/i);
          if (m) {
            const period = /dawn/i.test(m[0]) ? "dawn" : /short/i.test(m[0]) ? "sr" : /long/i.test(m[0]) ? "lr" : "day";
            await doc.update({ "system.uses": { max: "1", spent: 0, recovery: [{ period, type: "recoverAll" }] } });
            total.uses++;
          }
        }
        // charges that build up and are lost at dawn (a shield that stores charges): start empty, lose all at dawn
        if (doc.type !== "spell" && doc.system.uses?.max && /charges are lost|loses? all (?:of )?its charges/i.test(text)) {
          await doc.update({ "system.uses.spent": Number(doc.system.uses.max) || 0, "system.uses.recovery": [{ period: "dawn", type: "loseAll" }] });
          total.uses++;
        }
        total.items++;
      } catch (err) { total.errors.push(`${doc.name}: ${err?.message ?? err}`); }
    }
    return total;
  }

  /** "Choose one ability score ... The target must succeed on a saving throw using the chosen ability score" (one test
   *  spell): a save activity that offers all six abilities, with the damage the importer put on a plain damage activity. */
  async function chosenAbilitySave(doc, text) {
    if (!/saving throw using the chosen ability/i.test(text) || doc.system.activities.some(a => a.type === "save")) return 0;
    const dmg = doc.system.activities.find(a => a.type === "damage");
    const id = foundry.utils.randomID();
    const parts = dmg ? actData(dmg).damage?.parts ?? [] : [];
    const types = (text.match(/choose ((?:[a-z]+, )+(?:or )?[a-z]+) damage/i)?.[1] ?? "").split(/,\s*(?:or\s+)?|\s+or\s+/).map(x => x.trim().toLowerCase()).filter(x => CONFIG.DND5E.damageTypes[x]);
    if (types.length) for (const p of parts) p.types = types;
    const upd = { [`system.activities.${id}`]: { _id: id, type: "save", activation: dmg ? actData(dmg).activation : { type: "action", value: 1 },
      target: dmg ? actData(dmg).target : undefined, range: dmg ? actData(dmg).range : undefined,
      save: { ability: ["str", "dex", "con", "int", "wis", "cha"], dc: { calculation: "spellcasting", formula: "" } },
      damage: { onSave: /half as much/i.test(text) ? "half" : "none", parts } } };
    if (dmg) upd[`system.activities.-=${dmg.id}`] = null;
    await doc.update(upd);
    return 1;
  }

  /** A wondrous item that is used up ("It shatters on impact", "consume a full pouch") is a consumable in dnd5e: the
   *  item is re-created with the consumable type, one use that destroys it, and its activities. */
  async function toConsumable(doc, pack) {
    const o = doc.toObject();
    delete o._id;
    o.type = "consumable";
    o.system.type = { value: "trinket", subtype: "" };
    o.system.uses = { ...(o.system.uses ?? {}), max: o.system.uses?.max || "1", spent: 0, autoDestroy: true, recovery: [] };
    for (const a of Object.values(o.system.activities ?? {})) if (!a.consumption?.targets?.length) a.consumption = { ...(a.consumption ?? {}), targets: [{ type: "itemUses", value: "1" }] };
    const [made] = await Item.implementation.createDocuments([o], { pack: pack.collection });
    await doc.delete();
    return made;
  }

  /** Item icons learned from item compendia: by base item identifier, by name, and by distinctive word. */
  async function buildItemIconIndex(packIds) {
    const byBase = new Map(), byName = new Map(), byWord = new Map();
    for (const id of packIds) {
      const pk = game.packs.get(id); if (!pk) continue;
      const idx = await pk.getIndex({ fields: ["img", "system.identifier", "system.type.baseItem", "type"] });
      for (const e of idx) {
        if (!e.img?.startsWith("icons/") || /icons\/svg/.test(e.img)) continue;
        const k = e.name.toLowerCase();
        if (!byName.has(k)) byName.set(k, e.img);
        const ident = e.system?.identifier ?? k.replace(/[^a-z0-9]+/g, "");
        if (!byBase.has(ident)) byBase.set(ident, e.img);
        for (const w of k.split(/[^a-z]+/)) if (w.length > 3 && !STOP.has(w)) { if (!byWord.has(w)) byWord.set(w, new Map()); const m = byWord.get(w); m.set(e.img, (m.get(e.img) ?? 0) + 1); }
      }
    }
    return { byBase, byName, byWord };
  }
  const ITEM_KIND_WORD = { potion: "potion", consumable: "potion", wand: "wand", rod: "rod", ring: "ring", amulet: "amulet", staff: "staff",
    shield: "shield", crown: "crown", helm: "helm", signet: "ring", badge: "badge", orb: "orb", dust: "dust", focus: "orb", arrows: "arrow", crest: "amulet", seal: "ring", phylactery: "amulet", plate: "plate", robe: "robe", sceptre: "scepter" };
  function pickItemIcon(doc, idx) {
    const base = doc.system.type?.baseItem;
    if (base && idx.byBase.get(base)) return idx.byBase.get(base);
    if (idx.byName.get(doc.name.toLowerCase())) return idx.byName.get(doc.name.toLowerCase());
    const words = doc.name.toLowerCase().split(/[^a-z]+/).filter(w => w.length > 2);
    for (const w of [...words].reverse()) {
      const kw = ITEM_KIND_WORD[w] ?? w;
      const m = idx.byWord.get(kw); if (m) return top(m)[0];
    }
    const t = doc.type === "consumable" ? "potion" : doc.system.type?.value === "wand" ? "wand" : doc.system.type?.value === "rod" ? "rod" : doc.system.type?.value === "ring" ? "ring" : null;
    return t && idx.byWord.get(t) ? top(idx.byWord.get(t))[0] : null;
  }

  /** A spell whose substitute ("Replaces <Name> <Source>" in system.source.custom) is also on the actor. The
   *  substitute keeps the id the cast activities point at, so the original is the one removed. */
  const R24 = { "branding smite": "shining smite", "feeblemind": "befuddlement" };
  // a name that leads with its inventor ("<name>'s acid arrow") is the same spell as the name without it
  const bare = (s) => s.replace(/^[a-z]+'s /, "");
  async function dropReplacedOriginals(actor) {
    const spells = actor.items.filter(i => i.type === "spell");
    const del = [];
    for (const sub of spells.filter(i => /^Replaces /.test(i.system.source?.custom ?? ""))) {
      const claim = bare(sub.system.source.custom.replace(/^Replaces /, "").toLowerCase());
      for (const o of spells) {
        const on = bare(o.name.toLowerCase());
        // the original, or its 2024 reprint (a substitute for Branding Smite also stands in for Shining Smite)
        const same = claim === on || claim.startsWith(on + " ") || Object.entries(R24).some(([a, b]) => on === b && (claim === a || claim.startsWith(a + " ")));
        if (o.id !== sub.id && !del.includes(o.id) && same) del.push(o.id);
      }
    }
    // the same spell twice under its 2014 and 2024 names: keep the printed (2014) one
    for (const [old, neu] of Object.entries(R24)) {
      const o = spells.find(i => i.name.toLowerCase() === old && !del.includes(i.id)), n = spells.find(i => i.name.toLowerCase() === neu && !del.includes(i.id));
      if (o && n) del.push(n.id);
    }
    if (del.length) await actor.deleteEmbeddedDocuments("Item", del);
    return del.length;
  }

  globalThis.HbmRefine = { addGear, refinePack, refineItemPack, refineActor, finishActor, dropReplacedOriginals, addMissingSaves, mergeOptions, mergeTableRows, conditionEffects, cleanActivities, targeting, actUnits, descriptions, renderEntries, tagify, buildIconIndex, pickIcon, parseDuration };
})();
