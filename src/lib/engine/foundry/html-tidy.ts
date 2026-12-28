/**
 * engine/foundry/html-tidy.ts: HTML as Foundry's server keeps it. The server
 * tidies text when it stores a document (parse5, then sanitize-html), so what
 * was written and what's there differ without anyone's edit. Near enough to
 * tell the two apart, not a copy of it: a tag or attribute that Foundry would
 * drop still counts here, except scripts and `on…`. `sourcesIn`: where its
 * images and links go. Pure.
 */

const ENTITY: Record<string, string> = {
  nbsp: '\u00a0',
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  ndash: '\u2013',
  mdash: '\u2014',
  lsquo: '\u2018',
  rsquo: '\u2019',
  ldquo: '\u201c',
  rdquo: '\u201d',
  hellip: '\u2026',
  bull: '\u2022',
  middot: '\u00b7',
  times: '\u00d7',
  minus: '\u2212',
  deg: '\u00b0',
};
/** Text from HTML with its character codes read. */
export const decoded = (text: string): string =>
  text.replace(/&(?:#(\d+)|#x([\da-f]+)|(\w+));/gi, (whole, dec, hex, name) => {
    if (name) return ENTITY[name] ?? whole;
    const code = dec ? Number(dec) : parseInt(hex, 16);
    return code > 0 && code < 0x110000 ? String.fromCodePoint(code) : whole;
  });

const VOID =
  /^(area|base|br|col|embed|hr|img|input|link|meta|source|track|wbr)$/;
const BLOCK =
  /^(address|article|aside|blockquote|details|div|dl|fieldset|figcaption|figure|footer|form|h[1-6]|header|hr|main|menu|nav|ol|p|pre|section|table|ul)$/;
/** An open tag that the next one ends, and the tags it doesn't look past. */
const ENDS: [next: RegExp, ends: RegExp, within: RegExp][] = [
  [BLOCK, /^p$/, /^(table|t[dh]|button|caption|object)$/],
  [/^li$/, /^li$/, /^[ou]l$/],
  [/^d[dt]$/, /^d[dt]$/, /^dl$/],
  [/^tr$/, /^tr$/, /^table$/],
  [/^t[dh]$/, /^t[dh]$/, /^t(able|r)$/],
];
const TAG =
  /<!--[^]*?-->|<(script|style)\b[^]*?(?:<\/\1\s*>|$)|<(\/?)([a-z][\w-]*)((?:"[^"]*"|'[^']*'|[^'">])*)>|[^<]+|</gi;
const ATTRIBUTE = /([^\s=/]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"']+)))?/g;

/** What a tag sets, as written: name and value. */
const attributes = (rest: string): [string, string][] =>
  [...rest.matchAll(ATTRIBUTE)].map(([, key, a, b, c]) => [
    key,
    a ?? b ?? c ?? '',
  ]);

const escaped = (text: string): string =>
  decoded(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

/**
 * HTML as Foundry's server would keep it, near enough to tell an edit from its
 * tidying: characters for their codes, tags closed, no scripts. The id of a
 * secret section is made from its holder's, so it says nothing.
 */
export function tidyHtml(html: string): string {
  let out = '';
  const open: string[] = [];
  const closeTo = (depth: number) => {
    while (open.length > depth) out += `</${open.pop()}>`;
  };
  for (const [token, dropped, end, tag, rest] of html.matchAll(TAG)) {
    if (dropped || token.startsWith('<!--')) continue;
    if (!tag) {
      out += escaped(token);
      continue;
    }
    const name = tag.toLowerCase();
    // A table's rows get one when they have none.
    if (name === 'tbody') continue;
    if (end) {
      const at = open.lastIndexOf(name);
      if (at >= 0) closeTo(at);
      else if (name === 'p') out += '<p></p>';
      continue;
    }
    for (const [next, ends, within] of ENDS) {
      if (!next.test(name)) continue;
      const at = open.findLastIndex((t) => ends.test(t) || within.test(t));
      if (at >= 0 && ends.test(open[at])) closeTo(at);
    }
    out += `<${name}`;
    for (const [key, value] of attributes(rest)) {
      if (/^on/i.test(key)) continue;
      const secret = key === 'id' && /^secret-\w{16}$/.test(value);
      out += ` ${key.toLowerCase()}="${secret ? 'secret' : escaped(value)}"`;
    }
    out += '>';
    if (!VOID.test(name)) open.push(name);
  }
  closeTo(0);
  return out;
}

/** Where the images and links in some HTML go, which its text doesn't say. */
export const sourcesIn = (html: string): string[] =>
  [...html.matchAll(TAG)].flatMap(([, , , , rest]) =>
    attributes(rest ?? '')
      .filter(([key]) => /^(src|href)$/i.test(key))
      .map(([, to]) => decoded(to)),
  );
