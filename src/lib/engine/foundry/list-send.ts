/**
 * engine/foundry/list-send.ts — the manager's side of sending a list to
 * Foundry: how the Send dialog groups targets, and what it asks before a send.
 * The bridge plans the send itself (foundry-homebrew-bridge/scripts/lib/list-send.js).
 */
import { BRIDGE_FEATURES, type ListSendMode, type ListSendPlan, type ListTarget, type ListTargetKind } from './types.ts';
import type { ListKind } from '../shop-list.ts';

/** The bridge feature that sends each kind of list; a table can't go yet. */
export const LIST_SEND_FEATURES: Record<ListKind, string | null> = {
  items: BRIDGE_FEATURES.listSend,
  spells: BRIDGE_FEATURES.listSpells,
  creatures: BRIDGE_FEATURES.listCreatures,
  table: null,
};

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
};

/** The picker's groups, in the order the bridge sorted the targets. */
export function groupTargets(targets: ListTarget[]): { label: string; targets: ListTarget[] }[] {
  const groups = new Map<ListTargetKind, ListTarget[]>();
  for (const t of targets) groups.set(t.kind, [...(groups.get(t.kind) ?? []), t]);
  return [...groups].map(([kind, list]) => ({ label: GROUP_LABELS[kind] ?? kind, targets: list }));
}

/** How many removals a folder or compendium confirm names before "and N more". */
const FIRST_NAMES = 5;

/**
 * What to ask before sending, or null to send straight away. Replace always
 * asks; a folder or compendium can lose many documents, so it gets a count
 * and the first names rather than the whole list.
 */
export function sendConfirm(plan: ListSendPlan, mode: ListSendMode, target: ListTarget): string | null {
  if (mode === 'add' && !plan.remove.length) return null;
  const names = plan.remove.map((r) => r.name);
  if (!names.length) return `Replace sets quantities and prices on ${target.name} to match the list. Go ahead?`;
  if (target.kind === 'folder' || target.kind === 'pack') {
    const more = names.length > FIRST_NAMES ? ` and ${names.length - FIRST_NAMES} more` : '';
    return `Replace deletes ${names.length} documents from ${target.name}: ${names.slice(0, FIRST_NAMES).join(', ')}${more}. Go ahead?`;
  }
  return `Replace removes these from ${target.name}: ${names.join(', ')}. Go ahead?`;
}
