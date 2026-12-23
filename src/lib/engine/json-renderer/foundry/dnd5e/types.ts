// Generated copy, edits will be replaced.
/**
 * src/foundry/dnd5e/types.ts — the Foundry exporter's inputs and outputs.
 */
import type { Entity } from '../entity.ts';
import type { SpellReading } from '../read/spell.ts';

/** One item or actor the world has, as the bridge reports it. */
export interface CompendiumEntry {
  /** "Compendium.dnd5e.spells24.Item.<id>", or "Item.<id>" for one in the
   * world's sidebar. */
  uuid: string;
  name: string;
  /** The item type: "spell", "weapon", "equipment"…; an actor's: "npc". */
  type: string;
  /** dnd5e's subtype (an item's `system.type.value`: a feat's "feat" or
   * "class"; a creature's type), when the bridge reports it. */
  subtype?: string;
  /** Where it is, which decides what a link lands on when several match:
   * a compendium (the default when absent: the source of truth), then an
   * entry imported into the world's sidebar ("world"), then one of the
   * world's actors ("actor"), which may hold overrides and fall behind. */
  origin?: 'compendium' | 'world' | 'actor';
  /** A world actor copied from a compendium (`_stats.compendiumSource`):
   * among the world's actors it wins over one made in the world. */
  copied?: boolean;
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
   * a creature casts, the gear it carries. Actors (type "npc"), when the
   * bridge reports them, let a journal link a creature the file lacks. With
   * the export's world option the world's own items and actors are here
   * too, tagged by `origin`. */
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
  /** A creature's legendary group by name and source (`exportForFoundry`
   * sets it from the file and the files loaded with it). */
  findLegendaryGroup?: (name: string, source: string) => Entity | undefined;
  /** Whether the exported file (or a file loaded with it) has this record,
   * so a link to it points at the export's own compendium
   * (`exportForFoundry` sets it). */
  hasRecord?: (prop: string, name: string, source: string) => boolean;
  /** The exported file's records of a prop, `_copy` applied (a copy keeps
   * `_isCopy`); `exportForFoundry` sets it. */
  records?: (prop: string) => Entity[];
  /** Art for a document, when the caller has some; dnd5e's default otherwise. */
  img?: {
    spell?: (r: SpellReading) => string | undefined;
    /** A site image's URL from its path in the site's data
     * ("decks/…/card.webp"), when the caller hosts the site's images (as
     * `siteImageHref` does); a deck's card faces need it. */
    site?: (path: string) => string | undefined;
  };
  /** The dnd5e item type the record's side data asks for (`type`, the
   * import tool's field: "consumable"), which the item writer writes it
   * as. `exportForFoundry` sets it for each record. */
  sideDataType?: string;
  /** Whether the record's side data gives it activities, so the item
   * writer adds no "Use" of its own beside them. Set with `sideDataType`. */
  sideDataActivities?: boolean;
  /** Its side data adds activities to ours: they say how it is used, so a
   * plain "Use" for want of any isn't wanted, but its text is still read. */
  sideDataAdds?: boolean;
}

/**
 * Which source record a document was written from, keyed as the file's
 * side data names records (`read/side-data.ts` `matchKeys`): name and
 * source, plus the class, subclass and level for a class or subclass
 * feature, the species for a species trait, the background for a
 * background's feature. Serialisable, and the same on every export of the
 * same record, so the manager's intake keeps its state and side data by it.
 */
export interface RecordKey {
  /** The record's array: "spell", "classFeature", "raceFeature"… */
  prop: string;
  name: string;
  source: string;
  className?: string;
  classSource?: string;
  level?: number;
  subclassShortName?: string;
  subclassSource?: string;
  raceName?: string;
  raceSource?: string;
  backgroundName?: string;
  backgroundSource?: string;
}

/** The kinds of gap (`gaps.ts` `GAP_KINDS` says which are the model's work). */
export type GapKind =
  | 'prose-activity'
  | 'category'
  | 'uses'
  | 'duration'
  | 'condition'
  | 'advancement-prose'
  | 'scaling'
  | 'damage-unread'
  | 'activity-mismatch'
  | 'hp-formula'
  | 'activity-config'
  | 'world'
  | 'dnd5e-limit'
  | 'side-data'
  | 'exporter';

/** Something a document's record says that the document doesn't carry. */
export interface ExportGap {
  kind: GapKind;
  /** What's missing, in words ("Bite: no activity, …" on a creature). */
  text: string;
  /** The sentence of the description that says it. */
  quote?: string;
}

/**
 * One thing code read from an item's text, not from its record's fields: a
 * set phrase of the rules ("each creature in a 30-foot Cone must make a DC 15
 * Dexterity saving throw"). The intake asks the model whether each is right
 * (2026-12-22, decision 97), even on a document with no gaps. It is
 * the exporter's to say and never goes into the Foundry document.
 */
export interface TextReading {
  /**
   * What was written:
   *   - `save`, `check`, `healing`, `use`: an activity (`activity`);
   *   - `damage`: damage beyond the weapon's own, in its attack, in a second
   *     attack named for when it applies, or in the ammunition's own damage;
   *     or an attack the text states in full, with its own bonus and damage;
   *   - `effect`: a benefit its bearer has, or its user for a time, as
   *     changes of an effect (`effect`);
   *   - `uses`: how often it can be used, or how many there are (`field`);
   *   - `type`: what kind of item it is (`field`).
   */
  what:
    | 'save'
    | 'check'
    | 'healing'
    | 'use'
    | 'damage'
    | 'effect'
    | 'uses'
    | 'type';
  /** The id of the activity it is, or is in. */
  activity?: string;
  /** The id of the effect it is in. */
  effect?: string;
  /** The field it is, when it is neither: "system.uses", "type". */
  field?: string;
  /** The sentence it was read from, as printed. */
  quote: string;
  /** What the text doesn't say and code filled in ("the text gives no DC:
   * the bearer's own, by Strength"). */
  assumed?: string;
}

/** One document, ready for the bridge to write. */
export interface ExportedDocument {
  name: string;
  /** Foundry document data (`toObject()` shape) with a stable `_id`. */
  data: Record<string, unknown> & { _id: string };
  /** What the exporter couldn't carry over, for the report. */
  notes: string[];
  /**
   * The record it was written from, for the file's side data
   * (`dnd5e/side-data.ts`): its kind ("spell", "classFeature",
   * "raceFeature"…) and the record, or the keys that name it. `also`: other
   * names it goes by (a subrace's trait under its base race).
   * `exportForFoundry` removes it once the side data is merged.
   */
  origin?: { prop: string; record: Entity; also?: Entity[] };
  /** The record it was written from (`exportForFoundry` sets it from
   * `origin`); missing on documents that aren't one record's (a book's
   * chapter, a table group). */
  record?: RecordKey;
  /** What its record says that it doesn't carry, structured for the
   * intake's gate (`gaps.ts`); `exportForFoundry` sets it on every
   * document, its notes among them. */
  gaps?: ExportGap[];
  /** What was read from its text, for the intake to check (items). Only
   * what the finished document still has: a reading whose activity or
   * effect the file's side data replaced is dropped. */
  fromText?: TextReading[];
  /**
   * The picture its file shows with it, to be its icon (items): the web
   * address to copy, and where the copy goes in Foundry's data folder
   * (`pictures.ts`). `data.img` isn't set until the host has copied it and
   * calls `usePictures`.
   */
  picture?: { url: string; path: string };
  /**
   * Its folder inside the compendium, outermost first ("Wizard", "Class
   * Features"). A writer may set it (a book when the file has several);
   * otherwise `folders.ts` sets it from the compendium's layout, and
   * `data.folder` to the folder's id.
   */
  folder?: string[];
}

/** A Folder document inside a compendium (`folders.ts`), made by the bridge
 * before the documents in it. */
export interface PackFolder {
  /** Stable: the file's source, the compendium's key and the path. */
  _id: string;
  name: string;
  /** The compendium's document type: a folder holds only that. */
  type: 'Item' | 'Actor' | 'JournalEntry' | 'RollTable';
  /** The parent folder's id, or null at the compendium's top level. */
  folder: string | null;
  /** "a": its contents by name. */
  sorting: 'a' | 'm';
  /** Its place among its siblings. */
  sort: number;
  color: string | null;
}

/** One compendium's worth of documents. */
export interface ExportedPack {
  /** The brew key the documents came from: `spell`, `monster`, … */
  key: string;
  /** "Spells", "Creatures": what the report and the compendium label call them. */
  label: string;
  documentName: 'Item' | 'Actor' | 'JournalEntry' | 'RollTable';
  documents: ExportedDocument[];
  /** The folders its documents sit in, parents first (`folders.ts`). */
  folders?: PackFolder[];
  /** Its folders keep the order their documents come in and sort what
   * they hold by hand (`sorting: "m"`, each document's `sort`), as a
   * book's chapters do; otherwise a folder's subfolders sort by name. */
  foldersInOrder?: boolean;
  /** Flags for the compendium itself, as a module's `packs[].flags` has
   * them: a book's `{ dnd5e: { display: "table-of-contents" } }` makes
   * dnd5e show it as a book. The bridge sets them on the compendium. */
  flags?: Record<string, unknown>;
}

export interface FoundryExport {
  packs: ExportedPack[];
  /** Brew keys with entries this exporter can't write yet, and how many. */
  unsupported: { key: string; count: number }[];
  /** Entries that failed to export, with why. */
  failed: { key: string; name: string; error: string }[];
}
