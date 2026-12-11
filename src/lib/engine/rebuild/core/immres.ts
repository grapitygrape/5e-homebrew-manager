// Generated copy of 5etools-rebuild src/core/immres.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/core/immres.ts — damage and condition immunities, resistances and
 * vulnerabilities in upstream's wording: "acid, cold, and fire", "bludgeoning,
 * piercing, and slashing from nonmagical attacks; fire".
 *
 * Exact ports of upstream's Parser.getFullImmRes and Parser.getFullCondImm
 * (js/parser.js). They return tagged strings (conditions become
 * `{@condition …}`, notes keep their tags) for the caller to parse; upstream
 * renders the same strings straight to HTML.
 */
import { toTitleCase } from './case.ts';

type Obj = Record<string, unknown>;
/** A damage type or condition, `{ special }`, or a group with notes. */
export type ImmResValue = string | Obj;

const NEXT_PROPS = ['immune', 'resist', 'vulnerable', 'conditionImmune'];

/** Upstream's Parser.DMG_TYPES, in its order. */
export const DAMAGE_TYPES = [
  'acid',
  'bludgeoning',
  'cold',
  'fire',
  'force',
  'lightning',
  'necrotic',
  'piercing',
  'poison',
  'psychic',
  'radiant',
  'slashing',
  'thunder',
];

const nextProp = (o: Obj) => NEXT_PROPS.find((p) => p in o);

const isSimple = (v: ImmResValue) =>
  typeof v === 'string' || !!v.special || !nextProp(v);

interface Opts {
  isTitleCase: boolean;
  mode: 'damageType' | 'condition';
}

function renderObject(o: Obj, opts: Opts): string {
  const prop = nextProp(o);
  return [
    o.preNote ? String(o.preNote) : '',
    prop ? renderArray(o[prop] as ImmResValue[], opts, true) : '',
    o.note ? String(o.note) : '',
  ]
    .filter(Boolean)
    .join(' ');
}

function renderArray(
  values: ImmResValue[],
  opts: Opts,
  isGroup = false,
): string {
  if (
    opts.mode === 'damageType' &&
    values.length === DAMAGE_TYPES.length &&
    values.every((v, i) => v === DAMAGE_TYPES[i])
  )
    return opts.isTitleCase ? toTitleCase('all damage') : 'all damage';

  return values
    .map((v, i, arr) => {
      const simple = isSimple(v);
      let cur: string;
      if (typeof v === 'string') {
        const s = opts.isTitleCase ? toTitleCase(v) : v;
        cur = opts.mode === 'condition' ? `{@condition ${s}}` : s;
      } else if (simple) cur = String(v.special ?? '');
      else cur = renderObject(v, opts);

      if (i === arr.length - 1) return cur;
      if (!simple || !isSimple(arr[i + 1])) return `${cur}; `;
      if (!isGroup || i !== arr.length - 2) return `${cur}, `;
      return arr.length === 2 ? `${cur} and ` : `${cur}, and `;
    })
    .join('');
}

/** Damage immunities, resistances or vulnerabilities; "" when none. */
export function fullImmRes(
  values: ImmResValue[] | undefined,
  { isTitleCase = false } = {},
): string {
  if (!values?.length) return '';
  return renderArray(values, { isTitleCase, mode: 'damageType' });
}

/** Condition immunities, each a `{@condition …}`; "" when none. */
export function fullCondImm(
  values: ImmResValue[] | undefined,
  { isTitleCase = false } = {},
): string {
  if (!values?.length) return '';
  return renderArray(values, { isTitleCase, mode: 'condition' });
}
