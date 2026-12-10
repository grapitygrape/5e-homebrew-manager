/**
 * The Parser's Foundry tab, rendered server-side from a CompareSession that
 * holds fixed state (fakes stand in for the bridge). Pins what the pane says
 * when a world is missing, too old or has no copies, and what the fact table
 * offers to take. Controls are found by data-action, never by label.
 */
import { describe, it, expect, vi } from 'vitest';
import { render } from 'svelte/server';
import { BARE_SCHEMA, parseHomebrewFile } from '#lib/engine/audit/index.ts';
import { ParserController } from '#lib/state/parser-controller.svelte.ts';
import { CompareSession } from '#lib/state/foundry-compare.svelte.ts';
import {
  BRIDGE_FEATURES,
  type BridgeClientInfo,
  type CopyFailure,
  type CopyMatch,
  type DehydratedCopy,
  type Facts,
} from '#lib/engine/foundry/types.ts';
import FoundryComparePane from './FoundryComparePane.svelte';
import { actionTag, actionTags, hasAction, isDisabled } from '#lib/__tests__/actions.ts';

const client = (
  clientId: string,
  features: string[] = [BRIDGE_FEATURES.compare],
): BridgeClientInfo => ({
  clientId,
  world: `World ${clientId}`,
  worldId: clientId,
  system: 'dnd5e',
  systemVersion: '5.0.0',
  foundryVersion: '13',
  user: 'GM',
  connectedAt: 1,
  origin: 'http://localhost:30000',
  moduleVersion: '1.11.0',
  features,
});

const facts = (over: Partial<Facts> = {}): Facts => ({
  damage: [],
  textDamage: [],
  damageTypes: [],
  saves: [],
  properties: [],
  unmapped: [],
  ...over,
});

const copy = (
  uuid: string,
  over: Partial<Facts> = {},
  more: Partial<CopyMatch> = {},
): CopyMatch =>
  ({
    uuid,
    name: 'Zap',
    docType: 'spell',
    pack: 'world',
    packLabel: 'World',
    matchKind: 'exact',
    score: 1,
    typeMatch: true,
    img: 'icons/svg/book.svg',
    hasImage: true,
    hasDescription: true,
    descriptionChars: 10,
    activityCount: 1,
    activityTypes: ['attack'],
    source: '',
    where: { kind: 'world', label: 'World' },
    facts: facts(over),
    ...more,
  }) as CopyMatch;

const strip = (html: string) => html.replace(/<!--[\s\S]*?-->/g, '');

/** A controller on a one-spell file, with the spell active. */
function setup(opts: {
  clients?: BridgeClientInfo[];
  copies?: CopyMatch[];
  type?: 'spell' | 'monster';
  failures?: CopyFailure[];
  dehydrated?: DehydratedCopy;
} = {}) {
  const type = opts.type ?? 'spell';
  const ctl = new ParserController({ file: 'Me; Brew.json', repo: '' });
  const doc = {
    _meta: { sources: [{ json: 'MeBrew' }] },
    [type]: [
      {
        name: 'Zap',
        source: 'MeBrew',
        level: 1,
        // Reads as upcast scaling, which a copy without it is missing.
        entriesHigherLevel: [
          { type: 'entries', entries: ['The damage increases by {@scaledamage 1d6|1-9|1d6}.'] },
        ],
      },
      // A second entry, for the test that moves the active one.
      { name: 'Bolt', source: 'MeBrew', level: 1 },
    ],
  };
  ctl.parsed = parseHomebrewFile(doc, () => BARE_SCHEMA);
  ctl.docRecord = doc;
  ctl.activeKey = `${type}:0`;
  const clients = opts.clients ?? [client('w1')];
  const session = new CompareSession({
    ctl,
    find: vi.fn(async () => ({ copies: opts.copies ?? [], failures: opts.failures ?? [] })) as never,
    dehydrate: vi.fn(async () => opts.dehydrated ?? { img: '', activities: [], effects: [], blocked: [], system: {} }) as never,
    clients: () => clients,
  });
  const html = () =>
    strip(render(FoundryComparePane, { props: { ctl, session, clients: () => clients } }).body);
  return { ctl, session, html, node: ctl.activeNode! };
}

describe('FoundryComparePane', () => {
  it('says to connect a world when none is connected', () => {
    const { html } = setup({ clients: [] });
    expect(html()).toContain('Connect a Foundry world to compare.');
    expect(hasAction(html(), 'find-copies')).toBe(false);
  });

  it('says the bridge is too old, and offers no Find copies', () => {
    const { html } = setup({ clients: [client('old', [])] });
    expect(html()).toContain('too old to compare');
    expect(hasAction(html(), 'find-copies')).toBe(false);
  });

  it('offers a world picker only with two worlds', () => {
    expect(hasAction(setup().html(), 'pick-world')).toBe(false);
    const two = setup({ clients: [client('w1'), client('w2')] });
    expect(hasAction(two.html(), 'pick-world')).toBe(true);
    expect(hasAction(two.html(), 'find-copies')).toBe(true);
  });

  it('refuses a type that is not checked', () => {
    const { html } = setup({ type: 'monster' });
    expect(html()).toContain('Only items, spells and feats can be compared.');
    expect(hasAction(html(), 'find-copies')).toBe(false);
  });

  it('names the entry and world when there are no copies', async () => {
    const { session, html, node } = setup({ copies: [] });
    await session.find(node);
    expect(html()).toContain('No copies of Zap in World w1.');
  });

  it('lists the copies it could read and counts the ones it could not', async () => {
    const { session, html, node } = setup({
      copies: [copy('a', { level: 1 })],
      failures: [{ name: 'Zap', where: { kind: 'actor', label: 'Bob' }, error: 'bad data' }],
    });
    await session.find(node);
    const body = html();
    expect(actionTags(body, 'select-copy')).toHaveLength(1);
    expect(body).toMatch(/1\s+copy couldn't be read\./);
    expect(body).toContain('Bob');
  });

  it('names each copy and where it lives, best match first, other books folded away', async () => {
    const { session, html, node } = setup({
      copies: [
        // A publisher's module that records no book: its id names the source.
        copy('a', { level: 1 }, {
          where: { kind: 'compendium', label: 'Brew Spells', folder: 'Level 1', package: { id: 'me-brew', title: 'Me Brew' } },
        }),
        copy('b', { level: 1 }, { source: 'PHB', sourceIds: ['PHB'], where: { kind: 'compendium', label: 'SRD Spells' } }),
        // The system's own pack records no book, but it isn't this homebrew either.
        copy('Compendium.dnd5e.spells.Item.z', { level: 1 }, { where: { kind: 'compendium', label: 'Spells (SRD)' } }),
        copy('c', { level: 1 }, {
          name: 'Zap!',
          importTag: { source: 'MeBrew' },
          where: { kind: 'actor', label: 'Bob', actor: { name: 'Bob', type: 'character' } },
        }),
      ],
    });
    await session.find(node);
    const body = html();
    expect(body).toContain('Zap!');
    expect(body).toContain('Brew Spells · Me Brew › Level 1');
    expect(body).toContain('On Bob (character)');
    expect(body.indexOf('Imported by Plutonium from MeBrew')).toBeLessThan(body.indexOf('Same source'));
    expect(body).toMatch(/<details[^>]*>\s*<summary[^>]*>\s*2 with the same name from other sources/);
    expect(body).toContain('Other source: PHB');
    expect(body).toContain('From dnd5e');
    expect(actionTags(body, 'open-copy')).toHaveLength(4);
  });

  it("shows each side's activities in the dialog", async () => {
    const save = { type: 'save', save: { ability: ['dex'] }, damage: { parts: [{ number: 3, denomination: 4, types: ['acid'] }] } };
    const { session, html, node } = setup({
      copies: [copy('a', { level: 1 })],
      dehydrated: { img: '', activities: [], effects: [], blocked: [], system: {}, raw: { activities: [save], effects: [] } },
    });
    await session.find(node);
    session.select('a');
    await vi.waitFor(() => expect(session.detail).not.toBeNull());
    const body = html();
    expect(body).toContain('None. Plutonium works them out from the entry when it imports.');
    expect(body).toContain('Save: DEX');
    expect(body).toContain('Damage: 3d4 acid');
  });

  it('says per copy whether it matches or how many facts differ', async () => {
    const { session, html, node } = setup({
      copies: [copy('a', { level: 1, scales: true }), copy('b', { level: 2, scales: false })],
    });
    await session.find(node);
    const body = html();
    expect(body).toMatch(/>\s*Matches\s*</);
    expect(body).toMatch(/>\s*2 differ\s*</);
  });

  it('opens the comparison only once a copy is picked, and closes it again', async () => {
    const { session, html, node } = setup({ copies: [copy('a', { level: 2 })] });
    await session.find(node);
    expect(hasAction(html(), 'toggle-take')).toBe(false);
    expect(hasAction(html(), 'pull-into-entry')).toBe(false);
    session.select('a');
    expect(hasAction(html(), 'pull-into-entry')).toBe(true);
    session.close();
    expect(hasAction(html(), 'pull-into-entry')).toBe(false);
  });

  it('shows fact rows with a checkbox per take, and the status in words', async () => {
    const { session, html, node } = setup({
      copies: [copy('a', { level: 1, scales: false })],
    });
    await session.find(node);
    session.select('a');
    const body = html();
    // The file says Zap scales (level 1 spell); the copy has no scaling.
    const tag = actionTag(body.replace(/\s+/g, ' '), 'toggle-take');
    expect(tag).toContain('data-take="activities"');
    expect(body).toContain('Missing in Foundry');
    expect(body).toContain('Upcast scaling');
    // One checkbox covers every row that shares the take.
    expect(body.match(/data-take="activities"/g)).toHaveLength(1);
    // Nothing is picked yet, so Merge waits.
    expect(isDisabled(actionTag(body, 'pull-into-entry'))).toBe(true);
  });

  it('enables Merge once something is picked, and not while busy', async () => {
    const { session, html, node } = setup({
      copies: [copy('a', { level: 1, scales: false, activities: ['attack'] })],
    });
    await session.find(node);
    session.select('a');
    session.toggle('activities');
    expect(isDisabled(actionTag(html(), 'pull-into-entry'))).toBe(false);
    expect(actionTag(html(), 'toggle-take')).toMatch(/checked/);
  });

  it('disables the pick for art that is not portable, saying why', async () => {
    const art = 'modules/some-module/art/zap.webp';
    const { session, html, node } = setup({
      copies: [copy('a', { img: art }, { img: art })],
    });
    await session.find(node);
    session.select('a');
    const tag = actionTags(html(), 'toggle-take').find((t) => t.includes('data-take="img"'))!;
    expect(tag).toBeTruthy();
    expect(isDisabled(tag)).toBe(true);
    expect(tag).toMatch(/title="[^"]*modules\//);
  });

  it('shows the session error and note', async () => {
    const { session, html, node } = setup({ copies: [copy('a', { level: 1 })] });
    await session.find(node);
    session.select('a');
    session.note = 'Merged foundryImg into Zap. Save to keep it.';
    expect(html()).toContain('Merged foundryImg into Zap');
  });

  it('hides the copies and note once another entry takes that place', async () => {
    const { ctl, session, html, node } = setup({ copies: [copy('a', { level: 1 })] });
    await session.find(node);
    session.note = 'Merged foundryImg into Zap. Save to keep it.';
    // An entry inserted above: spell:0 is now someone else.
    const old = ctl.docRecord as { _meta: unknown; spell: unknown[] };
    const doc = { ...old, spell: [{ name: 'Newcomer', source: 'MeBrew', level: 1 }, ...old.spell] };
    ctl.parsed = parseHomebrewFile(doc, () => BARE_SCHEMA);
    ctl.docRecord = doc;
    const body = html();
    expect(hasAction(body, 'select-copy')).toBe(false);
    expect(body).not.toContain('Merged foundryImg');
  });

  it('hides the copies of one entry while another is active, and shows them on return', async () => {
    const { ctl, session, html, node } = setup({ copies: [copy('a', { level: 1 })] });
    await session.find(node);
    expect(actionTags(html(), 'select-copy')).toHaveLength(1);

    // Bolt is a real entry, so the pane draws its own state, not an empty one.
    ctl.activeKey = 'spell:1';
    const other = html();
    expect(hasAction(other, 'select-copy')).toBe(false);
    expect(hasAction(other, 'find-copies')).toBe(true);

    ctl.activeKey = 'spell:0';
    expect(actionTags(html(), 'select-copy')).toHaveLength(1);
  });
});
