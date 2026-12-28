/**
 * "Export as module": the book module's module.json (engine/foundry/
 * module-json.ts), writing it (services/foundry-module-export.ts), the
 * export that fills its packs (lib/foundry-module-export.ts), and the
 * bridge's reasons a module pack can't open yet
 * (foundry-homebrew-bridge/scripts/lib/module-pack.js). Made-up books only.
 */
import { describe, it, expect, beforeAll, afterEach } from 'vitest';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { setFs } from '#lib/fs/index.ts';
import { bookColor } from '#lib/engine/foundry/export-layout.ts';
import { nodeFsAdapter } from '#lib/server/node-fs.ts';
import {
  buildModuleJson,
  defaultModuleVersion,
  dnd5eMinimum,
  isModuleSlug,
  isSemver,
  moduleId,
  moduleKeys,
  modulePackIds,
  MODULE_FLAG,
} from '#lib/engine/foundry/module-json.ts';
import {
  lookupBookModuleIn,
  moduleProblems,
  pickDataPath,
  writeBookModuleIn,
} from '#lib/services/foundry-module-export.ts';
import {
  modulePackProblem,
  packModule,
} from '../../../../foundry-homebrew-bridge/scripts/lib/module-pack.js';

/** A made-up book with a chapter, a spell, a class, a creature and a feat. */
const brew = (): Record<string, unknown> => ({
  _meta: {
    sources: [
      {
        json: 'GlimmerGuide',
        abbreviation: 'GG',
        full: "The Glimmerwood Guide",
        authors: ['Ada Fernwick', 'Bo Tallow'],
        version: '2.1.0',
        url: 'https://example.com/glimmer',
      },
      { json: 'GlimmerExtra', authors: ['Bo Tallow', 'Cy Moss'] },
    ],
  },
  book: [{ name: 'The Glimmerwood Guide', id: 'GG', source: 'GlimmerGuide' }],
  bookData: [
    {
      id: 'GG',
      source: 'GlimmerGuide',
      data: [{ type: 'section', name: 'Welcome', entries: ['Hello.'] }],
    },
  ],
  spell: [
    {
      name: 'Glimmer Bolt',
      source: 'GlimmerGuide',
      level: 1,
      school: 'V',
      time: [{ number: 1, unit: 'action' }],
      range: { type: 'point', distance: { type: 'feet', amount: 60 } },
      components: { v: true },
      duration: [{ type: 'instant' }],
      entries: ['A bolt of light.'],
    },
  ],
  monster: [
    {
      name: 'Glimmer Moth',
      source: 'GlimmerGuide',
      size: ['T'],
      type: 'beast',
      ac: [12],
      hp: { average: 2, formula: '1d4' },
      speed: { walk: 5, fly: 30 },
      str: 2, dex: 14, con: 10, int: 2, wis: 12, cha: 6,
      cr: '0',
    },
  ],
  feat: [{ name: 'Moth Friend', source: 'GlimmerGuide', entries: ['Friends.'] }],
});

describe('module.json for a book', () => {
  it('names the module after the source json and keeps it stable', () => {
    expect(moduleId(brew())).toBe('glimmerguide');
    expect(() => moduleId({ _meta: { sources: [] } })).toThrow(/json/);
  });

  it('declares one pack per type, in the book order, with short labels', () => {
    const m = buildModuleJson(brew());
    expect(m.id).toBe('glimmerguide');
    expect(m.title).toBe('The Glimmerwood Guide');
    expect(m.version).toBe('2.1.0');
    expect(m.url).toBe('https://example.com/glimmer');
    expect(m.authors).toEqual([
      { name: 'Ada Fernwick' },
      { name: 'Bo Tallow' },
      { name: 'Cy Moss' },
    ]);
    expect(m.compatibility).toEqual({ minimum: '14', verified: '14' });
    expect(m.relationships.systems).toEqual([
      {
        id: 'dnd5e',
        type: 'system',
        compatibility: { minimum: dnd5eMinimum(), verified: expect.any(String) },
      },
    ]);
    expect(m.packs.map((p) => [p.name, p.label, p.type])).toEqual([
      ['books', 'The Glimmerwood Guide', 'JournalEntry'],
      ['feats', 'Feats', 'Item'],
      ['spells', 'Spells', 'Item'],
      ['creatures', 'Creatures', 'Actor'],
    ]);
    const book = m.packs[0];
    expect(book.path).toBe('packs/books');
    expect(book.ownership).toEqual({ PLAYER: 'OBSERVER', ASSISTANT: 'OWNER' });
    expect(book.system).toBe('dnd5e');
    expect(book.flags).toEqual({
      dnd5e: { display: 'table-of-contents' },
      [MODULE_FLAG]: { export: { source: 'GlimmerGuide', key: 'book', pack: 'glimmerguide.books' } },
    });
    expect(m.packFolders).toEqual([
      {
        name: 'The Glimmerwood Guide',
        sorting: 'm',
        color: bookColor('GlimmerGuide'),
        packs: ['books', 'feats', 'spells', 'creatures'],
      },
    ]);
    expect(m.flags).toEqual({
      dnd5e: { sourceBooks: { GG: 'The Glimmerwood Guide' } },
      [MODULE_FLAG]: { book: 'GlimmerGuide' },
    });
    expect(modulePackIds(m)).toEqual({
      book: 'glimmerguide.books',
      feat: 'glimmerguide.feats',
      spell: 'glimmerguide.spells',
      monster: 'glimmerguide.creatures',
    });
  });

  it('takes the id and version the creator chose, checked', () => {
    const m = buildModuleJson(brew(), { id: 'ada-glimmer', version: '3.0.1' });
    expect(m.id).toBe('ada-glimmer');
    expect(m.version).toBe('3.0.1');
    expect(modulePackIds(m).spell).toBe('ada-glimmer.spells');
    expect(() => buildModuleJson(brew(), { id: 'Ada Glimmer' })).toThrow(/module id/);
    expect(() => buildModuleJson(brew(), { version: '3.0' })).toThrow(/version/);
    expect(isSemver('1.2.3')).toBe(true);
    expect(isSemver('1.2.3-rc.1+b5')).toBe(true);
    expect(isSemver('01.2.3')).toBe(false);
    expect(isSemver('v1.2.3')).toBe(false);
    expect(isModuleSlug('my-book')).toBe(true);
    expect(isModuleSlug('my--book')).toBe(false);
    const b = brew();
    expect(defaultModuleVersion(b)).toBe('2.1.0');
    expect(defaultModuleVersion(b, { version: '0.4.0' })).toBe('0.4.0');
    delete (b._meta as { sources: { version?: string }[] }).sources[0].version;
    expect(defaultModuleVersion(b)).toBe('1.0.0');
  });

  it.each([
    ['1.0', '1.0.0'],
    ['1.12', '1.12.0'],
    ['2.02', '2.2.0'],
    ['v.1.0 01/04/2023', '1.0.0'],
    ['A website', '1.0.0'],
  ])('takes the version %j of a homebrew file as %s', (written, version) => {
    const b = brew();
    (b._meta as { sources: { version?: string }[] }).sources[0].version = written;
    expect(buildModuleJson(b).version).toBe(version);
  });

  it('writes only the types asked for', () => {
    expect(moduleKeys(brew(), ['monster', 'spell'])).toEqual([
      'spell',
      'monster',
    ]);
    expect(buildModuleJson(brew(), { keys: ['spell'] }).packs).toHaveLength(1);
  });

  it('keeps what the creator added, and packs not written this time', () => {
    const first = buildModuleJson(brew());
    const edited = {
      ...first,
      version: '0.9.0',
      description: 'My own words.',
      manifest: 'https://example.com/module.json',
      download: 'https://example.com/module.zip',
      flags: {
        ...first.flags,
        dnd5e: {
          ...(first.flags.dnd5e as object),
          spellLists: ['Compendium.glimmerguide.lists.JournalEntry.x'],
        },
      },
    };
    const b = brew();
    delete (b._meta as { sources: { version?: string }[] }).sources[0].version;
    const again = buildModuleJson(b, { keys: ['spell'], existing: edited });
    expect(again.version).toBe('0.9.0');
    expect(again.description).toBe('My own words.');
    expect(again.manifest).toBe('https://example.com/module.json');
    expect(again.download).toBe('https://example.com/module.zip');
    expect((again.flags.dnd5e as { spellLists: string[] }).spellLists).toHaveLength(1);
    expect(again.packs.map((p) => p.name)).toEqual([
      'books',
      'feats',
      'spells',
      'creatures',
    ]);
    // module.json's version comes before the file's; the dialog's wins.
    expect(buildModuleJson(brew(), { existing: edited }).version).toBe('0.9.0');
    expect(
      buildModuleJson(brew(), { existing: edited, version: '1.0.0-beta.2' })
        .version,
    ).toBe('1.0.0-beta.2');
    // The id is locked once module.json has one.
    expect(buildModuleJson(brew(), { existing: edited, id: 'other' }).id).toBe(
      'glimmerguide',
    );
  });

  it('has the keys and types the official modules use', () => {
    const m = buildModuleJson(brew());
    for (const k of ['id', 'title', 'version', 'authors', 'compatibility', 'relationships', 'packs', 'packFolders', 'flags'])
      expect(m).toHaveProperty(k);
    for (const p of m.packs)
      expect(Object.keys(p).sort()).toEqual(
        ['flags', 'label', 'name', 'ownership', 'path', 'system', 'type'],
      );
    expect(moduleProblems(m)).toEqual([]);
  });
});

describe('writing the module.json', () => {
  let root = '';
  beforeAll(() => setFs(nodeFsAdapter));
  afterEach(async () => {
    if (root) await rm(root, { recursive: true, force: true });
  });

  it('picks the install by the world URL, else the only one', () => {
    const installs = [
      { urls: ['http://localhost:30000'], dataPath: 'D:/Foundry/Data' },
      { urls: ['http://192.168.1.5:30001/game'], dataPath: 'E:/Other' },
    ];
    expect(pickDataPath(installs, 'http://192.168.1.5:30001')).toBe('E:/Other');
    expect(pickDataPath(installs.slice(0, 1), 'http://elsewhere')).toBe(
      'D:/Foundry/Data',
    );
    expect(() => pickDataPath(installs, 'http://elsewhere')).toThrow(/Settings/);
    expect(() => pickDataPath([], null)).toThrow(/data folder/);
  });

  it('writes module.json, rewrites only on change, refuses another module', async () => {
    root = await mkdtemp(path.join(tmpdir(), 'hbm-module-'));
    const modules = path.join(root, 'modules');
    await mkdir(modules);
    const m = buildModuleJson(brew());
    const first = await writeBookModuleIn(modules, m);
    expect(first).toMatchObject({ created: true, changed: true });
    const text = await readFile(path.join(modules, 'glimmerguide', 'module.json'), 'utf8');
    expect(JSON.parse(text).id).toBe('glimmerguide');
    expect(await writeBookModuleIn(modules, m)).toMatchObject({ changed: false });
    const found = await lookupBookModuleIn(modules, 'GlimmerGuide');
    expect(found.own?.id).toBe('glimmerguide');
    expect(found.own?.existing.id).toBe('glimmerguide');
    // Its id can't change once it exists.
    const moved = await writeBookModuleIn(modules, { ...m, id: 'glimmer-two' }).then(
      () => '',
      (e: Error) => e.message,
    );
    expect(moved).toMatch(/can't change/);

    await mkdir(path.join(modules, 'otherbook'));
    await writeFile(
      path.join(modules, 'otherbook', 'module.json'),
      JSON.stringify({ id: 'otherbook', title: 'Someone else' }),
    );
    // Another book's module, aimed at a folder someone else's module holds.
    const other = {
      ...m,
      id: 'otherbook',
      flags: { ...m.flags, [MODULE_FLAG]: { book: 'SomeOtherBook' } },
    };
    const refused = await writeBookModuleIn(modules, other).then(
      () => '',
      (e: Error) => e.message,
    );
    expect(refused).toMatch(/won't be overwritten/);
    expect(JSON.parse(await readFile(path.join(modules, 'otherbook', 'module.json'), 'utf8')).title).toBe('Someone else');
    const other2 = await lookupBookModuleIn(modules, 'SomeOtherBook', 'otherbook');
    expect(other2).toMatchObject({ own: null, taken: true });
    expect((await lookupBookModuleIn(modules, 'SomeOtherBook', 'free-id')).taken).toBe(false);
  });

  it("leaves the packs a creator added alone, whatever they hold", () => {
    const first = buildModuleJson(brew());
    const maps = { name: 'maps', label: 'Maps', path: 'packs/maps.db', type: 'Scene', system: 'dnd5e' };
    const again = buildModuleJson(brew(), {
      existing: { ...first, packs: [...first.packs, maps] },
    });
    expect(again.packs).toContainEqual(maps);
    expect(moduleProblems(again)).toEqual([]);
  });

  it('refuses ids and pack paths that are not plain slugs', async () => {
    const m = buildModuleJson(brew());
    expect(moduleProblems({ ...m, id: '../x' })).toHaveLength(1);
    expect(moduleProblems({ ...m, version: 'one' })).toHaveLength(1);
    expect(moduleProblems({ ...m, id: 'foundry-homebrew-bridge' })).toHaveLength(1);
    expect(
      moduleProblems({ ...m, packs: [{ ...m.packs[0], path: '../../evil' }] }),
    ).toHaveLength(1);
  });
});

describe('the bridge: why a module pack will not open', () => {
  it('reads the module from a pack id', () => {
    expect(packModule('glimmerguide.spells')).toBe('glimmerguide');
    expect(packModule('world.spells')).toBe('');
    expect(packModule('spells')).toBe('');
  });

  it('tells install, enable and reload apart', () => {
    const id = 'glimmerguide.spells';
    expect(modulePackProblem({ id, known: true, active: true, found: true })).toBeNull();
    expect(modulePackProblem({ id, known: false, active: false, found: false })).toBe('missing');
    expect(modulePackProblem({ id, known: true, active: false, found: false })).toBe('inactive');
    expect(modulePackProblem({ id, known: true, active: true, found: false })).toBe('reload');
    expect(modulePackProblem({ id: 'world.x', known: false, active: false, found: true })).toBe('not-module');
  });
});
