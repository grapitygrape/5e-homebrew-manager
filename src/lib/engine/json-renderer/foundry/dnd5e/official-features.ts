// Generated copy, edits will be replaced.
/**
 * Official features a homebrew class or subclass lists (card 122).
 *
 * INTENT
 *   Some homebrew classes are an official one with changes: their list names
 *   the core book's Rage beside the creator's own features. A feature the file
 *   has is written from the file, as the creator's book prints it. For the
 *   others, in this order:
 *   1. the entry in the world's official modules, linked;
 *   2. a copy of the site's record, when the caller asks for copies
 *      (`ctx.copyOfficial`);
 *   3. nothing, and a note on the class.
 *   Without a copy no official text reaches a document.
 *
 * WHICH ENTRY IS A CLASS'S
 *   Not by name alone: several classes have an Extra Attack. The official
 *   class's own document says which entries it grants and at which level
 *   (`officialFeaturesFrom`), so a feature is found by class, name and level.
 *   One entry can stand for several features here: Foundry's "Brutal Critical"
 *   is the book's "(1 die)", "(2 dice)" and "(3 dice)".
 *
 * REUSE NOTES
 *   - Pure. The caller reads the class documents `featuresNotInFile` calls
 *     for, from the world's official packages (`isOfficialEntry`).
 */
import {
  unpackClassFeatureUid,
  unpackSubclassFeatureUid,
} from '../../class/resolve.ts';
import type { Entity } from '../entity.ts';
import { isAsiName, slugify, type FeatureRef } from '../read/class.ts';
import { recordRules, type Rules } from './rules.ts';
import type {
  CompendiumEntry,
  FoundryExportContext,
  OfficialFeature,
} from './types.ts';

type Raw = Record<string, unknown>;
const isObject = (v: unknown): v is Raw =>
  !!v && typeof v === 'object' && !Array.isArray(v);
const norm = (v: unknown) =>
  String(v ?? '')
    .toLowerCase()
    .replace(/’/g, "'")
    .trim();
/** "Hard Hit (2 dice)" → "hard hit". */
const bare = (v: unknown) => norm(v).replace(/\s*\([^)]*\)$/, '');
const list = (file: unknown, key: string): Raw[] => {
  const l = isObject(file) ? file[key] : undefined;
  return Array.isArray(l) ? l.filter(isObject) : [];
};

/** A class or subclass that a feature the file doesn't have belongs to. */
export interface FeatureOwner {
  className: string;
  classSource: string;
  /** Its subclass's short name. */
  subclass?: string;
}

/** Whose features the file's classes and subclasses list without the file
 * having them. */
export function featuresNotInFile(file: unknown): FeatureOwner[] {
  const out = new Map<string, FeatureOwner>();
  const key = (r: Raw) =>
    [
      r.name,
      r.className,
      r.classSource || 'PHB',
      r.subclassShortName,
      Number(r.level),
    ]
      .map(norm)
      .join('|');
  for (const [owner, feature, field, unpack] of [
    ['class', 'classFeature', 'classFeatures', unpackClassFeatureUid],
    [
      'subclass',
      'subclassFeature',
      'subclassFeatures',
      unpackSubclassFeatureUid,
    ],
  ] as const) {
    const own = new Set(list(file, feature).map(key));
    for (const rec of list(file, owner))
      for (const item of Array.isArray(rec[field]) ? rec[field] : []) {
        const uid = isObject(item) ? item[feature] : item;
        if (typeof uid !== 'string') continue;
        const u = unpack(uid);
        if (!u.className || isAsiName(u.name) || own.has(key({ ...u })))
          continue;
        const { className, classSource, subclassShortName: subclass } = u;
        const k = [className, classSource, subclass].map(norm).join('|');
        if (!out.has(k))
          out.set(k, { className, classSource, ...(subclass && { subclass }) });
      }
  }
  return [...out.values()];
}

/** An entry of dnd5e's own compendia or of an official module's. */
export const isOfficialEntry = (e: { uuid: string }): boolean =>
  /^Compendium\.(?:dnd5e|dnd-[\w-]+)\./.test(e.uuid);

/** `Compendium.<package>.<pack>.<id>`: a link's "Item" can be left out. */
const plainUuid = (uuid: unknown) =>
  String(uuid ?? '').replace(/^(Compendium(?:\.[\w-]+){2})\.Item\./, '$1.');

/** What official class and subclass documents grant, and at which level.
 * `compendium`: the world's entries, which name them. */
export function officialFeaturesFrom(
  documents: Raw[],
  compendium: readonly CompendiumEntry[],
): OfficialFeature[] {
  const entries = new Map(compendium.map((e) => [plainUuid(e.uuid), e]));
  const isModules = (f: OfficialFeature) =>
    entries.get(plainUuid(f.uuid))?.packageType !== 'system';
  const features = documents.flatMap((d) => {
    const system = isObject(d.system) ? d.system : {};
    const rules = isObject(system.source) ? system.source.rules : undefined;
    return Object.values(system.advancement ?? {}).flatMap((a) =>
      isObject(a) && a.type === 'ItemGrant' && isObject(a.configuration)
        ? list(a.configuration, 'items').flatMap((i): OfficialFeature[] => {
            const entry = entries.get(plainUuid(i.uuid));
            // A class also grants spells.
            if (entry?.type !== 'feat') return [];
            return [
              {
                uuid: entry.uuid,
                name: entry.name,
                level: Number(a.level ?? 0),
                class:
                  d.type === 'subclass'
                    ? String(system.classIdentifier ?? '')
                    : slugify(String(d.name)),
                ...(d.type === 'subclass' && { subclass: String(d.name) }),
                rules: rules === '2024' ? '2024' : '2014',
              },
            ];
          })
        : [],
    );
  });
  // dnd5e's own first, as the other links prefer it (`links.ts`).
  return features.sort((a, b) => Number(isModules(a)) - Number(isModules(b)));
}

/** The world's entry for an official feature, or undefined. */
function linkOf(
  f: FeatureRef,
  features: readonly OfficialFeature[],
  rules: Rules,
): string | undefined {
  const r = f.record;
  const subclass = norm(r.subclassShortName);
  const its = features.filter(
    (x) =>
      x.class === slugify(String(r.className)) &&
      x.rules === rules &&
      (subclass
        ? ` ${norm(x.subclass)} `.includes(` ${subclass} `)
        : !x.subclass),
  );
  const at = its.filter((x) => x.level === f.level);
  return (
    at.find((x) => norm(x.name) === norm(r.name)) ??
    at.find((x) => bare(x.name) === bare(r.name)) ??
    // The same feature, which the module gives at another level.
    its.find((x) => bare(x.name) === bare(r.name))
  )?.uuid;
}

/** The site's class records, for the features a file lists without having. */
export interface OfficialRecords {
  classFeature: Entity[];
  subclassFeature: Entity[];
  /** Whether a feature only says that the subclass gives something. */
  isReminder: (f: FeatureRef) => boolean;
}

const featureKey = (r: Raw) =>
  [r.name, r.className, r.classSource, Number(r.level)].map(norm).join('|');

/** `files`: the site's, their copies resolved. */
export function officialRecords(files: Raw[]): OfficialRecords {
  const reminders = new Set(
    files.flatMap((f) =>
      list(f, 'class').flatMap((c) =>
        list(c, 'classFeatures')
          .filter((x) => x.gainSubclassFeature)
          // The first brings the subclass, and is a feature.
          .slice(1)
          .map((x) =>
            featureKey({ ...unpackClassFeatureUid(String(x.classFeature)) }),
          ),
      ),
    ),
  );
  return {
    classFeature: files.flatMap((f) => list(f, 'classFeature')) as Entity[],
    subclassFeature: files.flatMap((f) =>
      list(f, 'subclassFeature'),
    ) as Entity[],
    isReminder: (f) =>
      f.kind === 'classFeature' && reminders.has(featureKey(f.record)),
  };
}

/**
 * What becomes of the official features among an owner's: `links`, by
 * feature; `left`, those that aren't written. The rest are copied.
 */
export function placeOfficial(
  features: FeatureRef[],
  official: OfficialRecords | undefined,
  ctx: FoundryExportContext,
  notes: string[],
): { links: Map<FeatureRef, string>; left: Set<FeatureRef> } {
  const links = new Map<FeatureRef, string>();
  const left = new Set<FeatureRef>();
  const linked = new Set<string>();
  for (const f of features) {
    if (!f.official) continue;
    const r = f.record;
    if (official?.isReminder(f)) {
      left.add(f);
      continue;
    }
    const rules = recordRules({ source: r.classSource }, ctx.rules);
    const uuid = linkOf(f, ctx.world?.officialFeatures ?? [], rules);
    if (uuid && linked.has(uuid)) left.add(f);
    else if (uuid) {
      linked.add(uuid);
      links.set(f, uuid);
    } else if (!ctx.copyOfficial) {
      left.add(f);
      const owner = r.subclassShortName
        ? `${String(r.subclassShortName)} (${String(r.className)})`
        : String(r.className);
      notes.push(
        `feature "${String(r.name)}" (level ${f.level}) is an official one of the ${owner} that this world's modules don't have, so the ${r.subclassShortName ? 'subclass' : 'class'} doesn't grant it`,
      );
    }
  }
  return { links, left };
}
