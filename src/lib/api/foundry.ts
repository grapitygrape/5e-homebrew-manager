/**
 * lib/api/foundry.ts — Foundry bridge status, homebrew file checking, and
 * UI commands sent to connected Foundry worlds.
 *
 * `crates/hm-core/src/foundry.rs` hosts the bridge registry in both modes:
 * directly on `:5051` in the Tauri desktop shell, and inside `hm-backend`
 * (proxied via `/api/foundry/{stream,result,state,status}` and
 * `/api/rpc/foundry_*`) in browser/Docker mode. Pass-through commands go
 * directly through `foundryCommand()`, while `checkFoundry` and
 * `sendNeptuniumSettings` evaluate homebrew files / config first.
 */
import { fetchOk, postJson, rpc } from './transport';
import {
  foundryAsk,
  foundryCommand,
  getFoundryBridgeStatus,
} from './desktop-shell';
import {
  checkFoundryFile as checkInWebview,
  neptuniumSettingsFromConfig,
  type BridgeTransport,
  type CheckResponse,
} from '#lib/services/foundry-check-service.ts';
import { radioactive } from '#lib/state/radioactive.svelte.ts';
import type { FoundryWorldInfo } from '#lib/engine/json-renderer/foundry/dnd5e/types.ts';
import { BRIDGE_FEATURES } from '#lib/engine/foundry/types.ts';
import type {
  BridgeClientInfo,
  BridgeResult,
  CatalogRow,
  CatalogSource,
  CopiesFound,
  ListReadDoc,
  ListSendMode,
  ListSendPlan,
  ListTarget,
  PackFolderPlacement,
  PictureCopy,
  RefusedDocument,
  RefusedOrigin,
  ScanHit,
  ScanRule,
  ScanScope,
  WantedCopy,
  WorldBlocklistRule,
} from '#lib/engine/foundry/types.ts';
import type { PictureCopyResult } from '#lib/foundry-pictures.ts';
import type { ListKind, ShopFile } from '#lib/engine/shop-list.ts';
import { tableForFoundry } from '#lib/engine/foundry/list-send.ts';

export type { CheckResponse };

export interface FoundryStatus {
  connected: boolean;
  clients: BridgeClientInfo[];
  allowedOrigins: string[];
  /** Worlds the allowlist recently turned away, for the Allow button. */
  refused: RefusedOrigin[];
  /** Desktop only: where the module should connect. */
  managerUrl?: string;
  /** A failed poll, or (desktop) a bridge that couldn't start. */
  error?: string;
}

const tauriTransport: BridgeTransport = {
  listClients: async () => (await getFoundryBridgeStatus()).clients,
  ask: foundryAsk,
};

export const getFoundryStatus = (
  signal?: AbortSignal,
): Promise<FoundryStatus> =>
  rpc(
    async () => {
      const s = await getFoundryBridgeStatus();
      return { ...s, error: s.error ?? undefined };
    },
    async () => {
      const s = (await (
        await fetchOk('/api/foundry/status', { signal })
      ).json()) as FoundryStatus;
      return { ...s, refused: s.refused ?? [] };
    },
  );

export const pingFoundry = async (clientId: string): Promise<void> => {
  await foundryCommand(clientId, { action: 'ping' });
};

export const checkFoundry = (
  file: string,
  clientId?: string,
): Promise<CheckResponse> =>
  rpc(
    () => checkInWebview({ file, clientId }, tauriTransport),
    () => postJson('/api/foundry/check', { file, clientId }),
  );

async function runBridgeCommand(
  clientId: string,
  command: Parameters<typeof foundryCommand>[1],
  fallbackError: string,
): Promise<BridgeResult> {
  const result = await foundryCommand(clientId, command);
  if (!result.ok) throw new Error(result.error ?? fallbackError);
  return result;
}

export const openInFoundry = (
  clientId: string,
  uuid: string,
): Promise<BridgeResult> =>
  runBridgeCommand(
    clientId,
    { action: 'open', uuid },
    'Foundry could not open that sheet.',
  );

export const scanFoundry = async (
  clientId: string,
  scope: ScanScope,
  rules: ScanRule[],
): Promise<{ hits: ScanHit[]; scanned?: { actors: number; items: number } }> => {
  const result = await runBridgeCommand(
    clientId,
    { action: 'scan', scope, rules },
    'Foundry could not scan.',
  );
  return { hits: result.hits ?? [], scanned: result.scanned };
};

export const replaceInFoundry = (
  clientId: string,
  uuid: string,
  rule: ScanRule,
): Promise<BridgeResult> =>
  runBridgeCommand(
    clientId,
    { action: 'replace', uuid, rule },
    'Foundry could not replace that item.',
  );

export const sendRulesToFoundry = (
  clientId: string,
  rules: ScanRule[],
): Promise<BridgeResult> =>
  runBridgeCommand(
    clientId,
    { action: 'rules', rules },
    'Foundry could not store the rules.',
  );

export const sendBlocklistToFoundry = (
  clientId: string,
  rules: WorldBlocklistRule[],
): Promise<BridgeResult> =>
  runBridgeCommand(
    clientId,
    { action: 'blocklist', rules },
    'Foundry could not store the blocklist.',
  );

export const sendNeptuniumSettings = (
  clientId: string,
): Promise<BridgeResult & { skipped?: boolean }> =>
  rpc<BridgeResult & { skipped?: boolean }>(
    async () => {
      const settings = neptuniumSettingsFromConfig();
      if (!settings)
        return { clientId, requestId: '', ok: true, skipped: true };
      return runBridgeCommand(
        clientId,
        { action: 'neptunium', settings },
        'Foundry could not change the Neptunium settings.',
      );
    },
    () => postJson('/api/foundry/neptunium', { clientId }),
  ).catch((err: unknown) => {
    // The server's messages say Neptunium too; show them with the gist's name.
    throw new Error(radioactive(err instanceof Error ? err.message : String(err)));
  });

/** Show `name` for Neptunium in a world's bridge messages. */
export const sendImporterName = (
  clientId: string,
  name: string,
): Promise<BridgeResult> =>
  runBridgeCommand(
    clientId,
    { action: 'name', name },
    'Foundry could not take the importer name.',
  );

/** Where a list of `kind` could go in a world; with no kind, everywhere one could be read from. */
export const getListTargets = async (
  clientId: string,
  kind?: ListKind,
): Promise<ListTarget[]> =>
  (
    await runBridgeCommand(
      clientId,
      { action: 'listTargets', kind },
      'Foundry could not say where the list could go.',
    )
  ).listTargets ?? [];

export interface ListSendResult {
  plan: ListSendPlan;
  sent?: number;
  failed?: { name: string; error: string }[];
}

/** Send a list to a target, or with `dryRun` only get the plan. */
export const sendListToFoundry = async (
  clientId: string,
  file: string,
  list: ShopFile,
  targetUuid: string,
  mode: ListSendMode,
  dryRun: boolean,
  importTo?: string,
  /** The name for a target the send makes. */
  newName?: string,
): Promise<ListSendResult> => {
  const sent = list.kind === 'table' ? tableForFoundry(list) : list;
  const result = await runBridgeCommand(
    clientId,
    {
      action: 'listSend',
      list: {
        file,
        name: sent.name,
        kind: sent.kind,
        items: sent.items,
        ...(typeof sent.formula === 'string' && { formula: sent.formula }),
      },
      targetUuid,
      mode,
      dryRun,
      importTo,
      ...(newName && { newName }),
    },
    'Foundry could not send the list.',
  );
  return {
    plan: result.plan ?? { add: [], update: [], remove: [], refuse: [] },
    sent: result.sent,
    failed: result.failed,
  };
};

/** What in a Foundry document can become list entries, and the document's name. */
export const readFromFoundry = async (
  clientId: string,
  uuid: string,
  kind?: ListKind,
): Promise<{ name: string; documents: ListReadDoc[] }> => {
  const result = await runBridgeCommand(
    clientId,
    { action: 'listRead', uuid, kind },
    'Foundry could not read that.',
  );
  return { name: result.name ?? '', documents: result.documents ?? [] };
};

/** What a world supports, for an export to build only what it can take.
 * With `worldDocuments`, its links may land on the world's own items and
 * actors too, after its compendia's. */
export const getFoundryWorldInfo = async (
  clientId: string,
  options: { worldDocuments?: boolean } = {},
): Promise<FoundryWorldInfo> =>
  (
    await runBridgeCommand(
      clientId,
      {
        action: 'worldInfo',
        ...(options.worldDocuments ? { worldDocuments: true } : {}),
      },
      'Foundry could not say what it supports.',
    )
  ).world ?? {};

export interface OpenedPack {
  /** The pack's collection id, for writes. */
  pack: string;
  label: string;
  existed: boolean;
  cleared: number;
  /** The bridge makes folders (module 1.15.0); an older one ignores them. */
  makesFolders?: boolean;
  /** Where it sits in the Compendium sidebar, when a folder was asked for. */
  folder?: PackFolderPlacement;
  /** The bridge found it by the export it belongs to and laid it out (module 1.16.0). */
  layout?: boolean;
  /** Foundry must reload to show it as asked (a book's table of contents). */
  reload?: boolean;
}

/** A book's Compendium sidebar folder: the one a world has for it (`made`), or the name a new one gets there. */
export interface BookFolder {
  name: string;
  made: boolean;
  /** The book's compendia are all in this folder ('' for none), not the book's, and an export leaves them there. */
  stays?: string;
}

/** The book's folder in a world (module 1.19.0); `folder` is where an export would put it, outermost first. */
export const getFoundryBookFolder = async (clientId: string, source: string, folder: string[]): Promise<BookFolder> => {
  const result = await runBridgeCommand(
    clientId,
    { action: 'bookFolder', source, folder },
    "Foundry couldn't say which folder the book has.",
  );
  return {
    name: result.name ?? folder.at(-1) ?? '',
    made: result.made ?? false,
    ...(result.stays !== undefined && { stays: result.stays }),
  };
};

/** What the bridge (1.16.0) needs to find, make and lay out an export's
 * compendium. */
export interface PackOpenOptions {
  /** Its collection id, when it's known to be there; else it's found by the two below. */
  id?: string;
  /** The export it belongs to: the book's source and the type's key. */
  source?: string;
  key?: string;
  /** Flags for the compendium (a book's `dnd5e.display`). */
  flags?: Record<string, unknown>;
  /** The book's sidebar folder colour, `#rrggbb`. */
  color?: string;
  /** Give the folder the book already has the name asked for (1.19.0). */
  renameFolder?: boolean;
}

/** The world compendium for an export (by `options`' source and key; a new
 * one is labelled `label`), made if missing; with `clear`, emptied first; with
 * `folder`, put in that Compendium sidebar folder. */
export const openFoundryPack = async (
  clientId: string,
  label: string,
  documentName: 'Item' | 'Actor' | 'JournalEntry' | 'RollTable',
  clear: boolean,
  folder?: string[],
  options: PackOpenOptions = {},
): Promise<OpenedPack> => {
  const result = await runBridgeCommand(
    clientId,
    {
      action: 'packOpen',
      label,
      documentName,
      clear,
      ...(folder?.length ? { folder } : {}),
      ...options,
    },
    'Foundry could not open the compendium.',
  );
  return {
    pack: result.pack ?? '',
    label: result.label ?? label,
    existed: result.existed ?? false,
    cleared: result.cleared ?? 0,
    makesFolders: result.makesFolders ?? false,
    ...(result.folder ? { folder: result.folder } : {}),
    ...(result.layout ? { layout: true } : {}),
    ...(result.reload ? { reload: true } : {}),
  };
};

export interface PackWriteResult {
  written: number;
  replaced: number;
  failed: RefusedDocument[];
  /** Folders inside the pack made and updated (module 1.15.0). */
  folders?: { created: number; updated: number };
  /** Documents deleted, and those of `remove` that couldn't be (module 1.20.0). `failed` never names one of these. */
  removed?: number;
  notRemoved?: { id: string; name: string; error: string }[];
}

/** Write a batch of exported documents into a pack `openFoundryPack` returned; `folders` inside it are made first, and
 * the documents `remove` names are deleted last (module 1.20.0; with an older one nothing is written). */
export const writeFoundryPack = async (
  clientId: string,
  pack: string,
  documents: Record<string, unknown>[],
  folders?: Record<string, unknown>[],
  remove?: string[],
): Promise<PackWriteResult> => {
  if (remove?.length) await needsFeature(clientId, BRIDGE_FEATURES.packRead);
  const result = await runBridgeCommand(
    clientId,
    { action: 'packWrite', pack, documents, ...(folders?.length ? { folders } : {}), ...(remove?.length ? { remove } : {}) },
    'Foundry could not write the documents.',
  );
  return {
    written: result.written ?? 0,
    replaced: result.replaced ?? 0,
    failed: result.failed ?? [],
    ...(result.folders ? { folders: result.folders } : {}),
    ...(result.removed !== undefined && { removed: result.removed }),
    ...(result.notRemoved && { notRemoved: result.notRemoved }),
  };
};

/** What a connected world's bridge can do (BRIDGE_FEATURES values). */
export const getFoundryBridgeFeatures = async (
  clientId: string,
): Promise<string[]> => {
  const { clients } = await getFoundryStatus();
  const client = clients.find((c) => c.clientId === clientId);
  if (!client) throw new Error('That Foundry world is no longer connected.');
  return client.features ?? [];
};

/** Refuse what an older bridge can't do, or would do only part of. */
async function needsFeature(clientId: string, feature: string): Promise<void> {
  if (!(await getFoundryBridgeFeatures(clientId)).includes(feature))
    throw new Error('The module in this world is too old. Update it from Settings, then reload the world.');
}

/** Every document in the world with one of these names, and what each one is (module 1.20.0). */
export const findFoundryCopies = async (clientId: string, wanted: WantedCopy[]): Promise<CopiesFound> => {
  await needsFeature(clientId, BRIDGE_FEATURES.findCopies);
  const result = await runBridgeCommand(
    clientId,
    { action: 'findCopies', wanted },
    'Foundry could not look for copies.',
  );
  return { copies: result.copies ?? [], unread: result.unread ?? [] };
};

/** Documents of a compendium by id, and `documents` as Foundry would have them there (`PackReadCommand`; module 1.20.0). */
export const readFoundryPack = async (
  clientId: string,
  pack: string,
  ids: string[],
  documents: Record<string, unknown>[] = [],
): Promise<{
  stored: Record<string, unknown>[];
  missing: string[];
  /** The ids of those it has and can't read. */
  unreadable: string[];
  forms: (Record<string, unknown> | null)[];
}> => {
  await needsFeature(clientId, BRIDGE_FEATURES.packRead);
  const result = await runBridgeCommand(
    clientId,
    { action: 'packRead', pack, ids, documents },
    'Foundry could not read that compendium.',
  );
  return {
    stored: result.stored ?? [],
    missing: result.missing ?? [],
    unreadable: result.unreadable ?? [],
    forms: result.forms ?? [],
  };
};

/** Copy pictures into Foundry's data folder (module 1.17.0). `left` are the
 * ones it had no time for, to be asked for again. */
export const copyFoundryPictures = async (
  clientId: string,
  pictures: PictureCopy[],
): Promise<PictureCopyResult> => {
  const result = await runBridgeCommand(
    clientId,
    { action: 'pictureCopy', pictures },
    'Foundry could not copy the pictures.',
  );
  return {
    copied: result.copied ?? [],
    present: result.present ?? [],
    failed: result.failed ?? [],
    left: result.left ?? [],
  };
};

/** Browse Foundry: every compendium and world directory the world lists. */
export const getFoundryCatalogPacks = async (clientId: string): Promise<CatalogSource[]> =>
  (
    await runBridgeCommand(
      clientId,
      { action: 'catalogPacks' },
      'Foundry could not list its compendiums.',
    )
  ).packs ?? [];

/** Browse Foundry: rows `offset` to `offset + limit` of one compendium or world directory. */
export const getFoundryCatalogRows = async (
  clientId: string,
  pack: string,
  offset: number,
  limit: number,
): Promise<{ rows: CatalogRow[]; total: number }> => {
  const result = await runBridgeCommand(
    clientId,
    { action: 'catalogRows', pack, offset, limit },
    'Foundry could not read that compendium.',
  );
  return { rows: result.rows ?? [], total: result.total ?? 0 };
};
