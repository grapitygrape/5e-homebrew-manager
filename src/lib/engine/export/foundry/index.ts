/**
 * engine/export/foundry/index.ts — a homebrew file as Foundry (dnd5e) documents.
 *
 * INTENT
 *   The Foundry exporter, one writer per site type. `FOUNDRY_TYPES` is the
 *   registry: a type is supported when it has an entry, and a new type is one
 *   new entry plus its writer module (spell.ts is the pattern). The exporter
 *   builds the documents; the bridge module only writes them into a world, so
 *   nothing format-specific lives in Foundry.
 *
 * FLOW
 *   brew → resolve `_copy` → each supported type's writer → `FoundryExport`
 *   (documents grouped by compendium) → `writeBatches()` splits them into
 *   bridge-sized commands.
 *
 * REUSE NOTES
 *   - Pure: the caller reads the file and talks to the bridge.
 *   - `_copy` parents outside the file come in through `resolve`; without it a
 *     copy whose parent isn't in the file is reported as failed.
 */
import { resolveCopy } from '../../merge/index.ts';
import { getEntityKey } from '../../merge/copy.ts';
import type { Entity } from '../../types.ts';
import { spellToFoundry } from './spell.ts';
import type {
  ExportedDocument,
  ExportedPack,
  FoundryExport,
  FoundryExportContext,
} from './types.ts';

export type {
  ExportedDocument,
  ExportedPack,
  FoundryExport,
  FoundryExportContext,
  FoundryWorldInfo,
} from './types.ts';

export interface FoundryTypeWriter {
  /** The brew array key. */
  key: string;
  /** Plural label: the compendium is "<book> <label>". */
  label: string;
  documentName: ExportedPack['documentName'];
  write: (entity: Entity, ctx: FoundryExportContext) => ExportedDocument;
}

/** Every site type the Foundry exporter writes, in the order they're written. */
export const FOUNDRY_TYPES: FoundryTypeWriter[] = [
  {
    key: 'spell',
    label: 'Spells',
    documentName: 'Item',
    write: spellToFoundry,
  },
];

/** Brew keys that hold entities a later exporter will want (reported as unsupported until then). */
const CONTENT_KEYS = [
  'monster',
  'spell',
  'item',
  'magicvariant',
  'baseitem',
  'feat',
  'background',
  'race',
  'subrace',
  'class',
  'subclass',
  'classFeature',
  'subclassFeature',
  'optionalfeature',
  'object',
  'vehicle',
  'trap',
  'hazard',
  'deity',
  'reward',
  'charoption',
  'action',
  'condition',
  'disease',
  'table',
];

export interface ExportOptions {
  /** Only these brew keys (default: every supported one the file has). */
  types?: string[];
  /** Resolve a `_copy` whose parent isn't in this file (official data, other brews). */
  resolve?: (entity: Entity, key: string) => Entity | null;
}

export function exportForFoundry(
  brew: Record<string, unknown>,
  ctx: FoundryExportContext,
  opts: ExportOptions = {},
): FoundryExport {
  const packs: ExportedPack[] = [];
  const failed: FoundryExport['failed'] = [];
  const supported = new Set(FOUNDRY_TYPES.map((t) => t.key));
  for (const writer of FOUNDRY_TYPES) {
    if (opts.types && !opts.types.includes(writer.key)) continue;
    const list = Array.isArray(brew[writer.key])
      ? (brew[writer.key] as Entity[])
      : [];
    if (!list.length) continue;
    const own = Object.fromEntries(
      list.filter((e) => !e._copy).map((e) => [getEntityKey(e, writer.key), e]),
    );
    const documents: ExportedDocument[] = [];
    for (const raw of list) {
      const name = String(raw.name ?? '?');
      try {
        let entity = raw;
        if (raw._copy) {
          const parent = getEntityKey(
            raw._copy as Record<string, unknown>,
            writer.key,
          );
          entity = own[parent]
            ? resolveCopy(raw, own, writer.key)
            : (opts.resolve?.(raw, writer.key) ?? raw);
          if (entity._copy)
            throw new Error(
              `copies ${String((raw._copy as Entity).name)}, which isn't in this file`,
            );
        }
        documents.push(writer.write(entity, ctx));
      } catch (err) {
        failed.push({
          key: writer.key,
          name,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }
    packs.push({
      key: writer.key,
      label: writer.label,
      documentName: writer.documentName,
      documents,
    });
  }
  const unsupported = CONTENT_KEYS.filter(
    (k) =>
      !supported.has(k) &&
      Array.isArray(brew[k]) &&
      (brew[k] as unknown[]).length,
  ).map((key) => ({
    key,
    count: (brew[key] as unknown[]).length,
  }));
  return { packs, unsupported, failed };
}

/** A brew's source names, from `_meta.sources` (the first one, or the one its entries use). */
export function brewSource(
  brew: Record<string, unknown>,
): FoundryExportContext['source'] {
  const meta = (brew._meta ?? {}) as {
    sources?: { json?: string; abbreviation?: string; full?: string }[];
  };
  const s = meta.sources?.[0] ?? {};
  const json = s.json ?? '';
  return { json, abbreviation: s.abbreviation ?? json, full: s.full ?? json };
}

/** The compendium a pack goes to by default: "<book> spells". */
export const defaultPackLabel = (
  source: FoundryExportContext['source'],
  typeLabel: string,
): string => `${source.full || source.json} ${typeLabel.toLowerCase()}`.trim();

/** What a file holds, by brew key: what the exporter writes and what it can't yet. */
export function exportableTypes(
  brew: Record<string, unknown>,
): { key: string; label: string; count: number; supported: boolean }[] {
  const out = FOUNDRY_TYPES.filter(
    (t) => Array.isArray(brew[t.key]) && (brew[t.key] as unknown[]).length,
  ).map((t) => ({
    key: t.key,
    label: t.label,
    count: (brew[t.key] as unknown[]).length,
    supported: true,
  }));
  const supported = new Set(FOUNDRY_TYPES.map((t) => t.key));
  for (const key of CONTENT_KEYS)
    if (
      !supported.has(key) &&
      Array.isArray(brew[key]) &&
      (brew[key] as unknown[]).length
    )
      out.push({
        key,
        label: key,
        count: (brew[key] as unknown[]).length,
        supported: false,
      });
  return out;
}

/** dnd5e's rules version for a brew: `_meta.edition` "one" is the 2024 rules. */
export const brewRules = (brew: Record<string, unknown>): '2014' | '2024' =>
  (brew._meta as { edition?: string } | undefined)?.edition === 'one'
    ? '2024'
    : '2014';

/**
 * Split a pack's documents into writes the bridge takes one at a time. A
 * command carries at most `maxDocs` documents and about `maxBytes` of JSON,
 * so each finishes well inside the bridge's command timeout and a progress
 * bar moves.
 */
export function writeBatches(
  documents: ExportedDocument[],
  maxDocs = 25,
  maxBytes = 400_000,
): ExportedDocument[][] {
  const out: ExportedDocument[][] = [];
  let batch: ExportedDocument[] = [];
  let bytes = 0;
  for (const doc of documents) {
    const size = JSON.stringify(doc.data).length;
    if (batch.length && (batch.length >= maxDocs || bytes + size > maxBytes)) {
      out.push(batch);
      batch = [];
      bytes = 0;
    }
    batch.push(doc);
    bytes += size;
  }
  if (batch.length) out.push(batch);
  return out;
}
