/**
 * Compile a refined creature compendium into Neptunium side data (`foundryMonster`, `foundryMonsterTrait`,
 * `foundryMonsterAction`, ...), so the refined result lives in the brew and a plain Neptunium import reproduces it.
 * Load after creature-import-audit.js (uses HbmCreatures.pairItems / expectations / keyName).
 *
 *   const side = await HbmSideData.compile({ brew, pack });      // { foundryMonster: [...], foundryMonsterAction: [...], ... }
 *   const file = HbmSideData.toSideFile(side, { brewMeta: brew._meta, json, full, abbreviation });   // standalone file
 *   const merged = HbmSideData.mergeInto(fullBrew, side);       // the same arrays added to an existing brew
 *
 * Format (5etools-utils schema `bestiary/foundry.json`, read by Neptunium's SideDataInterfaceCreatureFeature):
 *  - one entry per statblock entry: name/source + monsterName/monsterSource, matched case-insensitively;
 *  - `activities` with `foundryId` = the refined activity id (16 chars, so description links stay valid),
 *    `effects` with `foundryId`; activity → effect links as `{ foundryId, onSave }`;
 *  - `ignoreSrdActivities` / `ignoreSrdEffects`: the importer's own are replaced, not added to;
 *  - `system["description.value"]`: the refined, enricher-linked description; `img`, `identifier`.
 * Links that only make sense in one world are rewritten: spells → their dnd5e compendium uuid (or plain name),
 * creatures in the same brew → Neptunium's `@creature[name|source]` tag.
 *
 * Not expressible as side data (left to HbmRefine.finishActor after import): items Neptunium creates for list
 * options (merged by HbmRefine.mergeOptions), the Lair Actions item, spell items and their per-day limits.
 *
 * Neptunium 3.20.7 applies only the creature-level `foundryMonster` during an import; `apply()` replays the rest.
 */
(() => {
  const B = () => globalThis.HbmCreatures;
  const SECTION_PROP = { trait: "foundryMonsterTrait", action: "foundryMonsterAction", bonus: "foundryMonsterBonus",
    reaction: "foundryMonsterReaction", legendary: "foundryMonsterLegendary", mythic: "foundryMonsterMythic" };
  const DROP_ACT = new Set(["_id", "sort", "flags"]);
  const DROP_EFF = new Set(["_id", "_stats", "origin", "folder", "sort", "start", "tint", "showIcon", "system", "type", "disabled"]);

  const isEmpty = v => v == null || v === "" || (Array.isArray(v) && !v.length) || (typeof v === "object" && !Array.isArray(v) && !Object.keys(v).length);

  /** Remove values equal to the activity type's defaults, so the side data says only what differs. */
  function pruneDefaults(data, defaults) {
    if (Array.isArray(data)) return data;
    if (data && typeof data === "object") {
      const out = {};
      for (const [k, v] of Object.entries(data)) {
        const d = defaults?.[k];
        if (JSON.stringify(v) === JSON.stringify(d)) continue;
        const p = v && typeof v === "object" && !Array.isArray(v) ? pruneDefaults(v, d) : v;
        if (!isEmpty(p)) out[k] = p;
      }
      return out;
    }
    return data;
  }

  /** Drop null, empty arrays and empty objects recursively. Empty strings stay: `dc.calculation: ""` means "use the
   *  flat formula", and leaving it out would let the default ability-based DC take over. */
  const isVoid = v => v == null || (Array.isArray(v) && !v.length) || (typeof v === "object" && !Array.isArray(v) && !Object.keys(v).length);
  function pruneEmpty(v) {
    if (Array.isArray(v)) return v.map(pruneEmpty);
    if (v && typeof v === "object") {
      const o = {};
      for (const [k, x] of Object.entries(v)) { const p = pruneEmpty(x); if (!isVoid(p)) o[k] = p; }
      return o;
    }
    return v;
  }

  const defaultsCache = new Map();
  function activityDefaults(type) {
    if (!defaultsCache.has(type)) {
      let d = {};
      try { d = new CONFIG.DND5E.activityTypes[type].documentClass({ type }, { parent: null }).toObject(); } catch { /* keep {} */ }
      defaultsCache.set(type, d);
    }
    return defaultsCache.get(type);
  }

  function activityToSide(act) {
    const raw = act.toObject();
    // Everything that carries the printed rules is kept as is (activation, save, attack, damage, range, target,
    // duration, consumption): Neptunium fills omitted fields with its own defaults, which differ from dnd5e's
    // (a creature save, say). Only bookkeeping that equals dnd5e's default is dropped.
    const KEEP = new Set(["activation", "save", "attack", "damage", "healing", "range", "target", "duration", "consumption", "uses", "check", "spell", "roll"]);
    const defaults = activityDefaults(raw.type);
    const out = {};
    for (const [k, v] of Object.entries(raw)) {
      if (DROP_ACT.has(k) || isEmpty(v)) continue;
      if (KEEP.has(k)) { const p = pruneEmpty(v); if (!isVoid(p)) out[k] = p; continue; }
      if (JSON.stringify(v) === JSON.stringify(defaults?.[k])) continue;
      const p = pruneDefaults(v, defaults?.[k]);
      if (!isEmpty(p)) out[k] = p;
    }
    // side data spells the activity description as strings (`description` → value, `descriptionChat` → chat flavor)
    delete out.description;
    if (raw.description?.chatFlavor) out.descriptionChat = raw.description.chatFlavor;
    out.type = raw.type;
    out.foundryId = raw._id;
    if (raw.name) out.name = raw.name;
    if (raw.effects?.length) out.effects = raw.effects.map(r => ({ foundryId: r._id, ...(r.onSave ? { onSave: true } : {}) }));
    else delete out.effects;
    return out;
  }

  function effectToSide(eff) {
    const raw = eff.toObject();
    const out = Object.fromEntries(Object.entries(raw).filter(([k, v]) => !DROP_EFF.has(k) && !isEmpty(v)));
    out.foundryId = raw._id;
    if (raw.statuses?.length) out.statuses = raw.statuses;
    if (raw.changes?.length) out.changes = raw.changes.map(c => ({ key: c.key, mode: c.mode, value: c.value, ...(c.priority != null ? { priority: c.priority } : {}) }));
    else delete out.changes;
    if (raw.disabled) out.disabled = true;
    if (raw.transfer) out.transfer = true; else delete out.transfer;   // schema: transfer is `true` or absent
    if (raw.duration && (raw.duration.value || raw.duration.units)) out.duration = Object.fromEntries(Object.entries(raw.duration).filter(([k, v]) => ["value", "units", "expiry"].includes(k) && v != null && v !== ""));
    else delete out.duration;
    for (const k of ["flags"]) if (out[k]) { const f = { ...out[k] }; delete f[globalThis.HbmNeptunium.id]; delete f["dmm-creature-proto"]; if (isEmpty(f)) delete out[k]; else out[k] = f; }
    return out;
  }

  /** Rewrite links that only work in one world. */
  function portableDescription(html, actor, sameBrew, actorNames = new Map()) {
    return String(html ?? "")
      .replace(/@UUID\[\.(\w{16})\]\{([^}]*)\}/g, (m, id, label) => {
        const it = actor.items.get(id);
        const src = it?._stats?.compendiumSource;
        return src ? `@UUID[${src}]{${label}}` : label;
      })
      .replace(/@UUID\[Compendium\.world\.[^.\]]+\.Actor\.(\w{16})\]\{([^}]*)\}/g, (m, id, label) => {
        // by the linked actor's name, not the label: the label can be a plural ("zagarognas")
        const target = (actorNames.get(id) ?? label).toLowerCase();
        const e = sameBrew.find(x => x.name.toLowerCase() === target);
        return e ? `@creature[${e.name}|${e.source}]{${label}}` : label;
      });
  }

  async function compile({ brew, pack, artBase = null, onProgress } = {}) {
    pack = typeof pack === "string" ? game.packs.get(pack) ?? game.packs.find(p => p.metadata.label === pack) : pack;
    const idx = await pack.getIndex();
    const actorNames = new Map(idx.contents.map(e => [e._id, e.name]));
    const out = { foundryMonster: [] };
    const sameBrew = (brew.monster ?? []).map(m => ({ name: m.name, source: m.source }));
    const report = [];
    for (const mon of brew.monster ?? []) {
      const e = idx.find(x => x.name === mon.name);
      if (!e) { report.push({ name: mon.name, missing: true }); continue; }
      const actor = await pack.getDocument(e._id);
      onProgress?.(mon.name);
      // actor level: art and token
      const fm = { name: mon.name, source: mon.source };
      const portable = p => (artBase && p?.startsWith("modules/") ? `${artBase.replace(/\/$/, "")}/${p.split("/").slice(-2).join("/")}` : p);
      if (actor.img && !/blank|mystery/.test(actor.img)) fm.img = portable(actor.img);
      const tok = {};
      const tsrc = actor.prototypeToken?.texture?.src;
      if (tsrc && !/blank|mystery/.test(tsrc)) tok["texture.src"] = portable(tsrc);
      if (actor.prototypeToken?.sight?.enabled === false) tok["sight.enabled"] = false;
      if (Object.keys(tok).length) fm.prototypeToken = tok;
      // entries
      let n = 0;
      const paired = B().pairItems(actor.items.contents, B().expectations(mon));
      // icons of items no side-data entry addresses (Spellcasting, Legendary Actions, Lair Actions) ride in the
      // creature's flags; HbmRefine.finishActor puts them on after import
      const pairedIds = new Set(paired.map(([, it]) => it?.id).filter(Boolean));
      const itemImg = Object.fromEntries(actor.items.filter(i => i.type !== "spell" && !pairedIds.has(i.id) && i.img?.startsWith("icons/")).map(i => [i.name, i.img]));
      if (Object.keys(itemImg).length) fm.flags = { "dmm-creature-proto": { itemImg } };
      if (Object.keys(fm).length > 2) out.foundryMonster.push(fm);
      for (const [exp, item] of paired) {
        if (!item) continue;
        const prop = SECTION_PROP[exp.section];
        if (!prop) continue;
        const entry = { name: exp.entry.name, source: mon.source, monsterName: mon.name, monsterSource: mon.source };
        if (item.system.identifier) entry.identifier = item.system.identifier;
        if (item.img?.startsWith("icons/")) entry.img = item.img;
        const desc = portableDescription(item.system.description?.value, actor, sameBrew, actorNames);
        if (desc) entry.system = { "description.value": desc };
        const acts = item.system.activities.contents;
        entry.ignoreSrdActivities = true;
        if (acts.length) entry.activities = acts.map(activityToSide);
        entry.ignoreSrdEffects = true;
        if (item.effects.size) entry.effects = item.effects.contents.map(effectToSide);
        (out[prop] ??= []).push(entry);
        n++;
      }
      report.push({ name: mon.name, entries: n });
    }
    if (!out.foundryMonster.length) delete out.foundryMonster;
    return { side: out, report };
  }

  /** A standalone side-data file: its own source, and a dependency on the brew it describes. */
  function toSideFile(side, { brewMeta, json, full, abbreviation, dependsOn } = {}) {
    const base = brewMeta?.sources?.[0] ?? {};
    // defaults from the book's own source, so the call needs only brewMeta: "MyBook" -> "MyBookFoundry"
    json ??= base.json ? `${base.json}Foundry` : undefined;
    full ??= base.full ? `${base.full} (Foundry data)` : undefined;
    abbreviation ??= base.abbreviation ? `${base.abbreviation}F` : undefined;
    if (!json) throw new Error("toSideFile: pass json (or brewMeta with a source)");
    const now = Math.floor(Date.now() / 1000);
    return {
      _meta: {
        sources: [{ json, abbreviation, full, authors: base.authors ?? [], convertedBy: base.convertedBy ?? [], version: base.version ?? "1", ...(base.url ? { url: base.url } : {}) }],
        // No `dependencies` by default: if Neptunium can't find a declared dependency, its whole brew processing
        // fails (every loaded brew comes back empty). The entries name the creature's source; that's enough to match.
        ...(dependsOn ? { dependencies: { monster: [dependsOn] } } : {}),
        dateAdded: now, dateLastModified: now,
        edition: brewMeta?.edition ?? "classic",
      },
      ...side,
    };
  }

  /** The same arrays merged into an existing brew (replacing entries for the same creature and entry). */
  function mergeInto(brew, side) {
    const out = foundry.utils.deepClone(brew);
    const key = x => [x.monsterName ?? "", x.monsterSource ?? "", x.name, x.source].join("|").toLowerCase();
    for (const [prop, arr] of Object.entries(side)) {
      const keep = (out[prop] ?? []).filter(x => !arr.some(y => key(y) === key(x)));
      out[prop] = [...keep, ...arr];
    }
    return out;
  }

  // ---------------------------------------------------------------------------------------------------------
  // Apply: replay side data onto imported actors. Neptunium 3.20.7 applies `foundryMonster` (token, system,
  // effects, flags) during a creature import, but not the per-entry `foundryMonsterTrait/Action/...` arrays
  // (verified with its side-data debug log: only the creature-level lookup runs). Until it does, this replays them.

  const norm = s => B().keyName(s);
  function sideIndex(side) {
    const idx = new Map();
    for (const [prop, arr] of Object.entries(side)) {
      if (!prop.startsWith("foundryMonster") || prop === "foundryMonster") continue;
      for (const e of arr) idx.set([prop, (e.monsterName ?? "").toLowerCase(), (e.monsterSource ?? "").toLowerCase(), norm(e.name)].join("|"), e);
    }
    return idx;
  }

  function activityFromSide(a) {
    const out = foundry.utils.deepClone(a);
    out._id = a.foundryId; delete out.foundryId;
    if (out.descriptionChat) { out.description = { chatFlavor: out.descriptionChat }; delete out.descriptionChat; }
    if (out.effects) out.effects = out.effects.map(r => ({ _id: r.foundryId, ...(r.onSave ? { onSave: true } : {}) }));
    return foundry.utils.expandObject(out);
  }

  function effectFromSide(e) {
    const out = foundry.utils.deepClone(e);
    out._id = e.foundryId; delete out.foundryId;
    out.transfer = !!e.transfer;
    return out;
  }

  /** Replay one creature's side data onto its imported actor. Returns the number of items changed. */
  async function applyToActor(actor, mon, side, idx = sideIndex(side)) {
    let n = 0;
    const fm = (side.foundryMonster ?? []).find(x => x.name.toLowerCase() === mon.name.toLowerCase() && x.source.toLowerCase() === mon.source.toLowerCase());
    if (fm) {
      const u = {};
      if (fm.img) u.img = fm.img;
      for (const [k, v] of Object.entries(fm.prototypeToken ?? {})) u[`prototypeToken.${k}`] = v;
      for (const [k, v] of Object.entries(fm.system ?? {})) u[`system.${k}`] = v;
      if (fm.flags) u.flags = fm.flags;
      if (Object.keys(u).length) await actor.update(u);
    }
    for (const [exp, item] of B().pairItems(actor.items.contents, B().expectations(mon))) {
      if (!item) continue;
      const prop = SECTION_PROP[exp.section];
      const e = idx.get([prop, mon.name.toLowerCase(), mon.source.toLowerCase(), norm(exp.entry.name)].join("|"));
      if (!e) continue;
      if (e.ignoreSrdEffects && item.effects.size) await item.deleteEmbeddedDocuments("ActiveEffect", item.effects.map(x => x.id));
      if (e.effects?.length) await item.createEmbeddedDocuments("ActiveEffect", e.effects.map(effectFromSide), { keepId: true });
      const u = {};
      if (e.img) u.img = e.img;
      if (e.identifier) u["system.identifier"] = e.identifier;
      for (const [k, v] of Object.entries(e.system ?? {})) u[`system.${k}`] = v;
      // replace, don't merge: an update onto an existing activity id keeps the importer's fields the side data
      // leaves out (a default name, an empty target), so the importer's activities go first
      if (e.ignoreSrdActivities && item.system.activities.size)
        await item.update(Object.fromEntries([...item.system.activities.keys()].map(id => [`system.activities.-=${id}`, null])));
      for (const a of e.activities ?? []) u[`system.activities.${a.foundryId}`] = activityFromSide(a);
      if (Object.keys(u).length) { await item.update(u); n++; }
    }
    return n;
  }

  /**
   * Replay side data onto every creature of `brew` in `pack`, then do what side data can't (HbmRefine.finishActor).
   * `mergeOptions` first: Neptunium creates items for list options and table rows, which the side data folds back
   * into the parent entry.
   */
  async function apply({ brew, side, pack, finish = true, names, onProgress, spellPacks, itemPacks } = {}) {
    pack = typeof pack === "string" ? game.packs.get(pack) ?? game.packs.find(p => p.metadata.label === pack) : pack;
    const pi = await pack.getIndex();
    const creatureIndex = pi.contents.map(e => ({ name: e.name, uuid: e.uuid ?? `Compendium.${pack.collection}.Actor.${e._id}` }));
    const idx = sideIndex(side);
    const report = { creatures: 0, items: 0, merged: 0, errors: [] };
    for (const mon of brew.monster ?? []) {
      if (names && !names.includes(mon.name)) continue;
      const e = pi.find(x => x.name === mon.name); if (!e) continue;
      try {
        const actor = await pack.getDocument(e._id);
        onProgress?.(mon.name);
        report.merged += await globalThis.HbmRefine.mergeOptions(actor, mon) + await globalThis.HbmRefine.mergeTableRows(actor, mon);
        report.items += await applyToActor(actor, mon, side, idx);
        if (finish) {
          const lair = mon.legendaryGroup && (brew.legendaryGroup ?? []).find(g => g.name === mon.legendaryGroup.name);
          await globalThis.HbmRefine.finishActor(actor, mon, { brew, creatureIndex, lair, spellPacks, itemPacks });
        }
        report.creatures++;
      } catch (err) { report.errors.push(`${mon.name}: ${err?.message ?? err}`); }
    }
    return report;
  }

  /**
   * Optional: replay side data automatically after any Neptunium creature import in this session
   * (Neptunium fires its `importComplete` hook). Returns a function that turns it off.
   */
  function enableAutoApply({ brew, side, spellPacks, itemPacks }) {
    const idx = sideIndex(side);
    const byName = new Map((brew.monster ?? []).map(m => [`${m.name}|${m.source}`.toLowerCase(), m]));
    const fn = async summary => {
      for (const doc of summary?.imported?.map?.(x => x.document ?? x) ?? []) {
        if (doc?.documentName !== "Actor") continue;
        const src = globalThis.HbmNeptunium.flags(doc)?.source ?? doc.system?.source?.book;
        const mon = byName.get(`${doc.name}|${src}`.toLowerCase()) ?? (brew.monster ?? []).find(m => m.name === doc.name);
        if (!mon) continue;
        await globalThis.HbmRefine.mergeOptions(doc, mon);
        await globalThis.HbmRefine.mergeTableRows(doc, mon);
        await applyToActor(doc, mon, side, idx);
        const lair = mon.legendaryGroup && (brew.legendaryGroup ?? []).find(g => g.name === mon.legendaryGroup.name);
        await globalThis.HbmRefine.finishActor(doc, mon, { brew, creatureIndex: [], lair, spellPacks, itemPacks });
      }
    };
    const hook = globalThis.HbmNeptunium.importHook;
    const id = Hooks.on(hook, fn);
    return () => Hooks.off(hook, id);
  }

  /**
   * Write a side-data file into Foundry's Data folder (the GM client can't write anywhere else).
   * Default: Data/modules/dmm-creature-proto/out/<brew file name> (Foundry).json. Copy it next to the brew, then
   * optionally merge it in with tools/foundry/sidedata.py.
   */
  async function writeFile(obj, { folder = "modules/dmm-creature-proto/out", filename }) {
    const FP = foundry.applications.apps.FilePicker.implementation;
    try { await FP.createDirectory("data", folder); } catch { /* exists */ }
    await FP.upload("data", folder, new File([JSON.stringify(obj, null, "\t")], filename, { type: "application/json" }), {}, { notify: false });
    return `${folder}/${filename}`;
  }

  globalThis.HbmSideData = { compile, toSideFile, mergeInto, writeFile, apply, applyToActor, enableAutoApply, activityToSide, effectToSide, portableDescription };
})();
