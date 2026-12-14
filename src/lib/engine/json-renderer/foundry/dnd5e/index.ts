// Generated copy, edits will be replaced.
/**
 * src/foundry/dnd5e/index.ts — a homebrew file as Foundry (dnd5e) documents.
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
 *   bridge-sized commands. A family whose documents link to each other (a
 *   class, its subclasses and their features) has one writer for the whole
 *   file (`writeAll`) and one compendium; `covers` names its other brew keys.
 *
 * REUSE NOTES
 *   - Pure: the caller reads the file and talks to the bridge.
 *   - `_copy` parents outside the file come in through `resolve`; without it a
 *     copy whose parent isn't in the file is reported as failed.
 */
import { copyFinder, resolveCopy, type Rec } from '../../core/copy.ts';
import type { Entity } from '../entity.ts';
import { CLASS_KEYS, classesToFoundry } from './class.ts';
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
  /** One entity at a time. */
  write?: (entity: Entity, ctx: FoundryExportContext) => ExportedDocument;
  /** The whole file at once, for a family whose documents link to each other. */
  writeAll?: (
    brew: Record<string, unknown>,
    ctx: FoundryExportContext,
  ) => { documents: ExportedDocument[]; failed: FoundryExport['failed'] };
  /** Other brew keys whose entries go in this writer's compendium. */
  covers?: string[];
  /** The keys the dialog counts (default: all of them); features ride along with their class. */
  counts?: string[];
}

const count = (brew: Record<string, unknown>, key: string): number =>
  Array.isArray(brew[key]) ? (brew[key] as unknown[]).length : 0;

/** How many entries of a writer's keys a file has. */
const writerCount = (
  brew: Record<string, unknown>,
  t: FoundryTypeWriter,
  keys = [t.key, ...(t.covers ?? [])],
): number => keys.reduce((n, k) => n + count(brew, k), 0);

/** Every brew key some writer handles. */
const supportedKeys = (): Set<string> =>
  new Set(FOUNDRY_TYPES.flatMap((t) => [t.key, ...(t.covers ?? [])]));

/** Every site type the Foundry exporter writes, in the order they're written. */
export const FOUNDRY_TYPES: FoundryTypeWriter[] = [
  {
    key: 'spell',
    label: 'Spells',
    documentName: 'Item',
    write: spellToFoundry,
  },
  {
    key: 'class',
    label: 'Classes',
    documentName: 'Item',
    writeAll: classesToFoundry,
    covers: CLASS_KEYS.filter((k) => k !== 'class'),
    counts: ['class', 'subclass'],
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
  const supported = supportedKeys();
  for (const writer of FOUNDRY_TYPES) {
    if (opts.types && !opts.types.includes(writer.key)) continue;
    if (writer.writeAll) {
      if (!writerCount(brew, writer, writer.counts)) continue;
      const out = writer.writeAll(brew, ctx);
      failed.push(...out.failed);
      packs.push({
        key: writer.key,
        label: writer.label,
        documentName: writer.documentName,
        documents: out.documents,
      });
      continue;
    }
    const write = writer.write;
    if (!write) continue;
    const list = Array.isArray(brew[writer.key])
      ? (brew[writer.key] as Entity[])
      : [];
    if (!list.length) continue;
    // A base in the file (itself copied first, as upstream does).
    const own = copyFinder<Rec>({ [writer.key]: list as Rec[] });
    const documents: ExportedDocument[] = [];
    for (const raw of list) {
      const name = String(raw.name ?? '?');
      try {
        let entity = raw;
        if (raw._copy) {
          const copy = raw._copy as { name?: string; source?: string };
          entity = own(String(copy.name), String(copy.source), writer.key)
            ? (resolveCopy(raw as Rec, own, { prop: writer.key }) as Entity)
            : (opts.resolve?.(raw, writer.key) ?? raw);
          if (entity._copy)
            throw new Error(
              `copies ${String((raw._copy as Entity).name)}, which isn't in this file`,
            );
        }
        documents.push(write(entity, ctx));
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
  const out = FOUNDRY_TYPES.filter((t) => writerCount(brew, t)).map((t) => ({
    key: t.key,
    label: t.label,
    count: writerCount(brew, t, t.counts),
    supported: true,
  }));
  const supported = supportedKeys();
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
