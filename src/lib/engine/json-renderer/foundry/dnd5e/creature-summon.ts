// Generated copy, edits will be replaced.
/**
 * The feature that summons a creature, for one nothing else in its file
 * summons: "Summon <creature>", a feat item a player puts on a character.
 *
 * INTENT
 *   In dnd5e a creature's hit points and Armor Class are plain numbers, so
 *   "5 + five times your sorcerer level" can't be on its document. A summon
 *   activity works out its bonuses from whoever uses it, when the creature
 *   is placed. An actor holds no activities, so a summon in the creature's
 *   own side data (`foundryMonster`) can only mean this feature's.
 *
 * REUSE NOTES
 *   - It has the creature's record key (`record`), so whoever sorts the
 *     documents by record finds it with its creature, after the actor.
 *   - Its description links the stat block and doesn't embed it: dnd5e puts
 *     the description on the chat card of every use.
 */
import type { Entity } from '../entity.ts';
import { readFeat } from '../read/feat.ts';
import { readSideData, type SideData } from '../read/side-data.ts';
import { featDocument } from './feat.ts';
import { compendiumUuid, stableId } from './ids.ts';
import { recordContext } from './rules.ts';
import type { ExportedDocument, FoundryExportContext } from './types.ts';

type Raw = Record<string, unknown>;
const isObject = (v: unknown): v is Raw =>
  !!v && typeof v === 'object' && !Array.isArray(v);

/** The compendium folder these features are in. */
const FOLDER = 'Summons';

/** A creature's side data in two: its summons, and the rest. */
export function splitSummons(side: SideData): {
  summons: Raw[];
  rest: SideData;
} {
  const all = Array.isArray(side.activities) ? side.activities : [];
  const isSummon = (a: unknown): a is Raw => isObject(a) && a.type === 'summon';
  const summons = all.filter(isSummon);
  if (!summons.length) return { summons, rest: side };
  const { activities: _, ...rest } = side;
  const others = all.filter((a) => !isSummon(a));
  return {
    summons,
    rest: others.length ? { ...rest, activities: others } : rest,
  };
}

/**
 * How many creatures bring such a feature, so that a file with no feats of
 * its own still gets a Feats compendium.
 */
export function summonCount(brew: Raw): number {
  const creatures = Array.isArray(brew.monster) ? brew.monster : [];
  if (!creatures.length) return 0;
  const index = readSideData(brew);
  return creatures.filter((r) => {
    const side = isObject(r) && index.peek('monster', r)?.data;
    return !!side && splitSummons(side).summons.length > 0;
  }).length;
}

/** The feature for `actor`, without its activities (the side data's). */
export function summonFeature(
  actor: ExportedDocument,
  rec: Entity,
  ctx: FoundryExportContext,
): ExportedDocument {
  const own = recordContext(ctx, rec);
  const feat = {
    name: `Summon ${actor.name}`,
    source: rec.source,
    page: rec.page,
    entries: [],
  } as unknown as Entity;
  const doc = featDocument(
    feat,
    readFeat(feat, own.rules === '2024' ? 'one' : 'classic'),
    own,
    {
      id: stableId(`${actor.data._id}:summon`),
      type: { value: 'feat', subtype: '' },
      exporter: 'summon@1',
    },
    [`written from the side data of "${actor.name}"`],
  );
  return { ...doc, folder: [FOLDER] };
}

/**
 * Its description, once its activities are in: what they say of it, or one
 * plain sentence, and a link to the stat block. A text of theirs is only
 * here, or the chat card would have it in place of the link.
 */
export function describeSummon(
  feature: ExportedDocument,
  actor: ExportedDocument,
  ctx: FoundryExportContext,
): void {
  const system = feature.data.system as Raw;
  const link = `@UUID[${compendiumUuid(ctx.packs?.monster, actor.data._id, 'Actor')}]{${actor.name}}`;
  const said: string[] = [];
  for (const a of Object.values((system.activities ?? {}) as Raw)) {
    const text = isObject(a) && isObject(a.description) ? a.description : {};
    if (typeof text.value !== 'string' || !text.value) continue;
    said.push(text.value);
    text.value = '';
  }
  const value = said.length
    ? `${said.join('')}<p>Stat block: ${link}</p>`
    : `<p>Places ${link}, with what its stat block takes from your numbers filled in.</p>`;
  system.description = { value, chat: '' };
}
