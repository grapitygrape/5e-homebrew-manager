/**
 * engine/foundry/connection-test.ts — what "Test connection" says about one
 * Foundry install.
 *
 * The manager can't call Foundry: the bridge module, running in the GM's
 * browser tab, connects in (docs/FOUNDRY-BRIDGE.md). So a test can only
 * re-read the bridge, ping a world that is already connected, and otherwise
 * say why none has: the URL isn't saved, the bridge refused it, Foundry didn't
 * answer, or no world with the module is open. Pure; state/foundry.svelte.ts
 * gathers the facts.
 */
import type { BridgeClientInfo, RefusedOrigin } from './types.ts';

/** Same rule as the bridge allowlist (`to_origin` in foundry.rs). */
export function toOrigin(url: string): string | null {
  try {
    const origin = new URL(url.trim()).origin;
    return origin === 'null' ? null : origin;
  } catch {
    return null;
  }
}

export interface ConnectionFacts {
  urls: string[];
  /** The bridge status, as `/api/foundry/status` reports it. */
  status: {
    clients: BridgeClientInfo[];
    refused: RefusedOrigin[];
    /** The saved install URLs, as entered. */
    allowedOrigins: string[];
    /** Desktop only: where the module should connect. */
    managerUrl?: string;
    error?: string;
  };
  /** The ping to the connected world, when there was one. */
  ping?: { ok: true; ms: number } | { ok: false; error: string };
  /** Whether the Foundry server answered at its URL; null when not tried. */
  reachable?: boolean | null;
}

export interface ConnectionVerdict {
  tone: 'ok' | 'warning' | 'error';
  text: string;
  /**
   * With no world connected: whether the Foundry server answered, so a row
   * can tell "up but no bridge" from offline. Absent when not probed.
   */
  foundryUp?: boolean;
}

const RECONNECT_HINT =
  "If it's already open, the module retries every 30 seconds, or click Reconnect in Foundry under Configure Settings → Homebrew Manager Bridge → Bridge Status.";

export function judgeConnection(facts: ConnectionFacts): ConnectionVerdict {
  const verdict = judge(facts);
  if (verdict.tone !== 'ok' && typeof facts.reachable === 'boolean')
    verdict.foundryUp = facts.reachable;
  return verdict;
}

function judge(facts: ConnectionFacts): ConnectionVerdict {
  const { status } = facts;
  const origins = facts.urls
    .map(toOrigin)
    .filter((o): o is string => o !== null);
  if (!origins.length)
    return {
      tone: 'error',
      text: 'Enter the URL you open Foundry at, like http://localhost:30000.',
    };
  if (status.error)
    return {
      tone: 'error',
      text: `The bridge isn't running here: ${status.error}`,
    };

  const client = status.clients.find((c) => origins.includes(c.origin));
  if (client) {
    const module = client.moduleVersion
      ? ` (module v${client.moduleVersion})`
      : '';
    if (!facts.ping || facts.ping.ok)
      return {
        tone: 'ok',
        text: `Connected to ${client.world}${module}${facts.ping?.ok ? `, answered in ${facts.ping.ms} ms` : ''}.`,
      };
    return {
      tone: 'warning',
      text: `${client.world} is connected but didn't answer: ${facts.ping.error}. Reload the world in Foundry.`,
    };
  }

  const saved = new Set(
    status.allowedOrigins.map(toOrigin).filter((o): o is string => o !== null),
  );
  const isSaved = origins.some((o) => saved.has(o));
  const refused = status.refused.find((r) => origins.includes(r.origin));
  if (refused)
    return {
      tone: 'warning',
      text: `${refused.world || 'A world'} tried to connect from this URL, but it isn't allowed. Save settings to allow it; the module retries every 5 seconds.`,
    };
  if (!isSaved)
    return {
      tone: 'warning',
      text: "This URL isn't saved yet, so the bridge would turn a world away. Save settings, then test again.",
    };
  if (facts.reachable === false)
    return {
      tone: 'error',
      text: `Foundry didn't answer at ${origins[0]}. Check it's running and the URL is the one you open it at.`,
    };

  const where = status.managerUrl
    ? ` and its Homebrew Manager URL includes ${status.managerUrl}`
    : '';
  const up = facts.reachable ? `Foundry is up at ${origins[0]}, but no` : 'No';
  return {
    tone: 'warning',
    text: `${up} world has connected through the bridge. Open the world as a GM with Homebrew Manager Bridge enabled${where}. ${RECONNECT_HINT}`,
  };
}
