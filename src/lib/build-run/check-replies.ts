/**
 * lib/build-run/check-replies.ts — the replies to a build's own requests, sort
 * and convert: checked, kept, and a failed section asked again once.
 */
import {
  checkConvertReply,
  checkSortReply,
  CONVERT_KIND,
  convertCalls,
  headingOwners,
  outlineText,
  recordKey,
  sectionItems,
  SORT_KIND,
  SORT_TEMPLATE,
  sortCalls,
  withItemRest,
  type BuildFailure,
  type OutlineSection,
  type SectionType,
} from '#lib/engine/build/index.ts';
import { callId, textHash, type IntakeCallMeta } from '#lib/engine/intake/index.ts';
import { advanceBuild } from './advance.ts';
import { apiBuildIo, type BuildIo } from './io.ts';
import { converterData } from './read-book.ts';
import {
  byFirstSection,
  callState,
  callTokensOf,
  convertedLists,
  normName,
  nowIso,
  outlineFor,
  pdfPagesOf,
  readGuides,
  saveBuild,
  sectionTexts,
} from './run-state.ts';

const failureNote = (failures: BuildFailure[]): string =>
  failures.map((f) => (f.name ? `${f.name}: ${f.reason}` : f.reason)).join(' | ').slice(0, 800);

/** A failure of an asked-again request that only says a record is already kept. */
const alreadyConverted = (f: BuildFailure): boolean => f.reason.startsWith('already converted');

/**
 * Check the replies of build requests that came back and aren't checked yet.
 * A sort reply's types are kept; a convert reply's records are kept per
 * request (`results/<id>.json`). A section that failed is asked again once,
 * alone, with the reason; if it fails again it goes to `build.failed`. Then
 * the run moves on as far as it can.
 */
export async function checkBuildReplies(
  file: string,
  io: BuildIo = apiBuildIo,
): Promise<{ checked: number; failed: number }> {
  const files = await io.files(file);
  let build = files.state.build;
  if (!build) throw new Error(`${file} has no build in progress.`);
  const replied = new Set(files.replied);
  const todo = Object.values(build.calls)
    .filter((c) => c.status === 'sent' && replied.has(c.id))
    .sort(byFirstSection);
  const out = { checked: 0, failed: 0 };
  if (!todo.length) return out;

  const src = await io.loadSource(file);
  const outline = outlineFor(src, build);
  const byId = new Map(outline.map((s) => [s.id, s]));
  const lines = outlineText(src.markdown).split('\n');
  const texts = sectionTexts(outline, lines);
  // Headings of the sections with record requests of their own: a record one of them heads is that request's.
  const sorted = build.types;
  const owners = headingOwners(
    Object.fromEntries(Object.entries(texts).filter(([id]) => ![undefined, 'book', 'skip'].includes(sorted?.[id]))),
  );
  const callTokens = callTokensOf(files);
  const replies = await io.replies(file, todo.map((c) => c.id));
  const validate = (await io.validator?.().catch(() => null)) ?? undefined;
  const kept = await io.buildResults(file, Object.keys(build.calls));

  // Names already converted: the converter's, and every request checked so far.
  const taken = new Set<string>();
  for (const [prop, list] of convertedLists(src.converted)) for (const r of list) taken.add(recordKey(prop, r));
  // A reply that repeats a record the converter made (a request names them) loses nothing: no failure.
  const converterMade = (f: BuildFailure): boolean =>
    alreadyConverted(f) && !!f.name && convertedLists(src.converted).some(([prop, list]) => list.some((r) => recordKey(prop, r) === recordKey(prop, { name: f.name })));
  for (const c of Object.values(build.calls))
    if (c.status !== 'sent')
      for (const [prop, list] of Object.entries(kept[c.id]?.records ?? {})) for (const r of list) taken.add(recordKey(prop, r));

  for (const call of todo) {
    const text = replies[call.id];
    if (text == null) continue;
    const now = nowIso();
    out.checked++;
    const types: Record<string, SectionType> = { ...build.types };
    let starts: string[] | undefined = build.starts;
    const failed: BuildFailure[] = [];
    let again: { meta: IntakeCallMeta; prompt: string; sections: string[]; type?: SectionType }[] = [];

    if (call.kind === 'build-sort') {
      const sections = call.sections.map((id) => byId.get(id)).filter((s): s is OutlineSection => !!s);
      const got = checkSortReply(text, sections);
      Object.assign(types, got.types);
      // This request's sections take the starts its reply gives; the others' stay.
      const asked = new Set(call.sections);
      const others: string[] = (starts ?? []).filter((id) => !asked.has(id));
      if (others.length || got.starts.length) starts = [...others, ...got.starts];
      for (const s of sections)
        if (!(s.id in got.types)) {
          const own = got.errors.filter((e) => e.startsWith(`${s.id} `));
          failed.push({ section: s.id, name: s.heading, reason: (own.length ? own : got.errors).join('; ') });
        }
      if (failed.length && call.attempts < 2) {
        const left = failed.map((f) => byId.get(f.section)!);
        again = sortCalls(left, callTokens, build.source, { now, force: true }).map((c) => {
          const id = callId(
            SORT_KIND,
            c.sections.map((sid) => ({ id: sid, hash: textHash(`${byId.get(sid)!.heading}${byId.get(sid)!.lead}`) })),
            `${SORT_TEMPLATE}#${call.attempts + 1}`,
          );
          const problems = failed.filter((f) => c.sections.includes(f.section)).map((f) => `${f.section}: ${f.reason}`);
          return {
            meta: { ...c.meta, id, label: `${c.meta.label} again` },
            prompt: `${c.prompt}\nTHE LAST ANSWER'S PROBLEMS (fix these in this answer)\n${problems.join('\n')}\n`,
            sections: c.sections,
          };
        });
      }
    } else {
      const type = call.type ?? 'book';
      const got = checkConvertReply(
        text,
        { sections: call.sections, type, text: Object.fromEntries(call.sections.map((id) => [id, texts[id] ?? ''])) },
        { ...(validate ? { validate } : {}), taken, source: build.source, owners },
      );
      // An asked-again request repeats what was kept the first time; that is no failure.
      // Nor is an empty answer when the first one failed only because everything was kept.
      const earlier = Object.values(build.calls)
        .filter((c) => c.id !== call.id && c.kind === CONVERT_KIND && c.status !== 'sent' && c.attempts < call.attempts)
        .flatMap((c) => kept[c.id]?.failed ?? []);
      const keptAlready = call.sections.every((id) => {
        const was = earlier.filter((f) => f.section === id);
        return was.length > 0 && was.every(alreadyConverted);
      });
      const noRecords = (f: BuildFailure): boolean => keptAlready && f.reason.startsWith('the reply has no records');
      failed.push(
        ...(call.attempts > 1 ? got.failed.filter((f) => !alreadyConverted(f) && !noRecords(f)) : got.failed).filter(
          (f) => !converterMade(f),
        ),
      );
      // A record the last answer failed has to come back: one left out of the retry would be lost with no failure.
      if (call.attempts > 1) {
        const back = new Set(Object.values(got.records).flatMap((list) => list.map((r) => normName(String(r.name ?? '')))));
        const lost = new Map<string, BuildFailure>();
        for (const f of earlier)
          if (f.name && call.sections.includes(f.section) && !alreadyConverted(f) && !back.has(normName(f.name)) && !failed.some((x) => x.name === f.name))
            lost.set(normName(f.name), { section: f.section, name: f.name, reason: `asked again, but the answer left it out (the first answer: ${f.reason})` });
        failed.push(...lost.values());
      }
      for (const [prop, list] of Object.entries(got.records)) for (const r of list) taken.add(recordKey(prop, r));
      await io.saveBuildResult(file, call.id, { records: got.records, failed });

      if (failed.length && call.attempts < 2) {
        const bad = [...new Set(failed.map((f) => f.section))];
        const redo = Object.fromEntries(bad.map((id) => [id, failureNote(failed.filter((f) => f.section === id))]));
        // An item is asked again with what the first request named for it, and its last sections.
        const items = type === 'item' ? sectionItems(outline, lines, src.converted?.itemPassages, build.types) : undefined;
        const left = items ? withItemRest(bad, outline, build.types, items) : bad;
        const guides = await readGuides([type], io);
        again = convertCalls({
          sections: outline,
          types: Object.fromEntries(left.map((id) => [id, type])),
          starts: build.starts,
          markdown: lines,
          pdfPages: pdfPagesOf(src.pdf),
          pageOffset: src.converted?.pageOffset,
          source: build.source,
          guides,
          callTokens,
          redo,
          ...(items ? { items, baseItems: (await converterData(io, build.source)).baseItems } : {}),
          now,
        });
      }
    }

    out.failed += failed.length;
    const final = failed.length > 0 && call.attempts >= 2;
    build = {
      ...build,
      types,
      ...(starts ? { starts } : {}),
      failed: final ? [...build.failed, ...failed] : build.failed,
      calls: {
        ...build.calls,
        [call.id]: {
          ...call,
          status: final ? 'invalid' : 'checked',
          ...(failed.length ? { reason: failureNote(failed) } : {}),
        },
        ...Object.fromEntries(
          again.map((c) => [c.meta.id, callState(c, call.attempts + 1, failureNote(failed.filter((f) => c.sections.includes(f.section))))]),
        ),
      },
    };
    await saveBuild(file, io, build, again.map((c) => ({ meta: c.meta, prompt: c.prompt })));
  }

  await advanceBuild(file, io);
  return out;
}
