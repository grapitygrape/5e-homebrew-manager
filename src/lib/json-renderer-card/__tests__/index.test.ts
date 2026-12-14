/**
 * The dev-only JSON renderer card: selecting an entry on a site list page
 * draws the renderer's card for it under the site's.
 */
import { afterEach, expect, it, vi } from 'vitest';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

it("selecting an entry draws the renderer's card under the site's", async () => {
  // Just enough of a list page: the site's card wrapper and a ListPage whose
  // pDoLoadHash the card wraps.
  interface Host {
    shadowRoot: { innerHTML: string } | null;
    attachShadow(): void;
  }
  const dom: { placed: Host | null } = { placed: null };
  const anchor = {
    get nextElementSibling() {
      return dom.placed;
    },
    after(el: Host) {
      dom.placed = el;
    },
  };
  class ListPage {
    _styleHint = 'one';
    _dataList: Record<string, unknown>[] = [];
    async pDoLoadHash(_id: number) {}
  }
  vi.stubGlobal('ListPage', ListPage);
  vi.stubGlobal('document', {
    baseURI: 'http://localhost/',
    getElementById: (id: string) =>
      ({ 'wrp-pagecontent': anchor, 'json-renderer-card': dom.placed })[id] ??
      null,
    createElement: (): Host => ({
      shadowRoot: null,
      attachShadow() {
        this.shadowRoot = { innerHTML: '' };
      },
    }),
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
  await new Promise((resolve) => setImmediate(resolve));

  const html = dom.placed?.shadowRoot?.innerHTML ?? '';
  expect(html).toMatch(/class="[^"]*spell-card/);
  expect(html).toContain('Test Bolt');
});
