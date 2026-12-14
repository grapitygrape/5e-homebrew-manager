/**
 * Dev builds only: in the preview site (:5050), under the site's card, the
 * same entry drawn by the JSON renderer, so the two can be compared. The
 * preview server adds this as a module from the Vite dev server
 * (crates/hm-core/src/server.rs `JSON_RENDERER_CARD_TAG`); release builds
 * never ask for it.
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
}
declare const ListPage:
  | {
      prototype: {
        pDoLoadHash?: (
          this: SiteListPage,
          id: number,
          ...rest: unknown[]
        ) => Promise<unknown>;
      };
    }
  | undefined;

const HOST_ID = 'json-renderer-card';

// The shared card sheet first, then each type's, then the frame around them.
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

// A later selection replaces an earlier one still waiting on item data.
let shown = 0;

async function showCard(ent: Rec | undefined, styleHint: string | undefined) {
  const turn = ++shown;
  const anchor = document.getElementById('wrp-pagecontent');
  if (!ent || !anchor) return;
  const prop = String(ent.__prop ?? '');
  const data = /item/i.test(prop) ? await loadItemData() : undefined;
  if (turn !== shown) return;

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

  let host = document.getElementById(HOST_ID);
  if (!host) {
    host = document.createElement('section');
    host.id = HOST_ID;
    // The site's class for the card in the pane: only it may shrink and
    // scroll there, so without it a long second card squeezes the site's
    // card to nothing.
    host.className = 'wrp-stats-table';
    host.attachShadow({ mode: 'open' });
  }
  // After the site's card every time: the site may rebuild what's around it.
  if (anchor.nextElementSibling !== host) anchor.after(host);
  host.shadowRoot!.innerHTML = `<style>${css}</style>
    <p class="json-renderer-card-label">JSON renderer</p>
    ${html ?? `<p class="json-renderer-card-missing">No JSON renderer card for ${escapeHtml(prop || 'this entry')}.</p>`}`;
}

const proto = typeof ListPage === 'undefined' ? undefined : ListPage.prototype;
const loadHash = proto?.pDoLoadHash;
if (!proto || !loadHash) {
  console.warn(
    'JSON renderer card: ListPage.prototype.pDoLoadHash not found; no second card on this page.',
  );
} else {
  proto.pDoLoadHash = async function (id, ...rest) {
    const out = await loadHash.call(this, id, ...rest);
    void showCard(this._dataList?.[id], this._styleHint);
    return out;
  };
}
