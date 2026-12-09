/** Tests for judgeConnection — what Settings' "Test connection" reports. */
import { describe, it, expect } from 'vitest';
import {
  judgeConnection,
  type ConnectionFacts,
} from '#lib/engine/foundry/connection-test.ts';
import type { BridgeClientInfo } from '#lib/engine/foundry/types.ts';

const client = (origin: string): BridgeClientInfo => ({
  clientId: 'c1',
  world: 'Drakkenheim',
  worldId: 'drakkenheim',
  system: 'dnd5e',
  systemVersion: '5.0.0',
  foundryVersion: '13',
  user: 'GM',
  connectedAt: 1,
  origin,
  moduleVersion: '1.6.0',
  features: [],
});

const URL = 'http://foundry.lan:30000/game';
const ORIGIN = 'http://foundry.lan:30000';

const facts = (over: Partial<ConnectionFacts> = {}): ConnectionFacts => ({
  urls: [URL],
  status: { clients: [], refused: [], allowedOrigins: [URL] },
  ...over,
});

describe('judgeConnection', () => {
  it('asks for a URL when none parses', () => {
    expect(judgeConnection(facts({ urls: ['foundry'] }))).toMatchObject({
      tone: 'error',
    });
  });

  it('says the bridge is down before anything else', () => {
    const v = judgeConnection(
      facts({
        status: { ...facts().status, error: 'port 5051 in use' },
      }),
    );
    expect(v).toMatchObject({ tone: 'error' });
    expect(v.text).toContain('port 5051 in use');
  });

  it('reports a connected world that answered the ping', () => {
    const v = judgeConnection(
      facts({
        status: { ...facts().status, clients: [client(ORIGIN)] },
        ping: { ok: true, ms: 42 },
      }),
    );
    expect(v.tone).toBe('ok');
    expect(v.text).toContain('Drakkenheim');
    expect(v.text).toContain('42 ms');
  });

  it('warns about a connected world that did not answer', () => {
    const v = judgeConnection(
      facts({
        status: { ...facts().status, clients: [client(ORIGIN)] },
        ping: { ok: false, error: 'no answer in 10 seconds' },
      }),
    );
    expect(v.tone).toBe('warning');
    expect(v.text).toContain('no answer in 10 seconds');
  });

  it('ignores a world connected from another install', () => {
    const v = judgeConnection(
      facts({
        status: {
          ...facts().status,
          clients: [client('http://localhost:30000')],
        },
        reachable: true,
      }),
    );
    expect(v.tone).toBe('warning');
    expect(v.text).toContain('no world has connected');
  });

  it('points a refused world at Save', () => {
    const v = judgeConnection(
      facts({
        status: {
          clients: [],
          allowedOrigins: [],
          refused: [{ origin: ORIGIN, world: 'Drakkenheim', at: 1 }],
        },
      }),
    );
    expect(v.tone).toBe('warning');
    expect(v.text).toContain('Drakkenheim tried to connect');
  });

  it('says an unsaved URL needs saving first', () => {
    const v = judgeConnection(
      facts({ status: { clients: [], refused: [], allowedOrigins: [] } }),
    );
    expect(v.text).toContain("isn't saved yet");
  });

  it('matches the saved URL by origin, not by text', () => {
    const v = judgeConnection(
      facts({
        status: { clients: [], refused: [], allowedOrigins: [`${ORIGIN}/`] },
        reachable: true,
      }),
    );
    expect(v.text).not.toContain("isn't saved yet");
  });

  it('says when Foundry itself did not answer', () => {
    const v = judgeConnection(facts({ reachable: false }));
    expect(v.tone).toBe('error');
    expect(v.text).toContain(
      "Foundry didn't answer at http://foundry.lan:30000",
    );
    expect(v.foundryUp).toBe(false);
  });

  it('leaves foundryUp unset when Foundry was not probed', () => {
    expect(judgeConnection(facts({ reachable: null })).foundryUp).toBe(
      undefined,
    );
  });

  it('explains how to get a running Foundry to connect', () => {
    const v = judgeConnection(
      facts({
        reachable: true,
        status: { ...facts().status, managerUrl: 'http://localhost:5051' },
      }),
    );
    expect(v.tone).toBe('warning');
    expect(v.text).toContain('Foundry is up at http://foundry.lan:30000');
    expect(v.text).toContain('http://localhost:5051');
    expect(v.text).toContain('Reconnect');
    expect(v.foundryUp).toBe(true);
  });
});
