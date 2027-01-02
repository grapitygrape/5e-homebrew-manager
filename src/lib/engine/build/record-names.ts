/**
 * engine/build/record-names.ts — what shows that a record's name isn't the
 * book's: a page's label in it, the name printed twice over, a placeholder.
 * Checks on a name already made, never a reading of the book. Pure.
 */

/** The page's label for a kind, in capitals in front of a name ("SPELL Corpselight"). Only these words: "EMP Grenade" is a name. */
const LABEL = /^(SPELL|ITEM|FEAT|RUNE|INVOCATION|INFUSION|MANEUVER|METAMAGIC|CREATURE|MONSTER|BACKGROUND|SPECIES|RACE|SUBCLASS|CLASS|FEATURE|TABLE) (?=.*[a-z])/;
/** A name printed twice over with nothing between, as a PDF's outlined headings read: "PilferPilfer", and the tag after it: "NBNB". "Lom Lom Dagger" is a name. */
const TWICE = /^([\p{L}\p{N}].{2,}?(?<=[\p{L}\p{N}]))\1/u;
const TAG_TWICE = /([A-Z]{2,})\1$/;
/** A credit after a name ("Give Life SVAC"). Only ever dropped to compare: capitals can be part of a name. */
const TAG = / [A-Z]{2,5}$/;
const PLACEHOLDER = /^(unnamed|untitled)\b/i;

const bare = (name: string): string => name.replace(LABEL, '');
/** The name without its label and its second printing, lower-cased. */
export const cleanName = (name: string): string => bare(name).replace(TWICE, '$1').replace(TAG_TWICE, '$1').toLowerCase();

/** What a broken name may come to, lower-cased: with and without the credit after it. */
export function plainNames(name: string): string[] {
  const clean = bare(name).replace(TWICE, '$1').replace(TAG_TWICE, '$1');
  return [...new Set([clean, clean.replace(TAG, '')].map((n) => n.toLowerCase()))];
}

/** What is wrong with a name, in words; nothing for a sound one. */
export function nameFlaws(name: string): string[] {
  const label = LABEL.exec(name)?.[1];
  return [
    ...(PLACEHOLDER.test(name) ? ["its real name wasn't found in the book, so this name is made up"] : []),
    ...(label ? [`“${label}” is probably a label from the page, not part of the name`] : []),
    ...(TWICE.test(bare(name)) ? ['its name is written twice'] : []),
  ];
}
