// Generated copy of 5etools-rebuild src/core/creature-type.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/core/creature-type.ts — sizes and creature types in upstream's
 * wording (Renderer.utils.getRenderedSize, Parser.monTypeToFullObj), for
 * creatures, races and anything else that names them.
 */
import { toTitleCase } from './case.ts';
import { joinConjunct } from './join.ts';

type Obj = Record<string, unknown>;

const SIZES: Record<string, string> = {
  F: 'Fine',
  D: 'Diminutive',
  T: 'Tiny',
  S: 'Small',
  M: 'Medium',
  L: 'Large',
  H: 'Huge',
  G: 'Gargantuan',
  C: 'Colossal',
  V: 'Varies',
};
const SIZE_ORDER = ['T', 'S', 'M', 'L', 'H', 'G', 'V'];
export const sizeName = (abv: string) => SIZES[abv.trim()] ?? abv;

/** Renderer.utils.getRenderedSize: "Small or Medium". */
export function sizeText(size: unknown): string {
  const list = size ? [size].flat().map(String) : [];
  return joinConjunct(
    list
      .sort((a, b) => SIZE_ORDER.indexOf(a) - SIZE_ORDER.indexOf(b))
      .map(sizeName),
    ', ',
    ' or ',
  );
}

const TYPE_PLURALS: Record<string, string> = {
  aberration: 'aberrations',
  beast: 'beasts',
  celestial: 'celestials',
  construct: 'constructs',
  dragon: 'dragons',
  elemental: 'elementals',
  fey: 'fey',
  fiend: 'fiends',
  giant: 'giants',
  humanoid: 'humanoids',
  monstrosity: 'monstrosities',
  ooze: 'oozes',
  plant: 'plants',
  undead: 'undead',
  vehicle: 'vehicles',
  special: 'special',
};

type TypeTag =
  string | { tag: string; prefix?: string; prefixHidden?: boolean };

const tagText = (tags: TypeTag[] | undefined) =>
  tags?.length
    ? ` (${tags
        .map((t) =>
          typeof t === 'string'
            ? toTitleCase(t)
            : t.prefixHidden
              ? toTitleCase(t.tag)
              : toTitleCase(`${t.prefix} ${t.tag}`),
        )
        .join(', ')})`
    : '';

/** Parser.monTypeToFullObj's text: "Humanoid (Elf)", "Swarm of Tiny Beasts";
 * and its sidekick part ("Expert"). */
export function typeText(type: unknown): {
  text: string;
  sidekick: string | null;
} {
  if (type == null) return { text: '', sidekick: null };
  if (typeof type === 'string')
    return { text: toTitleCase(type), sidekick: null };
  const t = type as Obj;
  const inner = t.type as unknown;
  const types: string[] =
    inner && typeof inner === 'object' && (inner as Obj).choose
      ? ((inner as Obj).choose as string[])
      : [inner as string];
  let text = t.swarmSize
    ? `swarm of ${sizeName(String(t.swarmSize))} ${joinConjunct(
        types.map((x) => toTitleCase(TYPE_PLURALS[x?.trim()] ?? x)),
        ', ',
        ' or ',
      )}`
    : joinConjunct(
        types.map((x) => toTitleCase(x)),
        ', ',
        ' or ',
      );
  text += tagText(t.tags as TypeTag[] | undefined);
  if (t.note) text += ` ${t.note}`;
  let sidekick: string | null = null;
  if (t.sidekickType && !t.sidekickHidden)
    sidekick = `${t.sidekickType}${tagText(t.sidekickTags as TypeTag[] | undefined)}`;
  return { text, sidekick };
}
