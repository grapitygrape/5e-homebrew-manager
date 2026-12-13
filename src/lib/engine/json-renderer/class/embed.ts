// Generated copy, edits will be replaced.
/**
 * src/class/embed.ts — a class or subclass inside other records' text (a
 * `statblock` entry): its compact view as blocks, and the embed resolver.
 * scripts/class-embed-parity.ts checks the blocks against upstream's
 * compact renderers (Renderer.class, Renderer.subclass).
 *
 * The records are the loader's (src/class/resolve.ts): features filled
 * in, one array per level.
 */
import type { Block } from '../core/doc.ts';
import type { EmbedResolver } from '../core/embed.ts';
import { parseEntries } from '../core/entries.ts';
import type { Entry } from '../core/types.ts';
import { lineBlocks } from './doc.ts';
import {
  displayNamedClassFeature,
  displayNamedSubclassFeature,
  sidebarSections,
  type ClassData,
  type ClassStyle,
  type FeatureData,
  type SubclassData,
} from './format.ts';

const features = (list: unknown): FeatureData[] =>
  (Array.isArray(list) ? list.flat(2) : []) as FeatureData[];

/** The features as one section at depth 0 (`{type: section}`). */
const section = (entries: FeatureData[], style: ClassStyle): Block[] =>
  parseEntries({ type: 'section', entries: entries as Entry[] }, 0, {
    style,
  });

/** Renderer.class.getCompactRenderedString: in "one", the core traits
 * (as the page's sidebar lists them) and a rule; then every feature,
 * "Level N: Name" in "one". */
export function classToBlocks(cls: ClassData, style: ClassStyle): Block[] {
  const ctx = { style };
  const traits =
    style === 'one'
      ? (sidebarSections(cls, style)
          .find((s) => s.key === 'coreTraits')
          ?.lines.flatMap((l) => lineBlocks(l, ctx)) ?? [])
      : [];
  const body = section(
    features(cls.classFeatures).map((f) => displayNamedClassFeature(f, style)),
    style,
  );
  return style === 'one' ? [...traits, { kind: 'rule' }, ...body] : body;
}

/** Renderer.subclass.getCompactRenderedString: every feature, its named
 * parts "Level N: Name"; the first unnamed when it repeats the
 * subclass's name. */
export function subclassToBlocks(sc: SubclassData, style: ClassStyle): Block[] {
  const list = features(sc.subclassFeatures).map((f) =>
    displayNamedSubclassFeature(structuredClone(f), {
      isEditionMismatch: false,
    }),
  );
  if (list[0]?.name === sc.name) {
    list[0] = { ...list[0] };
    delete list[0].name;
  }
  return section(list, style);
}

const low = (v: unknown) => String(v ?? '').toLowerCase();

/** Classes by name and source; subclasses by short name (else name),
 * class and source, as their page hashes. */
export function classEmbed(
  records: { classes: ClassData[]; subclasses: SubclassData[] },
  opts: { style: ClassStyle },
): EmbedResolver {
  const classes = new Map<string, ClassData>();
  for (const c of records.classes) {
    const k = `${low(c.name)}|${low(c.source)}`;
    if (!classes.has(k)) classes.set(k, c);
  }
  const subclasses = new Map<string, SubclassData>();
  const scKey = (short: unknown, cls: unknown, clsSrc: unknown, src: unknown) =>
    [short, cls, clsSrc, src].map(low).join('|');
  for (const sc of records.subclasses)
    for (const k of [
      scKey(sc.shortName, sc.className, sc.classSource, sc.source),
      scKey(sc.name, sc.className, sc.classSource, sc.source),
    ])
      if (!subclasses.has(k)) subclasses.set(k, sc);
  return (node) => {
    try {
      if (node.tag === 'class') {
        const cls = classes.get(`${low(node.name)}|${low(node.source)}`);
        return cls ? classToBlocks(cls, opts.style) : null;
      }
      if (node.tag === 'subclass') {
        const k = node.keys ?? {};
        const sc = subclasses.get(
          scKey(
            k.shortName ?? node.name,
            k.className,
            k.classSource,
            node.source,
          ),
        );
        return sc ? subclassToBlocks(sc, opts.style) : null;
      }
    } catch {
      return null;
    }
    return null;
  };
}
