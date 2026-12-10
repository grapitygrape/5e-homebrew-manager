// Generated copy of 5etools-rebuild src/spell/footer.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/spell/footer.ts — the notes upstream prints beside a spell's source:
 * "Reprinted as …", "Also found in …", "Available in the SRD …".
 *
 * Ported from upstream's Renderer.utils._getSourceAndPageHtmlOrText_getParts,
 * in its order. Each note keeps its inline tags (a reprint links to the
 * reprinted spell); the output joins them with ". ".
 */
import { sourceAbv } from '../core/sources.ts';
import { LINK_TAGS, splitLinkTag } from '../core/tag-registry.ts';

export interface AltSource {
  source: string;
  page?: number | string;
  /** Replaces the "SOURCE, page N" text when given. */
  entry?: string;
}

export interface SpellFooterProps {
  additionalSources?: AltSource[];
  otherSources?: AltSource[];
  referenceSources?: string[];
  reprintedAs?: (string | { uid: string; tag?: string })[];
  /** `true`, or the name the SRD gives the spell. */
  srd?: boolean | string;
  srd52?: boolean | string;
  basicRules?: boolean | string;
  basicRules2024?: boolean | string;
}

// Renderer.utils.isDisplayPage: a positive number or any other non-empty value.
const showPage = (page: unknown) =>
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
            : `${sourceAbv(s.source)}${showPage(s.page) ? `, page ${s.page}` : ''}`,
        )
        .join('; ')}`
    : '';

function reprints(list: SpellFooterProps['reprintedAs']) {
  if (!list?.length) return '';
  const parts = list.map((r) => {
    const uid = typeof r === 'string' ? r : r.uid;
    const tag = (typeof r === 'string' ? undefined : r.tag) ?? 'spell';
    const def = LINK_TAGS[tag] ?? LINK_TAGS.spell;
    const { source, effectiveDefault } = splitLinkTag(def, uid);
    return `{@${tag} ${uid}} in ${sourceAbv(source ?? effectiveDefault ?? '')}`;
  });
  return `Reprinted as ${parts.join('; ')}`;
}

const as = (v: boolean | string | undefined) =>
  typeof v === 'string' ? ` (as "${v}")` : '';

function availableIn(sp: SpellFooterProps) {
  const srd = sp.srd52
    ? `the SRD 5.2.1${as(sp.srd52)}`
    : sp.srd
      ? `the SRD 5.1${as(sp.srd)}`
      : '';
  const basic = sp.basicRules2024
    ? `the Basic Rules (5.5e/2024)${as(sp.basicRules2024)}`
    : sp.basicRules
      ? `the Basic Rules (5e/2014)${as(sp.basicRules)}`
      : '';
  const both = [srd, basic].filter(Boolean);
  return both.length ? `Available in ${both.join(' and ')}` : '';
}

export function sourceNotes(spell: SpellFooterProps): string[] {
  return [
    altSources('Additional information from', spell.additionalSources),
    reprints(spell.reprintedAs),
    altSources('Also found in', spell.otherSources),
    spell.referenceSources?.length
      ? `Referenced in ${spell.referenceSources.map(sourceAbv).join('; ')}`
      : '',
    availableIn(spell),
  ].filter(Boolean);
}
