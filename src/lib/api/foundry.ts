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
import { srdTags as srdTagsLocal } from '#lib/services/srd-service.ts';
import type { SrdRef } from '#lib/engine/foundry/srd.ts';
import { radioactive } from '#lib/state/radioactive.svelte.ts';
import type {
  BridgeClientInfo,
  BridgeResult,
  Candidate,
  CopyFailure,
  CopyMatch,
  DehydratedCopy,
  ListReadDoc,
  ListSendMode,
  ListSendPlan,
  ListTarget,
  RefusedOrigin,
  ScanHit,
  ScanRule,
  ScanScope,
  SystemPath,
  WorldBlocklistRule,
} from '#lib/engine/foundry/types.ts';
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

/** Every copy of one entry in a world, packs and actors included, with its facts read, and any that couldn't be. */
export const findCopies = async (
  clientId: string,
  candidate: Candidate,
): Promise<{ copies: CopyMatch[]; failures: CopyFailure[] }> => {
  const result = await runBridgeCommand(
    clientId,
    { action: 'copies', candidate },
    'Foundry could not list the copies.',
  );
  return { copies: result.copies ?? [], failures: result.failures ?? [] };
};

/** One copy's art, activities and effects as Plutonium side data, plus the `system` values asked for. */
export const dehydrateCopy = async (
  clientId: string,
  uuid: string,
  system: SystemPath[],
  tags?: Record<string, string>,
): Promise<DehydratedCopy> => {
  const result = await runBridgeCommand(
    clientId,
    { action: 'dehydrate', uuid, system, ...(tags ? { tags } : {}) },
    'Foundry could not read that copy.',
  );
  if (!result.dehydrated) throw new Error('Foundry could not read that copy.');
  return result.dehydrated;
};

/** 5etools tags for the dnd5e spells and creatures a copy's activities use (`DehydratedCopy.srd`). */
export const srdTags = (refs: Record<string, SrdRef>): Promise<Record<string, string>> =>
  rpc(
    () => srdTagsLocal(refs),
    () => postJson('/api/foundry/srd', { refs }),
  );
