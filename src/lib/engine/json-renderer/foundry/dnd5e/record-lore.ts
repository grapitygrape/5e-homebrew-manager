// Generated copy, edits will be replaced.
/**
 * src/foundry/dnd5e/record-lore.ts — the lore of a species, class, spell,
 * item, trap… under its document's text, with the pictures shown between.
 *
 * INTENT
 *   dnd5e has no place of its own for lore, and its species, classes and
 *   backgrounds tell theirs in the description, so that is where it goes,
 *   after the rules and a line. A creature's or vehicle's is in its biography
 *   already (`lore.ts` `WRITES_LORE`). A class's leads, as in dnd5e's own,
 *   and the rest of its page follows (`class-text.ts`).
 *   dnd5e shows an item's description in chat each time it is used, unless
 *   it has a chat description: a spell or feat with lore gets its rules as
 *   that, so casting it doesn't post the lore and art. Not an item: having one
 *   also shows it to the players of a GM who hides item descriptions.
 */
import { renderEntry } from '../../api/index.ts';
import type { Entry } from '../../core/types.ts';
import type { Entity } from '../entity.ts';
import type { ExportFiles } from './index.ts';
import { compendiumUuid, UNLINKED_PACK } from './ids.ts';
import { classEntries } from './class-text.ts';
import { fileLinks, linkedHtml, type FileLinks } from './journal-links.ts';
import { LORE_PROPS, loreEntries, loreImages, WRITES_LORE } from './lore.ts';
import {
  markPictures,
  picturesAfter,
  picturesOfEntry,
  splitPictures,
} from './picture-marks.ts';
import { recordRules } from './rules.ts';
import type {
  ExportedDocument,
  ExportedPack,
  FoundryExportContext,
  TextPicture,
} from './types.ts';

type Raw = Record<string, any>;

/** The kinds a player uses, whose description goes to chat. */
const USED = new Set(['spell', 'feat', 'optionalfeature', 'reward']);

/** Every picture among a record's entries, wherever it stands. */
function entryPictures(
  node: unknown,
  name: string,
  ctx: FoundryExportContext,
): TextPicture[] {
  if (Array.isArray(node))
    return node.flatMap((n) => entryPictures(n, name, ctx));
  if (!node || typeof node !== 'object') return [];
  const o = node as Raw;
  if (o.type === 'image' || o.type === 'gallery')
    return picturesOfEntry(o, name, ctx);
  return Object.values(o).flatMap((v) => entryPictures(v, name, ctx));
}

const plain = (html: string) =>
  html
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

/** Lore without the paragraphs the rules say already: some books give a
 * record's text twice. A section left with nothing goes too. */
function unsaid(entries: Entry[], rules: string): Entry[] {
  const said = plain(rules);
  const keep = (e: Entry): Entry[] => {
    if (typeof e === 'string') {
      const text = plain(renderEntry(e as never, 'foundry'));
      return text && said.includes(text) ? [] : [e];
    }
    const { entries: inner } = e as { entries?: unknown };
    if (!Array.isArray(inner) || !inner.length) return [e];
    const left = (inner as Entry[]).flatMap(keep);
    return left.length ? [{ ...(e as object), entries: left } as Entry] : [];
  };
  return entries.flatMap(keep);
}

/** The text lore goes in, and where it is in the document. */
function textOf(doc: ExportedDocument): { holder: Raw; at: string } | null {
  const system = doc.data.system as Raw | undefined;
  if (system?.details?.biography)
    return {
      holder: system.details.biography,
      at: 'system.details.biography.value',
    };
  return system?.description
    ? { holder: system.description, at: 'system.description.value' }
    : null;
}

/** Entries printed with their two outer levels of names as headings, as
 * dnd5e's classes have them; deeper ones lead their text in bold. */
function headed(
  entries: Entry[],
  print: (entries: Entry[]) => string,
  level = 3,
): string {
  let html = '';
  let plainOnes: Entry[] = [];
  const flush = () => {
    html += print(plainOnes);
    plainOnes = [];
  };
  for (const e of entries) {
    const o = (typeof e === 'object' ? e : {}) as Raw;
    const nests =
      (o.type === 'section' || o.type === 'entries') &&
      Array.isArray(o.entries) &&
      level < 5;
    if (!nests) {
      plainOnes.push(e);
      continue;
    }
    flush();
    if (o.name)
      html += `<h${level}>${print([o.name]).replace(/^<p>|<\/p>$/g, '')}</h${level}>`;
    html += headed(o.entries, print, o.name ? level + 1 : level);
  }
  flush();
  return html;
}

/** Private-use characters around the number of a link still to put in. */
const LINK = /\uE0F0(\d+)\uE0F1/g;

/** A class's page after its lore, each feature of its table linked to the
 * document the file writes for it. */
function classPage(
  rec: Entity,
  pack: ExportedPack,
  ctx: FoundryExportContext,
  print: (entries: Entry[]) => string,
): string {
  const at = ctx.packs?.[pack.key];
  const key = (f: Raw) =>
    [f.name, f.source, f.level].map((v) => String(v).toLowerCase()).join('|');
  const ids = new Map(
    pack.documents.flatMap((d) => {
      const f = d.origin?.record as Raw | undefined;
      return d.origin?.prop === 'classFeature' &&
        String(f?.className).toLowerCase() === String(rec.name).toLowerCase()
        ? [[key(f!), d.data._id as string]]
        : [];
    }),
  );
  const links: string[] = [];
  const html = headed(
    classEntries(rec, recordRules(rec, ctx.rules), (f, text) => {
      const id = at && ids.get(key(f));
      if (!id) return text;
      links.push(`@UUID[${compendiumUuid(at, id)}]{${text}}`);
      return `\uE0F0${links.length - 1}\uE0F1`;
    }),
    print,
  );
  return html.replace(LINK, (_m, i: string) => links[Number(i)]);
}

export function addLore(
  packs: ExportedPack[],
  itemProps: ReadonlySet<string>,
  brew: Record<string, unknown>,
  ctx: FoundryExportContext,
  files: ExportFiles,
): void {
  let links: FileLinks | undefined;
  const print = (entries: Entry[]): string => {
    links ??= fileLinks(brew, ctx, files);
    const html = entries.length ? linkedHtml(entries, links) : '';
    return html.includes(UNLINKED_PACK)
      ? renderEntry(entries as never, 'foundry')
      : html;
  };
  for (const pack of packs)
    for (const doc of pack.documents) {
      const { origin } = doc;
      if (!origin || !LORE_PROPS[origin.prop]) continue;
      const place = textOf(doc);
      if (!place) continue;
      const { holder, at } = place;
      const { prop } = origin;
      const rec = origin.record as Entity;
      const name = String(rec.name ?? '');
      const lore = loreEntries(rec, prop, ctx);
      const own = entryPictures(rec.entries, name, ctx);
      const images = loreImages(rec, prop, ctx).flatMap((e) =>
        picturesOfEntry(e, name, ctx),
      );
      const isClass = prop === 'class';
      const written = String(holder.value ?? '');
      // A class has one already when the creator's side data gives it.
      const rules =
        isClass && !written ? classPage(rec, pack, ctx, print) : written;
      const list: TextPicture[] = [];
      let full = rules;
      if (WRITES_LORE.has(prop)) own.unshift(...entryPictures(lore, name, ctx));
      else {
        const marked = markPictures(unsaid(lore, rules), name, ctx, list);
        const text = isClass ? headed(marked, print) : print(marked);
        full = isClass ? text : full + (rules && text ? '<hr>' : '') + text;
      }
      full += picturesAfter(
        // An item's first picture is its icon.
        [...own, ...(itemProps.has(prop) ? images.slice(1) : images)],
        list,
      );
      if (isClass) full += rules;
      if (full === written) continue;
      const { html, pictures } = splitPictures(full, list, at);
      holder.value = html;
      if (pictures.length) doc.textPictures = pictures;
      if (USED.has(prop) && rules) holder.chat ||= rules;
    }
}
