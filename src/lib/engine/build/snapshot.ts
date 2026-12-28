/**
 * engine/build/snapshot.ts — the saved Foundry version of a built source
 * (design stage 6): the brew with the intake overlay applied, exported with
 * no world, as the files of one folder. Pure; services/foundry-snapshot.ts
 * writes them.
 *
 * FILES
 *   <pack key>.json  one per compendium: its documents, and the folders they
 *                    sit in (`documents[].folder` names one's id).
 *   manifest.json    what the snapshot is and what is in it.
 *
 * LINKS
 *   Compendium ids are the ones a module export would use
 *   (`<module>.<pack>`, engine/foundry/module-json.ts), so a document that
 *   links to another of the book's keeps a link that holds once the book is
 *   a module. Creatures' spells and gear are copied onto them: with no
 *   world there are no compendia to link to.
 *
 * EDITS
 *   The values taken from Foundry (engine/foundry/saved-edits.ts) are in it, as
 *   they are in what a send writes. One that no longer fits is in the notes.
 */
import { buildModuleJson, modulePackIds, moduleId } from '../foundry/module-json.ts';
import { applyEdits, type SavedEdit } from '../foundry/saved-edits.ts';
import { applyIntakeOverlay, type IntakeOverlay } from '../intake/overlay.ts';
import { brewRules, brewSource, DND5E_VERSION, exportForFoundry } from '../json-renderer/foundry/index.ts';
import type { Obj } from '#lib/util.ts';

export interface SnapshotOptions {
  /** The site data files the brew's copies name a base in. */
  siteFiles?: unknown[];
  /** The site files the brew needs could not all be read: copies of official records may be missing. */
  siteDataMissing?: boolean;
  /** When it was made (ISO time). */
  at: string;
  /** What made it: "5e Homebrew Manager 1.2.3". */
  exporter: string;
  /** The edits saved from Foundry. */
  edits?: readonly SavedEdit[];
}

export interface SnapshotFile {
  name: string;
  text: string;
}

export interface SnapshotManifest {
  source: string;
  rules: '2014' | '2024';
  dnd5e: string;
  exporter: string;
  at: string;
  moduleId: string;
  packs: { key: string; id: string; count: number }[];
  /** What the exporter could not carry over or skipped, one line each. */
  notes: string[];
}

const jsonText = (value: unknown): string => `${JSON.stringify(value, null, 2)}\n`;

/** The snapshot's files for `brew`: one per compendium, then the manifest. */
export function snapshotFiles(brew: Obj, overlay: IntakeOverlay | null, opts: SnapshotOptions): SnapshotFile[] {
  const applied = overlay ? applyIntakeOverlay(brew, overlay).brew : brew;
  const source = brewSource(applied);
  const ids = modulePackIds(buildModuleJson(applied));
  const built = exportForFoundry(
    applied,
    { source, rules: brewRules(applied), references: 'copies', packs: ids },
    { types: Object.keys(ids), siteFiles: opts.siteFiles ?? [], folders: true },
  );

  const { packs: edited, aside } = applyEdits(built.packs, opts.edits ?? [], ids);

  const files: SnapshotFile[] = [];
  const packs: SnapshotManifest['packs'] = [];
  const notes: string[] = [];
  for (const pack of edited) {
    files.push({
      name: `${pack.key}.json`,
      text: jsonText({
        key: pack.key,
        label: pack.label,
        documentName: pack.documentName,
        ...(pack.flags ? { flags: pack.flags } : {}),
        folders: pack.folders ?? [],
        documents: pack.documents.map((d) => d.data),
      }),
    });
    packs.push({ key: pack.key, id: ids[pack.key] ?? '', count: pack.documents.length });
    for (const d of pack.documents) for (const n of d.notes) notes.push(`${d.name}: ${n}`);
  }
  for (const e of aside) notes.push(`${e.heading}: the ${e.what} saved from Foundry isn't in it, as the file has changed there since`);
  if (opts.siteDataMissing) notes.push("The site data could not be read, so copies of official records may be missing or incomplete.");
  for (const f of built.failed) notes.push(`${f.name}: not exported (${f.error})`);
  for (const u of built.unsupported) notes.push(`${u.key}: ${u.count} entr${u.count === 1 ? 'y' : 'ies'} the exporter can't write yet`);

  const manifest: SnapshotManifest = {
    source: source.json,
    rules: brewRules(applied),
    dnd5e: DND5E_VERSION,
    exporter: opts.exporter,
    at: opts.at,
    moduleId: moduleId(applied),
    packs,
    notes,
  };
  files.push({ name: 'manifest.json', text: jsonText(manifest) });
  return files;
}
