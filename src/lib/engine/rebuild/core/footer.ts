// Generated copy of 5etools-rebuild src/core/footer.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/core/footer.ts — the notes upstream prints beside a record's source:
 * "Additional information from …", "Reprinted as …", "Also found in …",
 * "Referenced in …", "Available in the SRD …", "External sources: …".
 *
 * Ported from upstream's Renderer.utils._getSourceAndPageHtmlOrText_getParts,
 * in its order. Each note keeps its inline tags (a reprint links to the
 * reprinted record); the output joins them with ". ".
 */
import { sourceAbv } from './sources.ts';
import { LINK_TAGS, splitLinkTag } from './tag-registry.ts';

export interface AltSource {
  source: string;
  page?: number | string;
  /** Replaces the "SOURCE, page N" text when given. */
  entry?: string;
}

export interface FooterProps {
  additionalSources?: AltSource[];
  otherSources?: AltSource[];
  referenceSources?: string[];
  externalSources?: AltSource[];
  reprintedAs?: (string | { uid: string; tag?: string })[];
  /** `true`, or the name the SRD gives the record. */
  srd?: boolean | string;
  srd52?: boolean | string;
  basicRules?: boolean | string;
  basicRules2024?: boolean | string;
}

/** Renderer.utils.isDisplayPage: a positive number or any other non-empty
 * value. */
export const isDisplayPage = (page: unknown) =>
  page != null &&
  page !== '' &&
  (typeof page !== 'number' || page > 0) &&
  (typeof page !== 'string' || isNaN(Number(page)) || Number(page) > 0);

const altSources = (intro: string, list: AltSource[] | undefined) =>
  list?.length
    ? `${intro} ${list
        .map((s) =>
          s.entry
            ? s.entry
            : `${sourceAbv(s.source)}${isDisplayPage(s.page) ? `, page ${s.page}` : ''}`,
        )
        .join('; ')}`
    : '';

function reprints(list: FooterProps['reprintedAs'], defaultTag: string) {
  if (!list?.length) return '';
  const parts = list.map((r) => {
    const uid = typeof r === 'string' ? r : r.uid;
    const tag = (typeof r === 'string' ? undefined : r.tag) ?? defaultTag;
    const def = LINK_TAGS[tag] ?? LINK_TAGS[defaultTag];
    const { source, effectiveDefault } = splitLinkTag(def, uid);
    return `{@${tag} ${uid}} in ${sourceAbv(source ?? effectiveDefault ?? '')}`;
  });
  return `Reprinted as ${parts.join('; ')}`;
}

const as = (v: boolean | string | undefined) =>
  typeof v === 'string' ? ` (as "${v}")` : '';

function availableIn(ent: FooterProps) {
  const srd = ent.srd52
    ? `the SRD 5.2.1${as(ent.srd52)}`
    : ent.srd
      ? `the SRD 5.1${as(ent.srd)}`
      : '';
  const basic = ent.basicRules2024
    ? `the Basic Rules (5.5e/2024)${as(ent.basicRules2024)}`
    : ent.basicRules
      ? `the Basic Rules (5e/2014)${as(ent.basicRules)}`
      : '';
  const both = [srd, basic].filter(Boolean);
  return both.length ? `Available in ${both.join(' and ')}` : '';
}

/** `tag`: the record's own tag, for reprints that don't name one. */
export function sourceNotes(
  ent: FooterProps,
  { tag }: { tag: string },
): string[] {
  return [
    altSources('Additional information from', ent.additionalSources),
    reprints(ent.reprintedAs, tag),
    altSources('Also found in', ent.otherSources),
    ent.referenceSources?.length
      ? `Referenced in ${ent.referenceSources.map(sourceAbv).join('; ')}`
      : '',
    availableIn(ent),
    altSources('External sources:', ent.externalSources),
  ].filter(Boolean);
}
