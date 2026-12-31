// Generated copy, edits will be replaced.
/**
 * src/foundry/dnd5e/facility.ts — a bastion facility as a dnd5e facility
 * item, to drop on the Bastion tab of a character's sheet.
 *
 * INTENT
 *   dnd5e runs bastions itself: a facility has a level, a size, one order it
 *   issues and tracks, hirelings and defenders. This fills those from the
 *   record's fields. What only the text says (how many defenders it holds,
 *   what it trades, a charm it gives) is side data's to add, so its text is
 *   a gap (`unread-text`) until some does.
 *
 * WHAT IT DOES
 *   - dnd5e makes the button for its one `order`. An order dnd5e has no word
 *     for ("Operate"), and any after the first, is a button of its own:
 *     dnd5e would show an unknown one as a missing translation.
 *   - It is bought at the first size listed. A special facility that lists
 *     more can be enlarged; dnd5e always lets a basic one be.
 *   - `subtype` only by dnd5e's own names ("Arcane Study"); it is the label
 *     beside "Special Facility", and a garden's lets it change what it grows.
 *   - Its text leads with the level, prerequisite, space, hirelings and
 *     order, as the site lists them and dnd5e's own facilities do.
 *
 * REUSE NOTES
 *   - Pure.
 */
import { renderEntry } from '../../api/index.ts';
import { toTitleCase } from '../../core/case.ts';
import { facilityEntries, type FacilityData } from '../../facility/view.ts';
import type { Entity } from '../entity.ts';
import { slugify } from '../read/class.ts';
import { utilityActivity, type ActivityData } from './activities.ts';
import { stableId } from './ids.ts';
import { FLAG_SCOPE } from './spell.ts';
import type { ExportedDocument, FoundryExportContext } from './types.ts';

/** The orders a special facility can have (CONFIG.DND5E.facilities.orders;
 * the rest are for any facility, or dnd5e's own to give). */
export const FACILITY_ORDERS: readonly string[] = [
  'craft',
  'empower',
  'harvest',
  'maintain',
  'recruit',
  'research',
  'trade',
];

/** CONFIG.DND5E.facilities.sizes. dnd5e can't open one of another size. */
export const FACILITY_SIZES: readonly string[] = ['cramped', 'roomy', 'vast'];

/** CONFIG.DND5E.facilities.types' subtypes. */
const SUBTYPES: Readonly<Record<string, readonly string[]>> = {
  basic: ['bedroom', 'diningRoom', 'parlor', 'courtyard', 'kitchen', 'storage'],
  special: [
    'arcaneStudy',
    'armory',
    'barrack',
    'garden',
    'library',
    'sanctuary',
    'smithy',
    'storehouse',
    'workshop',
    'gamingHall',
    'greenhouse',
    'laboratory',
    'sacristy',
    'scriptorium',
    'stable',
    'teleportationCircle',
    'theater',
    'trainingArea',
    'trophyRoom',
    'archive',
    'meditationChamber',
    'menagerie',
    'observatory',
    'pub',
    'reliquary',
    'demiplane',
    'guildhall',
    'sanctum',
    'warRoom',
  ],
};

const lower = (v: unknown) => String(v ?? '').toLowerCase();
const list = (v: unknown): string[] =>
  (Array.isArray(v) ? v : []).map((x) => lower(x).trim()).filter(Boolean);

/** A facility's document id; site refs are case-insensitive, so the key is too. */
export const facilityId = (source: string, name: string): string =>
  stableId(`facility:${lower(source)}:${lower(name)}`);

/** Its hirelings at the size it is bought at. */
function hirelingsAt(f: FacilityData, size: string) {
  const all = f.hirelings ?? [];
  const at =
    all.find((h) => lower(h.space) === size) ??
    all.find((h) => !h.space) ??
    all[0];
  return {
    max: at?.exact ?? at?.max ?? at?.min ?? null,
    open: at?.max == null && at?.min != null,
  };
}

export function facilityToFoundry(
  rec: Entity,
  ctx: FoundryExportContext,
): ExportedDocument {
  const f = rec as unknown as FacilityData;
  const { name, source } = f;
  const id = facilityId(source, name);
  const notes: string[] = [];
  const special = lower(f.facilityType) !== 'basic';
  const kind = special ? 'special' : 'basic';

  const spaces = list(f.space);
  const known = spaces.filter((s) => FACILITY_SIZES.includes(s));
  if (known.length < spaces.length)
    notes.push(
      `space "${spaces.filter((s) => !known.includes(s)).join('", "')}" is no dnd5e size: only its text says it`,
    );
  const size = known[0] ?? FACILITY_SIZES[0];
  const hirelings = hirelingsAt(f, size);
  if (hirelings.open)
    notes.push(
      `hirelings: ${hirelings.max} or more; it has room for ${hirelings.max}`,
    );

  const orders = special ? list(f.orders) : [];
  const order = orders.find((o) => FACILITY_ORDERS.includes(o)) ?? '';
  const activities: Record<string, ActivityData> = {};
  for (const o of orders.filter((x) => x !== order)) {
    const a = utilityActivity(Object.keys(activities).length, {
      ownerId: id,
      activation: { type: 'special', value: null },
    });
    activities[a._id] = { ...a, name: toTitleCase(o) };
    notes.push(
      FACILITY_ORDERS.includes(o)
        ? `order "${o}": a dnd5e facility has one order, so it is a button without a turn count`
        : `order "${o}": dnd5e has no such order, so it is a button without a turn count`,
    );
  }

  const slug = slugify(name);
  const subtype =
    SUBTYPES[kind].find((s) => s.toLowerCase() === slug.replace(/-/g, '')) ??
    '';
  return {
    name,
    data: {
      _id: id,
      name,
      type: 'facility',
      system: {
        description: {
          value: renderEntry(
            [
              ...(f.level ? [`{@i Level ${f.level} Bastion Facility}`] : []),
              ...facilityEntries(f),
            ] as never,
            'foundry',
          ),
          chat: '',
        },
        source: {
          book: ctx.source.abbreviation || ctx.source.json,
          page: f.page != null ? String(f.page) : '',
          custom: '',
          rules: ctx.rules,
          revision: 1,
          license: '',
        },
        type: { value: kind, subtype },
        level: f.level ?? 5,
        size,
        order,
        enlargeable: special && known.length > 1,
        hirelings: { max: hirelings.max || null },
        defenders: { max: null },
        uses: { max: '', spent: 0, recovery: [] },
        activities,
        identifier: slug,
      },
      effects: [],
      flags: { [FLAG_SCOPE]: { source, name, exporter: 'facility@1' } },
    },
    notes,
  };
}
