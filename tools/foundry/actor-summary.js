// Compact, comparable summary of every actor in a pack (or an Adventure's actors), for diffing two conversions.
globalThis.HbmSummary = (() => {
  const strip = h => (h ?? "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
  function dmgParts(a) {
    const parts = a.damage?.parts ?? (a.healing ? [a.healing] : []);
    return parts.map(p => ({ f: p.formula || (p.number ? `${p.number}d${p.denomination}${p.bonus ? "+" + p.bonus : ""}` : (p.custom?.enabled ? p.custom.formula : "")), t: [...(p.types ?? [])].join("/") }));
  }
  function act(a, item) {
    const base = a.type === "attack" && a.damage?.includeBase && item?.system?.damage?.base ? [item.system.damage.base] : [];
    const baseParts = base.map(p => ({ f: (p.number ? `${p.number}d${p.denomination}` : "") + (p.bonus ? `+${p.bonus}` : "") + (p.custom?.enabled ? p.custom.formula : "") || "(base)", t: [...(p.types ?? [])].join("/") }));
    return {
      type: a.type, name: a.name || "",
      act: a.activation?.type, actv: a.activation?.value ?? null,
      atk: a.attack ? { type: a.attack.type?.value, cls: a.attack.type?.classification, bonus: a.attack.bonus, flat: a.attack.flat } : null,
      dmg: [...baseParts, ...dmgParts(a)],
      includeBase: !!a.damage?.includeBase,
      save: a.save ? { ab: [...(a.save.ability ?? [])].join("/"), dc: a.save.dc?.formula || a.save.dc?.value || a.save.dc?.calculation, on: a.damage?.onSave } : null,
      check: a.check ? { ab: a.check.ability, dc: a.check.dc?.formula || a.check.dc?.value } : null,
      tgt: a.target?.template?.type ? `${a.target.template.type}:${a.target.template.size}` : (a.target?.affects?.type ? `${a.target.affects.count || ""}${a.target.affects.type}` : ""),
      rng: a.range?.value ? `${a.range.value}${a.range.long ? "/" + a.range.long : ""}${a.range.units}` : (a.range?.units || ""),
      uses: a.uses?.max ? `${a.uses.max}/${(a.uses.recovery ?? []).map(r => r.period).join(",")}` : "",
      cons: (a.consumption?.targets ?? []).map(t => `${t.type}:${t.value}`).join(","),
      effects: (a.effects ?? []).length,
      spell: a.spell?.uuid ? 1 : 0,
    };
  }
  function item(i) {
    const s = i.system;
    return {
      name: i.name, type: i.type, img: i.img,
      acts: Object.values(s.activities?.contents ?? s.activities ?? {}).map(a => act(a.toObject ? a.toObject() : a, i)),
      dmgBase: s.damage?.base ? [s.damage.base.number, s.damage.base.denomination, s.damage.base.bonus, [...(s.damage.base.types ?? [])].join("/")].join(",") : "",
      effects: i.effects.size ?? i.effects.length ?? 0,
      uses: s.uses?.max ? `${s.uses.max}/${(s.uses.recovery ?? []).map(r => r.period + (r.formula ? ":" + r.formula : "")).join(",")}` : "",
      desc: strip(s.description?.value).length,
      descHasEnricher: /\[\[\/|&Reference|@UUID|\[\[lookup/.test(s.description?.value ?? ""),
      level: s.level, method: s.method ?? s.preparation?.mode, prepared: s.prepared ?? s.preparation?.prepared,
      ident: s.identifier ?? "",
    };
  }
  function actor(a) {
    const s = a.system;
    const sk = Object.fromEntries(Object.entries(s.skills ?? {}).filter(([k, v]) => v.value > 0).map(([k, v]) => [k, v.value]));
    return {
      name: a.name, img: a.img, token: a.prototypeToken?.texture?.src, sight: a.prototypeToken?.sight?.enabled,
      ac: { calc: s.attributes.ac.calc, flat: s.attributes.ac.flat, value: s.attributes.ac.value },
      hp: { max: s.attributes.hp.max, formula: s.attributes.hp.formula },
      abil: Object.fromEntries(Object.entries(s.abilities).map(([k, v]) => [k, v.value])),
      saves: Object.entries(s.abilities).filter(([k, v]) => v.proficient).map(([k]) => k),
      cr: s.details.cr, type: s.details.type?.value, size: s.traits.size, align: s.details.alignment,
      mov: Object.fromEntries(Object.entries(s.attributes.movement).filter(([k, v]) => typeof v === "number" && v > 0)), hover: s.attributes.movement.hover,
      senses: Object.fromEntries(Object.entries(s.attributes.senses?.ranges ?? s.attributes.senses ?? {}).filter(([k, v]) => typeof v === "number" && v > 0)),
      dr: [...(s.traits.dr?.value ?? [])], di: [...(s.traits.di?.value ?? [])], ci: [...(s.traits.ci?.value ?? [])], dv: [...(s.traits.dv?.value ?? [])],
      langs: [...(s.traits.languages?.value ?? [])], langCustom: s.traits.languages?.custom ?? "",
      skills: sk, legact: s.resources?.legact?.max ?? 0, legres: s.resources?.legres?.max ?? 0, lair: !!s.resources?.lair?.value,
      spellLevel: s.attributes?.spell?.level ?? s.details?.spellLevel ?? null, spellAbility: s.attributes?.spellcasting,
      bio: strip(s.details?.biography?.value).length,
      effects: a.effects.size,
      items: a.items.contents.map(item),
    };
  }
  async function ofPack(pack) {
    pack = typeof pack === "string" ? game.packs.get(pack) ?? game.packs.find(p => p.metadata.label === pack) : pack;
    return (await pack.getDocuments()).map(actor);
  }
  async function ofAdventure(packId) {
    const adv = (await game.packs.get(packId).getDocuments())[0];
    // Adventure documents hold BaseActors with no prepared data: build temporary actors to read derived values
    return [...adv.actors].map(a => actor(new Actor.implementation(a.toObject())));
  }
  async function save(name, data) {
    const f = new File([JSON.stringify(data)], name, { type: "application/json" });
    await FilePicker.implementation.upload("data", "modules/dmm-creature-proto/out", f, {}, { notify: false });
  }
  async function ofItemPack(pack) {   // spells and items: the same per-item summary actors use, plus item-level fields
    pack = typeof pack === "string" ? game.packs.get(pack) ?? game.packs.find(p => p.metadata.label === pack) : pack;
    return (await pack.getDocuments()).map(i => ({ ...item(i), rarity: i.system.rarity, attune: i.system.attunement, magical: [...(i.system.properties ?? [])].includes("mgc"),
      school: i.system.school, components: [...(i.system.properties ?? [])].filter(p => ["vocal", "somatic", "material", "concentration", "ritual"].includes(p)).sort(),
      act: i.system.activation?.type, range: i.system.range?.value ? `${i.system.range.value}${i.system.range.units}` : i.system.range?.units,
      duration: i.system.duration?.value ? `${i.system.duration.value}${i.system.duration.units}` : i.system.duration?.units,
      target: i.system.target?.template?.type ? `${i.system.target.template.type}:${i.system.target.template.size}` : (i.system.target?.affects?.type ?? ""),
      material: i.system.materials?.value ? { cost: i.system.materials.cost, consumed: i.system.materials.consumed } : null,
      armor: i.system.armor?.value ?? null, baseItem: i.system.type?.baseItem ?? "", itemType: i.system.type?.value ?? "",
      dmgBase: i.system.damage?.base ? `${i.system.damage.base.number ?? ""}d${i.system.damage.base.denomination ?? ""}` : "",
      magicBonus: i.system.magicalBonus ?? null, chargesMax: i.system.uses?.max ?? "" }));
  }
  /** Roll tables (a pack, or an Adventure's tables): formula, rows, and what each result links or rolls. */
  async function ofTablePack(pack) {
    pack = typeof pack === "string" ? game.packs.get(pack) ?? game.packs.find(p => p.metadata.label === pack) : pack;
    const docs = pack.documentName === "Adventure" ? (await pack.getDocuments()).flatMap(a => [...a.tables]) : await pack.getDocuments();
    return docs.map(t => ({
      name: t.name, formula: t.formula,
      results: t.results.contents.sort((a, b) => a.range[0] - b.range[0]).map(r => {
        const d = r.description ?? r.text ?? "";
        return { range: r.range, name: r.name ?? "", text: strip(d).slice(0, 200), chars: strip(d).length,
                 links: (d.match(/@UUID\[/g) ?? []).length, rolls: (d.match(/\[\[\/(?:r|roll|damage|award)\b/g) ?? []).length,
                 refs: (d.match(/&(?:amp;)?Reference\[/g) ?? []).length };
      })
    }));
  }
  return { ofPack, ofAdventure, ofItemPack, ofTablePack, actor, save };
})();
