/**
 * What the bridge module reports an export can link to (its
 * scripts/lib/catalog.js `linkEntries`), and which journal pages it registers
 * as dnd5e spell lists (scripts/lib/spell-list-register.js). Entries are
 * made up; their shapes follow Foundry's index entries and dnd5e's data.
 */
import { describe, it, expect } from 'vitest';
import { linkEntries } from '../../../../foundry-homebrew-bridge/scripts/lib/catalog.js';
import {
  isExportedSpellLists,
  spellListPageUuids,
} from '../../../../foundry-homebrew-bridge/scripts/lib/spell-list-register.js';

describe('linkEntries', () => {
  it('reports items with their subtype and creatures from Actor compendia', () => {
    expect(
      linkEntries([
        {
          collection: 'mod.gear',
          packageType: 'module',
          documentName: 'Item',
          origin: 'compendium',
          entries: [
            {
              _id: 'aaaaaaaaaaaaaaaa',
              name: 'Emberwick Charm',
              type: 'equipment',
              system: { type: { value: 'trinket' }, source: { rules: '2024' } },
            },
            {
              _id: 'bbbbbbbbbbbbbbbb',
              name: 'Quickstep Ward',
              type: 'feat',
              system: { type: { value: 'feat' } },
            },
            // A class feature: not a link target.
            {
              _id: 'cccccccccccccccc',
              name: 'Quickstep Ward',
              type: 'feat',
              system: { type: { value: 'class' } },
            },
            {
              _id: 'dddddddddddddddd',
              name: 'Lanternwarden',
              type: 'subclass',
            },
          ],
        },
        {
          collection: 'mod.beasts',
          packageType: 'module',
          documentName: 'Actor',
          origin: 'compendium',
          entries: [
            {
              _id: 'eeeeeeeeeeeeeeee',
              name: 'Glimmerfang Stalker',
              type: 'npc',
              system: {
                details: { type: { value: 'beast' } },
                source: { rules: '2014' },
              },
            },
            { _id: 'ffffffffffffffff', name: 'Hero', type: 'character' },
          ],
        },
      ]),
    ).toEqual([
      {
        uuid: 'Compendium.mod.gear.Item.aaaaaaaaaaaaaaaa',
        name: 'Emberwick Charm',
        type: 'equipment',
        subtype: 'trinket',
        rules: '2024',
        packageType: 'module',
      },
      {
        uuid: 'Compendium.mod.gear.Item.bbbbbbbbbbbbbbbb',
        name: 'Quickstep Ward',
        type: 'feat',
        subtype: 'feat',
        packageType: 'module',
      },
      {
        uuid: 'Compendium.mod.gear.Item.dddddddddddddddd',
        name: 'Lanternwarden',
        type: 'subclass',
        packageType: 'module',
      },
      {
        uuid: 'Compendium.mod.beasts.Actor.eeeeeeeeeeeeeeee',
        name: 'Glimmerfang Stalker',
        type: 'npc',
        subtype: 'beast',
        rules: '2014',
        packageType: 'module',
      },
    ]);
  });

  it("tags the world's own items and actors with where they are", () => {
    const out = linkEntries([
      {
        collection: 'world:Item',
        packageType: 'world',
        documentName: 'Item',
        origin: 'world',
        entries: [
          {
            _id: 'gggggggggggggggg',
            uuid: 'Item.gggggggggggggggg',
            name: 'Emberwick Charm',
            type: 'equipment',
            system: { container: 'hhhhhhhhhhhhhhhh' },
          },
        ],
      },
      {
        collection: 'world:Actor',
        packageType: 'world',
        documentName: 'Actor',
        origin: 'actor',
        entries: [
          { _id: 'iiiiiiiiiiiiiiii', name: 'Glimmerfang Stalker', type: 'npc' },
          {
            _id: 'oooooooooooooooo',
            name: 'Bramblehorn Ram',
            type: 'npc',
            _stats: {
              compendiumSource: 'Compendium.mod.beasts.Actor.pppppppppppppppp',
            },
          },
        ],
      },
    ]);
    expect(out).toEqual([
      {
        uuid: 'Item.gggggggggggggggg',
        name: 'Emberwick Charm',
        type: 'equipment',
        packageType: 'world',
        contained: true,
        origin: 'world',
      },
      {
        uuid: 'Actor.iiiiiiiiiiiiiiii',
        name: 'Glimmerfang Stalker',
        type: 'npc',
        packageType: 'world',
        origin: 'actor',
      },
      {
        uuid: 'Actor.oooooooooooooooo',
        name: 'Bramblehorn Ram',
        type: 'npc',
        packageType: 'world',
        origin: 'actor',
        copied: true,
      },
    ]);
  });
});

describe('spellListPageUuids', () => {
  const flags = {
    'foundry-homebrew-bridge': {
      exporter: 'spell-lists@1',
      source: 'TestBook',
    },
  };
  const uuid =
    'Compendium.world.test-book-spell-lists.JournalEntry.jjjjjjjjjjjjjjjj';

  it("lists the spells pages of an export's Spell Lists entry", () => {
    expect(
      spellListPageUuids({
        uuid,
        flags,
        pages: [
          { _id: 'kkkkkkkkkkkkkkkk', type: 'spells' },
          { _id: 'llllllllllllllll', type: 'text' },
        ],
      }),
    ).toEqual([`${uuid}.JournalEntryPage.kkkkkkkkkkkkkkkk`]);
  });

  it('leaves other journal entries alone', () => {
    const other = {
      uuid,
      flags: { 'foundry-homebrew-bridge': { exporter: 'rules@1' } },
      pages: [{ _id: 'kkkkkkkkkkkkkkkk', type: 'spells' }],
    };
    expect(isExportedSpellLists(other)).toBe(false);
    expect(spellListPageUuids(other)).toEqual([]);
    expect(spellListPageUuids({ uuid, pages: other.pages })).toEqual([]);
    expect(isExportedSpellLists({ flags })).toBe(true);
  });
});
