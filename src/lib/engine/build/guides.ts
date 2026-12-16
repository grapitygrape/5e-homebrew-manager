/**
 * engine/build/guides.ts — which conversion guides a section type needs.
 * Names only; the caller reads the files and passes their text in. Pure.
 */
import type { SectionType } from './types.ts';

export const GUIDES_FOR: Readonly<Record<Exclude<SectionType, 'skip'>, string[]>> = {
  spell: ['spell-conversion.md'],
  item: ['item-conversion.md', 'magicvariant-conversion.md'],
  background: ['background-conversion.md'],
  creature: ['monster-conversion.md'],
  class: ['class-conversion.md', 'classfeature-conversion.md'],
  subclass: ['subclass-conversion.md', 'subclassfeature-conversion.md'],
  race: ['ancestry-conversion.md'],
  feat: ['feat-conversion.md'],
  optionalfeature: ['optionalfeature-conversion.md'],
  table: ['table-conversion.md'],
  book: ['bookdata-conversion.md'],
};
