/**
 * engine/build/snapshot.ts — the saved Foundry version of a built source:
 * its files, the links between the book's own documents, and the intake
 * overlay applied. Made-up book.
 */
import { describe, it, expect } from 'vitest';
import { emptyOverlay, overlayRecord, withAccepted } from '#lib/engine/intake/overlay.ts';
import { snapshotFiles } from '#lib/engine/build/snapshot.ts';
import type { Obj } from '#lib/util.ts';

const spell = (name: string, entries: unknown[]): Obj => ({
  name,
  source: 'GlimmerGuide',
  level: 1,
  school: 'V',
  time: [{ number: 1, unit: 'action' }],
  range: { type: 'point', distance: { type: 'feet', amount: 60 } },
  components: { v: true },
  duration: [{ type: 'instant' }],
  entries,
});

const brew = (): Obj => ({
  _meta: {
    sources: [{ json: 'GlimmerGuide', abbreviation: 'GG', full: 'Glimmer Guide', authors: ['Ada'], version: '1.0.0' }],
    edition: 'classic',
  },
  spell: [
    spell('Glimmer Bolt', ['A bolt of light. See also {@spell Glimmer Mend|GlimmerGuide}.']),
    spell('Glimmer Mend', ['Light that knits a wound.']),
  ],
});

const OPTS = { at: '2026-12-16T10:00:00.000Z', exporter: '5e Homebrew Manager 9.9.9' };
const parse = (files: { name: string; text: string }[], name: string): Obj =>
  JSON.parse(files.find((f) => f.name === name)!.text) as Obj;

describe('the Foundry snapshot', () => {
  it('makes one file per compendium plus a manifest', () => {
    const files = snapshotFiles(brew(), null, OPTS);
    expect(files.map((f) => f.name)).toEqual(['spell.json', 'manifest.json']);

    const spells = parse(files, 'spell.json') as { documents: Obj[] };
    expect(spells.documents.map((d) => d.name).sort()).toEqual(['Glimmer Bolt', 'Glimmer Mend']);

    expect(parse(files, 'manifest.json')).toEqual({
      source: 'GlimmerGuide',
      rules: '2014',
      dnd5e: expect.any(String),
      exporter: '5e Homebrew Manager 9.9.9',
      at: OPTS.at,
      moduleId: 'glimmerguide',
      packs: [{ key: 'spell', id: 'glimmerguide.spells', count: 2 }],
      notes: [],
    });
  });

  it("links use the module's pack ids", () => {
    const files = snapshotFiles(brew(), null, OPTS);
    const bolt = (parse(files, 'spell.json') as { documents: { name: string; system: { description: { value: string } } }[] }).documents.find(
      (d) => d.name === 'Glimmer Bolt',
    )!;
    const text = bolt.system.description.value;
    expect(text).toContain('Compendium.glimmerguide.spells.');
    expect(text).not.toContain('world.unlinked');
  });

  it('the overlay is applied', () => {
    const accepted = overlayRecord(
      {
        id: 'spell:Glimmer Mend',
        key: { prop: 'spell', name: 'Glimmer Mend', source: 'GlimmerGuide' },
        why: 'test',
        native: [{ field: 'level', value: 3, quote: '' }],
        leftOut: [],
      } as never,
      { hash: 'h', call: 'c', dnd5e: '1', at: OPTS.at },
    );
    const overlay = withAccepted(emptyOverlay(), [accepted]);
    const level = (files: { name: string; text: string }[]): unknown =>
      (parse(files, 'spell.json') as { documents: { name: string; system: { level: number } }[] }).documents.find((d) => d.name === 'Glimmer Mend')!
        .system.level;

    expect(level(snapshotFiles(brew(), null, OPTS))).toBe(1);
    expect(level(snapshotFiles(brew(), overlay, OPTS))).toBe(3);
  });

  it("says when the site data a copy needs could not be read", () => {
    const notes = (files: { name: string; text: string }[]) => (parse(files, 'manifest.json') as { notes: string[] }).notes;
    expect(notes(snapshotFiles(brew(), null, OPTS))).toEqual([]);
    const missing = notes(snapshotFiles(brew(), null, { ...OPTS, siteDataMissing: true }));
    expect(missing).toHaveLength(1);
    expect(missing[0]).toMatch(/site data could not be read/);
  });
});
