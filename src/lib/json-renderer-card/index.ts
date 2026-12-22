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
import {
  SITE_INDEX_PATHS,
  siteDataPaths,
} from '../engine/json-renderer/api/index.ts';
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
  /** Runs each time the tab is shown, after it's filled. */
  fnChange?: () => void;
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
      fnChange: () => void;
      isVisible: boolean;
    }) => TabMeta;
    bindTabButtons: (args: BindArgs) => unknown;
  };
}
// Top-level classes in the site's classic scripts: global bindings, not
// properties of globalThis, so they're read by name.
declare const ListPage: SiteListPageClass | undefined;
declare const Renderer: SiteRenderer | undefined;
interface SiteBrewUtil {
  pGetBrewProcessed(): Promise<Rec | null | undefined>;
}
declare const BrewUtil2: SiteBrewUtil | undefined;
declare const PrereleaseUtil: SiteBrewUtil | undefined;
declare const Parser:
  | {
      sourceJsonToFull(source: string): string;
      sourceJsonToAbv(source: string): string;
    }
  | undefined;
declare const ExcludeUtil:
  | {
      isInitialised: boolean;
      isExcluded(
        hash: string,
        category: string,
        source: string,
        opts: { isNoCount: boolean },
      ): boolean;
    }
  | undefined;

/** The site's blocklist, as its own lists apply it; not counted, as the
 * site counts only what its lists hide. */
const siteExcluded = (hash: string, category: string, source: string) =>
  typeof ExcludeUtil !== 'undefined' &&
  !!ExcludeUtil?.isInitialised &&
  ExcludeUtil.isExcluded(hash, category, source, { isNoCount: true });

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

// What the site has loaded besides the record: its data files, read as
// needed, and the prerelease and homebrew it has in, which fill in item
// codes, legendary groups, copies and embeds as the site's own do.
const dataFiles = new Map<string, Promise<Rec | null>>();
const dataFile = (path: string) => {
  let got = dataFiles.get(path);
  if (!got) {
    got = fetch(new URL(`data/${path}`, document.baseURI))
      .then((res) => (res.ok ? (res.json() as Promise<Rec>) : null))
      .catch(() => null);
    dataFiles.set(path, got);
  }
  return got;
};

const brewOf = (util: SiteBrewUtil | undefined) =>
  util?.pGetBrewProcessed().catch(() => null) ?? Promise.resolve(null);
let loaded: Promise<Rec[]> | null = null;
// Prerelease before homebrew, as the site adds them.
const loadedBrew = () =>
  (loaded ??= Promise.all([
    brewOf(typeof PrereleaseUtil === 'undefined' ? undefined : PrereleaseUtil),
    brewOf(typeof BrewUtil2 === 'undefined' ? undefined : BrewUtil2),
  ]).then((all) => all.filter((b): b is Rec => !!b)));

let indexes: Promise<Record<string, Rec | null>> | null = null;
const loadIndexes = () =>
  (indexes ??= Promise.all(
    SITE_INDEX_PATHS.map(async (p) => [p, await dataFile(p)] as const),
  ).then(Object.fromEntries));

/** The site's data files the record needs, then the loaded brew. */
async function siteFilesFor(prop: string, ent: Rec): Promise<Rec[]> {
  const index = await loadIndexes();
  const paths = siteDataPaths({ [prop]: [ent] }, (p) => index[p]);
  const files = await Promise.all(paths.map(dataFile));
  return [...files.filter((f): f is Rec => !!f), ...(await loadedBrew())];
}

// Items name their type and properties from the site's items-base.json and
// the loaded brew (siteFiles only reach embedded items).
const ITEM_TABLES = [
  'itemProperty',
  'itemType',
  'itemMastery',
  'itemTypeAdditionalEntries',
] as const;
let itemData: Promise<ItemLookupData> | null = null;
const loadItemData = () =>
  (itemData ??= Promise.all([dataFile('items-base.json'), loadedBrew()]).then(
    ([base, brews]) => {
      const tables: Record<string, unknown[]> = {};
      for (const key of ITEM_TABLES)
        tables[key] = [base, ...brews].flatMap(
          (d) => (d?.[key] as unknown[] | undefined) ?? [],
        );
      return tables as ItemLookupData;
    },
  ));

const ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
};
const escapeHtml = (s: string) => s.replace(/[&<>"]/g, (ch) => ESCAPES[ch]);

// The loaded brew's lookups the renderer reads from a file's _meta (an
// option's type names, feat categories, …), merged as the site merges them.
const META_LOOKUPS = [
  'featCategories',
  'optionalFeatureTypes',
  'vehicleUpgradeTypes',
  'currencyConversions',
];
let brewMeta: Promise<Rec> | null = null;
const loadBrewMeta = () =>
  (brewMeta ??= loadedBrew().then((brews) => {
    const out: Record<string, Rec> = {};
    for (const b of brews)
      for (const key of META_LOOKUPS) {
        const val = (b._meta as Rec | undefined)?.[key];
        if (val && typeof val === 'object')
          Object.assign((out[key] ??= {}), val);
      }
    return out;
  }));

/** A file around the record: the loaded brew's lookups, and its source
 * named as the site does, so a homebrew source prints in full ("Call from
 * the Deep") rather than as its id. The renderer only knows official
 * sources itself. */
async function fileFor(ent: Rec): Promise<Rec> {
  const meta: Rec = { ...(await loadBrewMeta()) };
  const source = typeof ent.source === 'string' ? ent.source : '';
  const full =
    source && typeof Parser !== 'undefined' && Parser
      ? Parser.sourceJsonToFull(source)
      : '';
  if (full && full !== source)
    meta.sources = [
      { json: source, full, abbreviation: Parser!.sourceJsonToAbv(source) },
    ];
  return { _meta: meta };
}

/** The renderer's card for a record from the site's lists, or null when it
 * has none. Exported so a page's records can be checked against the site's
 * own cards in bulk. */
export async function cardHtml(
  ent: Rec,
  styleHint: string | undefined,
): Promise<string | null> {
  const prop = String(ent.__prop ?? '');
  const [data, siteFiles, doc] = await Promise.all([
    loadItemData(),
    siteFilesFor(prop, ent),
    fileFor(ent),
  ]);
  try {
    return (
      richPreview(prop, ent, {
        style: styleHint === 'classic' ? 'classic' : 'one',
        itemData: data,
        excluded: siteExcluded,
        siteFiles,
        doc,
      })?.html ?? null
    );
  } catch (err) {
    console.error('JSON renderer card:', err);
    return null;
  }
}

/** The site's portrait, which floats over the card's top corner, on the pages
 * that have one. Empty for an entry without a picture. */
const portrait = () => document.getElementById('float-token');

/** The tab's content: one row of the site's card table, and the element in
 * it that holds our card. */
function cardRow(ent: Rec, styleHint: string | undefined) {
  const row = document.createElement('tr');
  const cell = document.createElement('td');
  cell.setAttribute('colspan', '6');
  const host = document.createElement('section');
  const shadow = host.attachShadow({ mode: 'open' });
  cell.append(host);
  row.append(cell);

  const prop = String(ent.__prop ?? '');
  void (async () => {
    const html = await cardHtml(ent, styleHint);
    shadow.innerHTML = `<style>${css}</style>
      ${html ?? `<p class="json-renderer-card-missing">No JSON renderer card for ${escapeHtml(prop || 'this entry')}.</p>`}`;
  })();
  return { row, host };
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
    // "All" also adds the entry's art and lore, some of it later.
    const stats = args.tabButtons.find((t) => t.label !== 'All');
    let host: Element | null = null;
    const tab = new utils.TabButton({
      label: TAB_LABEL,
      isVisible: true,
      fnPopulate: () => {
        // The site draws the portrait only while it fills its stats tab, so
        // without this the last entry's would stay.
        if (portrait()) stats?.fnPopulate?.();
        // Replaces what's there, as the site's own tabs do: an entry with
        // fluff binds its tabs twice, opening the remembered tab each time.
        const card = cardRow(shown.ent, shown.page._styleHint);
        host = card.host;
        args.pgContent.replaceChildren(card.row);
      },
      // The site hides the portrait on some tabs; show it as on its stats tab.
      fnChange: () => {
        stats?.fnChange?.();
        host?.toggleAttribute('data-portrait', !!portrait()?.childElementCount);
      },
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
