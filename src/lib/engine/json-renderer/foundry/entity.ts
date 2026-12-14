// Generated copy, edits will be replaced.
/**
 * src/foundry/entity.ts — the record shape the export reads: any homebrew
 * or site record, loosely typed (site data varies too much to narrow here;
 * each reader narrows what it uses).
 */
import type { Entry } from '../core/types.ts';

export interface Entity {
  name?: string;
  source?: string;
  page?: number;
  entries?: Entry[];
  _copy?: Record<string, unknown>;
  [key: string]: unknown;
}
