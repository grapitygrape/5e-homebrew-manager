/**
 * lib/spell-list.js — dnd5e spell list pages (`spells` journal pages): read
 * one as documents for the list planner, and write what a send decided.
 * A page links spells by uuid (`system.spells`) and keeps the rest as
 * `system.unlinkedSpells` with a name, level, school and source (dnd5e 6.1.2
 * `SpellListJournalPageData`). PURE; the Foundry calls are in ../list-send.js.
 */

/** 5etools school letters → dnd5e school keys. */
const SCHOOLS = { A: 'abj', C: 'con', D: 'div', E: 'enc', V: 'evo', I: 'ill', N: 'nec', T: 'trs' };

/**
 * A page's spells as raw documents for `readTargetDocs`: a linked spell's id
 * is its uuid, an unlinked one's its `_id`, so a plan's removals name either.
 * @param {{ uuid: string, name: string, flags?: object, system?: object }[]} linked index entries or documents
 * @param {{ _id: string, name: string, system?: object, source?: object }[]} unlinked
 * @returns {{ id: string, name: string, type: string, system: any }[]}
 */
export function spellPageRaw(linked, unlinked) {
  return [
    ...linked.map((spell) => ({ ...spell, id: spell.uuid, type: 'spell' })),
    ...unlinked.map((spell) => ({
      id: spell._id,
      name: spell.name,
      type: 'spell',
      system: { level: spell.system?.level, source: spell.source },
    })),
  ];
}

/**
 * A spell the world doesn't have, as an unlinked entry.
 * @param {{ name: string, source: string, level?: number, school?: string }} spell a 5etools spell
 */
export function unlinkedSpell(spell) {
  return {
    name: spell.name,
    system: { level: spell.level ?? 0, school: SCHOOLS[spell.school] ?? '' },
    source: { book: spell.source },
  };
}

/**
 * The page's spells after a send: removals (uuids or unlinked ids) go, and
 * each add is a uuid to link or an unlinked entry.
 * @param {{ spells: Iterable<string>, unlinkedSpells: Array<{ _id?: string, [key: string]: unknown }> }} page
 * @param {string[]} removeIds
 * @param {(string | object)[]} adds
 */
export function applySpellPlan(page, removeIds, adds) {
  const gone = new Set(removeIds);
  const spells = [...page.spells].filter((uuid) => !gone.has(uuid));
  const unlinkedSpells = page.unlinkedSpells.filter((spell) => !gone.has(spell._id));
  for (const add of adds) {
    if (typeof add === 'string') {
      if (!spells.includes(add)) spells.push(add);
    } else {
      unlinkedSpells.push(add);
    }
  }
  return { spells, unlinkedSpells };
}
