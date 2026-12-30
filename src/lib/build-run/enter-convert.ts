/**
 * lib/build-run/enter-convert.ts — into the convert stage: what the converter
 * made is checked and its sections counted as handled; every other sorted
 * section becomes a request.
 */
import {
  apartNote,
  ASKED_PROP,
  askedNote,
  convertCalls,
  isAsked,
  kindOf,
  outlineText,
  recordProblems,
  restSections,
  withBlockParts,
  sectionItems,
  type AskedRecord,
  type BuildConverted,
  type BuildFailure,
  type BuildState,
  type OutlineSection,
  type SectionType,
} from '#lib/engine/build/index.ts';
import { convertBook, COVERAGE_ACCEPT, isHeading, isItalicHeading, itemLineUnder, keptShares, tellTaleLines } from '#lib/engine/convert/index.ts';
import type { IntakeState } from '#lib/engine/intake/index.ts';
import { renderFile } from '#lib/engine/json-renderer/api/index.ts';
import type { Obj } from '#lib/util.ts';
import type { BuildIo } from './io.ts';
import { converterData, statblockNameLines } from './read-book.ts';
import {
  callState,
  convertedLists,
  editionOf,
  normName,
  nowIso,
  pdfPagesOf,
  readGuides,
} from './run-state.ts';

/** The brew lists a section of each type makes, for telling whether the converter made it. */
const TYPE_PROPS: Partial<Record<SectionType, string[]>> = {
  spell: ['spell'],
  background: ['background'],
  creature: ['monster'],
};

/**
 * The converter's book text as the renderer writes it, to tell which book
 * sections it already holds: with the book's head and contents (it renders
 * nothing without them) and the records it embeds (a stat block's "Actions"
 * section is held by its embed). Without pages: "Heading p12" splits a short
 * section's words from its heading's.
 */
function bookTextOf(converted: BuildConverted, source: string): string {
  const data = JSON.parse(JSON.stringify(converted.book ?? [], (k, v: unknown) => (k === 'page' ? undefined : v))) as Obj[];
  const records = Object.fromEntries(convertedLists(converted));
  return renderFile(
    {
      _meta: { sources: [{ json: source, abbreviation: source, full: source, authors: [], version: '1.0.0' }] },
      book: [{ name: source, id: source, source, contents: data.map((s) => ({ name: String(s.name ?? '') })) }],
      bookData: [{ id: source, source, data }],
      ...records,
    },
    'text',
  );
}

/** A section's text without its magic items: the book text embeds those, and requests of their own write them. */
function textWithoutItems(s: OutlineSection, lines: string[]): string {
  const out: string[] = [];
  let inItem = false;
  for (let i = s.start; i < s.end; i++) {
    if (isHeading(lines[i]) && !(inItem && isItalicHeading(lines[i]))) inItem = itemLineUnder(lines, i, lines.length) != null;
    if (!inItem) out.push(lines[i]);
  }
  return out.join('\n');
}

/** Each contiguous run of spell sections. */
function spellRuns(outline: OutlineSection[], types: Record<string, SectionType>): OutlineSection[][] {
  const runs: OutlineSection[][] = [];
  let prev = -2;
  outline.forEach((s, i) => {
    if (types[s.id] !== 'spell') return;
    if (i === prev + 1) runs[runs.length - 1].push(s);
    else runs.push([s]);
    prev = i;
  });
  return runs;
}

/**
 * The sorted run's convert requests: everything sorted (but `skip`) becomes
 * requests, save the book text the converter holds, and so does every magic
 * item, spell, background and creature code found, whatever its section was
 * sorted as. Saved with the
 * state in one write, so a stop before it re-enters here.
 */
export async function enterConvert(
  file: string,
  io: BuildIo,
  state: IntakeState,
  outline: OutlineSection[],
  callTokens: number,
): Promise<string> {
  const build = state.build!;
  const { source } = build;
  const src = await io.loadSource(file);

  let converted: BuildConverted = src.converted ?? { monster: [], spell: [] };
  if (converted.item || converted.magicvariant) {
    // A run started before requests wrote the magic items: what code read of them goes, and they are asked.
    converted = { ...converted };
    delete converted.item;
    delete converted.magicvariant;
    await io.saveSource(file, { ...src, converted });
  }
  const lines = outlineText(src.markdown).split('\n');
  const types = withBlockParts(outline, lines, build.types);
  const validate = (await io.validator?.().catch(() => null)) ?? undefined;
  /** The records of `list` that pass the schema check, and why the others don't. */
  const checked = (prop: string, list: Obj[]): { keep: Obj[]; rejected: NonNullable<BuildConverted['rejected']> } => {
    const keep: Obj[] = [];
    const rejected: NonNullable<BuildConverted['rejected']> = [];
    for (const r of list) {
      const problems = validate ? recordProblems(validate, source, prop, r) : [];
      if (problems.length) rejected.push({ prop, name: String(r.name ?? ''), reason: problems.join('; ') });
      else keep.push(r);
    }
    return { keep, rejected };
  };

  // The converter's records are checked as a request's are, once; one that fails is taken out, and its section asked.
  // Saved before any section counts as handled: if this throws, nothing is lost.
  if (validate && !converted.rejected) {
    const next: BuildConverted = { ...converted, rejected: [] };
    for (const [prop, list] of convertedLists(converted)) {
      const { keep, rejected } = checked(prop, list);
      (next as unknown as Record<string, Obj[]>)[prop] = keep;
      next.rejected!.push(...rejected);
    }
    converted = next;
    await io.saveSource(file, { ...src, converted });
  }

  const handled = new Set<string>();
  const notes: Record<string, string[]> = {};
  const note = (id: string, text: string): void => {
    (notes[id] ??= []).push(text);
  };
  const madeOf = (props: string[]): Set<string> =>
    new Set(props.flatMap((p) => ((converted as unknown as Record<string, Obj[] | undefined>)[p] ?? []).map((r) => normName(String(r.name)))));

  for (const run of spellRuns(outline, types)) {
    if (run.every((s) => madeOf(['spell']).has(normName(s.heading)))) continue;
    // The sort named a run of spells the converter didn't read whole: read it as a spells section.
    const after = outline[outline.indexOf(run[run.length - 1]) + 1];
    let spells: Obj[] | null = null;
    try {
      spells = convertBook({
        markdown: src.markdown,
        refs: (await converterData(io, source)).refs,
        source: source.json,
        edition: editionOf(source),
        creatures: false,
        pageOffset: converted.pageOffset,
        sections: { spells: { start: run[0].heading, end: after?.heading ?? null } },
        ...(src.pdf ? { pdfText: src.pdf.pdfText, bookmarks: src.pdf.bookmarks, pageWords: src.pdf.pageWords } : {}),
      }).spell as unknown as Obj[];
    } catch {
      // The converter can't find the run's headings: the spells go to requests.
    }
    if (spells) {
      const have = madeOf(['spell']);
      const { keep, rejected } = checked('spell', spells.filter((x) => !have.has(normName(String(x.name)))));
      converted = { ...converted, spell: [...converted.spell, ...keep], rejected: [...(converted.rejected ?? []), ...rejected] };
      await io.saveSource(file, { ...src, converted });
    }
  }

  // A spell or background section is done when the converter made a record of its name, or, for a
  // section grouping several ("1st-Level Spells"), one named by a heading in it for each record line it holds.
  for (const s of outline) {
    const type = types[s.id];
    const props = type === 'creature' ? undefined : TYPE_PROPS[type];
    if (!props) continue;
    const made = madeOf(props);
    if (made.has(normName(s.heading))) {
      handled.add(s.id);
      continue;
    }
    const kind = type as 'spell' | 'background';
    const inside = lines
      .slice(s.start + 1, s.end)
      .filter((l) => /^#+\s/.test(l.trim()))
      .map((l) => l.trim().replace(/^#+\s*/, '').replace(/\*/g, '').trim())
      .filter((h) => made.has(normName(h)));
    const tells = tellTaleLines(lines, s.start, s.end)[kind].length;
    if (inside.length && inside.length >= tells) handled.add(s.id);
    else if (!inside.length && !tells) {
      // No record line of its own ("Feature: Herblore" after its background): the converter reads a record up to
      // the next record line, so this is the end of the one above when that one is done.
      const prev = outline[outline.indexOf(s) - 1];
      if (prev && types[prev.id] === type && handled.has(prev.id)) handled.add(s.id);
    }
  }

  // Every section sorted as a creature: the converter reads stat blocks the outline's finder misses (a name at the end of prose).
  const creatureIds = new Set(Object.keys(types).filter((id) => types[id] === 'creature'));
  const nameLines =
    creatureIds.size || converted.rejected?.length || converted.monster.length ? statblockNameLines(lines, (await converterData(io, source)).refs, source) : [];
  // Longest first: a name line is the creature's whose name it starts with ("**Putto** *Small celestial*").
  const names = converted.monster
    .map((m) => ({ key: normName(String(m.name)), name: String(m.name) }))
    .filter((m) => m.key)
    .sort((a, b) => b.key.length - a.key.length);
  const madeAt = (line: string): string | undefined => {
    const n = normName(line.replace(/<[^>]+>/g, ''));
    return names.find((m) => n.startsWith(m.key))?.name;
  };
  /** A creature made from a name at the end of the line above a size line ("... aquatic creature. Deep Knight"). */
  const madeAtEnd = (l: number): string | undefined => {
    let k = l + 1;
    while (k < lines.length && !lines[k].trim()) k++;
    if (!/^\W*(tiny|small|medium|large|huge|gargantuan)\b/i.test(lines[k] ?? '')) return undefined;
    const n = normName(lines[l].replace(/<[^>]+>/g, ''));
    return names.find((m) => n.endsWith(m.key))?.name;
  };
  /** The creatures the converter made from the stat blocks in a section. */
  const creaturesIn = (s: OutlineSection): string[] => {
    const found = new Set(nameLines.filter((l) => l >= s.start && l < s.end));
    return [
      ...new Set(
        Array.from({ length: s.end - s.start }, (_, i) => s.start + i)
          .map((l) => (found.has(l) ? madeAt(lines[l]) : madeAtEnd(l)))
          .filter((n): n is string => !!n),
      ),
    ];
  };
  // A creature section is done when a creature was made for each "Hit Points" line in it.
  for (const s of outline) {
    if (!creatureIds.has(s.id)) continue;
    const made = creaturesIn(s);
    if (made.length && made.length >= tellTaleLines(lines, s.start, s.end).creature.length) handled.add(s.id);
  }

  /** A section's heading, and those in it. */
  const headingsOf = (s: OutlineSection): string[] => [
    s.heading,
    ...lines
      .slice(s.start + 1, s.end)
      .filter((l) => /^#+\s/.test(l.trim()))
      .map((l) => l.trim().replace(/^#+\s*/, '').replace(/\*/g, '').trim()),
  ];

  // A request writes each spell, background and creature: what the converter read of a section only says which are in it.
  const askedAt: NonNullable<BuildConverted['asked']> = {};
  const askedNames = new Set<string>();
  const ask = (s: OutlineSection, kind: 'spell' | 'background' | 'creature', names: string[]): AskedRecord[] => {
    const prop = ASKED_PROP[kind]!;
    const inIt = new Set(names.map(normName));
    const found: AskedRecord[] = [];
    for (const r of converted[prop] ?? []) {
      const name = String(r.name);
      const key = `${prop}:${normName(name)}`;
      if (!inIt.has(normName(name)) || askedNames.has(key)) continue;
      askedNames.add(key);
      found.push({ prop, name });
    }
    if (found.length) askedAt[s.id] = [...(askedAt[s.id] ?? []), ...found];
    return found;
  };
  for (const s of outline) {
    const kind = types[s.id];
    if (kind !== 'spell' && kind !== 'background' && kind !== 'creature') continue;
    handled.delete(s.id);
    const found = ask(s, kind, [...headingsOf(s), ...(kind === 'creature' ? creaturesIn(s) : [])]);
    if (found.length) note(s.id, askedNote(found));
  }
  // One in a section sorted as something else is a request of its own, as a magic item there is. One the book
  // builds from another creature has no stat block, only its heading: those come last.
  const apartBy: Record<string, Record<string, string>> = {};
  for (const how of ['block', 'heading'] as const)
    for (const s of outline) {
      const type = types[s.id];
      if (!type || type === 'skip') continue;
      const tells = tellTaleLines(lines, s.start, s.end);
      for (const kind of ['spell', 'background', 'creature'] as const) {
        if (kind === type) continue;
        const names = how === 'heading' ? (kind === 'creature' ? [s.heading] : []) : kind === 'creature' ? creaturesIn(s) : tells[kind].length ? headingsOf(s) : [];
        const found = names.length ? ask(s, kind, names) : [];
        if (!found.length) continue;
        (apartBy[kind] ??= {})[s.id] = apartNote(found);
        if (type !== 'book') note(s.id, `Asked apart, leave out: ${found.map((a) => `the ${kindOf(a.prop)} ${a.name}`).join(', ')}`);
      }
    }
  if (Object.keys(askedAt).length) {
    converted = { ...converted, asked: askedAt };
    await io.saveSource(file, { ...src, converted });
  }

  // A record that failed the check goes back to its section (named by its heading, or its stat block's name line)
  // when that section makes its kind; otherwise it is listed as failed.
  const rejectFailed: BuildFailure[] = [];
  for (const r of converted.rejected ?? []) {
    const key = normName(r.name);
    const at =
      outline.find((s) => key && normName(s.heading).startsWith(key)) ??
      outline.find((s) => nameLines.some((l) => l >= s.start && l < s.end && normName(lines[l].replace(/<[^>]+>/g, '')).startsWith(key)));
    const why = `the converter's ${r.prop} failed the schema check: ${r.reason}`;
    if (at && TYPE_PROPS[types[at.id]]?.includes(r.prop)) {
      handled.delete(at.id);
      note(at.id, `The converter's ${r.prop} "${r.name}" failed the schema check (${r.reason}): convert it.`);
    } else rejectFailed.push({ section: at?.id ?? outline[0]?.id ?? '', name: r.name, reason: why });
  }

  // A request names what the converter made in its sections, of every kind: a summon spell sorted with its
  // creature holds the spell too, and a model converting every record would send it again. Each is named
  // with its kind, so a feat that shares a creature's name ("Postal Knight") is still converted.
  const madeNames = new Map<string, string[]>();
  for (const [prop, list] of convertedLists(converted))
    if (!prop.endsWith('Fluff'))
      for (const r of list) {
        if (isAsked(converted, prop, r)) continue;
        const k = normName(String(r.name));
        madeNames.set(k, [...(madeNames.get(k) ?? []), `the ${kindOf(prop)} ${String(r.name)}`]);
      }
  for (const s of outline) {
    const type = types[s.id];
    if (handled.has(s.id) || !type || type === 'book' || type === 'skip') continue;
    const made = [
      ...new Set([
        ...headingsOf(s).flatMap((h) => madeNames.get(normName(h)) ?? []),
        ...creaturesIn(s)
          .filter((name) => !isAsked(converted, 'monster', { name }))
          .map((n) => `the creature ${n}`),
      ]),
    ];
    if (made.length) note(s.id, `Converted already, leave out: ${made.join(', ')}`);
  }

  const items = sectionItems(outline, lines, converted.itemPassages, types);
  for (const [id, { list, only }] of Object.entries(items))
    if (only && !handled.has(id) && types[id] !== 'book') note(id, `Asked apart, leave out: ${list.map((x) => `the magic item ${x.name}`).join(', ')}`);

  // A book section whose text the converter's book holds needs no request.
  const bookIds = Object.keys(types).filter((id) => types[id] === 'book' && !handled.has(id));
  if (bookIds.length && converted.book?.length) {
    const byId = new Map(outline.map((s) => [s.id, s]));
    const texts = bookIds.map((id) => (byId.has(id) ? textWithoutItems(byId.get(id)!, lines) : ''));
    const shares = keptShares(texts, bookTextOf(converted, source.json));
    bookIds.forEach((id, i) => {
      if (shares[i] >= COVERAGE_ACCEPT || (items[id] && !texts[i].trim())) handled.add(id);
    });
  }

  const todo = Object.fromEntries(Object.entries(types).filter(([id]) => !handled.has(id)));
  // The items in a section sorted as something else: a request of their own.
  const apart = Object.fromEntries(Object.entries(items).flatMap(([id, x]) => (x.only ? [[id, 'item' as const]] : [])));
  const asked = [...Object.values(todo), ...Object.values(apart), ...(Object.keys(apartBy) as SectionType[])];
  const guides = await readGuides(new Set(asked), io);
  const base = {
    sections: outline,
    starts: build.starts,
    markdown: lines,
    pdfPages: pdfPagesOf(src.pdf),
    pageOffset: src.converted?.pageOffset,
    source,
    guides,
    callTokens,
    items,
    rest: restSections(outline, lines, types),
    ...(asked.includes('item') ? { baseItems: (await converterData(io, source)).baseItems } : {}),
    now: nowIso(),
  };
  const calls = [
    ...convertCalls({ ...base, types: todo, notes: Object.fromEntries(Object.entries(notes).map(([id, n]) => [id, n.join('\n')])) }),
    ...convertCalls({ ...base, types: apart }),
    ...Object.entries(apartBy).flatMap(([kind, said]) =>
      convertCalls({ ...base, types: Object.fromEntries(Object.keys(said).map((id) => [id, kind as SectionType])), notes: said }),
    ),
  ];

  const next: BuildState = {
    ...build,
    stage: 'convert',
    types,
    handled: [...handled],
    failed: [...build.failed, ...rejectFailed],
    calls: { ...build.calls, ...Object.fromEntries(calls.map((c) => [c.meta.id, callState(c, 1)])) },
  };
  await io.savePlan(file, calls.map((c) => ({ meta: c.meta, prompt: c.prompt })), { ...state, build: next });
  return `convert: ${calls.length} request${calls.length === 1 ? '' : 's'}${handled.size ? `, ${handled.size} section${handled.size === 1 ? '' : 's'} by the converter` : ''}`;
}
