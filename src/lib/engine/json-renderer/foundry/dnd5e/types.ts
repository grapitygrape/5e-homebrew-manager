// Generated copy, edits will be replaced.
/**
 * src/foundry/dnd5e/types.ts — the Foundry exporter's inputs and outputs.
 */
import type { Entity } from '../entity.ts';
import type { SpellReading } from '../read/spell.ts';

/** One item in one of the world's compendia, as the bridge reports it. */
export interface CompendiumEntry {
  /** "Compendium.dnd5e.spells24.Item.<id>". */
  uuid: string;
  name: string;
  /** The item type: "spell", "weapon", "equipment"… */
  type: string;
  /** dnd5e's rules version, "2014" or "2024", when the item says. */
  rules?: string;
  /** A spell's level. */
  level?: number;
  /** "system", "module" or "world": a system's own compendium comes first. */
  packageType?: string;
  /** It sits inside a container item (a pack's copy of its gear): a link
   * prefers the item on its own. */
  contained?: boolean;
}

/** What the target world reports about itself, so an export uses only what it knows. */
export interface FoundryWorldInfo {
  system?: string;
  systemVersion?: string;
  /** dnd5e spell properties the world knows (CONFIG.DND5E.validProperties.spell). */
  spellProperties?: string[];
  /** Status effect ids the world knows (CONFIG.statusEffects). */
  statuses?: string[];
  /** Status id → its icon, so a condition effect shows the world's own icon. */
  statusIcons?: Record<string, string>;
  /** The items in the world's Item compendia, for links to them: the spells
   * a creature casts, the gear it carries. */
  compendium?: CompendiumEntry[];
}

export interface FoundryExportContext {
  /** The brew's source, as `_meta.sources[]` names it. */
  source: { json: string; abbreviation: string; full: string };
  /** dnd5e's rules version for `system.source.rules`. */
  rules: '2014' | '2024';
  world?: FoundryWorldInfo;
  /**
   * Brew key → the collection id of the compendium its documents go to
   * (`world.my-book-classes`). Documents that link to each other (a class's
   * advancement granting its features) need it; without it a link points at
   * `world.unlinked` and the document says so in its notes.
   */
  packs?: Record<string, string>;
  /**
   * How a creature's spells and gear get onto it (decision 38): `links`
   * points at the world's compendia (`world.compendium`), copying only what
   * they lack; `copies` writes every one onto the creature. Default links.
   */
  references?: 'links' | 'copies';
  /** A spell's record by name and source, for copies (`exportForFoundry`
   * sets it from the file and the files loaded with it). */
  findSpell?: (name: string, source: string) => Entity | undefined;
  /** An item's or base item's record by name and source, for a creature's
   * gear when copying (`exportForFoundry` sets it like `findSpell`). */
  findItem?: (name: string, source: string) => Entity | undefined;
  /** Whether the exported file (or a file loaded with it) has this record,
   * so a link to it points at the export's own compendium
   * (`exportForFoundry` sets it). */
  hasRecord?: (prop: string, name: string, source: string) => boolean;
  /** Art for a document, when the caller has some; dnd5e's default otherwise. */
  img?: { spell?: (r: SpellReading) => string | undefined };
}

/** One document, ready for the bridge to write. */
export interface ExportedDocument {
  name: string;
  /** Foundry document data (`toObject()` shape) with a stable `_id`. */
  data: Record<string, unknown> & { _id: string };
  /** What the exporter couldn't carry over, for the report. */
  notes: string[];
}

/** One compendium's worth of documents. */
export interface ExportedPack {
  /** The brew key the documents came from: `spell`, `monster`, … */
  key: string;
  /** "Spells", "Creatures": what the report and the compendium label call them. */
  label: string;
  documentName: 'Item' | 'Actor' | 'JournalEntry' | 'RollTable';
  documents: ExportedDocument[];
}

export interface FoundryExport {
  packs: ExportedPack[];
  /** Brew keys with entries this exporter can't write yet, and how many. */
  unsupported: { key: string; count: number }[];
  /** Entries that failed to export, with why. */
  failed: { key: string; name: string; error: string }[];
}
