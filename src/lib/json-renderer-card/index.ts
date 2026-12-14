/**
 * Dev builds only: on the site's list pages, a last tab (a sparkles icon)
 * that shows the entry as the JSON renderer draws it, to compare with the
 * site's own card. Vite bundles this (vite.config.ts `jsonRendererCard`) and
 * debug builds append it to the site-browser script (hm-core
 * site_browser.rs), so it reaches the app's Site Browser window, whatever
 * site that shows, and the preview on :5050. Release builds never ask for it.
 *
 * The card sits in a shadow root so the site's unlayered CSS can't override
 * the renderer's layered sheets; inherited text and colors still come
 * through.
 */
import { richPreview, type ItemLookupData } from '../engine/preview.ts';
import hostCss from './card.css?inline';

type Rec = Record<string, unknown>;

/** The bits of the site's ListPage this reads. */
interface SiteListPage {
  _dataList?: Rec[];
  _styleHint?: string;
  _pgContent?: unknown;
}
interface TabMeta {
  label: string;
  fnPopulate?: () => void;
}
interface BindArgs {
  tabButtons: TabMeta[];
  tabLabelReference: string[];
  pgContent: Element;
}
interface SiteListPageClass {
  prototype: {
    pDoLoadHash?: (
      this: SiteListPage,
      id: number,
      ...rest: unknown[]
    ) => Promise<unknown>;
  };
}
interface SiteRenderer {
  utils: {
    TabButton: new (meta: {
      label: string;
      fnPopulate: () => void;
      isVisible: boolean;
    }) => TabMeta;
    bindTabButtons: (args: BindArgs) => unknown;
  };
}
// Top-level classes in the site's classic scripts: global bindings, not
// properties of globalThis, so they're read by name.
declare const ListPage: SiteListPageClass | undefined;
declare const Renderer: SiteRenderer | undefined;

/** A fixed string, so the site remembers it as the preferred tab. Inline
 * SVG sparkles: not every site page loads an icon font. */
const TAB_LABEL =
  '<span title="JSON renderer" aria-label="JSON renderer" role="img">' +
  '<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" style="vertical-align: -0.2em">' +
  '<path fill="currentColor" d="M6 1l1.2 3.8L11 6 7.2 7.2 6 11 4.8 7.2 1 6l3.8-1.2zM12 9l.7 1.8 1.8.7-1.8.7L12 14l-.7-1.8-1.8-.7 1.8-.7zM12.5 1.5l.45 1.05 1.05.45-1.05.45-.45 1.05-.45-1.05L11 3l1.05-.45z"/>' +
  '</svg></span>';

// The shared card sheet first, then each type's, then the host's.
const SHARED = '../engine/json-renderer/core/print/card.css';
const sheets = import.meta.glob<string>('../engine/json-renderer/**/*.css', {
  query: '?inline',
  import: 'default',
  eager: true,
});
const css = [
  sheets[SHARED],
  ...Object.keys(sheets)
    .filter((path) => path !== SHARED)
    .sort()
    .map((path) => sheets[path]),
  hostCss,
].join('\n');

// Items name their type and properties from the site's items-base tables.
let itemData: Promise<ItemLookupData | undefined> | null = null;
const loadItemData = () =>
  (itemData ??= fetch(new URL('data/items-base.json', document.baseURI))
    .then((res) => res.json() as Promise<ItemLookupData>)
    .catch(() => undefined));

const ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
};
const escapeHtml = (s: string) => s.replace(/[&<>"]/g, (ch) => ESCAPES[ch]);

/** The tab's content: one row of the site's card table, holding ours. */
function cardRow(ent: Rec, styleHint: string | undefined): Element {
  const row = document.createElement('tr');
  const cell = document.createElement('td');
  cell.setAttribute('colspan', '6');
  const host = document.createElement('section');
  const shadow = host.attachShadow({ mode: 'open' });
  cell.append(host);
  row.append(cell);

  const prop = String(ent.__prop ?? '');
  void (async () => {
    const data = /item/i.test(prop) ? await loadItemData() : undefined;
    let html: string | null = null;
    try {
      html =
        richPreview(prop, ent, {
          style: styleHint === 'classic' ? 'classic' : 'one',
          itemData: data,
        })?.html ?? null;
    } catch (err) {
      console.error('JSON renderer card:', err);
    }
    shadow.innerHTML = `<style>${css}</style>
      ${html ?? `<p class="json-renderer-card-missing">No JSON renderer card for ${escapeHtml(prop || 'this entry')}.</p>`}`;
  })();
  return row;
}

/** Wraps the site's list page and tab binding: the entry a list page is
 * loading gets the extra tab on that page's card. Other tab sets (hover
 * windows, the classes page) are left alone. */
function install() {
  const proto =
    typeof ListPage === 'undefined' ? undefined : ListPage?.prototype;
  const utils = typeof Renderer === 'undefined' ? undefined : Renderer?.utils;
  const loadHash = proto?.pDoLoadHash;
  const bind = utils?.bindTabButtons;
  // Not a list page.
  if (!proto || !utils || !loadHash || !bind) return;

  let active: { page: SiteListPage; ent: Rec } | null = null;

  proto.pDoLoadHash = function (id, ...rest) {
    const ent = this._dataList?.[id];
    active = ent ? { page: this, ent } : null;
    return loadHash.call(this, id, ...rest);
  };

  utils.bindTabButtons = function (args) {
    const shown = active;
    if (!shown || args.pgContent !== shown.page._pgContent)
      return bind.call(this, args);
    const tab = new utils.TabButton({
      label: TAB_LABEL,
      isVisible: true,
      fnPopulate: () =>
        args.pgContent.append(cardRow(shown.ent, shown.page._styleHint)),
    });
    return bind.call(this, {
      ...args,
      tabButtons: [...args.tabButtons, tab],
      tabLabelReference: [...args.tabLabelReference, TAB_LABEL],
    });
  };
}

// The Site Browser window runs this at document start, before the site's
// scripts; the preview's script tag runs before its deferred ones. Either
// way they're all in by DOMContentLoaded, and the first entry loads later.
const self = globalThis as { __hbmJsonRendererCard?: boolean };
if (!self.__hbmJsonRendererCard) {
  self.__hbmJsonRendererCard = true;
  if (document.readyState === 'loading')
    document.addEventListener('DOMContentLoaded', install, { once: true });
  else install();
}
