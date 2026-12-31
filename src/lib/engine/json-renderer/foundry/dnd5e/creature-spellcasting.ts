// Generated copy, edits will be replaced.
/**
 * src/foundry/dnd5e/creature-spellcasting.ts — a creature's spellcasting as
 * items on a dnd5e NPC actor (decision 38).
 *
 * INTENT
 *   As dnd5e's monster compendium has it: a Spellcasting feature with one
 *   cast activity per spell, linking the spell in the world's compendia
 *   (dnd5e copies it onto the actor when it is cast), with its uses a day
 *   and the level it is cast at; the components the creature does without
 *   are dropped, and a DC or attack bonus the stat block prints that its
 *   ability wouldn't give is set on the activity. A spell no compendium has,
 *   or every spell when the export copies instead of linking, is written
 *   onto the actor as a spell item (innate with its uses, at will, or from
 *   slots).
 */
import { renderEntry } from '../../api/index.ts';
import { slugify } from '../read/class.ts';
import type { CreatureReading } from '../read/creature.ts';
import type {
  CastSpell,
  SpellcastingReading,
} from '../read/creature-spellcasting.ts';
import { activity, type ActivityData } from './activities.ts';
import { stableId } from './ids.ts';
import { castLevel, findSpellInWorld, linksOn } from './links.ts';
import { spellToFoundry } from './spell.ts';
import type { FoundryExportContext } from './types.ts';

const mod = (score: number) => Math.floor((score - 10) / 2);

const RECOVERY: Record<string, string> = {
  day: 'day',
  sr: 'sr',
  lr: 'lr',
};

function recovery(use: CastSpell['use']) {
  if (use.kind !== 'limited' || use.period === 'legendary') return [];
  return use.period === 'recharge'
    ? [
        {
          period: 'recharge',
          formula: String(use.recharge ?? 6),
          type: 'recoverAll',
        },
      ]
    : [{ period: RECOVERY[use.period], type: 'recoverAll' }];
}

export interface SpellcastingItems {
  items: Record<string, unknown>[];
  /** What the actor itself gets: its spellcasting ability, caster level and slots. */
  actor: {
    ability?: string;
    casterLevel?: number;
    slots: Record<number, number>;
  };
  notes: string[];
}

export function spellcastingItems(
  actorId: string,
  r: CreatureReading,
  readings: SpellcastingReading[],
  source: Record<string, unknown>,
  ctx: FoundryExportContext,
): SpellcastingItems {
  const notes: string[] = [];
  const items: Record<string, unknown>[] = [];
  const actor: SpellcastingItems['actor'] = { slots: {} };
  const links = linksOn(ctx);
  const seen = new Set<string>();
  for (const reading of readings) {
    // A limit on the feature itself ("(3/Day)") is a pool its spells share.
    const sc: SpellcastingReading = reading.perDay
      ? {
          ...reading,
          spells: reading.spells.map((s) =>
            s.use.kind === 'will'
              ? {
                  ...s,
                  use: {
                    kind: 'limited',
                    uses: reading.perDay!,
                    period: 'day',
                    each: false,
                    pool: 'name',
                  },
                }
              : s,
          ),
        }
      : reading;
    notes.push(...sc.notes);
    actor.ability ??= sc.ability;
    if (sc.casterLevel) actor.casterLevel ??= sc.casterLevel;
    Object.assign(actor.slots, sc.slots);
    let key = `${actorId}:item:spellcasting:${sc.name}`;
    while (seen.has(key)) key += "'";
    seen.add(key);
    const id = stableId(key);
    const activation = {
      type: sc.kind === 'trait' ? 'action' : sc.kind,
      value: sc.kind === 'legendary' ? 1 : null,
    };
    // A DC or attack bonus the ability alone wouldn't give is set as printed.
    const ab = sc.ability ? mod(r.abilities[sc.ability]) : null;
    const save = sc.dc != null && ab != null && sc.dc !== 8 + r.pbNow + ab;
    const attack =
      sc.attack != null && ab != null && sc.attack !== r.pbNow + ab;
    const challenge = {
      attack: attack ? String(sc.attack) : null,
      save: save ? String(sc.dc) : null,
      override: save || attack,
    };
    // A pool the whole list shares is the feature's own uses.
    const pools = [
      ...new Set(
        sc.spells.flatMap((s) =>
          s.use.kind === 'limited' &&
          !s.use.each &&
          s.use.period !== 'legendary'
            ? [s.use.pool]
            : [],
        ),
      ),
    ];
    if (pools.length > 1)
      notes.push(`${sc.name}: only its first shared use limit is kept`);
    const shared = sc.spells.find(
      (s) => s.use.kind === 'limited' && s.use.pool === pools[0],
    )?.use;

    const activities: ActivityData[] = [];
    for (const s of sc.spells) {
      const linked = links ? findSpellInWorld(ctx, s) : undefined;
      if (linked) {
        const a = activity('cast', activities.length, {
          ownerId: id,
          activation,
        });
        delete a.effects;
        a.spell = {
          uuid: linked.uuid,
          // A cantrip has no level to cast it at.
          level: castLevel(s.level, linked),
          properties: sc.without,
          spellbook: true,
          ability: '',
          challenge,
        };
        const targets: Record<string, unknown>[] = [];
        if (s.use.kind === 'limited') {
          if (s.use.period === 'legendary')
            targets.push({
              type: 'attribute',
              target: 'resources.legact.value',
              value: String(s.use.uses),
              scaling: {},
            });
          else if (s.use.each) {
            a.uses = {
              spent: 0,
              max: String(s.use.uses),
              recovery: recovery(s.use),
            };
            targets.push({ type: 'activityUses', value: '1', scaling: {} });
          } else
            targets.push({
              type: 'itemUses',
              target: '',
              value: '1',
              scaling: {},
            });
        }
        a.consumption = {
          targets,
          scaling: { allowed: false, max: '' },
          spellSlot: s.use.kind === 'slot',
        };
        activities.push(a);
        continue;
      }
      // A copy on the actor: from the file or the files loaded with it.
      const rec = ctx.findSpell?.(s.name, s.source);
      if (!rec) {
        notes.push(
          `${sc.name}: ${s.name} isn't in ${links ? "the world's compendia or " : ''}the files loaded with this one`,
        );
        continue;
      }
      const spell = spellToFoundry(rec, ctx).data as Record<string, any>;
      const sid = stableId(`${actorId}:spell:${s.name}:${s.source}`);
      if (seen.has(sid)) continue;
      seen.add(sid);
      const use = s.use;
      spell._id = sid;
      spell.system.method =
        use.kind === 'slot'
          ? 'spell'
          : use.kind === 'will'
            ? 'atwill'
            : 'innate';
      spell.system.prepared = use.kind === 'slot' ? 1 : 0;
      spell.system.sourceItem = `feat:${slugify(sc.name)}`;
      if (use.kind === 'limited' && use.period !== 'legendary')
        spell.system.uses = {
          max: String(use.uses),
          spent: 0,
          recovery: recovery(use),
        };
      if (s.level != null && s.level !== spell.system.level)
        notes.push(`${sc.name}: ${s.name} is cast at level ${s.level}`);
      items.push(spell);
    }

    items.push({
      _id: id,
      name: sc.name,
      type: 'feat',
      system: {
        description: {
          value: renderEntry(sc.entry, 'foundry'),
          chat: '',
        },
        identifier: slugify(sc.name),
        source,
        uses:
          shared && shared.kind === 'limited'
            ? {
                max: String(shared.uses),
                spent: 0,
                recovery: recovery(shared),
              }
            : { max: '', spent: 0, recovery: [] },
        activities: Object.fromEntries(activities.map((a) => [a._id, a])),
        type: { value: 'monster', subtype: '' },
        properties: sc.kind === 'trait' ? ['trait'] : [],
      },
    });
  }
  return { items, actor, notes };
}
