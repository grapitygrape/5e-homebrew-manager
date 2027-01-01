/**
 * lib/build-run/run-state.ts — what every stage of a build uses: saving the
 * run's state, the outline and texts of its kept markdown, and the
 * converter's records by brew list.
 */
import {
  GUIDES_FOR,
  isAsked,
  outlineOf,
  type BuildCallState,
  type BuildConverted,
  type BuildSource,
  type BuildState,
  type OutlineSection,
  type SectionType,
} from '#lib/engine/build/index.ts';
import {
  DEFAULT_CALL_TOKENS,
  type IntakeCallMeta,
  type IntakeFiles,
  type IntakeState,
} from '#lib/engine/intake/index.ts';
import type { Obj } from '#lib/util.ts';
import type { BuildIo, PdfFacts } from './io.ts';

export const nowIso = (): string => new Date().toISOString();

/** The call size: the book's, the app's, the default (as planIntakeRun reads it). */
export const callTokensOf = (files: Pick<IntakeFiles, 'state' | 'appCallTokens'>): number =>
  files.state.callTokens ?? files.appCallTokens ?? DEFAULT_CALL_TOKENS;

export const editionOf = (source: BuildSource): 'one' | 'classic' => (source.rules === '2024' ? 'one' : 'classic');

/** The PDF's text by page number (1-based). */
export function pdfPagesOf(pdf: PdfFacts | undefined): Record<number, string> | undefined {
  if (!pdf?.pdfText) return undefined;
  return Object.fromEntries(pdf.pdfText.split('\f').map((text, i) => [i + 1, text]));
}

/** The outline of the kept markdown, with the stat blocks the run found at the start marked. */
export function outlineFor(src: { markdown: string; pdf?: { pdfText?: string } }, build: BuildState): OutlineSection[] {
  const outline = outlineOf(src.markdown, undefined, build.source.full, src.pdf?.pdfText, build.levelsFromPdf && 6);
  const found = new Set(build.found);
  for (const s of outline) if (found.has(s.id)) s.found = 'creature';
  return outline;
}

/** Section id to its text, lines of `outlineText(markdown)`. */
export function sectionTexts(outline: OutlineSection[], lines: string[]): Record<string, string> {
  return Object.fromEntries(outline.map((s) => [s.id, lines.slice(s.start, s.end).join('\n')]));
}

/** The state as it is now with `build` in place of its own; the calls' files are written with it. */
export async function saveBuild(
  file: string,
  io: BuildIo,
  build: BuildState,
  calls: { meta: IntakeCallMeta; prompt: string }[] = [],
): Promise<void> {
  const state: IntakeState = { ...(await io.state(file)), build };
  await io.savePlan(file, calls, state);
}

export async function readGuides(types: Iterable<SectionType>, io: BuildIo): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  for (const t of types) {
    if (t === 'skip') continue;
    for (const name of GUIDES_FOR[t])
      if (!(name in out)) out[name] = await io.guide(name);
  }
  return out;
}

export const callState = (
  c: { meta: IntakeCallMeta; sections: string[]; type?: SectionType },
  attempts: number,
  reason?: string,
): BuildCallState => ({
  id: c.meta.id,
  kind: c.meta.kind as BuildCallState['kind'],
  sections: c.sections,
  ...(c.type ? { type: c.type } : {}),
  status: 'sent',
  attempts,
  ...(reason ? { reason } : {}),
});

/** Request order: by first section, numerically (s1000 after s999), then by attempt. */
export const byFirstSection = (a: BuildCallState, b: BuildCallState): number =>
  a.sections[0].localeCompare(b.sections[0], undefined, { numeric: true }) || a.attempts - b.attempts;

/** The brew lists the converter fills, in the order they land. */
export const CONVERTED_PROPS = ['monster', 'monsterFluff', 'spell', 'background', 'backgroundFluff'] as const;

/** The converter's own records, by brew list; a run from before requests wrote the magic items has those too. */
export const convertedLists = (c: BuildConverted | undefined): [string, Obj[]][] =>
  [...CONVERTED_PROPS, 'item' as const, 'magicvariant' as const].map((p) => [p, c?.[p] ?? []]);

/** Those no request writes: a request repeating one of these is told it is there already. */
export const convertersOwn = (c: BuildConverted | undefined): [string, Obj[]][] =>
  convertedLists(c).map(([prop, list]) => [prop, list.filter((r) => !isAsked(c, prop, r))]);

export const normName = (s: string): string => s.toLowerCase().replace(/[^a-z0-9]/g, '');
