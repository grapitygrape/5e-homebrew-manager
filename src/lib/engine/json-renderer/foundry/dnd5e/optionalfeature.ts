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
 * NOT YET
 *   What a feature spends (`consumes`: a superiority die, sorcery points)
 *   and its activities and spells: noted.
 *
 * REUSE NOTES
 *   - Pure.
 */
import type { Entity } from '../entity.ts';
import { readFeat } from '../read/feat.ts';
import { featDocument } from './feat.ts';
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
  const subtype = types.map((t) => SUBTYPES[t]).find(Boolean) ?? '';
  if (!subtype && types.length)
    notes.push(`feature type "${types.join(', ')}" has no dnd5e subtype`);
  const consumes = rec.consumes as { name?: string } | undefined;
  if (consumes?.name)
    notes.push(`spends ${consumes.name}, which isn't exported yet`);
  return featDocument(
    rec,
    r,
    ctx,
    {
      id: stableId(`optionalfeature:${r.source}:${r.name}`),
      type: { value: 'class', subtype },
      exporter: 'optionalfeature@1',
    },
    notes,
  );
}
