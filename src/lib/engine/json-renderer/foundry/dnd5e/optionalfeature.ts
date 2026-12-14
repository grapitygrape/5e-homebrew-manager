// Generated copy, edits will be replaced.
/**
 * src/foundry/dnd5e/optionalfeature.ts — an optional feature (an eldritch
 * invocation, a maneuver, a metamagic option, a fighting style) as a dnd5e
 * feat item.
 *
 * INTENT
 *   dnd5e writes these as class features with a subtype ("eldritchInvocation",
 *   "maneuver"), the class level they need as the prerequisite level, and
 *   the rest of the prerequisite as requirements. This reads them the way a
 *   feat is read (`readFeat`, with the class level as the level) and writes
 *   them with the feat writer's `featDocument`.
 *
 * WHAT IT DOES
 *   As a feat's (`featDocument`): uses, an activity and a lasting effect
 *   from its text. One that spends a class's resource (`consumes`: a
 *   superiority die, sorcery points) gets an activity at least, and a note
 *   to point it at the item holding them. Its spells are cast activities,
 *   as a feat's.
 *
 * REUSE NOTES
 *   - Pure.
 */
import type { Entity } from '../entity.ts';
import { readFeat } from '../read/feat.ts';
import { featDocument } from './feat.ts';
import { utilityActivity } from './activities.ts';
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
  // dnd5e's 2014 compendium leads the line with the class and its level
  // ("Warlock 2, …").
  if (ctx.rules === '2014' && r.levelClass && r.level != null)
    r.requirements = [`${r.levelClass} ${r.level}`, r.requirements]
      .filter(Boolean)
      .join(', ');
  const types = Array.isArray(rec.featureType)
    ? rec.featureType.map(String)
    : [];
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
  // What it spends is another item's (a class's Sorcery Points): it gets an
  // activity to use, and the player points it at that item.
  const consumes = rec.consumes as
    { name?: string; amount?: number } | undefined;
  if (consumes?.name) {
    notes.push(
      `spends ${consumes.amount ?? 1} ${consumes.name}: point its activity at the item that holds them`,
    );
    const system = doc.data.system as Record<string, unknown>;
    if (!Object.keys(system.activities as object).length) {
      const use = utilityActivity(0, {
        ownerId: id,
        activation: { type: '', value: null },
      });
      system.activities = { [use._id]: use };
    }
  }
  return doc;
}
