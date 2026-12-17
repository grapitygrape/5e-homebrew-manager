// One call builds every Foundry compendium for a converted book, from the files the retired Python toolkit's convert_book.py wrote.
//
//   eval(await fetch("/modules/hbm-creature-proto/pipeline.js").then(r => r.text()));
//   await HbmPipeline.run("/modules/hbm-creature-proto/<slug>-pipeline.json");             // first build
//   await HbmPipeline.run("/modules/hbm-creature-proto/<slug>-pipeline.json", { replace: true });   // rebuild
//
// Run it in the browser console of a GM. It loads the other tools from the same folder, loads the brew into Neptunium,
// builds the compendia "<label>" (creatures), "<label> spells", "… items", "… backgrounds", "… tables", "… journal",
// audits the creatures, saves comparable summaries to out/, removes the brew from Neptunium again, and prints a summary.
// Steps with nothing to do (a bestiary has no journal) are skipped. HbmPipeline.start(...) runs it in the background;
// HbmPipeline.state shows where it is.
globalThis.HbmPipeline = (() => {
  const TOOLS = ["neptunium.js", "creature-import-audit.js", "creature-refine.js", "creature-sidedata.js", "entity-import.js", "actor-summary.js", "journal-import.js"];
  const state = { running: false, step: null, current: null, steps: [], result: null, error: null };

  const dirOf = url => url.replace(/[^/]*$/, "");
  const getJson = async url => {
    const r = await fetch(`${url}?v=${Date.now()}`);
    if (!r.ok) throw new Error(`${url}: ${r.status} ${r.statusText}`);
    return r.json();
  };

  async function loadTools(base) {
    for (const f of TOOLS) eval(await fetch(`${base}${f}?v=${Date.now()}`).then(r => { if (!r.ok) throw new Error(`${base}${f} not found`); return r.text(); }));
  }

  function ourPacks(label) {
    return game.packs.filter(p => p.metadata.label === label || p.metadata.label.startsWith(label + " ") && /^(spells|items|backgrounds|tables|journal)$/.test(p.metadata.label.slice(label.length + 1)));
  }

  async function removeBrewFromNeptunium(source) {
    const U = globalThis.BrewUtil2;
    if (!U?.pGetBrew) return 0;
    const ours = (await U.pGetBrew()).filter(b => (b.body?._meta?.sources ?? []).some(s => s.json === source));
    if (ours.length) await U.pDeleteBrews(ours);
    return ours.length;
  }

  async function run(config, { replace = false, removeBrew = true, summaries = true, onProgress } = {}) {
    if (state.running) throw new Error("HbmPipeline is already running (HbmPipeline.state)");
    Object.assign(state, { running: true, step: "start", current: null, steps: [], result: null, error: null });
    const t0 = Date.now();
    try {
      const cfgUrl = typeof config === "string" ? config : null;
      const cfg = cfgUrl ? await getJson(cfgUrl) : config;
      const base = cfg.base ?? (cfgUrl ? dirOf(cfgUrl) : "/modules/hbm-creature-proto/");
      const L = s => s ? `${cfg.label} ${s}` : cfg.label;
      const progress = n => { state.current = n; onProgress?.(state.step, n); };
      const step = async (name, fn) => {
        state.step = name;
        const s0 = Date.now();
        const r = await fn();
        state.steps.push({ step: name, seconds: Math.round((Date.now() - s0) / 1000), result: r });
        return r;
      };

      const existing = ourPacks(cfg.label);
      if (existing.length && !replace)
        throw new Error(`These compendia exist already: ${existing.map(p => p.metadata.label).join(", ")}. Run again with { replace: true } to rebuild them.`);
      await step("prepare", async () => {
        for (const p of existing) await p.deleteCompendium();
        await loadTools(base);
        return { deleted: existing.length };
      });

      const fullBrew = await getJson(base + cfg.files.brew);
      const brew = await getJson(base + cfg.files.foundry);
      const entities = await getJson(base + cfg.files.entities);
      const has = k => (entities[k] ?? []).length > 0;
      const absBrew = new URL(base + cfg.files.brew, location.origin).href;

      await step("load brew in Neptunium", async () => { await BrewUtil2.pAddBrewFromUrl(`${absBrew}?v=${Date.now()}`); return true; });

      const ent = (has("spell") || has("item")) ? await step("spells and items", () => HbmEntities.importAll({
        entities: { spell: entities.spell, item: entities.item }, spellPack: has("spell") ? L("spells") : null, itemPack: has("item") ? L("items") : null, onProgress: progress })) : {};
      const spellPacks = [ent.spells?.pack, ...(cfg.spellPacks ?? ["dnd5e.spells"])].filter(Boolean);
      const itemPacks = [ent.items?.pack, ...(cfg.itemPacks ?? ["dnd5e.items"])].filter(Boolean);
      if (ent.items) await step("refine items", () => HbmRefine.refineItemPack({ brew: { item: entities.item, spell: entities.spell }, pack: ent.items.pack, spellPacks, onProgress: progress }));
      if (ent.spells) await step("refine spells", () => HbmRefine.refineItemPack({ brew: { spell: entities.spell }, pack: ent.spells.pack, spellPacks, onProgress: progress }));

      let cp = null, audit = null;
      if ((brew.monster ?? []).length) {
        await step("creatures", () => HbmCreatures.run({ brew, packLabel: L(), fix: true, onProgress: progress }));
        cp = game.packs.find(p => p.metadata.label === L()).collection;
        const artMap = cfg.artMap ? await getJson(base + cfg.artMap) : {};
        await step("enrich creatures", () => HbmCreatures.enrich({ brew, pack: L(), artMap, spellPacks }));
        await step("refine creatures", () => HbmRefine.refinePack({ brew, pack: L(), spellPacks, itemPacks, onProgress: progress }));
        audit = await step("audit", () => HbmCreatures.audit({ brew, pack: L() }));
      }
      const creaturePacks = [cp, ...(cfg.creaturePacks ?? ["dnd5e.monsters"])].filter(Boolean);

      let more = {};
      if (has("background") || has("rolltable"))
        more = await step("backgrounds and roll tables", () => HbmEntities.importAll({
          entities: { background: entities.background, rolltable: entities.rolltable }, spellPack: ent.spells ? L("spells") : null,
          backgroundPack: has("background") ? L("backgrounds") : null, tablePack: has("rolltable") ? L("tables") : null, creaturePacks, onProgress: progress }));

      let journal = null;
      if ((fullBrew.adventureData ?? fullBrew.bookData ?? []).length)
        journal = await step("journal", () => HbmJournal.importBook({ brew: fullBrew, packLabel: L("journal"), creaturePacks, spellPacks, itemPacks,
          tablePacks: [more.tables?.pack].filter(Boolean), backgroundPacks: [more.backgrounds?.pack].filter(Boolean), onProgress: progress }));

      if (summaries) await step("summaries", async () => {
        const s = cfg.slug, saved = [];
        if (cp) { await HbmSummary.save(`${s}-summary.json`, await HbmSummary.ofPack(cp)); saved.push("summary"); }
        if (ent.items) { await HbmSummary.save(`${s}-items.json`, await HbmSummary.ofItemPack(ent.items.pack)); saved.push("items"); }
        if (ent.spells) { await HbmSummary.save(`${s}-spells.json`, await HbmSummary.ofItemPack(ent.spells.pack)); saved.push("spells"); }
        if (more.tables) { await HbmSummary.save(`${s}-tables.json`, await HbmSummary.ofTablePack(more.tables.pack)); saved.push("tables"); }
        if (journal) { await HbmSummary.save(`${s}-journal.json`, await HbmJournal.summary(journal.pack)); saved.push("journal"); }
        return saved;
      });
      if (removeBrew) await step("remove brew from Neptunium", () => removeBrewFromNeptunium(cfg.source ?? fullBrew._meta?.sources?.[0]?.json));

      const issues = audit ? ((audit.report ?? audit).filter?.(r => r.issues?.length || r.missing).map(r => ({ name: r.name, issues: r.missing ? ["not imported"] : r.issues })) ?? []) : [];
      const result = {
        book: cfg.title, seconds: Math.round((Date.now() - t0) / 1000),
        compendia: ourPacks(cfg.label).map(p => `${p.metadata.label} (${p.index.size})`),
        auditIssues: issues, steps: state.steps.map(s => `${s.step}: ${s.seconds}s`),
      };
      state.result = result;
      console.log(`HbmPipeline: ${cfg.title} built in ${result.seconds}s`);
      console.table(result.compendia.map(c => ({ compendium: c })));
      if (issues.length) console.warn(`${issues.length} creature(s) with audit issues`, issues);
      return result;
    } catch (e) {
      state.error = String(e?.stack ?? e);
      throw e;
    } finally {
      state.running = false;
      state.step = state.error ? "error" : "done";
    }
  }

  /** The same, in the background: poll HbmPipeline.state. */
  function start(config, opts) {
    run(config, opts).catch(e => console.error("HbmPipeline:", e));
    return state;
  }

  return { run, start, state, loadTools };
})();
