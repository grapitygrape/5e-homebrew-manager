/**
 * engine/foundry/types.ts — the wire contract between the manager and the
 * `foundry-homebrew-bridge` Foundry module.
 *
 * INTENT
 *   A Foundry module is client-side ESM: it runs in the browser, not in
 *   Foundry's Node server, and Foundry exposes no HTTP API for pack contents
 *   (v11+ packs are server-side LevelDB behind an authenticated socket). So the
 *   manager cannot call Foundry — the bridge calls *out* to the manager and
 *   holds an SSE stream open. These types are the only thing both sides share.
 *
 *   Keep this file dependency-free and framework-free. The Foundry module
 *   (foundry-homebrew-bridge/scripts/bridge.js and search.js) builds these shapes
 *   by hand, so if you change a field here, change it there.
 *
 * PROTOCOL
 *   1. bridge  → GET  /api/foundry/stream?…      (SSE; stays open)
 *      manager → event: hello  { clientId }
 *      manager → event: ping   {}                (keepalive, every 25s)
 *   2. UI      → POST /api/foundry/check         { file, clientId? }
 *      manager → event: query  FoundryQuery      (pushed down the stream)
 *   3. bridge  → POST /api/foundry/result        BridgeResult
 *      manager → resolves the pending check, returns FoundryReport to the UI
 *   4. UI      → POST /api/foundry/open          { clientId, uuid }
 *      manager → event: command FoundryCommand   (same stream, same result POST)
 *   5. UI      → POST /api/foundry/scan          { clientId, scope, rules }
 *      bridge  → BridgeResult { hits }           (a command, with a longer timeout)
 *   6. UI      → POST /api/foundry/replace       { clientId, uuid, rule }
 *   7. UI      → POST /api/foundry/rules         { clientId, rules }
 *      sent on its own for every newly connected world (state/foundry.svelte.ts)
 *   8. bridge  → POST /api/foundry/state         { clientId, state }
 *      after hello and whenever the world's enforcement settings change
 *   9. site browser → sendTargets / send commands (src-tauri/src/site_browser.rs)
 *      desktop app only; these never come over HTTP
 *  10. UI      → POST /api/foundry/blocklist     { clientId, rules }
 *      sent by the Blocklist page's Deploy, to every world that can take it
 *  11. UI      → POST /api/foundry/neptunium     { clientId }
 *      the server works out the settings from its config; sent once per newly
 *      connected world (state/foundry.svelte.ts)
 *  12. Lists page → listTargets / listSend commands (docs/LISTS-PLAN.md)
 *      the pure rules are foundry-homebrew-bridge/scripts/lib/list-send.js
 *  13. Browse Foundry → catalogPacks, then catalogRows per slice
 *      the rows are foundry-homebrew-bridge/scripts/lib/catalog.js
 *  14. Export to Foundry → pictureCopy, again for what it answers as `left`
 *      the rules are foundry-homebrew-bridge/scripts/lib/pictures.js
 *  15. The editor's Foundry tab → findCopies, packRead, and packWrite's `remove`
 *      what a copy is: foundry-homebrew-bridge/scripts/lib/copies.js
 *
 *   A refused stream gets a readable 403 (CORS headers included), so the
 *   module can tell "not allowed" from "not running".
 */

import type { NeptuniumSettings } from './neptunium-settings.ts';
import type { ListEntry, ListKind } from '../shop-list.ts';
import type { FoundryWorldInfo } from '../json-renderer/foundry/dnd5e/types.ts';

/** What a module can do beyond `query`, sent in the handshake as `features`. */
export const BRIDGE_FEATURES = {
  open: 'open',
  scan: 'scan',
  replace: 'replace',
  /** Stores the mappings and reports its enforcement state (module 1.3.0). */
  rules: 'rules',
  /** Takes sends from the site browser (module 1.4.0). */
  send: 'send',
  /** Sets Neptunium's World Content Blocklist from content-blocklist.json. */
  blocklist: 'blocklist',
  /** Sets Neptunium's data source settings (deploy-modules/foundry-neptunium). */
  neptunium: 'neptunium',
  /** Shows the defaults gist's name for Neptunium in its messages (state/radioactive). */
  name: 'name',
  /** Says where a list from the Lists page could go (module 1.5.0). */
  listTargets: 'listTargets',
  /** Sends an items list, or with dryRun says what sending would do (module 1.6.0). */
  listSend: 'listSend',
  /** Sells a list's spells on a merchant as Item Piles services (module 1.7.0). */
  listServices: 'listServices',
  /** Sends spells lists and creatures lists, and the site browser sends to NPCs and vehicles (module 1.8.0). */
  listSpells: 'listSpells',
  listCreatures: 'listCreatures',
  /** Writes documents the manager's exporters built into a world compendium (worldInfo, packOpen, packWrite; module 1.11.0; copying the compendium items an export names, 1.13.0; feats and contained items in the compendium list, 1.13.1; folders, 1.15.0, reported by packOpen's `makesFolders`). */
  packWrite: 'packWrite',
  /** Finds an export's compendium by book source and type key, with a short label, laid out in the book's folder (packOpen's `source`/`key`; module 1.16.0). */
  packLayout: 'packLayout',
  /** Says the name of a book's sidebar folder, and renames it (bookFolder, packOpen's `renameFolder`; module 1.19.0). */
  bookFolder: 'bookFolder',
  /** Opens a module's compendium by id for "Export as module" (modulePackOpen; module 1.16.0). */
  modulePacks: 'modulePacks',
  /** Copies an export's pictures into Foundry's data folder (pictureCopy; module 1.17.0). */
  pictureCopy: 'pictureCopy',
  /** Finds every document in the world with an entry's name (findCopies; module 1.20.0). */
  findCopies: 'findCopies',
  /** Reads a compendium's documents back, and gives others in the form Foundry has them (packRead); packWrite's `remove` deletes (module 1.20.0). */
  packRead: 'packRead',
  /** packRead also reads the world's own items and actors (pack `world:Item` or `world:Actor`; module after 1.20.0). */
  worldRead: 'worldRead',
  /** packWrite also updates them, in place (module after 1.20.0). */
  worldWrite: 'worldWrite',
  /** Lists every compendium and world item and actor for Browse Foundry (catalogPacks, catalogRows; module 1.14.0). */
  catalog: 'catalog',
  /** Reads a document back as list entries for Import from Foundry (module 1.9.0). */
  listRead: 'listRead',
  /** Sends a spells list to a dnd5e spell list page, new or existing (module 1.9.0). */
  listSpellPages: 'listSpellPages',
  /** Sends a table list to a RollTable, new or existing (module 1.9.0); any list from 1.10.0. */
  listTables: 'listTables',
  /** Makes a new folder, compendium, spell list or roll table on send, named by `newName` (module 1.10.0). */
  listCreate: 'listCreate',
  /** Sends a creatures list to an Item's transform or summon activity, and makes a new encounter or a feature with such an activity on send (module 1.18.0). */
  listActivities: 'listActivities',
  /** Makes a new merchant on send; only sent by a world with Item Piles or Peddler active (module 1.18.0). */
  listMerchants: 'listMerchants',
} as const;

/** Which Foundry document collection a homebrew type maps onto. */
export type FoundryDocClass = 'Item' | 'Actor';

/** One homebrew entity we want to look for in Foundry. */
export interface Candidate {
  /** Stable within a request: `${type}:${index}`. */
  id: string;
  /** Site array key — item, spell, feat, subclassFeature, … */
  type: string;
  name: string;
  /** Homebrew source abbreviation (from the entity, else `_meta.sources[0].json`). */
  source: string;
  /**
   * Every name for `source` the file declares: the json id, its abbreviation
   * and full title from `_meta.sources`. Compared with a match's `sourceIds`.
   */
  sourceNames: string[];
  docClass: FoundryDocClass;
  /**
   * Preferred Foundry subtype(s), e.g. `['spell']`. A match of another subtype
   * is still reported, flagged `typeMatch: false` — that's usually a real bug
   * (a spell imported as a feat), not noise.
   */
  expect: string[];
}

/** How a Foundry document was tied to a candidate. */
export type MatchKind = 'exact' | 'normalized' | 'fuzzy';

/** One Foundry document that matched, plus the three completeness checks. */
export interface FoundryMatch {
  uuid: string;
  name: string;
  /** Foundry subtype: 'weapon', 'spell', 'feat', 'npc', … */
  docType: string;
  /** Pack collection id (`my-items.gear`) or the literal `world`. */
  pack: string;
  packLabel: string;
  matchKind: MatchKind;
  /** 0–1. Exactly 1 for `exact`. */
  score: number;
  /** Is `docType` in the candidate's `expect` list? (true when `expect` is empty) */
  typeMatch: boolean;

  // --- the three checks -----------------------------------------------------
  img: string;
  /** img set and not a Foundry placeholder (`icons/svg/…`). */
  hasImage: boolean;
  /** Description survives HTML-stripping with non-whitespace left. */
  hasDescription: boolean;
  descriptionChars: number;
  /** dnd5e `system.activities` entry count. 0 for systems without activities. */
  activityCount: number;
  /** Activity `type`s present, e.g. ['attack','damage']. */
  activityTypes: string[];

  /** dnd5e `system.source.book`/`.custom`, when the system records one. */
  source: string;
  /**
   * Every source id on the document: Neptunium's source flag,
   * `system.source.book` and `.custom`. Absent from modules before 1.1.0.
   */
  sourceIds?: string[];
  /**
   * Does the document's source agree with the homebrew's? Set by the report,
   * not the bridge. null when either side records no source.
   */
  sourceMatch?: boolean | null;
}

/** The bridge's answer for one candidate. */
export interface CandidateResult {
  id: string;
  matches: FoundryMatch[];
}

/** What the manager pushes down the SSE stream. */
export interface FoundryQuery {
  requestId: string;
  candidates: Candidate[];
  options: {
    fuzzy: boolean;
    /** 0–1. A fuzzy match below this score is discarded. */
    fuzzyThreshold: number;
    /** Cap on matches returned per candidate. */
    maxMatches: number;
  };
}

/** An action pushed down the stream, answered with a BridgeResult. */
export type FoundryCommand =
  | PingCommand
  | OpenCommand
  | ScanCommand
  | ReplaceCommand
  | RulesCommand
  | SendTargetsCommand
  | SendCommand
  | BlocklistCommand
  | NeptuniumCommand
  | NameCommand
  | ListTargetsCommand
  | ListSendCommand
  | ListReadCommand
  | WorldInfoCommand
  | PackOpenCommand
  | BookFolderCommand
  | PackWriteCommand
  | PackReadCommand
  | FindCopiesCommand
  | CatalogPacksCommand
  | CatalogRowsCommand
  | ModulePackOpenCommand
  | PictureCopyCommand;

/** A command as the caller writes it; the transport adds `requestId`. */
export type FoundryCommandInput = FoundryCommand extends infer C
  ? C extends FoundryCommand
    ? Omit<C, 'requestId'>
    : never
  : never;

/**
 * Is the world still answering? Any reply counts, so a module too old to know
 * `ping` (it answers "Unknown command") is still alive.
 */
export interface PingCommand {
  requestId: string;
  action: 'ping';
}

export interface OpenCommand {
  requestId: string;
  /** Open the document's sheet in the GM's Foundry tab. */
  action: 'open';
  uuid: string;
}

/** Look through the world's actors and items for superseded content. */
export interface ScanCommand {
  requestId: string;
  action: 'scan';
  scope: ScanScope;
  rules: ScanRule[];
}

/** Swap one actor's item for its replacement, and carry its slot over. */
export interface ReplaceCommand {
  requestId: string;
  action: 'replace';
  uuid: string;
  rule: ScanRule;
}

/** Store the mappings in the world, so every client can enforce them on import. */
export interface RulesCommand {
  requestId: string;
  action: 'rules';
  rules: ScanRule[];
}

/** One rule as Neptunium stores it: the site's blocklist row. */
export interface WorldBlocklistRule {
  displayName: string;
  hash: string;
  category: string;
  source: string;
  isAuto: boolean;
}

/**
 * Replace Neptunium's World Content Blocklist with these rules. The module
 * keeps Neptunium's own auto-managed rows and answers `{ count, changed }`.
 */
export interface BlocklistCommand {
  requestId: string;
  action: 'blocklist';
  rules: WorldBlocklistRule[];
}

/**
 * Set Neptunium's config values, `{ group: { key: value } }`. The module
 * writes only keys it knows, asks the GM to reload, and answers `{ updated }`.
 */
export interface NeptuniumCommand {
  requestId: string;
  action: 'neptunium';
  settings: NeptuniumSettings;
}

/** Show `name` wherever the module's messages say Neptunium. Answers `{ name }`. */
export interface NameCommand {
  requestId: string;
  action: 'name';
  name: string;
}

/** A Rivet packet as the site fires it: `rivet.send`'s event detail. */
export interface RivetPacket {
  type: string;
  data?: unknown;
}

/** Which actors could take these packets. `packets` carry only what the rules read. */
export interface SendTargetsCommand {
  requestId: string;
  action: 'sendTargets';
  packets: { type: string; page?: string }[];
}

/** Import packets onto an actor, or send them on as Rivet would when `targetUuid` is null. */
export interface SendCommand {
  requestId: string;
  action: 'send';
  targetUuid: string | null;
  packets: RivetPacket[];
}

/** One entry in the site browser's picker. */
export interface SendTarget {
  uuid: string;
  name: string;
  kind: 'character' | 'npc' | 'merchant' | 'party' | 'group' | 'encounter' | 'vehicle';
  /** The actor's folder; empty at the top level. Tells apart repeated names. */
  folder: string;
  /** Can't hold everything being sent. */
  blocked: boolean;
}

/**
 * What a list can be sent to. `merchant` is an NPC a shop module sells from
 * (an Item Piles merchant or a Peddler shop); `transform` and `summon` are
 * an Item's activities of those types.
 */
export type ListTargetKind =
  | 'character'
  | 'npc'
  | 'merchant'
  | 'party'
  | 'group'
  | 'encounter'
  | 'vehicle'
  | 'container'
  | 'folder'
  | 'pack'
  | 'rolltable'
  | 'spellpage'
  | 'transform'
  | 'summon';

/** Where a list of `kind` could go in the connected world; with no kind, everywhere one could be read from. */
export interface ListTargetsCommand {
  requestId: string;
  action: 'listTargets';
  kind?: ListKind;
}

/** Read a document back as list entries; `kind` narrows what's read. */
export interface ListReadCommand {
  requestId: string;
  action: 'listRead';
  uuid: string;
  kind?: ListKind;
}

/**
 * A document as `listRead` returns it. `page`, `hash` and `customHashId` are
 * from flags; `price` is in gp; `type` is the Foundry subtype ('text' for a
 * table's text result).
 */
export interface ListReadDoc {
  id: string;
  name: string;
  source: string;
  page: string | null;
  hash: string | null;
  type: string;
  quantity: number | null;
  price: number | null;
  level: number | null;
  customHashId?: string | null;
  /** A table result's range and weight. */
  range?: [number, number];
  weight?: number;
}

/** One place a list could go. */
export interface ListTarget {
  uuid: string;
  name: string;
  kind: ListTargetKind;
  /** Foundry document class it holds or is: 'Actor', 'Item', 'RollTable', 'JournalEntryPage', 'Activity'. */
  docType: string;
  /** Its folder, or for an owned container or activity its actor; empty at the top level. */
  folder: string;
  /** A compendium that's locked; unlock it in Foundry first. */
  locked: boolean;
  /** Can't take this list; `reason` says why. */
  blocked: boolean;
  reason?: string;
}

/** Add missing (`add`) leaves what's there; `replace` makes the target match the list. */
export type ListSendMode = 'add' | 'replace';

/** Send a list, or with `dryRun` only say what sending would do. */
export interface ListSendCommand {
  requestId: string;
  action: 'listSend';
  /** A table's rows each carry their `range`, and `formula` is set. */
  list: { file: string; name: string; kind: ListKind; items: ListEntry[]; formula?: string };
  targetUuid: string;
  mode: ListSendMode;
  dryRun: boolean;
  /**
   * Where to import what the world lacks: an encounter's or activity's
   * creatures (the world directory when unset), or a spell list page's spells
   * (left unlinked when unset).
   */
  importTo?: string;
  /** The name for a target the send makes (`targetUuid` starting `new:`). */
  newName?: string;
}

/** What the world supports, so an export builds only what it can take (module 1.11.0; its compendium index, 1.12.0). */
export interface WorldInfoCommand {
  requestId: string;
  action: 'worldInfo';
  /** Report the world's own items and actors as link targets too, after
   * its compendia's (module 1.x: older modules ignore it). */
  worldDocuments?: boolean;
}

/** The world compendium with this label, made if missing; with `clear`, emptied first. */
export interface PackOpenCommand {
  requestId: string;
  action: 'packOpen';
  label: string;
  documentName: 'Item' | 'Actor' | 'JournalEntry' | 'RollTable';
  clear?: boolean;
  /** The Compendium sidebar folder to put it in, outermost first (module 1.15.0). */
  folder?: string[];
  /** Its collection id, when it's known: found by that alone, else a new one is made (module 1.16.0). */
  id?: string;
  /** Module 1.16.0: the export it belongs to, which finds it (book source and type key). */
  source?: string;
  key?: string;
  /** Module 1.16.0: flags for the compendium (a book's `dnd5e.display`). */
  flags?: Record<string, unknown>;
  /** Module 1.16.0: the book's sidebar folder colour. */
  color?: string;
  /** Module 1.19.0: the folder the book already has takes the name in `folder`. */
  renameFolder?: boolean;
}

/** What a book's sidebar folder is called, or would be (module 1.19.0). */
export interface BookFolderCommand {
  requestId: string;
  action: 'bookFolder';
  /** The book's source, which marks its folder. */
  source: string;
  /** Where an export would put it, outermost first. */
  folder: string[];
}

/**
 * Write finished documents (json-renderer/foundry/, synced from 5etools-rebuild) into a pack `packOpen` returned.
 * A document whose id is already there replaces it.
 */
export interface PackWriteCommand {
  requestId: string;
  action: 'packWrite';
  pack: string;
  documents: Record<string, unknown>[];
  /** Folders inside the pack to make first, parents first (module 1.15.0). */
  folders?: Record<string, unknown>[];
  /** Ids to delete, last (module 1.20.0; an older one ignores them). Not one that's also in `documents`. */
  remove?: string[];
}

/**
 * Read a compendium's documents, writing nothing (module 1.20.0). Answers
 * `stored`, those of `ids` it has; `missing`, those it doesn't; `unreadable`,
 * those it lists but can't load; and `forms`, one for each of `documents`: as
 * Foundry has it once it's in that compendium, or null
 * when Foundry won't take it. What only happens on a write isn't in `forms`
 * (docs/FOUNDRY-BRIDGE.md). `pack` may be `world:Item` or `world:Actor` (feature
 * `worldRead`; `packWrite` takes them too, feature `worldWrite`).
 */
export interface PackReadCommand {
  requestId: string;
  action: 'packRead';
  pack: string;
  ids: string[];
  documents: Record<string, unknown>[];
}

/**
 * What a packWrite didn't write. `id` is the document's; none from a module
 * older than 1.20.0, for a folder, or for one with no id of its own. `lost`: the
 * one it was to replace was deleted, and couldn't be put back.
 */
export interface RefusedDocument {
  id?: string;
  name: string;
  error: string;
  lost?: true;
}

export type PackDocument = 'Item' | 'Actor' | 'JournalEntry' | 'RollTable';

/** A document to look for: its name, compared loosely, and its own type ("spell") when it has one. */
export interface WantedCopy {
  name: string;
  documentName: PackDocument;
  type?: string;
}

/** Every document with one of these names: in a compendium, or among the world's own items and actors, but no `character` actor (module 1.20.0). */
export interface FindCopiesCommand {
  requestId: string;
  action: 'findCopies';
  wanted: WantedCopy[];
}

/** One it found, and what says where it's from. */
export interface FoundCopy {
  uuid: string;
  name: string;
  /** The document's own type: "spell", "npc"; empty when it has none. */
  type: string;
  where: {
    kind: 'compendium' | 'world';
    /** The compendium's label, or "World items" or "World actors". */
    label: string;
    /** The folders of the Compendium sidebar the compendium is in, outermost first; none at the top. */
    path?: string[];
    /** The folder it's in there. */
    folder?: string;
    /** A compendium's: whose it is. */
    packageType?: 'world' | 'module' | 'system';
    packageTitle?: string;
  };
  /** The source book it names. */
  book?: string;
  /** The uuid it was copied from. */
  from?: string;
  /** Has the bridge's flag. */
  ours: boolean;
  /** Has Neptunium's flag. */
  neptunium: boolean;
}

/** What a `findCopies` found, and the labels of the compendia with a match that couldn't be opened. */
export interface CopiesFound {
  copies: FoundCopy[];
  unread: string[];
}

/**
 * Open a module's compendium by its id (`<module>.<pack>`) for an export into
 * a book's module ("Export as module", module 1.16.0): unlocked, emptied first
 * with `clear`. Fails, saying what to do, until the module is enabled and the
 * world reloaded.
 */
export interface ModulePackOpenCommand {
  requestId: string;
  action: 'modulePackOpen';
  pack: string;
  documentName: 'Item' | 'Actor' | 'JournalEntry' | 'RollTable';
  clear?: boolean;
}

/** A picture to copy into Foundry's data folder. */
export interface PictureCopy {
  /** Its web address (http or https). */
  url: string;
  /** Where the copy goes: `assets/item-imports/<file>`, nowhere else. */
  path: string;
}

/**
 * Copy pictures into Foundry's data folder (module 1.17.0). Files already
 * there are left alone. Answers paths: `copied`, `present` (already there),
 * `failed` (`name` is the path) and `left` (no time; ask again).
 */
export interface PictureCopyCommand {
  requestId: string;
  action: 'pictureCopy';
  pictures: PictureCopy[];
}

/** Browse Foundry: list every compendium and world directory the catalog shows. */
export interface CatalogPacksCommand {
  requestId: string;
  action: 'catalogPacks';
}

/** Browse Foundry: one slice of one of them, as rows. */
export interface CatalogRowsCommand {
  requestId: string;
  action: 'catalogRows';
  pack: string;
  offset: number;
  limit: number;
}

/** How an added entry arrives: as itself, as a spell scroll, or as a merchant's service. */
export type ListAddAs = 'item' | 'spell' | 'scroll' | 'service' | 'creature' | 'text';

/** What a send would do, worked out by `planListSend` from the target's documents. */
export interface ListSendPlan {
  add: {
    name: string;
    entry: ListEntry;
    as: ListAddAs;
    /** Where counts mean something: items, and creatures in an encounter. */
    quantity?: number;
    /** gp, from the entry's `cost`. */
    price?: number;
    /** Why it arrives other than as listed. */
    note?: string;
  }[];
  /** Only what changes is set. */
  update: { id: string; name: string; quantity?: number; price?: number }[];
  remove: { id: string; name: string; type: string }[];
  refuse: { name: string; entry: ListEntry; reason: string }[];
}

export interface ScanScope {
  characters: boolean;
  npcs: boolean;
  items: boolean;
}

/** One original and what replaces it. Names are display text, not hashes. */
export interface ScanRule {
  /** Stable within a request; the hits point back at it. */
  id: string;
  originalName: string;
  originalSource: string;
  /** The primary target's name and source. */
  replacementName: string;
  replacementSource: string;
}

/** Where a scanned document was found. */
export type ScanLocation =
  | { kind: 'world' }
  | {
      kind: 'actor';
      actorUuid: string;
      actorName: string;
      /** 'character' | 'npc' */
      actorType: string;
    };

export interface ScanHit {
  uuid: string;
  name: string;
  /** Foundry subtype: 'spell', 'weapon', 'feat', … */
  docType: string;
  ruleId: string;
  /** `original` is still the superseded content; `replaced` is a stand-in already swapped in. */
  state: 'original' | 'replaced';
  location: ScanLocation;
}

/** What the bridge POSTs back. */
/** Where packOpen put a compendium in the Compendium sidebar. */
export interface PackFolderPlacement {
  /** The folder path the export asked for. */
  path: string[];
  /** Folders it had to make. */
  created: number;
  /** It was put in that folder now (new, never placed, or in a folder the bridge made). */
  moved: boolean;
  /** The folder it's in now; another one when the GM moved it there. */
  in: string | null;
}

export interface BridgeResult {
  clientId: string;
  requestId: string;
  ok: boolean;
  results?: CandidateResult[];
  error?: string;
  /** How long the bridge spent searching, ms. */
  elapsedMs?: number;
  /** Packs actually searched, for the report footer. */
  searched?: { packs: number; documents: number };
  hits?: ScanHit[];
  /** What a scan walked. */
  scanned?: { actors: number; items: number };
  /** A replace: the new item's name, and the favorites and pins rewritten. */
  name?: string;
  references?: number;
  /** Activity favorites or pins with no counterpart on the new item. */
  dropped?: number;
  /** A rules or blocklist push: how many rules the world now holds. */
  count?: number;
  /** A blocklist push: false when the world already held that list. */
  changed?: boolean;
  /** A Neptunium settings push: the keys that changed (empty when none). */
  updated?: string[];
  /** A sendTargets: who could take the packets. */
  targets?: SendTarget[];
  /** A send: how much landed, and what didn't. Only a packWrite says `id` and `lost`. */
  sent?: number;
  failed?: RefusedDocument[];
  /** A listTargets: where the list could go. */
  listTargets?: ListTarget[];
  /** A listSend: what it would do (dry run) or did; `sent`/`failed` say how it went. */
  plan?: ListSendPlan;
  /** A listRead: the document's name, and what in it can become entries. */
  documents?: ListReadDoc[];
  /** A worldInfo: what the world supports. */
  world?: FoundryWorldInfo;
  /** A packOpen: the pack's collection id and label, whether it was there, and how many documents a clear removed. */
  pack?: string;
  label?: string;
  existed?: boolean;
  cleared?: number;
  /** A packOpen (module 1.15.0): the bridge makes folders, and the sidebar folder the pack is in. */
  makesFolders?: boolean;
  folder?: PackFolderPlacement;
  /** A packOpen (module 1.16.0): found by export and laid out; Foundry must
   * reload to show it as asked. */
  layout?: boolean;
  reload?: boolean;
  /** A bookFolder: the world has it; `name` is what it's called. */
  made?: boolean;
  /** A bookFolder: where the book's compendia are and stay (`BookFolder.stays`). */
  stays?: string;
  /** A packWrite: documents written, how many of them replaced ones already there. Refusals are in `failed`. */
  written?: number;
  replaced?: number;
  /** A packWrite (module 1.15.0): folders inside the pack made and updated. */
  folders?: { created: number; updated: number };
  /** A packWrite (module 1.20.0): documents deleted, and those of `remove` that couldn't be. */
  removed?: number;
  notRemoved?: { id: string; name: string; error: string }[];
  /** A packRead (module 1.20.0): see PackReadCommand. */
  stored?: Record<string, unknown>[];
  missing?: string[];
  unreadable?: string[];
  forms?: (Record<string, unknown> | null)[];
  /** A findCopies (module 1.20.0). */
  copies?: FoundCopy[];
  /** Labels of the compendia with a match that couldn't be opened. */
  unread?: string[];
  /** A pictureCopy: paths now in Foundry's data folder, paths that were there
   * already, and paths it had no time for. Failures are in `failed`. */
  copied?: string[];
  present?: string[];
  left?: string[];
  /** A catalogPacks: every compendium and world directory the catalog lists. */
  packs?: CatalogSource[];
  /** A catalogRows: one slice of one of them, and how many rows it has in all. */
  rows?: CatalogRow[];
  total?: number;
}

/**
 * What a world enforces, as its module reports it. The switches are module
 * settings in Foundry; the manager only shows them.
 */
export interface EnforcementState {
  /** Swap superseded items for their replacements on import. */
  imports: boolean;
  /** Show players a banner on a replaced item's sheet. */
  banner: boolean;
  /** How many mappings the world holds. */
  rules: number;
}

/** A connected bridge, as advertised to the UI. */
export interface BridgeClientInfo {
  clientId: string;
  world: string;
  worldId: string;
  /** The id the world keeps for itself, the same at every address; absent from modules before 1.20.0. */
  worldUid?: string;
  system: string;
  systemVersion: string;
  foundryVersion: string;
  user: string;
  /** Epoch ms. */
  connectedAt: number;
  origin: string;
  /** The module's version; empty from modules older than 1.1.0. */
  moduleVersion: string;
  /** BRIDGE_FEATURES values the module handles. */
  features: string[];
  /** Absent until the module reports it, and from modules before 1.3.0. */
  enforcement?: EnforcementState;
}

/** A Foundry origin the bridge turned away because it isn't allowlisted. */
export interface RefusedOrigin {
  origin: string;
  /** From the handshake; display-only and spoofable. */
  world: string;
  /** Epoch ms of the latest attempt. */
  at: number;
}

// --- report ------------------------------------------------------------------

/** Which of the three checks came up empty on the best match. */
export type Gap = 'image' | 'description' | 'activities';

export type RowStatus =
  /** Found, and all three checks pass. */
  | 'ok'
  /** Found, but at least one check is empty. */
  | 'incomplete'
  /** Found only by fuzzy match, or several equally-good matches — eyeball it. */
  | 'ambiguous'
  /** Nothing in any pack or the world. */
  | 'missing';

export interface ReportRow {
  candidate: Candidate;
  status: RowStatus;
  /** Highest-scoring match, preferring one whose subtype matches `expect`. */
  best: FoundryMatch | null;
  /** All matches, best first. */
  matches: FoundryMatch[];
  gaps: Gap[];
  /** Why the row is `ambiguous`, when it is. */
  note?: string;
}

export interface ReportSummary {
  total: number;
  ok: number;
  incomplete: number;
  ambiguous: number;
  missing: number;
  /** Rows failing each individual check (best match only). */
  noImage: number;
  noDescription: number;
  noActivities: number;
}

export interface FoundryReport {
  file: string;
  world: string;
  system: string;
  generatedAt: number;
  elapsedMs: number;
  searched: { packs: number; documents: number };
  summary: ReportSummary;
  rows: ReportRow[];
}

/**
 * Browse Foundry (module 1.14.0): where a catalog row comes from, a compendium
 * or one of the world's own directories (`world:Item`, `world:Actor`). Built in
 * foundry-homebrew-bridge/scripts/catalog.js; rows by scripts/lib/catalog.js.
 */
export interface CatalogSource {
  /** "dnd5e.spells24", or "world:Item". */
  collection: string;
  label: string;
  documentName: string;
  packageId: string;
  packageTitle: string;
  packageType: string;
  /** How many documents it holds. */
  count: number;
  /** The sidebar folders it's in, outermost first; a module up to 1.20.0 doesn't say. */
  path?: string[];
}

/** One document in the catalog: what it is, where it's from, how to open it. */
export interface CatalogRow {
  uuid: string;
  name: string;
  /** Document type: "Item", "Actor", "JournalEntry", "RollTable". */
  doc: string;
  /** The document's own type: "spell", "weapon", "npc"… */
  type: string;
  /** Its subtype: a weapon's category, a feature's kind, a creature's type. */
  sub?: string;
  /** A spell's level, or a character's level. */
  level?: number;
  /** A creature's challenge rating. */
  cr?: number;
  school?: string;
  rarity?: string;
  size?: string;
  book?: string;
  /** "2014" or "2024", when the document says. */
  rules?: string;
  img?: string;
  /** The folders it's in inside its compendium, outermost first. */
  path?: string[];
  /** The collection it's in (CatalogSource.collection). */
  source: string;
}
