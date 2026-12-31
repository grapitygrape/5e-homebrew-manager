// Generated copy, edits will be replaced.
/**
 * src/core/copy.ts — `_copy`: a record that names another of its kind as its
 * base, takes every field it doesn't set itself, then applies its `_mod`s.
 *
 * Ported from upstream's DataUtil.generic (js/utils.js `_pMergeCopy`,
 * `copyApplier.getCopy` and its `_doMod_*` modes, `variableResolver`). Plain
 * data in and out: the caller finds the base (`find`) and passes the
 * templates, so nothing here reads files, and the records passed in are
 * never changed.
 *
 * Creatures: `_templates` (data/bestiary/template.json) add their `_mod`s
 * after the record's own and fill fields from `_root`; `<$variable$>` text
 * in the mods is filled from the record after its base is copied; and the
 * creature modes (addSenses, addSaves, addSkills, addSpells, maxSize, …) are
 * here too.
 *
 * Where upstream runs `eval` (calculateProp, `<$damage_avg__…$>`,
 * `<$size_mult__…$>`), a small evaluator does arithmetic on the same cleaned
 * text (+ - * / ** and commas, as JavaScript reads them) and throws on
 * anything else.
 */

import { auditRecord, type Audit } from './audit.ts';
import { crToPb, crToXpNumber } from './number.ts';
import { ascSortLower } from './sort.ts';

export type Rec = Record<string, unknown>;

/** Finds the record a `_copy` names. Upstream matches name and source in any
 * case, and takes the first match. `meta` is the whole `_copy` object, for
 * records whose identity is more than a name and source (subclasses, class
 * features: see `keyedCopyFinder`). */
export type CopyFinder<T> = (
  name: string,
  source: string,
  prop: string | undefined,
  meta?: Rec,
) => T | undefined;

export interface CopyOptions {
  /** The record's array ("item", "magicvariant"), passed to `find`.
   * Default: its `__prop`. */
  prop?: string;
  /** More fields taken from the base only when `_preserve` names them:
   * upstream's per-type `_MERGE_REQUIRES_PRESERVE` (items: lootTables, tier). */
  preserve?: readonly string[];
  /** When no base is found: throw (upstream, for site data), or keep the
   * record as it is, `_copy` and all (upstream, for homebrew). Default keep.
   * `keep` given, a copy that can't be applied (it copies itself, a `_mod`
   * mode nobody knows) is kept too, with why as `_copyError`: upstream stops
   * loading the file, which would cost it every record of the type. */
  onMissing?: 'throw' | 'keep';
  /** Templates `_copy._templates` can name (monsterTemplate or
   * legendaryGroupTemplate), already resolved. */
  templates?: readonly Rec[];
  /** Upstream's Renderer.monster.getShortName, for `<$short_name$>` and
   * `<$title_short_name$>`. Default: the name. */
  shortName?: (rec: Rec, isTitleCase: boolean) => string;
  /** Notes a base kept missing and a `_mod` mode we don't know
   * (src/core/audit.ts). */
  audit?: Audit;
}

interface CopyMeta {
  name: string;
  source: string;
  _mod?: Record<string, unknown[]>;
  _preserve?: Record<string, boolean>;
  _templates?: { name: string; source: string }[];
}

interface Template extends Rec {
  name: string;
  source: string;
  apply?: { _mod?: Record<string, unknown>; _root?: Rec };
}

/** Fields a copy never takes from its base unless `_preserve` names them. */
const PRESERVE_BASE = new Set([
  'page',
  'otherSources',
  'referenceSources',
  'srd',
  'srd52',
  'basicRules',
  'basicRules2024',
  'reprintedAs',
  'hasFluff',
  'hasFluffImages',
  'hasToken',
  'tokenCredit',
  'tokenCustom',
  'foundryTokenScale',
  'altArt',
  '_versions',
]);

/** What `_mod: {"*": …}` applies to: the creature entry arrays. */
const COPY_ENTRY_PROPS = [
  'action',
  'bonus',
  'reaction',
  'trait',
  'legendary',
  'mythic',
  'variant',
  'spellcasting',
  'actionHeader',
  'bonusHeader',
  'reactionHeader',
  'legendaryHeader',
  'mythicHeader',
];

export const deepCopy = <T>(v: T): T => structuredClone(v);

/** Why a record still holds its `_copy`, for a person to read. */
export const copyProblem = (rec: Rec): string => {
  const of = String((rec._copy as Rec).name ?? rec._versionBase_name);
  return rec._copyError
    ? `can't be copied from ${of}: ${String(rec._copyError)}`
    : `copies ${of}, which isn't in this file or the files loaded with it`;
};

/** `rec` as written, noting why its `_copy` can't be applied. */
export function keptCopy<T extends Rec>(
  rec: T,
  err: unknown,
  audit?: Audit,
): T {
  const why = err instanceof Error ? err.message : String(err);
  const own = `"${rec.name}" (${rec.source ?? ''}): `;
  const _copyError = why.startsWith(own) ? why.slice(own.length) : why;
  audit?.note({
    kind: 'copy-failed',
    record: auditRecord(rec),
    where: '_copy',
    detail: _copyError,
  });
  return { ...rec, _copyError };
}

/** `rec` with its `_copy` applied, its base's own `_copy` first. Returns
 * `rec` itself when it has no `_copy`, or (with `onMissing: 'keep'`) when
 * its base isn't found; one that can't be applied, as `keptCopy` has it. */
export function resolveCopy<T extends Rec>(
  rec: T,
  find: CopyFinder<T>,
  opts: CopyOptions = {},
): T {
  try {
    return copyChain(rec, find, opts, []);
  } catch (err) {
    // A record whose base can't be made can't be either.
    if (opts.onMissing !== 'keep') throw err;
    return keptCopy(rec, err, opts.audit);
  }
}

function copyChain<T extends Rec>(
  rec: T,
  find: CopyFinder<T>,
  opts: CopyOptions,
  seen: readonly Rec[],
): T {
  const meta = rec._copy as CopyMeta | undefined;
  if (!meta) return rec;
  const prop = opts.prop ?? (rec.__prop as string | undefined);
  const label = `"${rec.name}" (${rec.source ?? ''})`;
  const base = find(meta.name, meta.source, prop, meta as unknown as Rec);
  if (!base || base === rec || seen.includes(base)) {
    if (opts.onMissing === 'throw' || base)
      throw new Error(
        `${label}: ${base ? 'copies itself' : `can't find "${meta.name}" (${meta.source}) to copy`}`,
      );
    opts.audit?.note({
      kind: 'copy-base-missing',
      record: auditRecord(rec),
      where: '_copy',
      detail: Object.entries(meta)
        .filter(([k]) => !k.startsWith('_'))
        .map(([, v]) => String(v))
        .join('|'),
    });
    return rec;
  }
  const from = deepCopy(copyChain(base, find, opts, [...seen, rec]));
  return applyCopy(from, deepCopy(rec), opts);
}

/** Upstream's `copyApplier.getCopy`: `to`'s `_copy` applied with `from` as
 * its base. Both are changed; pass copies. (Versions use this directly.) */
export function applyCopy<T extends Rec>(
  from: Rec,
  to: T,
  opts: CopyOptions = {},
): T {
  const out = to as Rec;
  const label = `"${out.name}" (${out.source ?? ''})`;
  const meta = (out._copy ?? {}) as CopyMeta;
  const mods: Record<string, unknown[]> = {};
  for (const [k, v] of Object.entries(meta._mod ?? {}))
    mods[k] = asArray(v as unknown);

  // Templates' mods follow the record's own; their `_root` comes later.
  const templates: Template[] = [];
  if (meta._templates?.length) {
    const key = (t: { name: string; source: string }) =>
      `${t.name}|${t.source}`.toLowerCase().trim();
    const missing: string[] = [];
    for (const ref of meta._templates) {
      const found = (opts.templates ?? []).find(
        (t) => key(t as Template) === key(ref),
      );
      if (found) templates.push(deepCopy(found) as Template);
      else missing.push(`"${ref.name}" (${ref.source})`);
    }
    for (const t of templates) {
      if (t._copyError)
        throw new Error(
          `template "${t.name}" (${t.source}): ${String(t._copyError)}`,
        );
      for (const [k, v] of Object.entries(t.apply?._mod ?? {}))
        mods[k] = [...(mods[k] ?? []), ...asArray(v)];
    }
    out._copy_templates = meta._templates.map(({ name, source }) => ({
      name,
      source,
    }));
    if (missing.length && opts.onMissing === 'throw')
      throw new Error(`${label}: can't find template ${missing.join(', ')}`);
    // Homebrew keeps going without the templates it can't find (upstream
    // stops loading the file).
    for (const m of missing)
      opts.audit?.note({
        kind: 'template-missing',
        record: auditRecord(out),
        where: '_copy._templates',
        detail: m,
      });
  }
  const ownProps = new Set(Object.keys(out));

  for (const k of Object.keys(from)) {
    if (out[k] === null) {
      delete out[k];
      continue;
    }
    if (out[k] !== undefined) continue;
    const needsPreserve =
      PRESERVE_BASE.has(k) || (opts.preserve ?? []).includes(k);
    if (!needsPreserve || meta._preserve?.['*'] || meta._preserve?.[k])
      out[k] = from[k];
  }
  for (const t of templates)
    for (const [k, v] of Object.entries(t.apply?._root ?? {}))
      if (!ownProps.has(k)) out[k] = v;

  // Variables read the record as it is now, before any mod.
  for (const k of Object.keys(mods))
    mods[k] = resolveVariables(mods[k], out, opts, label) as unknown[];
  // "_" (no prop) and "*" (every entry prop) go last, the rest in order.
  const tail = (k: string) => ['_', '*'].indexOf(k);
  const ordered = Object.entries(mods).sort(([a], [b]) => tail(a) - tail(b));
  for (const [prop, infos] of ordered) {
    const props =
      prop === '*' ? COPY_ENTRY_PROPS : prop === '_' ? [null] : [prop];
    for (const p of props)
      for (const info of infos)
        applyMod(out, p ? p.split('.') : null, info as ModInfo, label, opts);
  }
  out._isCopy = true;
  delete out._copy;
  return to;
}

// --- Paths -------------------------------------------------------------------

function getPath(obj: unknown, path: readonly string[]): unknown {
  let cur = obj;
  for (const k of path) {
    if (cur == null) return cur;
    cur = (cur as Rec)[k];
  }
  return cur;
}

/** Upstream's MiscUtil.set: no path sets nothing. */
function setPath(obj: Rec, path: readonly string[], val: unknown): void {
  if (!path.length) return;
  let cur = obj;
  path.slice(0, -1).forEach((k) => (cur = (cur[k] ||= {}) as Rec));
  cur[path.at(-1)!] = val;
}

function deletePath(obj: Rec, path: readonly string[]): void {
  const parent = getPath(obj, path.slice(0, -1));
  if (parent != null) delete (parent as Rec)[path.at(-1)!];
}

// --- Text --------------------------------------------------------------------

/** Upstream's `Renderer.splitByTags`: text and whole top-level `{@…}` /
 * `{=…}` tags (with any tags nested in them), in order. */
export function splitByTags(str: string): string[] {
  const out: string[] = [];
  let cur = '';
  let depth = 0;
  for (let i = 0; i < str.length; i++) {
    const c = str[i];
    if (c === '{' && (str[i + 1] === '@' || str[i + 1] === '=')) {
      if (depth++ > 0) cur += c;
      else {
        if (cur) out.push(cur);
        cur = c + str[++i];
      }
    } else if (c === '}') {
      cur += c;
      if (depth !== 0 && --depth === 0) {
        out.push(cur);
        cur = '';
      }
    } else cur += c;
  }
  if (cur) out.push(cur);
  return out;
}

/** Every string in `v`, mapped; arrays and objects are rebuilt. */
export function mapStrings(v: unknown, fn: (s: string) => string): unknown {
  if (typeof v === 'string') return fn(v);
  if (Array.isArray(v)) return v.map((x) => mapStrings(x, fn));
  if (v && typeof v === 'object')
    return Object.fromEntries(
      Object.entries(v).map(([k, x]) => [k, mapStrings(x, fn)]),
    );
  return v;
}

interface ReplaceInfo {
  replace: string;
  with: string;
  flags?: string;
  tagInsensitive?: boolean;
  props?: (string | null)[];
}

/** replaceTxt / replaceName: a regex over text, skipping inside tags unless
 * `tagInsensitive`. */
function replacer(info: ReplaceInfo) {
  const re = new RegExp(info.replace, `g${info.flags ?? ''}`);
  return (str: string) =>
    info.tagInsensitive
      ? str.replace(re, info.with)
      : splitByTags(str)
          .map((s) => (s.startsWith('{@') ? s : s.replace(re, info.with)))
          .join('');
}

// --- Mods --------------------------------------------------------------------

type ModInfo = Rec & { mode?: string };

const asArray = <T>(v: T | T[]): T[] => (Array.isArray(v) ? v : [v]);
const sameJson = (a: unknown, b: unknown) =>
  JSON.stringify(a) === JSON.stringify(b);

function applyMod(
  to: Rec,
  path: string[] | null,
  info: ModInfo | string,
  label: string,
  opts: CopyOptions = {},
): void {
  const fail = (msg: string): never => {
    throw new Error(`${label}: ${msg}`);
  };
  const unknownMode = (mode: string): never => {
    opts.audit?.note({
      kind: 'mod-mode-unsupported',
      record: auditRecord(to),
      where: `_mod ${path?.join('.') ?? '_'}`,
      detail: mode,
    });
    return fail(
      typeof info === 'string'
        ? `unhandled _mod "${mode}"`
        : `_mod mode "${mode}" unsupported`,
    );
  };
  if (typeof info === 'string') {
    if (info !== 'remove') unknownMode(info);
    if (path) deletePath(to, path);
    return;
  }
  const at = path ?? [];
  const existing = getPath(to, at) as unknown[] | undefined;
  const items = () => deepCopy(asArray(info.items as unknown[]));
  const findIndex = (arr: unknown[], match: unknown): number => {
    if (match && typeof match === 'object' && 'regex' in match) {
      const m = match as { regex: string; flags?: string };
      const re = new RegExp(m.regex, m.flags ?? '');
      return arr.findIndex((it) => {
        const name = (it as Rec)?.name as string | undefined;
        return name ? re.test(name) : typeof it === 'string' && re.test(it);
      });
    }
    if (match && typeof match === 'object' && 'index' in match)
      return (match as { index: number }).index;
    return arr.findIndex((it) =>
      (it as Rec)?.name ? (it as Rec).name === match : it === match,
    );
  };
  const replaceArr = (isThrow: boolean): boolean => {
    if (!existing) return isThrow ? fail(`no "${at.join('.')}" array`) : false;
    const ix = findIndex(existing, info.replace);
    if (ix >= 0) {
      existing.splice(ix, 1, ...items());
      return true;
    }
    return isThrow ? fail(`no "${String(info.replace)}" to replace`) : false;
  };
  const appendArr = () =>
    setPath(to, at, existing ? existing.concat(items()) : items());
  const combinedPath = () => [
    ...(path && path.join('.') !== '*' ? path : []),
    ...(info.prop ? (info.prop as string).split('.') : []),
  ];

  switch (info.mode) {
    case 'appendStr': {
      const v = getPath(to, at);
      const str = info.str as string;
      return setPath(to, at, v ? `${v}${info.joiner ?? ''}${str}` : str);
    }
    case 'replaceName':
    case 'replaceTxt': {
      if (!existing) return;
      const fn = replacer(info as unknown as ReplaceInfo);
      if (info.mode === 'replaceName') {
        for (const ent of existing as Rec[])
          if (ent.name) ent.name = mapStrings(ent.name, fn);
        return;
      }
      const props = (info.props as (string | null)[] | undefined) ?? [
        null,
        'entries',
        'headerEntries',
        'footerEntries',
      ];
      if (props.includes(null))
        setPath(
          to,
          at,
          existing.map((it) => (typeof it === 'string' ? fn(it) : it)),
        );
      for (const ent of existing as Rec[])
        for (const p of props)
          if (p != null && ent?.[p]) ent[p] = mapStrings(ent[p], fn);
      return;
    }
    case 'prependArr':
      return setPath(to, at, existing ? items().concat(existing) : items());
    case 'appendArr':
      return appendArr();
    case 'appendIfNotExistsArr':
      if (!existing) return setPath(to, at, items());
      return setPath(
        to,
        at,
        existing.concat(
          items().filter((it) => !existing.some((x) => sameJson(it, x))),
        ),
      );
    case 'replaceArr':
      replaceArr(true);
      return;
    case 'replaceOrAppendArr':
      if (!replaceArr(false)) appendArr();
      return;
    case 'insertArr': {
      if (!existing) return fail(`no "${at.join('.')}" array`);
      const ix = info.index as number;
      existing.splice(ix === -1 ? existing.length : ix, 0, ...items());
      return;
    }
    case 'removeArr': {
      if (info.names) {
        for (const name of asArray(info.names)) {
          const ix = (existing ?? []).findIndex(
            (it) => (it as Rec)?.name === name,
          );
          if (ix >= 0) existing!.splice(ix, 1);
          else if (!info.force) fail(`no "${String(name)}" to remove`);
        }
      } else if (info.items) {
        for (const item of asArray(info.items)) {
          const ix = (existing ?? []).findIndex((it) => it === item);
          if (ix >= 0) existing!.splice(ix, 1);
          else fail(`no "${String(item)}" to remove`);
        }
      } else fail('removeArr needs "names" or "items"');
      return;
    }
    case 'renameArr':
      if (!existing) return fail(`no "${at.join('.')}" array`);
      for (const r of asArray(info.renames) as {
        rename: string;
        with: string;
      }[]) {
        const ent = existing.find(
          (it) => (it as Rec)?.name === r.rename,
        ) as Rec;
        if (!ent) fail(`no "${r.rename}" to rename`);
        ent.name = r.with;
      }
      return;
    case 'scalarAddProp':
    case 'scalarMultProp': {
      const tgt = getPath(to, at) as Rec | undefined;
      if (!tgt) return;
      const scalar = info.scalar as number;
      const apply = (k: string) => {
        let n = Number(tgt[k]);
        n = info.mode === 'scalarAddProp' ? n + scalar : n * scalar;
        if (info.mode === 'scalarMultProp' && info.floor) n = Math.floor(n);
        tgt[k] = typeof tgt[k] === 'string' ? `${n >= 0 ? '+' : ''}${n}` : n;
      };
      if (info.prop === '*') Object.keys(tgt).forEach(apply);
      else apply(info.prop as string);
      return;
    }
    case 'setProp':
      return setPath(to, combinedPath(), deepCopy(info.value));
    case 'prefixSuffixStringProp': {
      const p = combinedPath();
      const str = getPath(to, p);
      if (typeof str !== 'string') return;
      return setPath(to, p, `${info.prefix ?? ''}${str}${info.suffix ?? ''}`);
    }
    case 'calculateProp': {
      if (!path) return fail('calculateProp needs a prop');
      const tgt = (getPath(to, at) ??
        (setPath(to, at, {}), getPath(to, at))) as Rec;
      const exp = (info.formula as string).replace(
        /<\$([^$]+)\$>/g,
        (_, v: string) => {
          if (v === 'prof_bonus') return String(crToPb(to.cr));
          if (v === 'dex_mod') return String(abilityMod(to.dex));
          return fail(`unknown variable "${v}"`);
        },
      );
      tgt[info.prop as string] = evaluate(cleanMath(exp));
      return;
    }
    case 'addSenses':
      return addSenses(to, asArray(info.senses as Sense | Sense[]));
    case 'addSaves':
      return addBonuses(
        to,
        'save',
        info.saves as Record<string, number>,
        (k) => k,
      );
    case 'addAllSaves':
      return addBonuses(
        to,
        'save',
        Object.fromEntries(ABILITIES.map((k) => [k, info.saves as number])),
        (k) => k,
      );
    case 'addSkills':
      return addBonuses(
        to,
        'skill',
        info.skills as Record<string, number>,
        skillAbility,
      );
    case 'addAllSkills':
      return addBonuses(
        to,
        'skill',
        Object.fromEntries(
          Object.keys(SKILL_ABILITY).map((k) => [k, info.skills as number]),
        ),
        skillAbility,
      );
    case 'addSpells':
    case 'replaceSpells':
    case 'removeSpells':
      return changeSpells(to, info, fail);
    case 'scalarAddHit':
    case 'scalarAddDc': {
      const v = getPath(to, at);
      if (!v) return;
      const n = info.scalar as number;
      const fn =
        info.mode === 'scalarAddHit'
          ? (str: string) =>
              str.replace(
                /{@hit ([-+]?\d+)}/g,
                (_, m: string) => `{@hit ${Number(m) + n}}`,
              )
          : (str: string) =>
              str.replace(
                /{@dc (\d+)(?:\|[^}]+)?}/g,
                (_, m: string) => `{@dc ${Number(m) + n}}`,
              );
      return setPath(to, at, mapStrings(v, fn));
    }
    case 'maxSize': {
      const ixs = (to.size as string[])
        .map((sz) => SIZES.indexOf(sz))
        .sort((a, b) => a - b);
      const max = SIZES.indexOf(info.max as string);
      if (max < 0 || ixs.some((ix) => ix < 0)) return fail('unhandled size');
      const kept = ixs.filter((ix) => ix <= max);
      to.size = (kept.length ? kept : [max]).map((ix) => SIZES[ix]);
      return;
    }
    case 'scalarMultXp': {
      const mult = (xp: number) => {
        const v = xp * (info.scalar as number);
        return info.floor ? Math.floor(v) : v;
      };
      const cr = to.cr as Rec | string;
      if (typeof cr === 'object' && cr.xp) cr.xp = mult(cr.xp as number);
      else {
        const xp = Number(crToXpNumber(cr));
        const obj = typeof cr === 'object' && cr.cr ? cr : { cr };
        obj.xp = mult(xp);
        to.cr = obj;
      }
      return;
    }
    default:
      unknownMode(String(info.mode));
  }
}

// --- Creature modes ----------------------------------------------------------

interface Sense {
  type: string;
  range: number;
}

/** addSenses: a sense the creature has is only ever lengthened. */
function addSenses(to: Rec, senses: Sense[]): void {
  const list = ((to.senses as string[] | undefined) ||= []);
  for (const sense of senses) {
    const re = new RegExp(`${sense.type} (\\d+)`, 'i');
    const ix = list.findIndex((s) => re.test(s));
    const text = `${sense.type} ${sense.range} ft.`;
    if (ix < 0) list.push(text);
    else if (Number(re.exec(list[ix])![1]) < sense.range) list[ix] = text;
  }
}

/** addSaves / addSkills: proficiency (1) or expertise (2) times the
 * creature's proficiency bonus, plus the ability modifier; a bonus the
 * creature already has is only ever raised. */
function addBonuses(
  to: Rec,
  prop: 'save' | 'skill',
  modes: Record<string, number>,
  ability: (key: string) => string,
): void {
  const bonuses = ((to[prop] as Rec | undefined) ||= {});
  for (const [k, mode] of Object.entries(modes)) {
    const total = mode * Number(crToPb(to.cr)) + abilityMod(to[ability(k)]);
    const text = total >= 0 ? `+${total}` : total;
    if (!bonuses[k] || Number(bonuses[k]) < total) bonuses[k] = text;
  }
}

const SPELL_LIST_PROPS = ['constant', 'will', 'ritual'];
const SPELL_USES_PROPS = [
  'recharge',
  'legendary',
  'charges',
  'rest',
  'restLong',
  'daily',
  'weekly',
  'monthly',
  'yearly',
];
/** "1" to "99", and "1e" to "99e" ("1/day each"). */
const isUsesKey = (k: string) => /^[1-9]\d?e?$/.test(k);

type Spells = Record<string, string[]>;

/** addSpells, replaceSpells and removeSpells, on the first spellcasting
 * trait (addSpells: the one named `name`, if given). */
function changeSpells(
  to: Rec,
  info: ModInfo,
  fail: (msg: string) => never,
): void {
  const traits = to.spellcasting as Rec[] | undefined;
  if (!traits) return fail('no spellcasting to change');
  const name =
    info.mode === 'addSpells' ? (info.name as string | undefined) : undefined;
  const sc = name ? traits.find((t) => t.name === name) : traits[0];
  if (!sc) return fail(`no spellcasting trait "${name}"`);
  const slots = sc.spells as Record<string, Rec> | undefined;
  const modSlots = info.spells as Record<string, unknown> | undefined;

  if (info.mode === 'addSpells') {
    for (const [k, add] of Object.entries(modSlots ?? {})) {
      if (!slots![k]) {
        slots![k] = add as Rec;
        continue;
      }
      for (const [kk, v] of Object.entries(add as Rec)) {
        const old = slots![k][kk];
        if (!old) slots![k][kk] = v;
        else if (Array.isArray(old))
          slots![k][kk] = [...old, ...(v as string[])].sort(ascSortLower);
        else if (typeof old === 'object') fail(`"${kk}" isn't a list`);
        else slots![k][kk] = v;
      }
    }
    for (const prop of SPELL_LIST_PROPS)
      for (const sp of (info[prop] as string[] | undefined) ?? [])
        ((sc[prop] as string[] | undefined) ||= []).push(sp);
    for (const prop of SPELL_USES_PROPS)
      for (const [k, spells] of Object.entries((info[prop] as Spells) ?? {})) {
        if (!isUsesKey(k)) continue;
        const uses = ((sc[prop] as Spells | undefined) ||= {});
        for (const sp of spells) (uses[k] ||= []).push(sp);
      }
    return;
  }

  if (info.mode === 'replaceSpells') {
    type Replace = { replace: string; with: string | string[] };
    const replace = (list: string[] | undefined, r: Replace) => {
      const ix = list?.indexOf(r.replace) ?? -1;
      if (ix < 0) fail(`no spell "${r.replace}" to replace`);
      list!.splice(ix, 1, ...asArray(r.with));
      list!.sort(ascSortLower);
    };
    for (const [k, reps] of Object.entries(
      (modSlots ?? {}) as Record<string, Replace[]>,
    ))
      if (slots?.[k])
        for (const r of reps) replace(slots[k].spells as string[], r);
    for (const [k, reps] of Object.entries(
      (info.daily ?? {}) as Record<string, Replace[]>,
    ))
      if (isUsesKey(k))
        for (const r of reps) replace((sc.daily as Spells)[k], r);
    return;
  }

  // removeSpells
  for (const [k, remove] of Object.entries((modSlots ?? {}) as Spells)) {
    const level = slots?.[k];
    if (level?.spells)
      level.spells = (level.spells as string[]).filter(
        (sp) => !remove.includes(sp),
      );
  }
  // Upstream filters "constant", "will" and "ritual" without keeping the
  // result, so they keep their spells.
  for (const prop of SPELL_LIST_PROPS)
    if (info[prop] && !sc[prop]) fail(`no "${prop}" spells to remove`);
  for (const prop of SPELL_USES_PROPS)
    for (const [k, spells] of Object.entries((info[prop] as Spells) ?? {})) {
      if (!isUsesKey(k)) continue;
      const uses = ((sc[prop] as Spells | undefined) ||= {});
      if (!uses[k]) fail(`no "${prop}" ${k} spells to remove`);
      uses[k] = uses[k].filter((sp) => !spells.includes(sp));
    }
}

// --- Creature numbers (js/parser.js) -----------------------------------------

const ABILITIES = ['str', 'dex', 'con', 'int', 'wis', 'cha'];
const SIZES = ['T', 'S', 'M', 'L', 'H', 'G', 'V'];
export const SKILL_ABILITY: Record<string, string> = {
  athletics: 'str',
  acrobatics: 'dex',
  'sleight of hand': 'dex',
  stealth: 'dex',
  arcana: 'int',
  history: 'int',
  investigation: 'int',
  nature: 'int',
  religion: 'int',
  'animal handling': 'wis',
  insight: 'wis',
  medicine: 'wis',
  perception: 'wis',
  survival: 'wis',
  deception: 'cha',
  intimidation: 'cha',
  performance: 'cha',
  persuasion: 'cha',
};
const skillAbility = (skill: string) =>
  SKILL_ABILITY[skill.trim()] ?? skill.trim();
/** Parser.getAbilityModNumber. */
const abilityMod = (score: unknown) => Math.floor((Number(score) - 10) / 2);

// --- Variables: <$name$>, <$dc__str$>, … --------------------------------------

/** Upstream's variableResolver.resolve: each known `<$mode__detail$>` in `v`
 * replaced by its value for `rec`; unknown ones stay. */
export function resolveVariables(
  v: unknown,
  rec: Rec,
  opts: Pick<CopyOptions, 'shortName'> = {},
  label = `"${rec.name}"`,
): unknown {
  return mapStrings(v, (str) =>
    str.replace(/<\$([^$]+)\$>/g, (m, variable: string) => {
      const [mode, detail] = variable.split('__');
      const value = variableValue(mode, detail, rec, opts, label);
      return value === undefined ? m : String(value);
    }),
  );
}

function variableValue(
  mode: string,
  detail: string | undefined,
  rec: Rec,
  opts: Pick<CopyOptions, 'shortName'>,
  label: string,
): string | number | undefined {
  const ability = () => {
    if (!ABILITIES.includes(detail!))
      throw new Error(`${label}: unknown ability score "${detail}"`);
    return abilityMod(rec[detail!]);
  };
  const sizeMult = () =>
    ({ L: 2, H: 3, G: 4 })[(rec.size as string[] | undefined)?.[0] || 'M'] ?? 1;
  const shortName = (title: boolean) =>
    opts.shortName ? opts.shortName(rec, title) : String(rec.name);
  switch (mode) {
    case 'name':
      return rec.name as string;
    case 'short_name':
      return shortName(false);
    case 'title_short_name':
      return shortName(true);
    case 'dc':
    case 'spell_dc':
      return 8 + ability() + Number(crToPb(rec.cr));
    case 'to_hit': {
      const total = Number(crToPb(rec.cr)) + ability();
      return total >= 0 ? `+${total}` : total;
    }
    case 'damage_mod': {
      const total = ability();
      return total === 0
        ? ''
        : total > 0
          ? ` + ${total}`
          : ` - ${Math.abs(total)}`;
    }
    case 'damage_avg': {
      const exp = String(detail)
        .replace(/\b(str|dex|con|int|wis|cha)\b/gi, (abil) =>
          String(abilityMod(rec[abil])),
        )
        .replace(/\bsize_mult\b/g, () => String(sizeMult()));
      return Math.floor(evaluate(cleanMath(exp)));
    }
    case 'size_mult':
      return detail
        ? Math.floor(evaluate(`${sizeMult()} * ${cleanMath(detail)}`))
        : sizeMult();
    default:
      return undefined;
  }
}

// --- Arithmetic ----------------------------------------------------------------

/** Upstream's getCleanMathExpression: digits, "." "," and + - * / only. */
const cleanMath = (str: string) => str.replace(/[^-+/*0-9.,]+/g, '');

/** What JavaScript's `eval` gives for cleaned arithmetic: numbers, + - * /
 * ** (unary + and - too) and the comma operator. Throws where `eval` would
 * (a syntax error) or does something else ("//" starts a comment). */
export function evaluate(exp: string): number {
  const tokens =
    exp.match(/\d*\.?\d+(?:\.\d*)?|\*\*|\+\+|--|\/\/|[-+*/,()]|\S/g) ?? [];
  let i = 0;
  const bad = (): never => {
    throw new Error(`can't evaluate "${exp}"`);
  };
  const unary = (): number => {
    const t = tokens[i++];
    if (t === '-') return -unary();
    if (t === '+') return +unary();
    if (t === '(') {
      const v = comma();
      if (tokens[i++] !== ')') bad();
      return power(v);
    }
    if (t == null || !/^[\d.]/.test(t) || (t.match(/\./g)?.length ?? 0) > 1)
      bad();
    return power(Number(t));
  };
  const power = (base: number): number =>
    tokens[i] === '**' ? (i++, base ** unary()) : base;
  const product = (): number => {
    let v = unary();
    while (tokens[i] === '*' || tokens[i] === '/')
      v = tokens[i++] === '*' ? v * unary() : v / unary();
    return v;
  };
  const sum = (): number => {
    let v = product();
    while (tokens[i] === '+' || tokens[i] === '-')
      v = tokens[i++] === '+' ? v + product() : v - product();
    return v;
  };
  const comma = (): number => {
    let v = sum();
    while (tokens[i] === ',') {
      i++;
      v = sum();
    }
    return v;
  };
  const v = comma();
  if (i !== tokens.length) bad();
  return v;
}

/** A `find` over lists of records, keyed by prop: the first record with that
 * name and source (any case), as upstream's search does. */
export function copyFinder<T extends Rec>(
  lists: Record<string, readonly T[] | undefined>,
): CopyFinder<T> {
  const index = new Map<string, T>();
  for (const [prop, list] of Object.entries(lists))
    for (const rec of list ?? []) {
      const source = rec.source ?? (rec.inherits as Rec | undefined)?.source;
      const key = `${prop}|${rec.name}|${source}`.toLowerCase();
      if (!index.has(key)) index.set(key, rec);
    }
  return (name, source, prop) =>
    index.get(`${prop}|${name}|${source}`.toLowerCase());
}

/** A `find` over lists of records, keyed by prop, that matches the whole
 * `_copy` object: the first record whose `keyOf` equals the `_copy`'s, as
 * upstream's _pMergeCopy does with the page hash (a subclass is its class
 * name and source, short name and source; a class feature adds its class,
 * level and so on). */
export function keyedCopyFinder<T extends Rec>(
  lists: Record<string, readonly T[] | undefined>,
  keyOf: (recOrMeta: Rec, prop: string) => string,
): CopyFinder<T> {
  const index = new Map<string, T>();
  for (const [prop, list] of Object.entries(lists))
    for (const rec of list ?? []) {
      const key = `${prop}|${keyOf(rec, prop)}`;
      if (!index.has(key)) index.set(key, rec);
    }
  return (_name, _source, prop, meta) =>
    meta && prop ? index.get(`${prop}|${keyOf(meta, prop)}`) : undefined;
}
