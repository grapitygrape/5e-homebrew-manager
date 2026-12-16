// Generated copy, edits will be replaced.
/**
 * src/foundry/intake/index.ts — the dnd5e reference data for the manager's
 * LLM intake pass, one file per dnd5e version (scripts/intake-reference.ts
 * writes them from the installed system).
 *
 * `intakeReference(version)` picks the file for a world's dnd5e version:
 * that version's, else the newest one older than it, else the oldest.
 * Pure.
 */
import { INTAKE_REFERENCES } from './versions.ts';
import type { IntakeReference } from './types.ts';

export type { IntakeReference } from './types.ts';
export { INTAKE_REFERENCES };

const parts = (v: string) => v.split('.').map((n) => Number(n) || 0);
const compare = (a: string, b: string) => {
  const x = parts(a);
  const y = parts(b);
  for (let i = 0; i < Math.max(x.length, y.length); i++)
    if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) - (y[i] ?? 0);
  return 0;
};

/** The reference for dnd5e `version` (default: the newest there is). */
export function intakeReference(version?: string): IntakeReference {
  const sorted = [...INTAKE_REFERENCES].sort((a, b) => compare(a.dnd5e, b.dnd5e));
  if (!sorted.length) throw new Error('no dnd5e reference files');
  if (!version) return sorted[sorted.length - 1];
  const older = sorted.filter((r) => compare(r.dnd5e, version) <= 0);
  return older[older.length - 1] ?? sorted[0];
}
