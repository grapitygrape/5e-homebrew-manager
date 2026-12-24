/**
 * engine/foundry/list-send.ts — the manager's side of sending a list to
 * Foundry: how the Send dialog arranges targets, and what it asks before a send.
 * The bridge plans the send itself (foundry-homebrew-bridge/scripts/lib/list-send.js).
 */
import { BRIDGE_FEATURES, type ListSendMode, type ListSendPlan, type ListTarget, type ListTargetKind } from './types.ts';
import { isTextRow, type ListKind, type ShopFile } from '../shop-list.ts';
import { assignRanges, defaultFormula } from '../table-range.ts';

/** The bridge feature that sends each kind of list. */
export const LIST_SEND_FEATURES: Record<ListKind, string | null> = {
  items: BRIDGE_FEATURES.listSend,
  spells: BRIDGE_FEATURES.listSpells,
  creatures: BRIDGE_FEATURES.listCreatures,
  table: BRIDGE_FEATURES.listTables,
};

/**
 * One connection for each world. A world's tab reaches a manager by every
 * address of it that answers, and two GMs may have the world open; any of
 * them would do the same send, so the dialogs offer the world once, through
 * the connection whose bridge does the most.
 */
export function oneClientPerWorld<T extends { origin: string; worldId: string; features?: string[] }>(clients: T[]): T[] {
  const best = new Map<string, T>();
  for (const client of clients) {
    const key = `${client.origin}|${client.worldId}`;
    const had = best.get(key);
    if (!had || (client.features?.length ?? 0) > (had.features?.length ?? 0)) best.set(key, client);
  }
  return [...best.values()];
}

const GROUP_LABELS: Record<ListTargetKind, string> = {
  character: 'Characters',
  npc: 'NPCs',
  merchant: 'Merchants',
  party: 'Parties',
  group: 'Groups',
  encounter: 'Encounters',
  vehicle: 'Vehicles',
  container: 'Containers',
  folder: 'Folders',
  pack: 'Compendiums',
  rolltable: 'Roll tables',
  spellpage: 'Spell lists',
  transform: 'Transforms',
  summon: 'Summons',
};

const KIND_LABELS: Record<ListTargetKind, string> = {
  character: 'Character',
  npc: 'NPC',
  merchant: 'Merchant',
  party: 'Party',
  group: 'Group',
  encounter: 'Encounter',
  vehicle: 'Vehicle',
  container: 'Container',
  folder: 'Folder',
  pack: 'Compendium',
  rolltable: 'Roll table',
  spellpage: 'Spell list',
  transform: 'Transform',
  summon: 'Summon',
};

export const targetKindLabel = (kind: ListTargetKind): string => KIND_LABELS[kind] ?? kind;

export type TargetSort = 'name' | 'kind' | 'folder';

export interface TargetView {
  query: string;
  /** Only targets of this kind; null for every kind. */
  kind: ListTargetKind | null;
  sort: TargetSort;
  desc: boolean;
}

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

/** True for a target that has every word of the search in its name, folder or kind. */
function searchMatcher(query: string): (t: ListTarget) => boolean {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  return (t) => {
    const hay = `${t.name} ${t.folder} ${targetKindLabel(t.kind)}`.toLowerCase();
    return words.every((w) => hay.includes(w));
  };
}

/**
 * The target picker's kind column: every kind in the world, in the bridge's
 * order (sheets first, compendiums last), with how many match the search.
 */
export function targetKinds(
  targets: ListTarget[],
  query: string,
  /** Kinds to list even with none in the world yet, as a new one can be made. */
  also: ListTargetKind[] = [],
): { kind: ListTargetKind; label: string; count: number }[] {
  const matches = searchMatcher(query);
  const counts = new Map<ListTargetKind, number>();
  for (const t of targets) counts.set(t.kind, (counts.get(t.kind) ?? 0) + (matches(t) ? 1 : 0));
  for (const kind of also) if (!counts.has(kind)) counts.set(kind, 0);
  return [...counts].map(([kind, count]) => ({ kind, label: GROUP_LABELS[kind] ?? kind, count }));
}

/**
 * The target picker's rows: one kind (or all), filtered by the search and
 * sorted, names naturally (Shop 9 before Shop 10) and breaking ties.
 */
export function arrangeTargets(targets: ListTarget[], view: TargetView): ListTarget[] {
  const matches = searchMatcher(view.query);
  const keyOf = (t: ListTarget) => (view.sort === 'kind' ? targetKindLabel(t.kind) : view.sort === 'folder' ? t.folder : t.name);
  const dir = view.desc ? -1 : 1;
  return targets
    .filter((t) => (!view.kind || t.kind === view.kind) && matches(t))
    .sort((a, b) => dir * (collator.compare(keyOf(a), keyOf(b)) || collator.compare(a.name, b.name)));
}

/** Uuids of targets the bridge makes on send (bridge lib `parseNewTarget`). */
export const isNewTarget = (uuid: string): boolean => uuid.startsWith('new:');

const NEW_LABELS: Record<string, string> = {
  spellpage: 'New spell list',
  rolltable: 'New roll table',
  'folder:Item': 'New item folder',
  'folder:Actor': 'New actor folder',
  'pack:Item': 'New item compendium',
  'pack:Actor': 'New actor compendium',
  merchant: 'New merchant',
  encounter: 'New encounter',
  transform: 'New transform feature',
  summon: 'New summon feature',
};

/** The new targets a list of each kind can be sent to; a send makes them. */
const CREATABLE: Record<ListKind, string[]> = {
  items: ['merchant', 'folder:Item', 'pack:Item', 'rolltable'],
  spells: ['spellpage', 'folder:Item', 'pack:Item', 'rolltable'],
  creatures: ['encounter', 'transform', 'summon', 'folder:Actor', 'pack:Actor', 'rolltable'],
  table: ['rolltable'],
};

/** The bridge feature that makes each; the rest come with `listCreate`. */
const CREATE_FEATURES: Record<string, string> = {
  // Only a world with a shop module says it makes merchants.
  merchant: BRIDGE_FEATURES.listMerchants,
  encounter: BRIDGE_FEATURES.listActivities,
  transform: BRIDGE_FEATURES.listActivities,
  summon: BRIDGE_FEATURES.listActivities,
};

/** The Foundry document class of a new target that names none. */
const NEW_DOC_TYPES: Record<string, string> = {
  spellpage: 'JournalEntryPage',
  rolltable: 'RollTable',
  merchant: 'Actor',
  encounter: 'Actor',
  transform: 'Activity',
  summon: 'Activity',
};

/**
 * What the picker's New buttons offer for a list of `kind` in a world whose
 * bridge has `features`: each a target with no name yet. `n` keeps the
 * uuids of two made in one sitting apart.
 */
export function creatableTargets(kind: ListKind, features: string[], n = 0): (ListTarget & { label: string })[] {
  if (!features.includes(BRIDGE_FEATURES.listCreate)) return [];
  return CREATABLE[kind]
    .filter((key) => !CREATE_FEATURES[key] || features.includes(CREATE_FEATURES[key]))
    .map((key) => {
      const [targetKind, docType] = key.split(':') as [ListTargetKind, string | undefined];
      return {
        uuid: `new:${key}#${n}`,
        name: '',
        label: NEW_LABELS[key],
        kind: targetKind,
        docType: docType ?? NEW_DOC_TYPES[targetKind],
        folder: '',
        locked: false,
        blocked: false,
      };
    });
}

/** Targets that hold links to creatures or spells, which a send may have to import somewhere first. */
export const importsMissing = (kind: ListTargetKind): 'creatures' | 'spells' | null =>
  kind === 'encounter' || kind === 'transform' || kind === 'summon' ? 'creatures' : kind === 'spellpage' ? 'spells' : null;

/** How many removals a folder or compendium confirm names before "and N more". */
const FIRST_NAMES = 5;

/**
 * What to ask before sending, or null to send straight away. Replace always
 * asks; a folder or compendium can lose many documents, so it gets a count
 * and the first names rather than the whole list.
 */
export function sendConfirm(plan: ListSendPlan, mode: ListSendMode, target: ListTarget): string | null {
  if (mode === 'add' && !plan.remove.length) return null;
  // A roll table is always rebuilt; only results it would lose are worth asking about.
  if (target.kind === 'rolltable' && !plan.remove.length) return null;
  const names = plan.remove.map((r) => r.name);
  // Add missing only removes an activity's filters, which can't sit beside listed creatures.
  if (mode === 'add')
    return `${target.name} will offer only the creatures listed on it, so its filters go: ${names.join(', ')}. Go ahead?`;
  if (!names.length) return `Replace sets quantities and prices on ${target.name} to match the list. Go ahead?`;
  if (target.kind === 'folder' || target.kind === 'pack') {
    const more = names.length > FIRST_NAMES ? ` and ${names.length - FIRST_NAMES} more` : '';
    return `Replace deletes ${names.length} documents from ${target.name}: ${names.slice(0, FIRST_NAMES).join(', ')}${more}. Go ahead?`;
  }
  return `Replace removes these from ${target.name}: ${names.join(', ')}. Go ahead?`;
}

/**
 * An items list with the price the Lists page shows on every item that has
 * no cost of its own, so Foundry charges what the list says: the DM's price
 * list changes the catalog's values, and Foundry's importer doesn't know it.
 * `chargesCp` is each entry's charge in copper, in the list's order.
 */
export function withShownPrices(list: ShopFile, chargesCp: (number | null)[]): ShopFile {
  if (list.kind !== 'items') return list;
  const items = list.items.map((entry, i) => {
    const cp = chargesCp[i];
    if (isTextRow(entry) || entry.page || entry.cost !== undefined || typeof cp !== 'number') return entry;
    return { ...entry, cost: cp / 100 };
  });
  return { ...list, items };
}

/**
 * A table list as the bridge takes it: every row with its range worked out
 * and the formula set, so Foundry's ranges are exactly the editor's.
 */
export function tableForFoundry(list: ShopFile): ShopFile {
  const ranges = assignRanges(list.items.map((e) => ({ weight: e.weight, range: e.range })));
  const formula = typeof list.formula === 'string' && list.formula.trim() ? list.formula.trim() : defaultFormula(ranges);
  return { ...list, formula, items: list.items.map((e, i) => ({ ...e, range: ranges[i] })) };
}
