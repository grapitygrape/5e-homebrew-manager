// Import a converted book's text (site adventureData / bookData) as Foundry journals: one JournalEntry per
// chapter, one page per top-level section, every inline tag rendered as a live link or roll.
//   await HbmJournal.importBook({ brew, packLabel: "My Book (journal)", creaturePacks, spellPacks, itemPacks, tablePacks })
// Needs creature-refine.js loaded (its tagify renders the inline tags). Creatures, spells, items and roll tables link
// to the given compendia, the book's own first; a creature statblock placed in the text becomes a link to the actor,
// a dN table that was imported as a roll table gets a "roll" link to it above the table.
globalThis.HbmJournal = (() => {
  const esc = s => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;");

  async function nameIndex(packIds, type) {
    const out = new Map();
    for (const id of [...packIds].reverse()) {   // the first pack wins
      const pk = game.packs.get(id) ?? game.packs.find(p => p.metadata.label === id);
      if (!pk) continue;
      for (const e of await pk.getIndex()) out.set(e.name.toLowerCase(), e.uuid ?? `Compendium.${pk.collection}.${type}.${e._id}`);
    }
    return out;
  }

  function makeRenderer(ctx) {
    const R = globalThis.HbmRefine;
    const t = s => R.tagify(String(s), ctx);
    const cellText = c => typeof c === "string" ? t(c)
      : c?.roll ? (c.roll.exact ?? `${c.roll.min}–${c.roll.max}`)
      : c?.entries ? c.entries.map(cellText).join(" ") : c?.entry ? cellText(c.entry) : "";
    function table(e, sectionName) {
      const cap = e.caption ?? null;
      const head = (e.colLabels ?? []).map(c => `<th>${cellText(c)}</th>`).join("");
      const rows = (e.rows ?? []).map(r => `<tr>${(Array.isArray(r) ? r : r.row ?? []).map(c => `<td>${cellText(c)}</td>`).join("")}</tr>`).join("");
      // a roll table imported from this table: link it above, so the GM can roll it from the page
      const label0 = String((e.colLabels ?? [])[0] ?? "");
      let roll = "";
      if (/d\d+/.test(label0)) {
        const keys = [cap, e.colLabels?.[1], sectionName].filter(Boolean).map(k => String(k).replace(/\s*\((?:1)?d\d+\)\s*$/, "").toLowerCase());
        const u = keys.map(k => ctx.tableIndex.get(k) ?? [...ctx.tableIndex].find(([n]) => n.endsWith(": " + k) || n === k)?.[1]).find(Boolean);
        if (u) roll = `<p>@UUID[${u}]{Roll on this table}</p>`;
      }
      return `${roll}<table>${cap ? `<caption>${t(cap)}</caption>` : ""}${head ? `<thead><tr>${head}</tr></thead>` : ""}<tbody>${rows}</tbody></table>`;
    }
    function render(list, depth, sectionName) {
      const out = [];
      for (const e of list ?? []) {
        if (typeof e === "string") { out.push(`<p>${t(e)}</p>`); continue; }
        if (!e || typeof e !== "object") continue;
        switch (e.type) {
          case "list":
            out.push(`<ul>${(e.items ?? []).map(it => typeof it === "string" ? `<li><p>${t(it)}</p></li>`
              : `<li><p>${it.name ? `<strong>${t(it.name)}</strong> ` : ""}${it.entry !== undefined ? t(it.entry) : render(it.entries, depth + 1, sectionName).replace(/^<p>|<\/p>$/g, "")}</p></li>`).join("")}</ul>`);
            break;
          case "table": out.push(table(e, sectionName)); break;
          case "inset": case "insetReadaloud": {
            const cls = e.type === "insetReadaloud" ? "read-aloud" : "sidebar";
            out.push(`<aside class="${cls}">${e.name ? `<h4>${t(e.name)}</h4>` : ""}${render(e.entries, depth + 1, sectionName)}</aside>`);
            break;
          }
          case "quote":
            out.push(`<blockquote>${render(e.entries, depth + 1, sectionName)}${e.by ? `<p>— ${t(e.by)}</p>` : ""}</blockquote>`);
            break;
          case "statblock": {
            const idx = { creature: ctx.creatureMap, spell: ctx.spellIndex, item: ctx.itemIndex, background: ctx.backgroundIndex }[e.tag];
            const u = idx?.get(String(e.name).toLowerCase());
            // dnd5e 6 embeds an actor as its biography, which the page already prints; a link opens the sheet instead
            out.push(u ? `<p><strong>${e.tag === "creature" ? "Stat block" : e.tag[0].toUpperCase() + e.tag.slice(1)}:</strong> @UUID[${u}]{${esc(e.name)}}</p>` : `<p><strong>${esc(e.name)}</strong></p>`);
            // a background, item or spell printed in the chapter: its text in the page too, as the book has it
            const ent = e.tag !== "creature" && ctx.entities?.[e.tag]?.get(String(e.name).toLowerCase());
            if (ent) out.push(`<section class="${e.tag}"><h${Math.min(6, depth + 3)}>${esc(ent.name)}</h${Math.min(6, depth + 3)}>${render(ent.entries ?? [], depth + 2, ent.name)}</section>`);
            break;
          }
          case "image": break;   // the book's art is not part of the conversion
          default: {
            const h = Math.min(6, depth + 2);
            const name = e.name ? `<h${h}>${t(e.name)}</h${h}>` : "";
            out.push(name + render(e.entries ?? (e.entry ? [e.entry] : []), depth + 1, e.name ?? sectionName));
          }
        }
      }
      return out.join("");
    }
    return render;
  }

  /** Link the first plain mention of each creature on a page: text outside tags, links and headings only. */
  function linkMentions(html, creatures) {
    if (!creatures?.length) return html;
    const linked = new Set([...html.matchAll(/@UUID\[([^\]]+)\]/g)].map(m => m[1]));
    const parts = html.split(/(<h\d[^>]*>.*?<\/h\d>|<[^>]+>|@UUID\[[^\]]+\]\{[^}]*\}|@\w+\[[^\]]+\](?:\{[^}]*\})?|\[\[[^\]]*\]\](?:\{[^}]*\})?)/s);
    for (const [name, uuid] of creatures) {
      if (linked.has(uuid)) continue;
      const rx = new RegExp(`\\b(${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?:s|es)?)\\b`, "i");
      for (let i = 0; i < parts.length; i += 2) {
        const m = parts[i].match(rx);
        if (!m) continue;
        parts[i] = parts[i].slice(0, m.index) + `@UUID[${uuid}]{${m[1]}}` + parts[i].slice(m.index + m[1].length);
        // re-split this piece so a later name can't match inside the new link
        const sub = parts[i].split(/(@UUID\[[^\]]+\]\{[^}]*\})/);
        parts.splice(i, 1, ...sub);
        linked.add(uuid);
        break;
      }
    }
    return parts.join("");
  }

  async function importBook({ brew, packLabel, creaturePacks = ["dnd5e.monsters"], spellPacks = ["dnd5e.spells"], itemPacks = ["dnd5e.items"],
                              tablePacks = [], backgroundPacks = [], onProgress } = {}) {
    if (!globalThis.HbmRefine) throw new Error("Load creature-refine.js first");
    const pack = game.packs.find(p => p.metadata.label === packLabel)
      ?? await foundry.documents.collections.CompendiumCollection.createCompendium({ label: packLabel, type: "JournalEntry" });
    const creatureMap = await nameIndex(creaturePacks, "Actor");
    const ctx = {
      actor: null, item: null, acts: [], attackIdx: 0, nameLower: "",
      creatureIndex: [...creatureMap].map(([name, uuid]) => ({ name, uuid })), creatureMap,
      spellIndex: await nameIndex(spellPacks, "Item"), itemIndex: await nameIndex(itemPacks, "Item"),
      tableIndex: await nameIndex(tablePacks, "RollTable"), backgroundIndex: await nameIndex(backgroundPacks, "Item"),
    };
    const byName = list => new Map((list ?? []).filter(x => !x._copy).map(x => [x.name.toLowerCase(), x]));
    ctx.entities = { background: byName(brew.background), item: byName(brew.item), spell: byName(brew.spell) };
    // a variant background (_copy) prints its parent's text and its own variant text
    for (const b of (brew.background ?? []).filter(x => x._copy)) {
      const parent = ctx.entities.background.get(b._copy.name.toLowerCase());
      const fl = (brew.backgroundFluff ?? []).find(f => f.name === b.name);
      if (parent) ctx.entities.background.set(b.name.toLowerCase(), { name: b.name, entries: fl?.entries ?? [] });
    }
    const render = makeRenderer(ctx);
    // the book's own creatures, for linking their first plain mention on each page ("a mire hulk lumbers ...")
    ctx.localCreatures = [...(await nameIndex(creaturePacks.slice(0, 1), "Actor"))].filter(([n]) => n.length > 4 && !/\(/.test(n))
      .sort((a, b) => b[0].length - a[0].length);
    const have = new Set((await pack.getIndex()).map(e => e.name));
    const docs = [];
    let sort = 0;
    for (const d of [...(brew.adventureData ?? []), ...(brew.bookData ?? [])]) {
      for (const ch of d.data ?? []) {
        sort += 100;
        if (have.has(ch.name)) continue;
        onProgress?.(ch.name);
        // pages: the chapter's opening text, then one page per top-level section
        const pages = [];
        const lead = [];
        for (const e of ch.entries ?? []) {
          if (e && typeof e === "object" && e.type !== "list" && e.type !== "table" && e.name && Array.isArray(e.entries)) {
            pages.push({ name: e.name.replace(/<[^>]+>/g, ""), body: render(e.entries, 0, e.name) });
          } else lead.push(e);
        }
        if (lead.length) pages.unshift({ name: ch.name, body: render(lead, 0, ch.name) });
        for (const p of pages) p.body = linkMentions(p.body, ctx.localCreatures);
        docs.push({ name: ch.name, sort,
          pages: pages.map((p, i) => ({ name: p.name, type: "text", sort: (i + 1) * 100, title: { show: true, level: 1 },
                                        text: { format: 1, content: p.body } })) });
      }
    }
    const made = docs.length ? await JournalEntry.implementation.createDocuments(docs, { pack: pack.collection }) : [];
    return { pack: pack.collection, entries: made.length, pages: made.reduce((n, j) => n + j.pages.size, 0) };
  }

  /** Comparable numbers for a journal pack (or an Adventure's journals): entries, pages, text, links, rolls. */
  async function summary(pack) {
    pack = typeof pack === "string" ? game.packs.get(pack) ?? game.packs.find(p => p.metadata.label === pack) : pack;
    const js = pack.documentName === "Adventure" ? (await pack.getDocuments()).flatMap(a => [...a.journal]) : await pack.getDocuments();
    return js.map(j => ({ name: j.name, pages: j.pages.contents.map(p => {
      const c = p.text?.content ?? "";
      return { name: p.name, chars: c.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").length, links: (c.match(/@UUID\[|@Embed\[/g) ?? []).length,
               rolls: (c.match(/\[\[\/(?:r|roll|damage|award|check|save)\b/g) ?? []).length, refs: (c.match(/&(?:amp;)?Reference\[/g) ?? []).length,
               tables: (c.match(/<table/g) ?? []).length, images: (c.match(/<img/g) ?? []).length };
    }) }));
  }

  return { importBook, summary };
})();
