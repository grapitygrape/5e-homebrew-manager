/**
 * lib/build-run.ts apiBuildIo.saveSnapshot — the saved Foundry version is the
 * brew as Send to Foundry sends it: the price list, then the intake overlay.
 * lib/api is faked; made-up book.
 */
import { beforeEach, describe, it, expect, vi } from 'vitest';
import type { Obj } from '#lib/util.ts';

const api = vi.hoisted(() => ({
  readHomebrewFile: vi.fn(),
  getIntakeOverlay: vi.fn(),
  getItemPrices: vi.fn(),
  getSavedEdits: vi.fn(async (): Promise<unknown[]> => []),
  getPreviewData: vi.fn(),
  getPreviewSiteFiles: vi.fn(),
  saveFoundrySnapshot: vi.fn(async () => ({ dir: 'd' })),
  listHomebrewFiles: vi.fn(),
  getSchemaMap: vi.fn(),
}));
vi.mock('../intake-run.ts', () => ({ apiIntakeIo: {} }));
vi.mock('#lib/api/index.ts', () => ({
  createHomebrewFile: vi.fn(),
  getGuide: vi.fn(),
  getBuildSource: vi.fn(),
  saveBuildSource: vi.fn(),
  saveBuildResult: vi.fn(),
  getBuildResults: vi.fn(),
  getFoundryWorldInfo: vi.fn(),
  getSettings: vi.fn(),
  openFoundryPack: vi.fn(),
  writeFoundryPack: vi.fn(),
  ...api,
}));

const { apiBuildIo } = await import('../build-run.ts');

const BREW: Obj = {
  _meta: { sources: [{ json: 'GlimmerGuide', abbreviation: 'GG', full: 'Glimmer Guide', authors: ['Ada'], version: '1.0.0' }], edition: 'classic' },
  item: [{ name: 'Glimmer Rod', source: 'GlimmerGuide', type: 'RD', rarity: 'rare', value: 100, entries: ['A rod that glows.'] }],
};
const ROWS = { rows: [{ name: 'Glimmer Rod', source: ['GlimmerGuide'], cost: 500 }] };

type Doc = { name: string; system: { price: { value: number; denomination: string } } };
const written = (): { name: string; text: string }[] => (api.saveFoundrySnapshot.mock.calls as unknown as [string, { name: string; text: string }[]][])[0][1];
const rodPrice = (): Doc['system']['price'] => {
  const file = written().find((f) => f.name === 'item.json')!;
  return (JSON.parse(file.text) as { documents: Doc[] }).documents.find((d) => d.name === 'Glimmer Rod')!.system.price;
};

describe('the source ids in use', () => {
  it("are each homebrew file's, and the official books' from the schema", async () => {
    api.listHomebrewFiles.mockResolvedValue({ homebrew: { files: [{ file: 'Ada; Glimmer Guide.json', sources: [{ json: 'GlimmerGuide' }, { json: 'GlimmerExtra' }] }] } });
    api.getSchemaMap.mockResolvedValue({ 'brew/sources-5etools.json': { $defs: { sources: { enum: ['NewOfficialBook'] } } } });
    const used = await apiBuildIo.sourceIds!();
    expect(used.get('glimmerextra')).toBe('Ada; Glimmer Guide.json');
    expect(used.get('newofficialbook')).toBe('');
    expect(used.get('phb')).toBe('');
    expect(used.has('something')).toBe(false);
  });
});

describe('the saved Foundry version', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    api.readHomebrewFile.mockResolvedValue(structuredClone(BREW));
    api.getIntakeOverlay.mockResolvedValue(null);
    api.getPreviewData.mockResolvedValue({ indexes: {} });
    api.getPreviewSiteFiles.mockResolvedValue({});
  });

  it("carries the price list's prices, as Send to Foundry sends them", async () => {
    api.getItemPrices.mockResolvedValue(ROWS);
    await apiBuildIo.saveSnapshot!('Ada; Glimmer Guide.json');
    expect(rodPrice()).toEqual({ value: 500, denomination: 'gp' });
  });

  it('a price list that will not load leaves the file its own prices', async () => {
    api.getItemPrices.mockRejectedValue(new Error('no list'));
    await apiBuildIo.saveSnapshot!('Ada; Glimmer Guide.json');
    expect(rodPrice()).toEqual({ value: 1, denomination: 'gp' });
  });

  it('carries the edits saved from Foundry, and is not written while those cannot be read', async () => {
    api.getItemPrices.mockResolvedValue(ROWS);
    await apiBuildIo.saveSnapshot!('Ada; Glimmer Guide.json');
    const { _id } = (JSON.parse(written().find((f) => f.name === 'item.json')!.text) as { documents: Obj[] }).documents[0];
    const edit = (was: number) => ({
      id: 'e', at: '', doc: `item|${String(_id)}`, part: [], worlds: {}, heading: 'Glimmer Rod', what: 'Price', value: '650 gp', marks: [[]],
      changes: [{ path: 'system.price.value', was, now: 650 }],
    });
    const priceWith = async (was: number) => {
      api.saveFoundrySnapshot.mockClear();
      api.getSavedEdits.mockResolvedValueOnce([edit(was)]);
      await apiBuildIo.saveSnapshot!('Ada; Glimmer Guide.json');
      const { notes } = JSON.parse(written().find((f) => f.name === 'manifest.json')!.text) as { notes: string[] };
      return [rodPrice().value, notes.length];
    };
    expect(await priceWith(500)).toEqual([650, 0]);
    // The price list says something else than when it was saved.
    expect(await priceWith(400)).toEqual([500, 1]);

    api.saveFoundrySnapshot.mockClear();
    api.getSavedEdits.mockRejectedValueOnce(new Error('foundry-edits.json'));
    await expect(apiBuildIo.saveSnapshot!('Ada; Glimmer Guide.json')).rejects.toThrow('foundry-edits.json');
    expect(api.saveFoundrySnapshot).not.toHaveBeenCalled();
  });

  it('notes that the site data could not be read when a copy needs it, and only then', async () => {
    api.getItemPrices.mockResolvedValue(null);
    const notes = (): string[] => (JSON.parse(written().find((f) => f.name === 'manifest.json')!.text) as { notes: string[] }).notes;

    await apiBuildIo.saveSnapshot!('Ada; Glimmer Guide.json');
    expect(notes()).toEqual([]);

    vi.clearAllMocks();
    api.readHomebrewFile.mockResolvedValue({
      ...structuredClone(BREW),
      item: [{ name: 'Glimmer Blade', source: 'GlimmerGuide', _copy: { name: 'Longsword', source: 'PHB' } }],
    });
    api.getIntakeOverlay.mockResolvedValue(null);
    api.getPreviewData.mockResolvedValue({ indexes: {} });
    api.getPreviewSiteFiles.mockResolvedValue({});
    await apiBuildIo.saveSnapshot!('Ada; Glimmer Guide.json');
    expect(notes().some((n) => /site data could not be read/.test(n))).toBe(true);
  });
});
