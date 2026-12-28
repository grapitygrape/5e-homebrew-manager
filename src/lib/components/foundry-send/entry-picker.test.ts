/**
 * Send to Foundry, step 1, rendered server-side: which entries the picker draws
 * and what it says of each, and what Start and "Translate again" do with none,
 * some or all of them ticked.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'svelte/server';
import { actionTag, actionTags, hasAction, isDisabled } from '#lib/__tests__/actions.ts';
import type { InWorld } from '#lib/engine/foundry/send-log.ts';
import type { SendGroup, SendRow } from '#lib/engine/foundry/send-rows.ts';
import type { Prepared, SendPage } from '#lib/state/send-page.svelte.ts';
import { WorldPick } from '#lib/state/world-pick.svelte.ts';
import EntryPicker from './EntryPicker.svelte';
import TranslateStep from './TranslateStep.svelte';

const bridge = vi.hoisted(() => ({ clients: [] as unknown[] }));
vi.mock('#lib/state/foundry.svelte.ts', () => ({
  foundry: {
    get status() {
      return { connected: bridge.clients.length > 0, clients: bridge.clients, allowedOrigins: [], refused: [] };
    },
  },
}));

interface Entry {
  name: string;
  group: SendGroup;
  prepared: Prepared;
  world: InWorld;
}
const YEAR = new Date().getFullYear();
const BOOK: Entry[] = [
  { name: 'Ember Lash', group: 'spell', prepared: 'ready', world: { is: 'sent', at: `${YEAR}-03-14T12:00:00Z` } },
  { name: 'Frost Ward', group: 'spell', prepared: 'changed', world: { is: 'changed', at: `${YEAR}-03-14T12:00:00Z` } },
  { name: 'Grave Bloom', group: 'spell', prepared: 'look', world: { is: 'removed', at: `${YEAR}-03-14T12:00:00Z` } },
  { name: 'Hollow Step', group: 'spell', prepared: 'new', world: { is: 'not-sent' } },
  { name: 'Tidewarden', group: 'feature', prepared: 'text-only', world: { is: 'unknown-version' } },
  { name: 'Road Hazards', group: 'table', prepared: 'none', world: { is: 'not-sent' } },
];

function pageOf(ticked: string[], over: Partial<Record<keyof SendPage, unknown>> = {}): SendPage {
  const rows = BOOK.map((e): SendRow => ({ id: e.name, group: e.group, name: e.name, prop: e.group, records: [], docs: [], hash: '' }));
  const of = (r: SendRow) => BOOK.find((e) => e.name === r.id)!;
  return {
    file: 'Me; Brew.json',
    rows,
    tickedRows: rows.filter((r) => ticked.includes(r.id)),
    allTicked: ticked.length === BOOK.length,
    isTicked: (id: string) => ticked.includes(id),
    prepared: (r: SendRow) => of(r).prepared,
    inWorld: (r: SendRow) => of(r).world,
    worldName: 'Greyhollow',
    worldOpen: true,
    checkProblem: '',
    untested: new Set(),
    notListed: [],
    siteDataMissing: false,
    brew: null,
    world: new WorldPick(),
    checkWorld: async () => {},
    entries: [],
    todo: [],
    waiting: [],
    look: [],
    progress: [],
    total: 0,
    done: 0,
    again: 0,
    ran: false,
    canGoOn: false,
    busy: false,
    sending: null,
    phase: '',
    problem: '',
    asking: {},
    leftOut: [],
    uncheckedInBook: 0,
    pick: { agent: 'claude-acp' },
    agentLine: 'Claude',
    ...over,
  } as unknown as SendPage;
}
const clean = (body: string): string => body.replace(/<!--[\s\S]*?-->/g, '');
const picker = (page: SendPage, props: Record<string, unknown> = {}): string => clean(render(EntryPicker, { props: { page, ...props } }).body);
const step = (page: SendPage): string => clean(render(TranslateStep, { props: { page } }).body);
const drawn = (body: string): string[] => BOOK.map((e) => e.name).filter((n) => body.includes(n));

beforeEach(() => {
  bridge.clients = [];
});

describe('EntryPicker', () => {
  it('starts with its groups closed, and draws the entries of an open one only', () => {
    const closed = picker(pageOf(['Ember Lash']));
    expect(actionTags(closed, 'open-group')).toHaveLength(3);
    expect(hasAction(closed, 'tick-entry')).toBe(false);
    expect(closed).toContain('1 of 4');
    const open = picker(pageOf([]), { opened: { spell: true } });
    expect(drawn(open)).toEqual(['Ember Lash', 'Frost Ward', 'Grave Bloom', 'Hollow Step']);
  });

  it('draws only what a search or a filter matches, in any group', () => {
    expect(drawn(picker(pageOf([]), { search: 'WARD' }))).toEqual(['Frost Ward', 'Tidewarden']);
    expect(drawn(picker(pageOf([]), { show: 'not-sent' }))).toEqual(['Hollow Step', 'Road Hazards']);
    expect(drawn(picker(pageOf([]), { show: 'changed' }))).toEqual(['Frost Ward', 'Grave Bloom']);
    const found = picker(pageOf([]), { search: 'ward' });
    // The boxes above them tick what is shown, and say so.
    expect(actionTags(found, 'tick-group')).toHaveLength(2);
    expect(actionTag(found, 'tick-group')).toContain('Tick the 1 shown');
    expect(drawn(picker(pageOf([]), { search: 'nothing like it' }))).toEqual([]);
  });

  it('says how each entry stands', () => {
    const body = picker(pageOf([]), { search: ' ' , opened: { spell: true, feature: true, table: true } });
    const words = body.replace(/<[^>]+>/g, '|').replace(/\s*\|[\s|]*/g, '|');
    expect(words).toContain('|Ember Lash|Ready|Sent Mar 14|');
    expect(words).toContain('|Frost Ward|Text changed|Changed since sent|');
    expect(words).toContain('|Grave Bloom|Needs a look|Removed in Foundry|');
    expect(words).toContain('|Hollow Step|Not translated|Not sent|');
    expect(words).toContain('|Tidewarden|Text only|In Foundry, version unknown|');
    expect(words).toContain('|Road Hazards|No translation needed|Not sent|');
  });

  it("says when what it shows of the world isn't from now", () => {
    expect(picker(pageOf([]))).not.toContain('last send');
    expect(picker(pageOf([], { worldOpen: false }))).toContain("Greyhollow isn't open, so this is from the last send.");
    expect(picker(pageOf([], { checkProblem: 'Foundry went away.' }))).toContain('Foundry went away.');
    // It may be open: it's only not chosen yet.
    bridge.clients = [{ clientId: 'a' }, { clientId: 'b' }];
    expect(picker(pageOf([], { worldOpen: false }))).not.toContain("isn't open");
    expect(picker(pageOf([], { worldOpen: false, worldName: '' }))).not.toContain('last send');
  });

  it('says to send an entry again once what it links to is there, among the changed ones', () => {
    const linking = pageOf([], { inWorld: (r: SendRow) => (r.name === 'Ember Lash' ? { is: 'links', at: '2026-03-14T12:00:00Z' } : { is: 'not-sent' }) });
    const body = picker(linking, { show: 'changed' });
    expect(actionTags(body, 'tick-entry')).toHaveLength(1);
    expect(body).toContain('Send again to link');
  });

  it("names what isn't listed and why, and says nothing when all is", () => {
    const lost = { name: 'Lost Wight', error: 'copies Wight, which is missing' };
    const body = picker(pageOf([], { notListed: [lost, { ...lost, name: 'Other' }], siteDataMissing: true }));
    expect(body).toContain("2 entries aren't listed");
    expect(body).toMatch(/Lost Wight[\s\S]*copies Wight, which is missing/);
    expect(body).toContain('official site data');
    expect(picker(pageOf([], { notListed: [lost] }))).toContain("1 entry isn't listed");
    expect(picker(pageOf([], { notListed: [lost] }))).not.toContain('official site data');
    expect(picker(pageOf([]))).not.toContain('listed');
  });

  it('turns every box off while something runs', () => {
    const body = picker(pageOf([]), { disabled: true, opened: { spell: true } });
    const boxes = ['tick-all', 'tick-group', 'tick-entry'].flatMap((a) => actionTags(body, a));
    expect(boxes).toHaveLength(8);
    expect(boxes.every(isDisabled)).toBe(true);
  });
});

describe('TranslateStep', () => {
  it('has Start off until something is ticked', () => {
    const none = step(pageOf([]));
    expect(isDisabled(actionTag(none, 'start'))).toBe(true);
    const todo = [{ id: 'x', name: 'Hollow Step', kind: 'spell', is: 'new' }];
    expect(isDisabled(actionTag(step(pageOf(['Hollow Step'], { todo, total: 1 })), 'start'))).toBe(false);
  });

  it('takes no start and no pasted answer while the book is being sent from elsewhere', () => {
    const meta = { id: 'c', kind: 'spell', label: 'Spells', families: [], records: [{ id: 'x', key: { prop: 'spell', name: 'Hollow Step', source: 'S' }, hash: '', reasons: [] }], tokens: 1, promptTokens: 1, createdAt: '' };
    const todo = [{ id: 'x', name: 'Hollow Step', kind: 'spell', is: 'new' }];
    // An entry's own send, and the ticked ones': the second is named ''.
    for (const sending of ['Hollow Step', '']) {
      const fresh = step(pageOf(['Hollow Step'], { sending, todo, total: 1, uncheckedInBook: 4 }));
      expect(isDisabled(actionTag(fresh, 'start'))).toBe(true);
      expect(isDisabled(actionTag(fresh, 'check-all'))).toBe(true);
      const by = step(pageOf(['Hollow Step'], { sending, byHand: true, waiting: [meta], pasteError: {}, todo, total: 1 }));
      // The box takes no drop, and its button saves nothing.
      expect(actionTag(by, 'drop-reply')).toContain('aria-disabled="true"');
    }
  });

  it('offers to check the whole book only while that is more than Start does', () => {
    const todo = [{ id: 'x', name: 'Hollow Step', kind: 'spell', is: 'new' }];
    expect(hasAction(step(pageOf([], { uncheckedInBook: 4 })), 'check-all')).toBe(true);
    expect(hasAction(step(pageOf(['Hollow Step'], { todo, uncheckedInBook: 1 })), 'check-all')).toBe(false);
    // The second read needs an agent.
    expect(hasAction(step(pageOf([], { uncheckedInBook: 4, byHand: true })), 'check-all')).toBe(false);
  });

  it('names what cannot go to Foundry', () => {
    const body = step(pageOf([], { leftOut: [{ key: 'reward', label: 'Rewards', names: ['Curse of Wax'] }] }));
    expect(body).toContain('rewards (1)');
    expect(body).toContain('Curse of Wax');
  });

  it('goes on to Send with entries nothing has to translate', () => {
    const body = step(pageOf(['Road Hazards'], { canGoOn: true }));
    expect(hasAction(body, 'start')).toBe(false);
    expect(isDisabled(actionTag(body, 'next'))).toBe(false);
  });

  it('offers to translate again only what has an answer', () => {
    expect(hasAction(step(pageOf(['Hollow Step'])), 'translate-again')).toBe(false);
    const body = step(pageOf(['Ember Lash'], { again: 1, ran: true, canGoOn: true }));
    expect(hasAction(body, 'translate-again')).toBe(true);
    // It asks first.
    expect(hasAction(body, 'confirm-again')).toBe(false);
  });

  it('shows how far each ticked group is while it runs, and no boxes', () => {
    const body = step(pageOf(['Ember Lash'], { busy: true, phase: 'translating', total: 8, done: 3, progress: [{ id: 'spell', label: 'Spells', total: 8, done: 3 }] }));
    expect(hasAction(body, 'tick-group')).toBe(false);
    expect(body).toContain('3 of 8');
    expect(body).not.toContain('Tables');
  });

  it('keeps the picker, and Start for something ticked since, while requests wait to be answered by hand', () => {
    const meta = { id: 'c', kind: 'spell', label: 'Spells', families: [], records: [{ id: 'x', key: { prop: 'spell', name: 'Hollow Step', source: 'S' }, hash: '', reasons: [] }], tokens: 1, promptTokens: 1, createdAt: '' };
    const entry = (id: string) => ({ id, name: id, kind: 'spell', is: 'same' });
    const by = { byHand: true, waiting: [meta], pasteError: {}, total: 2 };
    const waiting = step(pageOf(['Hollow Step'], { ...by, todo: [entry('x')] }));
    expect([hasAction(waiting, 'tick-all'), hasAction(waiting, 'start')]).toEqual([true, false]);
    expect(hasAction(step(pageOf(['Hollow Step', 'Frost Ward'], { ...by, todo: [entry('x'), entry('y')] })), 'start')).toBe(true);
  });

  it('calls the picked entries changed only when their text did, not when they were never translated', () => {
    const some = (is: 'new' | 'changed', done: number) =>
      step(pageOf(['Ember Lash', 'Frost Ward'], { ran: true, done, total: done + 1, todo: [{ id: 'x', is }] }));
    expect(some('changed', 0)).toContain('1 entry changed');
    expect(some('changed', 0)).not.toContain('The other');
    expect(some('changed', 1)).toContain("The other 1 won't change");
    expect(some('new', 1)).not.toContain('1 entry changed');
    expect(some('new', 1)).toContain('1 of 2 done');
  });
});
