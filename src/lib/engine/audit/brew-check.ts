/**
 * engine/audit/brew-check.ts — the schema check of a brew built in one go
 * (Build New Source's finished file), told record by record.
 *
 * INTENT
 *   Build New Source converts a creator's book into one homebrew file
 *   (convert/brew.ts `assembleBrew`, plus the records the model wrote). Before
 *   it is saved, the file is checked against the brew schemas as the homebrew
 *   repo's CI would, and the report names the records that fail ("creature
 *   Ogre: …") rather than bare JSON pointers, so the creator knows what
 *   to open.
 *
 * REUSE NOTES
 *   - Pure. The validator comes in (schema-validate.ts `createSchemaValidator`;
 *     the app shares one through lib/schema-validator-client.ts).
 *   - The issues are schema-validate.ts's, unchanged; this only groups them.
 */
import type { SchemaIssue } from './schema-messages.ts';
import type { SchemaValidator } from './schema-validate.ts';
import { unescapePointer } from './schema.ts';

/** The issues of one record of the brew: `/monster/3/…` → monster 3. */
export interface BrewRecordIssues {
  /** The brew array (`monster`, `spell`, `adventureData`, …). */
  prop: string;
  index: number;
  /** The record's name, when it has one. */
  name?: string;
  issues: SchemaIssue[];
}

export interface BrewCheck {
  /** No schema issue at all. */
  ok: boolean;
  /** Every issue, in the validator's order. */
  issues: SchemaIssue[];
  /** The issues inside records, one entry per record, in the order first met. */
  records: BrewRecordIssues[];
  /** The issues outside any record (`_meta`, an unknown top-level key). */
  file: SchemaIssue[];
  /** One plain line per issue, for a report: "monster 3 (Ogre): /monster/3/ac: …". */
  lines: string[];
}

/** Schema-check a whole brew and group the issues by the record they are in. */
export function checkBuiltBrew(
  brew: unknown,
  validator: Pick<SchemaValidator, 'validate'>,
): BrewCheck {
  const issues = validator.validate(brew, 'brew');
  const records: BrewRecordIssues[] = [];
  const byKey = new Map<string, BrewRecordIssues>();
  const file: SchemaIssue[] = [];
  const lines: string[] = [];
  const doc = (brew ?? {}) as Record<string, unknown>;
  for (const i of issues) {
    const [, rawProp, rawIdx] = i.pointer.split('/');
    const prop = rawProp === undefined ? '' : unescapePointer(rawProp);
    const list = doc[prop];
    const index =
      rawIdx !== undefined && /^\d+$/.test(rawIdx) ? Number(rawIdx) : -1;
    if (
      prop === '_meta' ||
      !Array.isArray(list) ||
      index < 0 ||
      index >= list.length
    ) {
      file.push(i);
      lines.push(`${i.pointer || '(file)'}: ${i.message}`);
      continue;
    }
    const key = `${prop}/${index}`;
    let rec = byKey.get(key);
    if (!rec) {
      const r = list[index] as { name?: unknown } | null;
      rec = {
        prop,
        index,
        ...(r && typeof r.name === 'string' ? { name: r.name } : {}),
        issues: [],
      };
      byKey.set(key, rec);
      records.push(rec);
    }
    rec.issues.push(i);
    lines.push(
      `${prop} ${index}${rec.name ? ` (${rec.name})` : ''}: ${i.pointer}: ${i.message}`,
    );
  }
  return { ok: !issues.length, issues, records, file, lines };
}
