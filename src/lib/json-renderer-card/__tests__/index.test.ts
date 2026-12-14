/**
 * The dev-only JSON renderer tab: the entry a list page loads gets a last
 * tab on that page's card, and opening it draws the renderer's card.
 */
import { afterEach, expect, it, vi } from 'vitest';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

/** Just enough DOM for the tab's content: elements that hold children and
 * a shadow root. */
interface FakeEl {
  children: FakeEl[];
  shadowRoot: { innerHTML: string } | null;
  append(...els: FakeEl[]): void;
  setAttribute(): void;
  attachShadow(): { innerHTML: string };
}
const fakeEl = (): FakeEl => ({
  children: [],
  shadowRoot: null,
  append(...els) {
    this.children.push(...els);
  },
  setAttribute() {},
  attachShadow() {
    return (this.shadowRoot = { innerHTML: '' });
  },
});

interface Tab {
  label: string;
  fnPopulate?: () => void;
}

it('a loaded entry gets a last tab that draws its card', async () => {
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
    _dataList: Record<string, unknown>[] = [];
    // The site binds the entry's tabs while it loads it.
    async pDoLoadHash(_id: number) {
      Renderer.utils.bindTabButtons({
        tabButtons: [{ label: 'Spell' }],
        tabLabelReference: ['Spell'],
        pgContent,
      } as never);
    }
  }
  vi.stubGlobal('ListPage', ListPage);
  vi.stubGlobal('Renderer', Renderer);
  vi.stubGlobal('document', {
    readyState: 'complete',
    baseURI: 'http://localhost/',
    createElement: fakeEl,
  });
  await import('../index.ts');

  const page = new ListPage();
  page._dataList = [
    {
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
    },
  ];
  await page.pDoLoadHash(0);

  const tabs = bound.at(-1)!;
  expect(tabs[0].label).toBe('Spell');
  const ours = tabs.at(-1)!;
  expect(ours.label).toContain('JSON renderer');

  ours.fnPopulate!();
  await new Promise((resolve) => setImmediate(resolve));
  const host = pgContent.children[0]?.children[0]?.children[0];
  const html = host?.shadowRoot?.innerHTML ?? '';
  expect(html).toMatch(/class="[^"]*spell-card/);
  expect(html).toContain('Test Bolt');
});
