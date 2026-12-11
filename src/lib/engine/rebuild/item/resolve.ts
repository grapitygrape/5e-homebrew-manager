// Generated copy of 5etools-rebuild src/item/resolve.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/item/resolve.ts — raw item data into the records the item page works
 * from: items, item groups, base items, generic magic variants ("+1 Weapon")
 * and the specific variants made from them ("+1 Longsword"), with `_copy`
 * applied and `{#itemEntry …}` references filled in.
 *
 * The state upstream's loader leaves them in just before
 * `Renderer.item.enhanceItem` runs, flags and all: js/render.js
 * `Renderer.item` (pGetSiteUnresolvedRefItems, _createSpecificVariants,
 * _genericVariants_addInheritedPropertiesToSelf,
 * pGetSiteUnresolvedRefItemsFromPrereleaseBrew), then js/utils-dataloader's
 * DataTypeLoaderCustomItem, which merges records with the same name and
 * source and dereferences `{#itemEntry}`. Plain data in and out; the inputs
 * are never changed, and no two records share an object.
 *
 * Where upstream would throw or mutate shared data, this doesn't:
 * - `{=prop/mods}` with no value is left as written (upstream throws), and
 *   the `v`/`x` modifiers (vulgar fractions, number words) are left as
 *   written; no item uses them.
 * - A `{{…}}` template upstream can't read is left as written (it throws).
 * - Upstream's walker changes objects nested in a generic variant's
 *   `inherits.entries` in place, so a later specific variant sees the
 *   first's text; here each gets its own. No site data nests `{=…}`.
 * - A generic variant without `requires` makes no specific variants
 *   (upstream throws).
 * - A homebrew file's specific variants don't add themselves to the site's
 *   generic variants' `variants` lists.
 * Pass `audit` (src/core/audit.ts) to have each case noted.
 */
import { auditRecord, type Audit, type AuditKind } from '../core/audit.ts';
import {
  copyFinder,
  deepCopy,
  mapStrings,
  resolveCopy,
  splitByTags,
  type CopyFinder,
  type Rec,
} from '../core/copy.ts';
import { toTitleCase } from '../core/case.ts';
import { applyTemplate, walkEntryStrings, WALK_SKIP } from './template.ts';

export { fullImmRes } from './template.ts';

export type ItemRecord = Rec & { name: string; source?: string };

export interface ItemEntryRecord {
  name: string;
  source: string;
  entriesTemplate: unknown[];
}

/** data/items.json */
export interface ItemsJson {
  item?: ItemRecord[];
  itemGroup?: ItemRecord[];
}

/** data/items-base.json (its properties, types and masteries aren't read). */
export interface ItemsBaseJson {
  baseitem?: ItemRecord[];
  itemEntry?: ItemEntryRecord[];
}

/** source → specific variant name → loot tables it's on. */
export type LinkedLootTables = Record<string, Record<string, string[]>>;

/** data/magicvariants.json */
export interface MagicVariantsJson {
  magicvariant?: ItemRecord[];
  linkedLootTables?: LinkedLootTables;
}

export interface SiteItemData {
  items: ItemsJson;
  base: ItemsBaseJson;
  variants: MagicVariantsJson;
}

/** One homebrew file's item arrays. */
export interface BrewItemData extends ItemsJson, ItemsBaseJson {
  magicvariant?: ItemRecord[];
}

export type ItemKind =
  'item' | 'itemGroup' | 'baseitem' | 'magicvariant' | 'specificVariant';

export interface ResolvedItem extends ItemRecord {
  source: string;
  /** The array it came from; "item" for a specific variant. */
  __prop: string;
  _isBaseItem?: true;
  _isItemGroup?: true;
  _isCopy?: true;
  /** A generic variant whose `inherits` were copied onto itself. */
  _isInherited?: true;
  _category?: 'Basic' | 'Specific Variant';
  /** Specific variants: the generic variant's name, the base item's. */
  _variantName?: string;
  _baseName?: string;
  /** Only when it isn't the variant's own source. */
  _baseSource?: string;
  _baseValue?: number;
  /** "longsword|phb" */
  baseItem?: string;
  genericVariant?: { name: string; source: string };
  /** Entries before upstream's enhanceItem adds its own: the variant's text,
   * then the base item's. */
  _fullEntries?: unknown[];
  /** Generic variants: each base item and the specific variant made from it. */
  variants?: { base: ResolvedItem; specificVariant: ResolvedItem }[];
}

export interface ResolveOptions {
  /** Upstream's style: "one" (its default) title-cases `{=dmgType}` and
   * `{{getFullImmRes …}}`. */
  style?: 'one' | 'classic';
  /** A source's full name, for "The base item can be found in …"; upstream's
   * Parser.sourceJsonToFull. Default: the source id. */
  sourceFull?: (source: string) => string;
  /** Notes where the records differ from upstream's (src/core/audit.ts). */
  audit?: Audit;
}

export interface BrewResolveOptions extends ResolveOptions {
  /** The site's files: their base items take the file's generic variants
   * and theirs the file's base items, and `_copy` / `{#itemEntry}` can name
   * site records. */
  site?: SiteItemData;
}

/** Fields only `_preserve` copies, for item, itemGroup and magicvariant. */
export const ITEM_COPY_PRESERVE = ['lootTables', 'tier'];

const CORE_SOURCES = new Set(['PHB', 'XPHB', 'DMG', 'XDMG']);

export const itemKind = (rec: ResolvedItem): ItemKind =>
  rec._category === 'Specific Variant'
    ? 'specificVariant'
    : rec._isItemGroup
      ? 'itemGroup'
      : (rec.__prop as ItemKind);

const entitySource = (rec: Rec) =>
  (rec.source ?? (rec.inherits as Rec | undefined)?.source) as string;

/** The site's items, in upstream's order: items, item groups, base items,
 * generic variants, specific variants; then any with `hasRefs` last. */
export function resolveItems(
  data: SiteItemData,
  opts: ResolveOptions = {},
): ResolvedItem[] {
  const lists = load(
    {
      item: data.items.item,
      itemGroup: data.items.itemGroup,
      baseitem: data.base.baseitem,
      magicvariant: data.variants.magicvariant,
    },
    undefined,
    'throw',
  );
  lists.itemGroup.forEach((it) => (it._isItemGroup = true));
  lists.baseitem.forEach((it) => (it._isBaseItem = true));
  lists.magicvariant.forEach((gv) => inheritSelf(gv, opts.audit));
  const specific = createSpecificVariants(
    lists.baseitem,
    lists.magicvariant,
    opts,
    data.variants.linkedLootTables,
  );
  return finish(
    [
      ...lists.item,
      ...lists.itemGroup,
      ...lists.baseitem,
      ...lists.magicvariant,
      ...specific,
    ],
    data.base.itemEntry ?? [],
    opts,
  );
}

/** One homebrew file's items, in upstream's order: base items, items, item
 * groups, specific variants of its base items, its generic variants and
 * theirs; then any with `hasRefs` last. */
export function resolveBrewItems(
  brew: BrewItemData,
  opts: BrewResolveOptions = {},
): ResolvedItem[] {
  const { site } = opts;
  const siteFind =
    site &&
    copyFinder<ItemRecord>({
      item: site.items.item,
      itemGroup: site.items.itemGroup,
      baseitem: site.base.baseitem,
      magicvariant: site.variants.magicvariant,
    });
  const lists = load(
    {
      baseitem: brew.baseitem,
      item: brew.item,
      itemGroup: brew.itemGroup,
      magicvariant: brew.magicvariant,
    },
    siteFind,
    'keep',
    opts.audit,
  );
  lists.itemGroup.forEach((it) => (it._isItemGroup = true));
  const out = [...lists.baseitem, ...lists.item, ...lists.itemGroup];
  const siteLists = site && {
    base: load({ baseitem: site.base.baseitem }, undefined, 'throw').baseitem,
    generic: load(
      { magicvariant: site.variants.magicvariant },
      undefined,
      'throw',
    ).magicvariant,
  };
  if (lists.baseitem.length && siteLists) {
    siteLists.generic.forEach((gv) => inheritSelf(gv));
    const unlisted = createSpecificVariants(
      lists.baseitem,
      siteLists.generic,
      opts,
    );
    if (opts.audit) {
      const byGeneric = new Map<ResolvedItem, string[]>();
      for (const sv of unlisted) {
        const gv = siteLists.generic.find(
          (g) =>
            g.name === sv.genericVariant?.name &&
            g.source === sv.genericVariant?.source,
        )!;
        byGeneric.set(gv, [...(byGeneric.get(gv) ?? []), sv.name]);
      }
      for (const [gv, names] of byGeneric)
        opts.audit.note({
          kind: 'brew-variant-unlisted',
          record: auditRecord(gv),
          where: 'Base items',
          detail: `${names.length} from this file: ${names.slice(0, 3).join(', ')}${names.length > 3 ? ', …' : ''}`,
        });
    }
    out.push(...unlisted);
  }
  if (lists.magicvariant.length) {
    lists.magicvariant.forEach((gv) => inheritSelf(gv, opts.audit));
    const siteBase = siteLists?.base ?? [];
    siteBase.forEach((it) => (it._isBaseItem = true));
    const bases = [...siteBase, ...lists.baseitem];
    out.push(
      ...lists.magicvariant,
      ...createSpecificVariants(bases, lists.magicvariant, opts),
    );
  }
  return finish(
    out,
    [...(brew.itemEntry ?? []), ...(site?.base.itemEntry ?? [])],
    opts,
  );
}

// --- Loading -----------------------------------------------------------------

type Lists<K extends string> = Record<K, ResolvedItem[]>;

/** Copies of each list, tagged with `__prop` and with `_copy` applied, the
 * base found in the same list, else (homebrew) the site's. */
function load<K extends string>(
  raw: Record<K, ItemRecord[] | undefined>,
  fallback: CopyFinder<ItemRecord> | undefined,
  onMissing: 'throw' | 'keep',
  audit?: Audit,
): Lists<K> {
  const lists = {} as Lists<K>;
  for (const prop of Object.keys(raw) as K[])
    lists[prop] = deepCopy(raw[prop] ?? []).map(
      (it) => ({ ...it, __prop: prop }) as ResolvedItem,
    );
  const own = copyFinder<ItemRecord>(lists);
  const find: CopyFinder<ItemRecord> = (n, s, p) =>
    own(n, s, p) ?? fallback?.(n, s, p);
  for (const prop of Object.keys(lists) as K[]) {
    const preserve = prop === 'baseitem' ? [] : ITEM_COPY_PRESERVE;
    lists[prop] = lists[prop].map(
      (it) =>
        resolveCopy(it, find, {
          prop,
          preserve,
          onMissing,
          audit,
        }) as ResolvedItem,
    );
  }
  return lists;
}

// --- Generic variants --------------------------------------------------------

/** `inherits` keys a generic variant doesn't copy onto itself. */
const NOT_INHERITED = new Set([
  'entries',
  'propertyAdd',
  'namePrefix',
  'nameSuffix',
  'propertyRemove',
]);

/** Upstream's _genericVariants_addInheritedPropertiesToSelf: a generic
 * variant shows what all its specific variants share. */
function inheritSelf(gv: ResolvedItem, audit?: Audit): void {
  if (gv._isInherited) return;
  gv._isInherited = true;
  const inherits = (gv.inherits ?? {}) as Rec;
  if (!gv.requires)
    audit?.note({
      kind: 'variant-requires-missing',
      record: auditRecord(gv),
      where: 'requires',
      detail: 'no specific variants made',
    });
  for (const [prop, val] of Object.entries(inherits)) {
    if (NOT_INHERITED.has(prop)) continue;
    if (val == null) delete gv[prop];
    else if (gv[prop] && Array.isArray(gv[prop]) && Array.isArray(val))
      gv[prop] = [...(gv[prop] as unknown[]), ...deepCopy(val)];
    else gv[prop] = deepCopy(val);
  }
  if (!gv.entries && inherits.entries)
    gv.entries = applyAllProperties(
      inherits.entries,
      inherits,
      noter(audit, gv, 'inherits.entries'),
    );
  if (inherits.propertyAdd)
    gv.property = [
      ...((gv.property as unknown[]) ?? []),
      ...deepCopy(inherits.propertyAdd as unknown[]),
    ];
  const requires = gv.requires as Rec | undefined;
  if (requires?.armor) gv.armor = requires.armor;
}

// --- Specific variants -------------------------------------------------------

/** Upstream's _createSpecificVariants: every base item × every generic
 * variant whose edition, `requires` and `excludes` allow it. */
function createSpecificVariants(
  bases: ResolvedItem[],
  generics: ResolvedItem[],
  opts: ResolveOptions,
  lootTables?: LinkedLootTables,
): ResolvedItem[] {
  const out: ResolvedItem[] = [];
  for (const base of bases) {
    base._category = 'Basic';
    base.entries ??= [];
    if (base.packContents) continue; // "Arrows (20)"
    for (const gv of generics) {
      if (!isEditionMatch(base.edition, gv.edition)) continue;
      const requires = (gv.requires as Rec[] | undefined) ?? [];
      if (!requires.some((req) => isMatch(base, req, true))) continue;
      if (isMatch(base, gv.excludes, false)) continue;
      out.push(createSpecificVariant(base, gv, opts, lootTables));
    }
  }
  return out;
}

/** A 2014 base item takes only 2014 (or editionless) variants, a 2024 one
 * anything but 2014's, an editionless one everything. */
function isEditionMatch(base: unknown, gv: unknown): boolean {
  if ((base ?? null) === (gv ?? null)) return true;
  if (base == null) return true;
  if (base === 'one') return gv !== 'classic';
  return false;
}

/** `requires` (every key matches) or `excludes` (any key matches). */
function isMatch(candidate: unknown, reqs: unknown, isEvery: boolean): boolean {
  if (candidate == null || reqs == null) return false;
  for (const [k, req] of Object.entries(reqs as Rec)) {
    const val = (candidate as Rec)[k];
    const ok = Array.isArray(req)
      ? Array.isArray(val)
        ? val.some((v) => req.includes(v))
        : req.includes(val)
      : req != null && typeof req === 'object'
        ? isMatch(val, req, isEvery)
        : Array.isArray(val)
          ? val.includes(req)
          : val === req;
    if (isEvery !== ok) return ok;
  }
  return isEvery;
}

const uid = (p: unknown) => (p as Rec)?.uid ?? p;
const unique = <T>(arr: T[]) => [...new Set(arr)];

function createSpecificVariant(
  base: ResolvedItem,
  gv: ResolvedItem,
  opts: ResolveOptions,
  lootTables?: LinkedLootTables,
): ResolvedItem {
  const inherits = (gv.inherits ?? {}) as Rec;
  const sv = deepCopy(base) as ResolvedItem;
  sv.__prop = 'item';
  delete sv._isBaseItem;
  delete sv._fullEntries;
  const set = (k: string, v: unknown) => v !== undefined && (sv[k] = v);
  set('_baseName', base.name);
  set('_baseSrd', base.srd);
  set('_baseSrd52', base.srd52);
  set('_baseBasicRules', base.basicRules);
  set('_baseFreeRules2024', base.basicRules2024);
  if (base.source !== inherits.source) sv._baseSource = base.source;
  sv._variantName = gv.name;
  // A magic item doesn't cost what the mundane one does, and takes its own
  // SRD flags, page and fluff.
  set('_baseValue', base.value);
  for (const k of [
    'value',
    'srd',
    'srd52',
    'basicRules',
    'basicRules2024',
    'page',
    'reprintedAs',
    'referenceSources',
    'hasFluff',
    'hasFluffImages',
  ])
    delete sv[k];
  sv._category = 'Specific Variant';
  sv.baseItem = `${base.name}|${entitySource(base)}`.toLowerCase();

  // "…Remove" first: "Very Rare Reagent" with {nameRemove: "Reagent",
  // nameSuffix: "Poisonous Reagent"} is "Very Rare Poisonous Reagent".
  const isRemove = (k: string) => Number(k.includes('Remove'));
  const props = Object.entries(inherits).sort(
    ([a], [b]) => isRemove(b) - isRemove(a),
  );
  for (const [prop, val] of props) {
    switch (prop) {
      case 'namePrefix':
        sv.name = `${val}${sv.name}`;
        break;
      case 'nameSuffix':
        sv.name = `${sv.name}${val}`;
        break;
      case 'nameRemove':
        sv.name = sv.name.replaceAll(val as string, '');
        break;
      case 'entries':
        sv._fullEntries ??= deepCopy((sv.entries as unknown[]) ?? []);
        sv._fullEntries.unshift(
          ...applyAllProperties(
            val,
            injectable(base, inherits, opts),
            noter(
              opts.audit,
              gv,
              `inherits.entries (base ${base.name}|${base.source})`,
            ),
          ),
        );
        break;
      case 'vulnerable':
      case 'resist':
      case 'immune':
        break; // below
      case 'conditionImmune':
        sv.conditionImmune = unique([
          ...((sv.conditionImmune as unknown[]) ?? []),
          ...deepCopy(val as unknown[]),
        ]);
        break;
      case 'weightExpression':
      case 'valueExpression': {
        const exp = expand(val as string, base, sv);
        const n = evaluate(exp);
        if (n != null) sv[prop === 'weightExpression' ? 'weight' : 'value'] = n;
        // A field the item lacks ("undefined + 100") is null upstream too.
        else if (!/undefined|null|NaN/.test(exp))
          opts.audit?.note({
            kind: 'expression-unevaluated',
            record: auditRecord(gv),
            where: `inherits.${prop} (base ${base.name}|${base.source})`,
            detail: `${val} → ${exp}`,
          });
        break;
      }
      case 'barding':
        sv.bardingType = base.type;
        break;
      case 'propertyAdd': {
        const own = (sv.property as unknown[] | undefined) ?? [];
        const add = (val as unknown[]).filter(
          (it) => !own.some((p) => uid(p) === uid(it)),
        );
        sv.property = [...own, ...deepCopy(add)];
        break;
      }
      case 'propertyRemove':
        if (sv.property) {
          const remove = val as unknown[];
          sv.property = (sv.property as unknown[]).filter(
            (it) => !remove.includes(uid(it)),
          );
          if (!(sv.property as unknown[]).length) delete sv.property;
        }
        break;
      default:
        sv[prop] = deepCopy(val);
    }
  }
  mergeVulnerableResistImmune(sv, inherits);

  if (gv.hasFluff) sv.hasFluff = gv.hasFluff;
  if (gv.hasFluffImages) sv.hasFluffImages = gv.hasFluffImages;

  gv.variants ??= [];
  if (
    !gv.variants.some(
      (v) => v.base.name === base.name && v.base.source === base.source,
    )
  )
    gv.variants.push({ base, specificVariant: sv });
  sv.genericVariant = { name: gv.name, source: gv.source };

  const linked = lootTables?.[sv.source]?.[sv.name];
  if (linked)
    sv.lootTables = [...((sv.lootTables as string[]) ?? []), ...linked];

  if (!CORE_SOURCES.has(base.source)) {
    sv._fullEntries ??= deepCopy((sv.entries as unknown[]) ?? []);
    const where = (opts.sourceFull ?? ((s: string) => s))(base.source);
    sv._fullEntries.unshift({
      type: 'wrapper',
      wrapped: `{@note The {@item ${base.name}|${base.source}|base item} can be found in ${where}${base.page ? `, page ${base.page}` : ''}.}`,
      data: { item__mergedEntryTag: 'note' },
    });
  }
  return sv;
}

/** What a variant's `{=…}` can name. */
function injectable(base: ResolvedItem, inherits: Rec, opts: ResolveOptions) {
  const dmg = DAMAGE_TYPES[base.dmgType as string];
  return {
    baseName: base.name,
    dmgType: base.dmgType
      ? opts.style === 'classic'
        ? dmg
        : dmg && toTitleCase(dmg)
      : null,
    bonusAc: inherits.bonusAc,
    bonusWeapon: inherits.bonusWeapon,
    bonusWeaponAttack: inherits.bonusWeaponAttack,
    bonusWeaponDamage: inherits.bonusWeaponDamage,
    bonusWeaponCritDamage: inherits.bonusWeaponCritDamage,
    bonusSpellAttack: inherits.bonusSpellAttack,
    bonusSpellSaveDc: inherits.bonusSpellSaveDc,
    bonusSavingThrow: inherits.bonusSavingThrow,
  } as Rec;
}

const VRI = ['vulnerable', 'resist', 'immune'] as const;

/** A damage type sits in one of vulnerable, resist and immune: the variant's
 * own take it out of the base item's other two. `null` drops the base's. */
function mergeVulnerableResistImmune(sv: Rec, inherits: Rec): void {
  const fromBase: Partial<Record<string, unknown[]>> = {};
  for (const p of VRI) if (sv[p]) fromBase[p] = [...(sv[p] as unknown[])];
  for (const p of VRI) {
    const val = inherits[p] as unknown[] | null | undefined;
    if (val === undefined) continue;
    if (val === null) {
      delete fromBase[p];
      continue;
    }
    const taken = new Set<string>();
    for (const it of val) {
      if (typeof it === 'string') taken.add(it);
      for (const sub of ((it as Rec)?.[p] as unknown[] | undefined) ?? [])
        if (typeof sub === 'string') taken.add(sub);
    }
    for (const other of VRI) {
      if (other === p || !fromBase[other]) continue;
      fromBase[other] = fromBase[other].filter((it) => {
        if (typeof it === 'string') return !taken.has(it);
        const subs = (it as Rec)?.[other] as unknown[] | undefined;
        if (subs?.length)
          (it as Rec)[other] = subs.filter(
            (s) => typeof s !== 'string' || !taken.has(s),
          );
        return true;
      });
      if (!fromBase[other].length) delete fromBase[other];
    }
  }
  for (const p of VRI) {
    const own = inherits[p] as unknown[] | null | undefined;
    if (fromBase[p] || own)
      sv[p] = unique([...(fromBase[p] ?? []), ...deepCopy(own ?? [])]);
    else delete sv[p];
  }
}

/** `[[baseItem.value]] * 4`: `item.` and bare paths read the variant. */
function expand(exp: string, base: Rec, sv: Rec): string {
  return exp.replace(/\[\[([^\]]+)]]/g, (_, path: string) => {
    const [root, ...rest] = path.split('.');
    const from = root === 'baseItem' ? base : sv;
    const keys =
      root === 'baseItem' || root === 'item' ? rest : [root, ...rest];
    return String(keys.reduce<unknown>((o, k) => (o as Rec)?.[k], from));
  });
}

/** Arithmetic (+ - * / and parentheses) on numbers; null for anything else,
 * as upstream's dice parser gives for "undefined + 10000". */
export function evaluate(exp: string): number | null {
  const tokens = exp.match(/\d+(?:\.\d+)?|[-+*/()]|\S+/g) ?? [];
  let i = 0;
  const atom = (): number => {
    const t = tokens[i++];
    if (t === '(') {
      const v = sum();
      if (tokens[i++] !== ')') return NaN;
      return v;
    }
    if (t === '-') return -atom();
    return t != null && /^\d/.test(t) ? Number(t) : NaN;
  };
  const product = (): number => {
    let v = atom();
    while (tokens[i] === '*' || tokens[i] === '/')
      v = tokens[i++] === '*' ? v * atom() : v / atom();
    return v;
  };
  const sum = (): number => {
    let v = product();
    while (tokens[i] === '+' || tokens[i] === '-')
      v = tokens[i++] === '+' ? v + product() : v - product();
    return v;
  };
  const v = sum();
  return i === tokens.length && Number.isFinite(v) ? v : null;
}

// --- Text: {=prop} and {{item.prop}} ----------------------------------------

const DAMAGE_TYPES: Record<string, string> = {
  A: 'acid',
  B: 'bludgeoning',
  C: 'cold',
  F: 'fire',
  O: 'force',
  L: 'lightning',
  N: 'necrotic',
  P: 'piercing',
  I: 'poison',
  Y: 'psychic',
  R: 'radiant',
  S: 'slashing',
  T: 'thunder',
};

const MODIFIERS: Record<string, (v: unknown) => unknown> = {
  a: (v) => ('aeiou'.includes(String(v)[0]?.toLowerCase()) ? 'an' : 'a'),
  l: (v) => String(v).toLowerCase(),
  t: (v) => toTitleCase(String(v)),
  u: (v) => String(v).toUpperCase(),
  r: (v) => Math.round(v as number),
  f: (v) => Math.floor(v as number),
  c: (v) => Math.ceil(v as number),
};

/** Told of each `{=…}` left as written: its kind and the text. */
type PropertyNote = (kind: AuditKind, detail: string) => void;

const noter = (
  audit: Audit | undefined,
  rec: Rec,
  where: string,
): PropertyNote | undefined =>
  audit &&
  ((kind, detail) =>
    audit.note({ kind, record: auditRecord(rec), where, detail }));

/** Upstream's Renderer.applyProperties: `{=baseName/l}` from `obj`.
 * Modifiers apply in the order written. One with no value, or a modifier
 * we don't port, is left as written (and passed to `note`). */
export function applyProperties(
  str: string,
  obj: Rec,
  note?: PropertyNote,
): string {
  if (!str.includes('{=')) return str;
  return splitByTags(str)
    .map((s) => {
      if (s.startsWith('{@')) {
        const inner = s.slice(1, -1);
        const sp = inner.indexOf(' ');
        const [tag, text] =
          sp < 0 ? [inner, ''] : [inner.slice(0, sp), inner.slice(sp + 1)];
        return `{${tag} ${applyProperties(text, obj, note)}}`;
      }
      if (!s.startsWith('{=')) return s;
      const [path, mods] = s.slice(2, -1).split('/');
      let v = obj[path];
      if (!mods) return String(v);
      if (v == null) {
        note?.('variable-missing', s);
        return s;
      }
      if ([...mods].some((m) => !MODIFIERS[m])) {
        note?.('variable-modifier-unsupported', s);
        return s;
      }
      for (const m of mods) v = MODIFIERS[m](v);
      return String(v);
    })
    .join('');
}

const applyAllProperties = (entries: unknown, obj: Rec, note?: PropertyNote) =>
  mapStrings(entries, (s) => applyProperties(s, obj, note)) as unknown[];

// --- The loader's pass: merge by name and source, then {#itemEntry} -------

const itemKey = (rec: Rec) => `${rec.name}|${entitySource(rec)}`.toLowerCase();

/** Records with the same name and source become one (the last, in the
 * first's place: "Stygian Spear|CoA" is the specific variant, not its generic
 * variant); then for `entries` and `_fullEntries` in turn, records with
 * `hasRefs` get their references filled in and move to the end. */
function finish(
  list: ResolvedItem[],
  itemEntries: ItemEntryRecord[],
  opts: ResolveOptions,
): ResolvedItem[] {
  const templates = new Map<string, ItemEntryRecord>();
  for (const e of itemEntries) {
    const k = `${e.name}|${e.source}`.toLowerCase();
    if (!templates.has(k)) templates.set(k, e);
  }
  for (const prop of ['entries', '_fullEntries']) {
    const done = new Map<string, ResolvedItem>();
    const pending = new Map<string, ResolvedItem>();
    for (const rec of list)
      (rec.hasRefs ? pending : done).set(itemKey(rec), rec);
    for (const [k, rec] of pending)
      if (dereference(rec, prop, templates, opts)) {
        pending.delete(k);
        done.set(k, rec);
      }
    list = [...done.values(), ...pending.values()];
  }
  return list;
}

interface RefSlot {
  array: unknown[];
  ix: number;
  ref: string;
}

/** Fills each `{#itemEntry name|source}` (or `refItemEntry` object) in
 * `rec[prop]` with that entry's template; true when every reference was
 * found. Like upstream, a template longer than one entry shifts the index of
 * every later reference, even one in another array. */
function dereference(
  rec: ResolvedItem,
  prop: string,
  templates: Map<string, ItemEntryRecord>,
  opts: ResolveOptions,
): boolean {
  const slots: RefSlot[] = [];
  const walk = (v: unknown): void => {
    if (Array.isArray(v)) {
      v.forEach((it, ix) => {
        const ref =
          typeof it === 'string' && it.startsWith('{#') && it.endsWith('}')
            ? it
            : (it as Rec)?.type === 'refItemEntry'
              ? `{#itemEntry ${(it as Rec).itemEntry}}`
              : null;
        if (ref) slots.push({ array: v, ix, ref });
      });
      v.forEach(walk);
    } else if (v && typeof v === 'object')
      for (const [k, x] of Object.entries(v)) if (!WALK_SKIP.has(k)) walk(x);
  };
  walk(rec[prop]);
  let found = 0;
  const unresolved = (ref: string) =>
    opts.audit?.note({
      kind: 'ref-unresolved',
      record: auditRecord(rec),
      where: prop,
      detail: ref,
    });
  slots.forEach((slot, i) => {
    const [tag, ...rest] = slot.ref.slice(2, -1).split(' ');
    if (tag !== 'itemEntry') return unresolved(slot.ref);
    const [name, source] = rest
      .join(' ')
      .split('|')
      .map((s) => s.trim());
    const tpl = templates.get(`${name}|${source || 'DMG'}`.toLowerCase());
    if (!tpl) return unresolved(slot.ref);
    const ents = walkEntryStrings(deepCopy(tpl.entriesTemplate), (s) =>
      applyTemplate(rec, s, {
        style: opts.style,
        audit: opts.audit,
        where: `itemEntry ${tpl.name}|${tpl.source}`,
      }),
    ) as unknown[];
    slot.array.splice(slot.ix, 1, ...ents);
    slots.slice(i + 1).forEach((s) => (s.ix += ents.length - 1));
    found++;
  });
  return found === slots.length;
}
