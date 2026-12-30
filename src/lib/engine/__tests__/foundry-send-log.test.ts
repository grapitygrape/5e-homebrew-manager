/** engine/foundry/send-log.ts: what went to which world, and what that says about an entry now. */
import { describe, expect, it } from 'vitest';
import {
  emptySendLog,
  inWorld,
  lastWorld,
  parseSendLog,
  sendLogText,
  withSent,
  type Present,
  type SentLine,
} from '../foundry/send-log.ts';
import type { SendRow } from '../foundry/send-rows.ts';

const ID = 'aaaaaaaaaaaaaaaa';
const PART = 'bbbbbbbbbbbbbbbb';
const row: SendRow = { id: 'class:chandler|ttr', group: 'feature', name: 'Chandler', prop: 'class', records: [], docs: [`class|${ID}`, `class|${PART}`], hash: 'h' };
const uuid = (id: string, pack = 'world.classes') => `Compendium.${pack}.Item.${id}`;
const present = (...uuids: string[]): Present => ({
  uuids: new Set(uuids),
  ids: new Set(uuids.map((u) => u.split('.').at(-1)!)),
  packs: new Set(uuids.map((u) => u.split('.').slice(1, 3).join('.'))),
});
const line: SentLine = { at: '2026-12-27T10:00:00Z', hash: 'v1', docs: [uuid(ID), uuid(PART)] };
const all = present(uuid(ID), uuid(PART));

describe('where an entry stands in a world', () => {
  it('was never sent, or was before there was a log', () => {
    expect(inWorld(row, 'v1', undefined, present())).toEqual({ is: 'not-sent' });
    expect(inWorld(row, 'v1', undefined, all)).toEqual({ is: 'unknown-version' });
    // A first send that Foundry took only part of keeps no line.
    expect(inWorld(row, 'v1', undefined, present(uuid(PART)))).toEqual({ is: 'unknown-version' });
  });

  it('is as it was sent, or changed since', () => {
    expect(inWorld(row, 'v1', line, all)).toEqual({ is: 'sent', at: line.at });
    expect(inWorld(row, 'v2', line, all)).toEqual({ is: 'changed', at: line.at });
  });

  it('is changed when its documents name another book or rules, if the log knows which they named', () => {
    const [now, then] = [{ ...row, source: 'TTR 2024' }, { ...line, source: 'TTR 2014' }];
    expect(inWorld(now, 'v1', then, all)).toEqual({ is: 'changed', at: line.at });
    expect(inWorld(now, 'v1', { ...line, source: 'TTR 2024' }, all).is).toBe('sent');
    expect(inWorld(now, 'v1', line, all).is).toBe('sent');
    const log = withSent(emptySendLog(), { world: 'a', name: 'Ashveil', at: line.at, packs: {}, rows: { [row.id]: then } });
    expect(parseSendLog(sendLogText(log)).worlds.a.rows[row.id]).toStrictEqual(then);
  });

  it("was never sent by the log, though something that stopped partway took it out: that isn't new", () => {
    const lost = new Set([`class|${PART}`]);
    expect(inWorld(row, 'v1', undefined, present(), lost)).toEqual({ is: 'removed', lost: true });
    expect(inWorld(row, 'v1', undefined, null, lost).is).toBe('not-sent');
  });

  it('is gone when any of it is, whatever changed', () => {
    expect(inWorld(row, 'v1', line, present(uuid(ID))).is).toBe('removed');
    expect(inWorld(row, 'v2', line, present()).is).toBe('removed');
  });

  it('is to be sent again once something it links to is there, as its links to that are dead', () => {
    const early: SentLine = { ...line, unlinked: ['cccccccccccccccc'] };
    const later = present(uuid(ID), uuid(PART), uuid('cccccccccccccccc', 'world.feats'));
    expect(inWorld(row, 'v1', early, all).is).toBe('sent');
    expect(inWorld(row, 'v1', early, later)).toEqual({ is: 'links', at: line.at });
    expect(inWorld(row, 'v2', early, later).is).toBe('changed');
    const log = withSent(emptySendLog(), { world: 'a', name: 'Ashveil', at: line.at, packs: {}, rows: { [row.id]: early } });
    expect(parseSendLog(sendLogText(log)).worlds.a.rows[row.id]).toEqual(early);
  });

  it('says only what the log knows while the world is closed', () => {
    expect(inWorld(row, 'v1', line, null).is).toBe('sent');
    expect(inWorld(row, 'v1', undefined, null).is).toBe('not-sent');
  });
});

describe('the log', () => {
  const one = withSent(emptySendLog(), { world: 'a', name: 'Ashveil', at: '2026-12-27T10:00:00Z', packs: { class: 'world.classes' }, rows: { [row.id]: line } });

  it.each([true, false, undefined])('keeps whether something prepared went with it: %s', (prepared) => {
    const sent: SentLine = { ...line, ...(prepared !== undefined && { prepared }) };
    const log = withSent(one, { world: 'a', name: 'Ashveil', at: line.at, packs: {}, rows: { [row.id]: sent } });
    expect(parseSendLog(sendLogText(log)).worlds.a.rows[row.id]).toStrictEqual(sent);
  });

  it('adds to what is there', () => {
    const spell: SentLine = { at: '2026-12-28T10:00:00Z', hash: 's', docs: [uuid('cccccccccccccccc', 'world.spells')] };
    const two = withSent(one, { world: 'a', name: 'Ashveil', at: spell.at, packs: { spell: 'world.spells' }, rows: { 'spell:x': spell } });
    expect(two.worlds.a.rows).toEqual({ [row.id]: line, 'spell:x': spell });
    expect(two.worlds.a.packs).toEqual({ class: 'world.classes', spell: 'world.spells' });
    const other = withSent(two, { world: 'b', name: 'Greyhollow', at: '2026-12-26T10:00:00Z', packs: {}, rows: {} });
    expect(Object.keys(other.worlds)).toEqual(['a', 'b']);
    expect(lastWorld(other)).toBe('a');
  });

  it('forgets what an emptied compendium held, and nothing else', () => {
    const spell: SentLine = { at: 't', hash: 's', docs: [uuid('cccccccccccccccc', 'world.spells')] };
    const two = withSent(one, { world: 'a', name: 'Ashveil', at: 't', packs: {}, rows: { 'spell:x': spell } });
    const emptied = withSent(two, { world: 'a', name: 'Ashveil', at: 't', packs: {}, rows: {}, emptied: 'world.classes' });
    expect(Object.keys(emptied.worlds.a.rows)).toEqual(['spell:x']);
  });

  it('comes back from its file, and one it cannot read is an error', () => {
    const log = { ...one, all: true, ticked: ['spell:x'] };
    expect(parseSendLog(sendLogText(log))).toEqual(log);
    expect(() => parseSendLog('{"version":1,')).toThrow('JSON');
    expect(() => parseSendLog('{"version":9,"ticked":["x"]}')).toThrow('version 9');
  });
});
