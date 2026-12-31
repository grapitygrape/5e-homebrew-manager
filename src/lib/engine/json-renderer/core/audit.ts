// Generated copy, edits will be replaced.
/**
 * src/core/audit.ts — where our output knowingly differs from upstream's, or
 * keeps going where upstream throws, recorded case by case so each can be
 * looked at and resolved.
 *
 * Optional everywhere: resolvers and views take `audit?: Audit` in their
 * options and call `audit?.note(…)` at each such place. Passing one changes
 * nothing in the output. `scripts/audit.ts` runs every resolver and view over
 * the site and the homebrew folder and writes the notes as a report.
 */

/** Every kind of note, with what it means. A new place we differ from
 * upstream gets a kind here (and a test). */
export const AUDIT_KINDS = {
  'copy-base-missing':
    "A `_copy` whose base isn't found is kept as written, `_copy` and all (homebrew; upstream does the same for homebrew and throws for site data).",
  'copy-failed':
    "A homebrew `_copy` that can't be applied (it copies itself, or its `_mod` has a mode nobody knows): the record is kept as written, with why (upstream stops loading the file).",
  'template-missing':
    "A homebrew creature's `_copy` names a template no loaded file has: it's copied without it (upstream stops loading the file). Loading the site's bestiary/template.json usually finds it.",
  'mod-mode-unsupported':
    'A `_mod` mode that neither we nor upstream know: the copy fails (site data: the resolver throws, as upstream does).',
  'ref-unresolved':
    'A reference (`{#itemEntry}`, `refClassFeature` and the other ref entries, a class or subclass feature uid) names nothing loaded: the ref is left as written (entries) or the feature left out (uids), as upstream.',
  'template-unhandled':
    "An item `{{…}}` template upstream can't read (it throws) is left as written.",
  'template-value-missing':
    'An item `{{item.…}}` template names a field the item lacks: it prints "undefined", as upstream.',
  'variable-missing':
    'An item `{=prop/mods}` with no value for `prop` is left as written (upstream throws).',
  'variable-modifier-unsupported':
    "A `{=prop/mods}` modifier upstream doesn't know either is left as written (upstream throws).",
  'expression-unevaluated':
    "A magic variant's `valueExpression` / `weightExpression` we can't evaluate though every field it names is there (dice, which upstream rolls) sets nothing. (One naming a field the base item lacks sets nothing upstream either, and isn't noted.)",
  'variant-requires-missing':
    'A generic magic variant without `requires` makes no specific variants (upstream throws).',
  'brew-variant-unlisted':
    'A site generic variant (+1 Weapon) whose "Base items" list leaves out the specific variants a homebrew file\'s base items make with it (upstream adds them). Noted once per generic variant and file.',
  'item-property-unknown':
    'An item property no lookup knows is left out of the properties line and text (upstream does the same, after an error toast).',
  'item-mastery-unknown':
    'An item mastery no lookup knows is left out of the text (upstream throws).',
  'item-type-copy-unresolved':
    "A homebrew item type or property that `_copy`s a site one isn't resolved: it shows only its own fields.",
  'subrace-parent-missing':
    'A subrace whose `raceName`/`raceSource` names no loaded race is left out (upstream shows an error toast and does the same).',
  'tag-upstream-throws':
    'A tag upstream\'s renderer throws on (a `{@filter}` part without "="): we render it anyway (its display text). The data is wrong; the homebrew manager\'s parser should catch it.',
  'statblock-upstream-throws':
    'A `statblock` entry whose tag upstream has no page hash for (`crochet`): upstream\'s renderer throws; we print the reference ("See Name.").',
  'book-id-duplicate':
    'An entry `id` used twice in one book or adventure: the first keeps it (upstream throws).',
  'currency-conversion-unread':
    "An item's `currencyConversion` (a homebrew coin table) isn't read: its value prints in the standard coins.",
  'vehicle-ac-upstream-19':
    'An infernal war machine with an `ac` other than 19: we print its `ac`; upstream prints "19" for any `ac` (a slip in its renderer; decision 21).',
  'vehicle-field-missing':
    'An infernal war machine without a `weight` prints its size line without one (upstream throws).',
} as const;

export type AuditKind = keyof typeof AUDIT_KINDS;

export interface AuditNote {
  kind: AuditKind;
  /** The record it's about: "name|source". */
  record: string;
  /** Where in the record or the code: "entries", "_copy", "property P|XYZ". */
  where: string;
  /** What exactly: the text left as written, the name not found. */
  detail: string;
}

/** What resolvers and views write to. */
export interface Audit {
  note(note: AuditNote): void;
}

/** An audit that keeps every note once, in order (a record resolved twice,
 * once per style, gives the same notes twice). */
export function createAudit(): Audit & { notes: AuditNote[] } {
  const notes: AuditNote[] = [];
  const seen = new Set<string>();
  return {
    notes,
    note(n) {
      const key = JSON.stringify([n.kind, n.record, n.where, n.detail]);
      if (seen.has(key)) return;
      seen.add(key);
      notes.push(n);
    },
  };
}

/** "name|source", for `AuditNote.record`. A magic variant's source is its
 * `inherits.source`; a record with no name of its own takes its `_copy`'s. */
export function auditRecord(rec: {
  name?: unknown;
  source?: unknown;
  inherits?: unknown;
  _copy?: unknown;
}): string {
  const name = rec.name ?? (rec._copy as { name?: unknown } | undefined)?.name;
  const source =
    rec.source ?? (rec.inherits as { source?: unknown } | undefined)?.source;
  return `${String(name ?? '')}|${String(source ?? '')}`;
}
