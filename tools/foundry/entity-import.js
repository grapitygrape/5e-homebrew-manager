// Import a converted brew's spells, items, backgrounds and roll tables into world compendia, so creatures (and players)
// can link the book's own spells and items, and so they can be compared with another conversion.
//   await HbmEntities.importAll({ brew, spellPack: "My Book (spells)", itemPack: "My Book (items)" })
//   await HbmEntities.importAll({ entities, spellPack, itemPack, backgroundPack, tablePack, creaturePacks })
// `entities` is the output of foundry_entities.py: items with every magic variant expanded per base item
// ("Flametongue (Longsword)"), resolved background variants, and every dN table as a roll table. Spells, items and
// backgrounds go through Neptunium; roll tables are created directly, their results rendered with HbmRefine (load
// creature-refine.js first) so creatures, spells, dice and conditions in a result are links and rolls.
// Loads with fetch + eval like the other tools. With a plain `brew`, magic variants are only imported if
// `variants: true` (Neptunium expands them); with `entities` they are already expanded.
globalThis.HbmEntities = (() => {
  async function packFor(label, type = "Item") {
    return game.packs.find(p => p.metadata.label === label)
      ?? await foundry.documents.collections.CompendiumCollection.createCompendium({ label, type });
  }
  async function importList(list, page, pack, onProgress) {
    const api = globalThis.HbmNeptunium.api();
    const importer = await api.importer.pGetImporter({ page });
    const have = new Set((await pack.getIndex()).map(e => e.name));
    const out = { imported: 0, skipped: 0, errors: [] };
    for (const ent of list) {
      if (have.has(ent.name)) { out.skipped++; continue; }
      onProgress?.(ent.name);
      try { await importer.pImportEntry(foundry.utils.deepClone(ent), new api.importer.ImportOpts({ pack })); out.imported++; }
      catch (e) { out.errors.push(`${ent.name}: ${e?.message ?? e}`); }
    }
    return out;
  }
  async function nameIndex(packIds, type) {
    const out = [];
    for (const id of packIds) {
      const pk = game.packs.get(id) ?? game.packs.find(p => p.metadata.label === id);
      if (!pk) continue;
      for (const e of await pk.getIndex()) out.push({ name: e.name, uuid: e.uuid ?? `Compendium.${pk.collection}.${type}.${e._id}` });
    }
    return out;
  }

  /** Roll tables from foundry_entities.py definitions: {name, formula, description, results: [{range, text, entry}]}. */
  async function importRollTables(tables, pack, { creaturePacks = ["dnd5e.monsters"], spellPacks = ["dnd5e.spells"], img = "icons/sundries/gaming/dice-runed-brown.webp" } = {}) {
    const R = globalThis.HbmRefine;
    const creatureIndex = await nameIndex(creaturePacks, "Actor");
    const spellIndex = new Map();
    for (const e of (await nameIndex([...spellPacks].reverse(), "Item"))) spellIndex.set(e.name.toLowerCase(), e.uuid);
    const ctx = { actor: null, item: null, acts: [], creatureIndex, attackIdx: 0, anchor: null, lastAttack: null, nameLower: "", spellIndex };
    const render = s => R ? R.renderEntries([s], ctx).replace(/^<p>|<\/p>$/g, "") : s.replace(/\{@\w+ ([^}|]+)[^}]*\}/g, "$1");
    const have = new Set((await pack.getIndex()).map(e => e.name));
    const docs = [];
    for (const t of tables) {
      if (have.has(t.name)) continue;
      docs.push({
        name: t.name, formula: t.formula, img, replacement: true, displayRoll: true,
        description: t.description ? `<p>${t.description}</p>` : "",
        results: t.results.map(r => {
          const m = (r.entry || r.text).match(/^\{@[bi] ([^}]+?)[.!]?\}[.!]?\s*/);
          return { type: "text", range: r.range, weight: r.range[1] - r.range[0] + 1, img,
                   name: m ? m[1].replace(/\{@\w+ ([^}|]+)[^}]*\}/g, "$1") : "", description: `<p>${render(r.entry || r.text)}</p>` };
        })
      });
    }
    const made = docs.length ? await RollTable.createDocuments(docs, { pack: pack.collection }) : [];
    return { pack: pack.collection, imported: made.length, skipped: tables.length - docs.length };
  }

  /** Trait advancements for an imported background that has none (Neptunium 3.20 leaves them empty for homebrew
   *  backgrounds): skill, language and tool proficiencies from the site fields, fixed grants and choices. */
  async function backgroundAdvancements(doc, bg, { replace = false } = {}) {
    const have = doc.system.advancement?.size ?? Object.keys(doc.system.advancement ?? {}).length;
    if (have && !replace) return 0;
    // label -> full trait key ("elvish" -> "standard:elvish"), walking the nested choices
    const flat = (choices, out = new Map(), path = []) => {
      for (const [k, v] of Object.entries(choices ?? {})) {
        const leaf = String(k).split(":").pop();
        const full = [...path, leaf].join(":");
        out.set(String(v.label ?? v).toLowerCase(), full);
        if (v.children) flat(v.children, out, [...path, leaf]);
      }
      return out;
    };
    const T = dnd5e.documents.Trait;
    const maps = {};
    for (const t of ["skills", "languages", "tool"]) {
      try { maps[t] = flat(await T.choices(t)); } catch { maps[t] = new Map(); }
    }
    const key = (t, name) => {
      const n = String(name).toLowerCase().replace(/[’]/g, "'");
      const k = maps[t].get(n) ?? maps[t].get(n.replace(/'s supplies$/, "'s supplies").replace(/ tools?$/, "")) ?? [...maps[t]].find(([l]) => l.startsWith(n.split(" ")[0]))?.[1];
      return k ? `${t}:${k}`.replace(/^skills:skills:/, "skills:").replace(/^languages:languages:/, "languages:").replace(/^tool:tool:/, "tool:") : null;
    };
    const advs = [];
    const add = (t, list, title) => {
      // several entries are alternatives ("Elvish or Draconic"): one choice among everything they grant
      if ((list ?? []).length > 1 && list.every(p => Object.values(p).every(v => v === true))) {
        const pool = list.flatMap(p => Object.keys(p).map(k => key(t, k))).filter(Boolean);
        if (pool.length) advs.push({ type: "Trait", level: 0, title, configuration: { mode: "default", allowReplacements: false, grants: [], choices: [{ count: 1, pool }] } });
        return;
      }
      for (const p of list ?? []) {
        const grants = [], choices = [];
        for (const [k, v] of Object.entries(p)) {
          if (k === "choose") { const pool = (v.from ?? []).map(n => key(t, n)).filter(Boolean); if (pool.length) choices.push({ count: v.count ?? 1, pool }); }
          else if (k === "any" || k === "anyStandard") choices.push({ count: v, pool: [t === "languages" ? (k === "anyStandard" ? "languages:standard:*" : "languages:*") : `${t}:*`] });
          else if (/^any/.test(k)) choices.push({ count: v, pool: [{ anyArtisansTool: "tool:art:*", anyMusicalInstrument: "tool:music:*", anyGamingSet: "tool:game:*" }[k] ?? `${t}:*`] });
          else if (v === true) { const g = key(t, k); if (g) grants.push(g); }
        }
        if (grants.length || choices.length) advs.push({ type: "Trait", level: 0, title, configuration: { mode: "default", allowReplacements: t === "skills", grants, choices } });
      }
    };
    // the background's feature ("Feature: Noble Confidence") as a feat granted at level 0, like dnd5e's own backgrounds
    const feats = (bg.entries ?? []).filter(e => typeof e === "object" && /^Feature:\s*/.test(e.name ?? ""));
    if (feats.length && doc.pack) {
      const R = globalThis.HbmRefine;
      const ctx = { actor: null, item: null, acts: [], creatureIndex: [], attackIdx: 0, nameLower: "", spellIndex: new Map() };
      const pk = game.packs.get(doc.pack);
      const have = await pk.getIndex();
      const made = [];
      for (let f of feats) {
        const name = f.name.replace(/^Feature:\s*/, "");
        // a sidebar quote the page put next to the feature ("Competition brings out ..." — Captain Vale) is not the feature
        f = { ...f, entries: (f.entries ?? []).filter(x => !(typeof x === "string" && (/^["“]/.test(x) || /[—–]\s*[A-Z][\w .'’]+$/.test(x)))) };
        const ex = have.find(e => e.name === name && e.type === "feat");
        if (ex) { made.push(ex.uuid ?? `Compendium.${pk.collection}.Item.${ex._id}`); continue; }
        const [it] = await Item.implementation.createDocuments([{ name, type: "feat", img: "icons/sundries/documents/document-sealed-signatures-red.webp",
          system: { type: { value: "background", subtype: "" }, description: { value: R ? R.renderEntries(f.entries ?? [], ctx) : (f.entries ?? []).filter(x => typeof x === "string").map(x => `<p>${x}</p>`).join("") },
                    source: doc.system.source?.toObject?.() ?? doc.system.source } }], { pack: pk.collection });
        made.push(it.uuid);
      }
      advs.push({ type: "ItemGrant", level: 0, title: "Features", configuration: { items: made.map(uuid => ({ uuid, optional: false })), optional: false } });
    }
    add("skills", bg.skillProficiencies, "Skill Proficiencies");
    add("languages", bg.languageProficiencies, "Languages");
    add("tool", bg.toolProficiencies, "Tool Proficiencies");
    if (!advs.length) return 0;
    if (have) await doc.update(Object.fromEntries([...(doc.system.advancement.keys?.() ?? Object.keys(doc.system.advancement))].map(id => [`system.advancement.-=${id}`, null])));
    await doc.update({ "system.advancement": Object.fromEntries(advs.map(a => { const id = foundry.utils.randomID(); return [id, { _id: id, ...a }]; })) });
    return advs.length;
  }

  async function importAll({ brew, entities, spellPack, itemPack, backgroundPack, tablePack, creaturePacks, variants = false, onProgress } = {}) {
    const res = {};
    const src = entities ?? brew;
    if (spellPack && src.spell?.length) res.spells = { pack: (await packFor(spellPack)).collection, ...(await importList(src.spell, "spells.html", await packFor(spellPack), onProgress)) };
    if (itemPack && src.item?.length) {
      const list = [...src.item, ...(!entities && variants ? brew.magicvariant ?? [] : [])];
      res.items = { pack: (await packFor(itemPack)).collection, ...(await importList(list, "items.html", await packFor(itemPack), onProgress)) };
    }
    if (backgroundPack && src.background?.length) {
      const pk = await packFor(backgroundPack);
      res.backgrounds = { pack: pk.collection, ...(await importList(src.background, "backgrounds.html", pk, onProgress)), advancements: 0 };
      for (const d of await pk.getDocuments()) {
        const bg = src.background.find(b => b.name === d.name);
        if (bg) res.backgrounds.advancements += await backgroundAdvancements(d, bg);
      }
    }
    if (tablePack && entities?.rolltable?.length)
      res.tables = await importRollTables(entities.rolltable, await packFor(tablePack, "RollTable"),
        { creaturePacks: creaturePacks ?? ["dnd5e.monsters"], spellPacks: [spellPack && (await packFor(spellPack)).collection, "dnd5e.spells"].filter(Boolean) });
    return res;
  }
  return { importAll, importList, importRollTables, backgroundAdvancements, packFor };
})();
