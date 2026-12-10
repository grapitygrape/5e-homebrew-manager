/**
 * engine/foundry/srd.ts — a 5etools tag for a document dnd5e ships.
 *
 * dnd5e's own spells and creatures carry no 5etools source, so an activity that
 * casts or summons one can't travel in a file. They are the SRD, though, and
 * 5etools marks its SRD entries: `srd` (SRD 5.1, the 2014 books) or `srd52`
 * (SRD 5.2, the 2024 books), true or the SRD's name where it differs, as
 * "Arcane Hand" for Bigby's Hand. Pure.
 */
import type { Entity } from '../types.ts';

/** What the bridge reports for a reference it couldn't tag. */
export interface SrdRef {
  name: string;
  kind: 'spell' | 'creature';
  /** dnd5e's `system.source.rules`: '2014', '2024', or '' when unset. */
  rules: string;
}

const FLAG: Record<string, 'srd' | 'srd52'> = { '2014': 'srd', '2024': 'srd52' };

/** The 5etools prop each kind is read from. */
export const SRD_PROP: Record<SrdRef['kind'], string> = { spell: 'spell', creature: 'monster' };

/** `@spell[Name|Source]` for the official entry the SRD name stands for, or null. */
export function srdTag(ref: SrdRef, official: readonly Entity[]): string | null {
  const flag = FLAG[ref.rules];
  if (!flag) return null;
  const hit = official.find((e) => {
    const mark = (e as Record<string, unknown>)[flag];
    return mark === ref.name || (mark === true && e.name === ref.name);
  });
  return hit ? `@${ref.kind}[${hit.name}|${hit.source}]` : null;
}
