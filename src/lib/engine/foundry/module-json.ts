/**
 * engine/foundry/module-json.ts — the `module.json` of a book's Foundry
 * module, for "Export as module" (route (b), docs/intake/COMPENDIUM-FOLDERS.md).
 *
 * INTENT
 *   A creator publishing a book wants a module, not world compendia: its
 *   pack ids (`<module>.<pack>`) are the same in every world, so links
 *   survive being shared, and `packFolders` lays the packs out in a folder
 *   named for the book. The manager writes only `module.json` into Foundry's
 *   Data/modules; the GM enables the module and reloads, Foundry makes the
 *   declared packs empty, and the bridge writes the documents into them live,
 *   as it does for world compendia (`modulePackOpen`, then `packWrite`).
 *
 * PURE
 *   No I/O: the brew and, on a second export, the module.json already there
 *   go in; the new module.json comes out. Writing it is
 *   services/foundry-module-export.ts.
 *
 * ID AND VERSION
 *   The id is the creator's on the first module export (default: the
 *   source's `json`, slugged), then locked to module.json's, so links stay.
 *   The version is the dialog's each time (default: module.json's, else
 *   `_meta`, else 1.0.0).
 *
 * WHAT A SECOND EXPORT KEEPS
 *   The id. Anything the creator
 *   added that the manager doesn't make (`manifest`, `download`, `url`,
 *   `description`, `media`, extra flags such as `dnd5e.spellLists`), packs
 *   this export didn't write (a type unticked this time still has its data
 *   on disk).
 */
import {
  brewSource,
  DND5E_VERSION,
  exportableTypes,
  FOUNDRY_TYPES,
} from '#lib/engine/json-renderer/foundry/index.ts';
import { bookColor } from './export-layout.ts';
import {
  EXPORT_FLAG,
  PACK_ORDER,
} from '../../../../foundry-homebrew-bridge/scripts/lib/pack-layout.js';

/** Where the manager marks a module.json it made, and which book it's for. */
export const MODULE_FLAG = 'foundry-homebrew-bridge';

/** The compendia's order in the book's folder, by export key: the bridge's
 * own (`PACK_ORDER`, decision 7), so a module and world compendia
 * line up the same. */
export const MODULE_PACK_ORDER: readonly string[] = PACK_ORDER;

/** Where a pack's export identity sits in its flags, as the bridge marks a
 * world compendium it made (lib/pack-layout.js `EXPORT_FLAG`):
 * `flags["foundry-homebrew-bridge"].export = { source, key, pack }`. `pack` is
 * its id here, so a GM's Duplicate in a world isn't taken for an export's. */
export const PACK_EXPORT_FLAG: string = EXPORT_FLAG;

/** Foundry versions the module declares: 14, as dnd5e 6.1 needs (its
 * system.json asks for 14.367) and the official modules declare
 * (2026-12-15). */
export const MODULE_COMPATIBILITY = { minimum: '14', verified: '14' };

/** What every pack lets players and assistants do, as the official modules do. */
export const MODULE_OWNERSHIP = { PLAYER: 'OBSERVER', ASSISTANT: 'OWNER' };

type DocumentName = 'Item' | 'Actor' | 'JournalEntry' | 'RollTable';

export interface ModulePack {
  name: string;
  label: string;
  path: string;
  type: DocumentName;
  ownership: Record<string, string>;
  system: string;
  flags?: Record<string, unknown>;
}

export interface ModulePackFolder {
  name: string;
  sorting: 'a' | 'm';
  packs: string[];
  color?: string;
  folders?: ModulePackFolder[];
}

export interface ModuleJson {
  id: string;
  title: string;
  description?: string;
  version: string;
  authors: { name: string; url?: string }[];
  compatibility: { minimum: string; verified: string };
  relationships: {
    systems: {
      id: string;
      type: 'system';
      compatibility: { minimum?: string; verified?: string };
    }[];
  };
  packs: ModulePack[];
  packFolders: ModulePackFolder[];
  flags: Record<string, unknown>;
  url?: string;
  manifest?: string;
  download?: string;
  [key: string]: unknown;
}

interface MetaSource {
  json?: string;
  abbreviation?: string;
  full?: string;
  authors?: unknown;
  version?: unknown;
  url?: unknown;
}

/** A Foundry package or pack name: lowercase letters, digits and dashes. */
export const moduleSlug = (text: string): string =>
  text
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

/** The module's id: the book's source `json`, slugged, so it never changes
 * between exports. */
export function moduleId(brew: Record<string, unknown>): string {
  const source = brewSource(brew);
  const id = moduleSlug(source.json || source.abbreviation || '');
  if (!id)
    throw new Error(
      'The file has no _meta.sources entry with a "json" id, so its module has no id.',
    );
  return id;
}

/** dnd5e's minimum: the minor release the exporter's shapes were checked
 * against ("6.1.2" → "6.1.0"). */
export const dnd5eMinimum = (version: string = DND5E_VERSION): string => {
  const [major = '0', minor = '0'] = version.split('.');
  return `${major}.${minor}.0`;
};

/** The pack a brew key's documents go in: its short label, slugged. */
export const modulePackName = (label: string): string => moduleSlug(label);

const orderOf = (key: string): number => {
  const fixed = MODULE_PACK_ORDER.indexOf(key);
  if (fixed >= 0) return fixed;
  const later = FOUNDRY_TYPES.findIndex((t) => t.key === key);
  return MODULE_PACK_ORDER.length + (later < 0 ? 99 : later);
};

/** The brew keys a module export writes: those given, else every one the
 * file holds that the exporter writes; in the module's pack order. */
export function moduleKeys(
  brew: Record<string, unknown>,
  keys?: string[],
): string[] {
  const held = exportableTypes(brew)
    .filter((t) => t.supported)
    .map((t) => t.key);
  const wanted = keys ? held.filter((k) => keys.includes(k)) : held;
  return wanted
    .map((key, i) => ({ key, i }))
    .sort((a, b) => orderOf(a.key) - orderOf(b.key) || a.i - b.i)
    .map((k) => k.key);
}

/** One pack per brew key, with the export's short label and pack flags. A
 * lone book's or adventure's pack is labelled with the book's title, as the
 * official modules label their book. */
export function modulePacks(
  brew: Record<string, unknown>,
  keys: string[],
  id: string,
): ModulePack[] {
  const source = brewSource(brew);
  const title = source.full || source.json;
  const bookLike = keys.filter((k) => k === 'book' || k === 'adventure');
  return keys.flatMap((key) => {
    const writer = FOUNDRY_TYPES.find((t) => t.key === key);
    if (!writer) return [];
    const name = modulePackName(writer.label);
    const flags = {
      ...(writer.pack?.flags ?? {}),
      [MODULE_FLAG]: {
        [PACK_EXPORT_FLAG]: { source: source.json, key, pack: `${id}.${name}` },
      },
    };
    return [
      {
        name,
        label: bookLike.length === 1 && bookLike[0] === key ? title : writer.label,
        path: `packs/${name}`,
        type: writer.documentName,
        ownership: { ...MODULE_OWNERSHIP },
        system: 'dnd5e',
        flags,
      },
    ];
  });
}

const strings = (v: unknown): string[] =>
  Array.isArray(v)
    ? v.filter((s): s is string => typeof s === 'string' && !!s.trim())
    : typeof v === 'string' && v.trim()
      ? [v]
      : [];

/** Every author the file's sources name, once each. */
export function moduleAuthors(
  brew: Record<string, unknown>,
): { name: string }[] {
  const sources = ((brew._meta as { sources?: MetaSource[] })?.sources ??
    []) as MetaSource[];
  const names = [
    ...new Set(sources.flatMap((s) => strings(s.authors).map((n) => n.trim()))),
  ];
  return names.map((name) => ({ name }));
}

const firstSource = (brew: Record<string, unknown>): MetaSource =>
  ((brew._meta as { sources?: MetaSource[] })?.sources ?? [])[0] ?? {};

const isRecord = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === 'object' && !Array.isArray(v);

export interface BuildModuleOptions {
  /** The brew keys this export writes (default: every one the file holds). */
  keys?: string[];
  /** The module.json already in the folder, from an earlier export. */
  existing?: Record<string, unknown> | null;
  /** The id the creator chose on the first module export (default: the
   * source's json, slugged). Ignored once `existing` has one: it's locked. */
  id?: string;
  /** The version from the dialog (default: `defaultModuleVersion`). */
  version?: string;
}

/** A plain slug: what a module id may be. */
export const isModuleSlug = (id: string): boolean =>
  /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id);

/** A semantic version: `1.0.0`, `2.1.0-beta.1`, `1.0.0+build.5`. */
export const isSemver = (v: string): boolean =>
  /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/.test(
    v,
  );

/** A file's own version in the form Foundry takes: "1.12" is 1.12.0, and one
 * with no number in it is 1.0.0. Most homebrew files have only two parts. */
const asSemver = (v: string): string => {
  if (isSemver(v)) return v;
  const parts = /\d+(?:\.\d+)*/.exec(v)?.[0].split('.').map(Number) ?? [1];
  return [0, 1, 2].map((i) => parts[i] ?? 0).join('.');
};

/** The version the dialog starts from: module.json's, else the file's
 * `_meta.sources[0].version`, else 1.0.0. */
export function defaultModuleVersion(
  brew: Record<string, unknown>,
  existing?: Record<string, unknown> | null,
): string {
  const old = isRecord(existing) && typeof existing.version === 'string'
    ? existing.version.trim()
    : '';
  return old || asSemver(strings(firstSource(brew).version)[0]?.trim() || '1.0.0');
}

/**
 * The module.json for `brew`'s book. With `existing` (an earlier export's),
 * what the creator added is kept and packs this export doesn't write stay
 * declared; the manager's own fields are refreshed.
 */
export function buildModuleJson(
  brew: Record<string, unknown>,
  opts: BuildModuleOptions = {},
): ModuleJson {
  const source = brewSource(brew);
  const meta = firstSource(brew);
  const title = source.full || source.json;
  const old = isRecord(opts.existing) ? opts.existing : {};
  const id =
    typeof old.id === 'string' && old.id
      ? old.id
      : opts.id?.trim() || moduleId(brew);
  if (!isModuleSlug(id))
    throw new Error(
      `"${id}" can't be a module id: use lowercase letters, digits and dashes.`,
    );
  const version = opts.version?.trim() || defaultModuleVersion(brew, old);
  if (!isSemver(version))
    throw new Error(`"${version}" isn't a version like 1.0.0.`);
  const fileUrl = strings(meta.url)[0];

  const fresh = modulePacks(brew, moduleKeys(brew, opts.keys), id);
  const freshNames = new Set(fresh.map((p) => p.name));
  const kept = (Array.isArray(old.packs) ? old.packs : []).filter(
    (p): p is ModulePack =>
      isRecord(p) && typeof p.name === 'string' && !freshNames.has(p.name),
  );
  const keyOf = (p: ModulePack): string => packKey(p) ?? '';
  const packs = [...fresh, ...kept]
    .map((p, i) => ({ p, i }))
    .sort((a, b) => orderOf(keyOf(a.p)) - orderOf(keyOf(b.p)) || a.i - b.i)
    .map(({ p }) => p);

  const oldFlags = isRecord(old.flags) ? old.flags : {};
  const oldDnd5e = isRecord(oldFlags.dnd5e) ? oldFlags.dnd5e : {};
  const oldBooks = isRecord(oldDnd5e.sourceBooks) ? oldDnd5e.sourceBooks : {};
  const abbreviation = source.abbreviation || source.json;
  const authors = moduleAuthors(brew);
  const oldAuthors = Array.isArray(old.authors) ? old.authors : [];

  return {
    ...old,
    id,
    title,
    ...(typeof old.description === 'string'
      ? {}
      : { description: `${title}, exported from the 5e Homebrew Manager.` }),
    version,
    authors: (authors.length
      ? authors
      : oldAuthors) as ModuleJson['authors'],
    compatibility: { ...MODULE_COMPATIBILITY },
    relationships: {
      ...(isRecord(old.relationships) ? old.relationships : {}),
      systems: [
        {
          id: 'dnd5e',
          type: 'system',
          compatibility: { minimum: dnd5eMinimum(), verified: DND5E_VERSION },
        },
      ],
    },
    packs,
    packFolders: [
      {
        name: title,
        sorting: 'm',
        color: bookColor(source.json),
        packs: packs.map((p) => p.name),
      },
    ],
    flags: {
      ...oldFlags,
      dnd5e: {
        ...oldDnd5e,
        sourceBooks: { ...oldBooks, [abbreviation]: title },
      },
      [MODULE_FLAG]: { book: source.json },
    },
    ...(fileUrl && typeof old.url !== 'string' ? { url: fileUrl } : {}),
  };
}

/** The export key a pack is marked with; null for one the creator added. */
export function packKey(p: ModulePack): string | null {
  const mark = isRecord(p.flags) ? p.flags[MODULE_FLAG] : null;
  const id = isRecord(mark) ? mark[PACK_EXPORT_FLAG] : null;
  return isRecord(id) && typeof id.key === 'string' ? id.key : null;
}

/** The collection id of each brew key's pack: `<module>.<pack>`. */
export function modulePackIds(module: ModuleJson): Record<string, string> {
  const out: Record<string, string> = {};
  for (const p of module.packs) {
    const key = packKey(p);
    if (key) out[key] = `${module.id}.${p.name}`;
  }
  return out;
}

/** module.json as Foundry's own packages write it: two-space JSON. */
export const moduleJsonText = (module: ModuleJson): string =>
  `${JSON.stringify(module, null, 2)}\n`;
