// Generated copy, edits will be replaced.
/**
 * src/foundry/dnd5e/optionalfeature.ts — an optional feature (an eldritch
 * invocation, a maneuver, a metamagic option, a fighting style) as a dnd5e
 * feat item.
 *
 * INTENT
 *   dnd5e writes these as class features with a subtype ("eldritchInvocation",
 *   "maneuver"), the class level they need as the prerequisite level, and
 *   the rest of the prerequisite as requirements (under 2014 rules led by
 *   the class's name). This reads them the way a
 *   feat is read (`readFeat`, with the class level as the level) and writes
 *   them with the feat writer's `featDocument`.
 *
 * WHAT IT DOES
 *   As a feat's (`featDocument`): uses, an activity and a lasting effect
 *   from its text. One that spends a class's resource (`consumes`: a
 *   superiority die, sorcery points) gets an activity at least, spending
 *   that many uses of the feature named for the resource, as dnd5e 6
 *   names one ("feat:sorcery-points", the identifier the export gives a
 *   feature of that name). Its spells are cast activities, as a feat's.
 *
 * REUSE NOTES
 *   - Pure.
 */
import type { Entity } from '../entity.ts';
import { readFeat } from '../read/feat.ts';
import { featDocument } from './feat.ts';
import { utilityActivity, type ActivityData } from './activities.ts';
import { slugify } from '../read/class.ts';
import { stableId } from './ids.ts';
import type { ExportedDocument, FoundryExportContext } from './types.ts';

/** The site's feature types as dnd5e's class feature subtypes. */
const SUBTYPES: Record<string, string> = {
  EI: 'eldritchInvocation',
  'MV:B': 'maneuver',
  AI: 'artificerInfusion',
  AS: 'arcaneShot',
  ED: 'elementalDiscipline',
  MM: 'metamagic',
  RN: 'rune',
  PB: 'pact',
  'FS:F': 'fightingStyle',
  'FS:B': 'fightingStyle',
  'FS:P': 'fightingStyle',
  'FS:R': 'fightingStyle',
};

/** The class each of the site's feature types belongs to. */
const TYPE_CLASS: Record<string, string> = {
  EI: 'Warlock',
  PB: 'Warlock',
  'MV:B': 'Fighter',
  AS: 'Fighter',
  RN: 'Fighter',
  AI: 'Artificer',
  ED: 'Monk',
  MM: 'Sorcerer',
  'FS:F': 'Fighter',
  'FS:P': 'Paladin',
  'FS:R': 'Ranger',
};

/** dnd5e's subtype for each of the site's feature types (a class's
 * choices restrict to it). */
export const OPTIONAL_FEATURE_SUBTYPES: Readonly<Record<string, string>> =
  SUBTYPES;

/** An optional feature's document id (a class's choices link to it). */
export const optionalFeatureId = (source: string, name: string): string =>
  stableId(`optionalfeature:${source}:${name}`);

export function optionalFeatureToFoundry(
  rec: Entity,
  ctx: FoundryExportContext,
): ExportedDocument {
  const r = readFeat(rec, ctx.rules === '2024' ? 'one' : 'classic', {
    classLevel: true,
  });
  const notes = [...r.notes];
  const types = Array.isArray(rec.featureType)
    ? rec.featureType.map(String)
    : [];
  // Under 2014 rules the line leads with the class ("Warlock, Pact of the
  // Blade"); the level it needs is the prerequisite level
  // (2026-12-15). The class is the prerequisite's, else the one class its
  // feature types belong to.
  const owners = [...new Set(types.map((t) => TYPE_CLASS[t]).filter(Boolean))];
  const cls = r.levelClass ?? (owners.length === 1 ? owners[0] : undefined);
  if (ctx.rules === '2014' && cls)
    r.requirements = [cls, r.requirements].filter(Boolean).join(', ');
  const subtype = types.map((t) => SUBTYPES[t]).find(Boolean) ?? '';
  if (!subtype && types.length)
    notes.push(`feature type "${types.join(', ')}" has no dnd5e subtype`);
  const id = optionalFeatureId(r.source, r.name);
  const doc = featDocument(
    rec,
    r,
    ctx,
    { id, type: { value: 'class', subtype }, exporter: 'optionalfeature@1' },
    notes,
  );
  // What it spends is another feature's (a class's Sorcery Points): it
  // gets an activity to use, which spends that feature's uses.
  const consumes = rec.consumes as
    { name?: string; amount?: number } | undefined;
  if (consumes?.name) {
    const system = doc.data.system as Record<string, unknown>;
    if (!Object.keys(system.activities as object).length) {
      const use = utilityActivity(0, {
        ownerId: id,
        activation: { type: '', value: null },
      });
      system.activities = { [use._id]: use };
    }
    const target = `feat:${slugify(consumes.name)}`;
    for (const a of Object.values(
      system.activities as Record<string, ActivityData>,
    )) {
      const c = a.consumption as { targets: Record<string, unknown>[] };
      if (c.targets.some((t) => t.target === target)) continue;
      c.targets.push({
        type: 'itemUses',
        value: String(consumes.amount ?? 1),
        target,
        scaling: {},
      });
    }
  }
  return doc;
}
