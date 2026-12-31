// Generated copy, edits will be replaced.
/**
 * src/foundry/read/shown-records.ts — a file with the records its text shows
 * in place as links to them.
 *
 * INTENT
 *   A feat can hold `{type: "statblock", tag: "optfeature", name}`: the site
 *   prints the optional feature there. An item's or actor's description in
 *   Foundry has nothing like it, so "you gain the following feature:" would
 *   be followed by nothing. It says "See Name." instead, a link where the
 *   record has a document.
 *
 * REUSE NOTES
 *   - Pure. The same object back when the text shows no record, as
 *     `showTables`, which goes first: tables print where they stand.
 *   - Books, rules and cards are journal pages, which embed or note theirs
 *     (`journal.ts`).
 */
import { embedFromEntry, embedTitle } from '../../core/embed.ts';
import type { EntryObject } from '../../core/types.ts';

/** The records written as items and actors, and those whose journal page is
 * their whole text. */
const PROPS = [
  'item',
  'baseitem',
  'magicvariant',
  'itemEntry',
  'spell',
  'class',
  'subclass',
  'classFeature',
  'subclassFeature',
  'optionalfeature',
  'feat',
  'race',
  'subrace',
  'background',
  'reward',
  'boon',
  'charoption',
  'monster',
  'legendaryGroup',
  'vehicle',
  'vehicleUpgrade',
  'trap',
  'hazard',
  'object',
  'facility',
  'action',
  'cult',
  'deity',
  'language',
  'itemGroup',
];

/** Entries with each `statblock` as "See Name."; the same value back when
 * they hold none. */
export function embedsAsLinks<T>(v: T): T {
  if (Array.isArray(v)) {
    const out = v.map(embedsAsLinks);
    return (out.some((x, i) => x !== v[i]) ? out : v) as T;
  }
  if (!v || typeof v !== 'object') return v;
  if ((v as EntryObject).type === 'statblock') {
    const node = embedFromEntry(v as EntryObject);
    return `See {@${node.tag} ${node.name}|${node.source ?? ''}|${embedTitle(node)}}.` as T;
  }
  let out: Record<string, unknown> | undefined;
  for (const [k, x] of Object.entries(v)) {
    const w: unknown = embedsAsLinks(x);
    if (w !== x) (out ??= { ...v } as Record<string, unknown>)[k] = w;
  }
  return (out ?? v) as T;
}

export function linkShownRecords<T extends Record<string, unknown>>(
  brew: T,
): T {
  let out: Record<string, unknown> | undefined;
  for (const prop of PROPS) {
    if (!Array.isArray(brew[prop])) continue;
    const list = embedsAsLinks(brew[prop]);
    if (list !== brew[prop]) (out ??= { ...brew })[prop] = list;
  }
  return (out ?? brew) as T;
}
