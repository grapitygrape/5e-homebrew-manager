/**
 * The dev-only JSON renderer tab: the entry a list page loads gets a last
 * tab on that page's card, and opening it draws the renderer's card from
 * the record as its file has it.
 */
import { afterEach, beforeAll, expect, it, vi } from 'vitest';

// The renderer takes seconds to load the first time (over 3 s on a slow machine or CI runner):
// loaded here, with time to spare, so the first test isn't charged for it.
beforeAll(() => import('../../engine/preview.ts'), 30_000);

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
  // The script's run-once flag, so the next test installs it again.
  delete (globalThis as { __hbmJsonRendererCard?: boolean })
    .__hbmJsonRendererCard;
});

/** Just enough DOM for the tab's content: elements that hold children and
 * a shadow root. */
interface FakeEl {
  children: FakeEl[];
  shadowRoot: { innerHTML: string } | null;
  append(...els: FakeEl[]): void;
  replaceChildren(...els: FakeEl[]): void;
  attributes: Set<string>;
  setAttribute(): void;
  toggleAttribute(name: string, on: boolean): void;
  attachShadow(): { innerHTML: string };
}
const fakeEl = (): FakeEl => ({
  children: [],
  shadowRoot: null,
  append(...els) {
    this.children.push(...els);
  },
  replaceChildren(...els) {
    this.children = els;
  },
  attributes: new Set(),
  setAttribute() {},
  toggleAttribute(name, on) {
    if (on) this.attributes.add(name);
    else this.attributes.delete(name);
  },
  attachShadow() {
    return (this.shadowRoot = { innerHTML: '' });
  },
});

interface Tab {
  label: string;
  fnPopulate?: () => void;
  fnChange?: () => void;
}

interface Portrait {
  childElementCount: number;
  hidden: boolean;
}

/** A list page that loads `ent`, with the tab script installed. Returns the
 * tabs it bound and the last tab's host and HTML, once opened. `portrait` is
 * the site's portrait element; its stats tab draws and shows it. */
async function loadOnSite(
  ent: Record<string, unknown>,
  site: object = {},
  portrait: Portrait | null = null,
) {
  const pgContent = fakeEl();
  const bound: Tab[][] = [];
  const Renderer = {
    utils: {
      TabButton: function (this: Tab, meta: Tab) {
        Object.assign(this, meta);
      },
      bindTabButtons: (args: { tabButtons: Tab[] }) => {
        bound.push(args.tabButtons);
      },
    },
  };
  class ListPage {
    _styleHint = 'one';
    _pgContent = pgContent;
    _dataList = [ent];
    // The site binds the entry's tabs while it loads it.
    async pDoLoadHash(_id: number) {
      Renderer.utils.bindTabButtons({
        tabButtons: [
          {
            label: 'Stats',
            fnPopulate: () => {
              if (portrait) portrait.childElementCount = ent.hasToken ? 1 : 0;
            },
            fnChange: () => {
              if (portrait) portrait.hidden = false;
            },
          },
        ],
        tabLabelReference: ['Stats'],
        pgContent,
      } as never);
    }
  }
  vi.stubGlobal('ListPage', ListPage);
  vi.stubGlobal('Renderer', Renderer);
  for (const [name, value] of Object.entries(site)) vi.stubGlobal(name, value);
  vi.stubGlobal('document', {
    readyState: 'complete',
    baseURI: 'http://localhost/',
    createElement: fakeEl,
    getElementById: (id: string) => (id === 'float-token' ? portrait : null),
  });
  await import('../index.ts');

  await new ListPage().pDoLoadHash(0);
  const tabs = bound.at(-1)!;
  // Twice, as the site does for an entry with fluff when this tab is the
  // remembered one: the card must still show once.
  tabs.at(-1)!.fnPopulate!();
  tabs.at(-1)!.fnPopulate!();
  tabs.at(-1)!.fnChange?.();
  expect(pgContent.children).toHaveLength(1);
  const host = pgContent.children[0].children[0].children[0];
  // Drawn some time after the tab opens, later on a busy machine.
  await vi.waitFor(() => expect(host.shadowRoot?.innerHTML).toBeTruthy(), 4000);
  return { tabs, host, html: host.shadowRoot!.innerHTML };
}

it('a loaded entry gets a last tab that draws its card', async () => {
  const { tabs, html } = await loadOnSite({
    __prop: 'spell',
    name: 'Test Bolt',
    source: 'PHB',
    page: 1,
    level: 1,
    school: 'V',
    time: [{ number: 1, unit: 'action' }],
    range: { type: 'point', distance: { type: 'feet', amount: 60 } },
    components: { v: true },
    duration: [{ type: 'instant' }],
    entries: ['A bolt of light.'],
  });
  expect(tabs[0].label).toBe('Stats');
  expect(tabs.at(-1)!.label).toContain('JSON renderer');
  expect(html).toMatch(/class="[^"]*spell-card/);
  expect(html).toContain('Test Bolt');
});

it("draws a site-processed item from its file's text, naming a brew source in full", async () => {
  // The site's item pass has already written the property's text into
  // _fullEntries; the renderer adds it from the items-base tables itself.
  const thrown = 'You can throw the weapon to make a ranged attack.';
  const itemsBase = {
    itemProperty: [
      {
        abbreviation: 'T',
        source: 'PHB',
        name: 'Thrown',
        entries: [{ type: 'entries', name: 'Thrown', entries: [thrown] }],
      },
    ],
    itemType: [{ abbreviation: 'M', source: 'PHB', name: 'Melee Weapon' }],
  };
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => ({ json: async () => itemsBase })),
  );
  const { html } = await loadOnSite(
    {
      __prop: 'item',
      name: 'Deep Spear',
      source: 'CallfromtheDeep',
      type: 'M',
      property: ['T'],
      rarity: 'none',
      entries: ['A spear from the deep.'],
      _isEnhanced: true,
      _fullEntries: [
        'A spear from the deep.',
        {
          type: 'wrapper',
          wrapped: { type: 'entries', name: 'Thrown', entries: [thrown] },
          data: { item__mergedEntryTag: 'property' },
        },
      ],
    },
    {
      Parser: {
        sourceJsonToFull: (s: string) =>
          s === 'CallfromtheDeep' ? 'Call from the Deep' : s,
        sourceJsonToAbv: (s: string) => s,
      },
    },
  );
  expect(html).toContain('Deep Spear');
  expect(html.split(thrown)).toHaveLength(2);
  expect(html).toContain('Call from the Deep');
});

it('names an item type and property that only the loaded homebrew defines', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => ({
      json: async () => ({ itemProperty: [], itemType: [] }),
    })),
  );
  const brew = {
    itemProperty: [
      { abbreviation: 'PA', source: 'Eberron', name: 'Psiactive' },
    ],
    itemType: [{ abbreviation: 'Comp', source: 'Eberron', name: 'Component' }],
  };
  const { html } = await loadOnSite(
    {
      __prop: 'item',
      name: 'Sentira Lens',
      source: 'Eberron',
      type: 'Comp',
      property: ['PA'],
      rarity: 'none',
      entries: ['A lens.'],
    },
    { BrewUtil2: { pGetBrewProcessed: async () => brew } },
  );
  expect(html).toContain('Component');
  expect(html).toContain('Psiactive');
});

it('shows a record the loaded homebrew embeds, not just its name', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => ({ json: async () => ({}) })),
  );
  const brew = {
    variantrule: [
      {
        name: 'Recharging Wands',
        source: 'Kibbles',
        entries: ['A wand recharges at dawn.'],
      },
    ],
  };
  const { html } = await loadOnSite(
    {
      __prop: 'item',
      name: 'Lesser Wand',
      source: 'Kibbles',
      type: 'WD',
      rarity: 'uncommon',
      entries: [
        {
          type: 'statblock',
          tag: 'variantrule',
          name: 'Recharging Wands',
          source: 'Kibbles',
        },
      ],
    },
    { BrewUtil2: { pGetBrewProcessed: async () => brew } },
  );
  expect(html).toContain('A wand recharges at dawn.');
});

it("shows a creature's regional effects from the loaded homebrew", async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => ({ json: async () => ({}) })),
  );
  const brew = {
    legendaryGroup: [
      {
        name: 'Fire Scion',
        source: 'Giants',
        regionalEffects: ['Ore veins are common near the scion.'],
      },
    ],
  };
  const { html } = await loadOnSite(
    {
      __prop: 'monster',
      name: 'Fire Scion',
      source: 'Giants',
      size: ['G'],
      type: 'giant',
      alignment: ['N'],
      ac: [20],
      hp: { average: 300, formula: '20d20 + 90' },
      speed: { walk: 40 },
      str: 20,
      dex: 10,
      con: 20,
      int: 10,
      wis: 10,
      cha: 10,
      passive: 10,
      cr: '20',
      legendaryGroup: { name: 'Fire Scion', source: 'Giants' },
    },
    { BrewUtil2: { pGetBrewProcessed: async () => brew } },
  );
  expect(html).toContain('Fire Scion');
  expect(html).toContain('Ore veins are common near the scion.');
});

it("names an option's type from the loaded homebrew's metadata", async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => ({ json: async () => ({}) })),
  );
  const brew = {
    _meta: { optionalFeatureTypes: { 'IS:F': 'Fleshsmith Specialization' } },
  };
  const { html } = await loadOnSite(
    {
      __prop: 'optionalfeature',
      name: 'Acid Gland',
      source: 'Inventor',
      featureType: ['IS:F'],
      entries: ['You grow an acid gland.'],
    },
    { BrewUtil2: { pGetBrewProcessed: async () => brew } },
  );
  expect(html).toContain('Acid Gland');
  expect(html).toContain('Fleshsmith Specialization');
});

it("shows the entry's own portrait and keeps the corner clear for it", async () => {
  // The last entry's portrait, hidden by the tab that was open.
  const left: Portrait = { childElementCount: 0, hidden: true };
  const { host } = await loadOnSite(
    {
      __prop: 'spell',
      name: 'Test Bolt',
      source: 'PHB',
      level: 1,
      school: 'V',
      entries: ['A bolt of light.'],
      hasToken: true,
    },
    {},
    left,
  );
  expect(left).toEqual({ childElementCount: 1, hidden: false });
  expect(host.attributes.has('data-portrait')).toBe(true);
});

it("drops the last entry's portrait for an entry without one", async () => {
  const left: Portrait = { childElementCount: 1, hidden: false };
  const { host } = await loadOnSite(
    {
      __prop: 'spell',
      name: 'Test Bolt',
      source: 'PHB',
      level: 1,
      school: 'V',
      entries: ['A bolt of light.'],
    },
    {},
    left,
  );
  expect(left.childElementCount).toBe(0);
  expect(host.attributes.has('data-portrait')).toBe(false);
});
