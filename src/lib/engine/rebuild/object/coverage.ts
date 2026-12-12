// Generated copy of 5etools-rebuild src/object/coverage.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/object/coverage.ts — every property an object can have, and what we
 * do with it: shown (the ObjectView field that carries it) or hidden (and
 * why).
 *
 * scripts/object-coverage.ts fails when the 5etools-utils schema (site or
 * homebrew) has a property this list doesn't, or the site's data has one
 * that's in neither. Upstream's page (Renderer.object.getRenderedString)
 * shows the name, the size line, the attribute lines, the entries, the
 * action entries and the source.
 */
import type { ObjectView } from './view.ts';

export type PropCoverage = { shown: keyof ObjectView } | { hidden: string };

const FLUFF = "fluff (upstream's Info tab); not built yet";
const FOUNDRY = 'Foundry export data';
const TOKEN =
  'token art (upstream shows it beside the stat block); not built yet, as for creatures';

export const OBJECT_PROPS: Record<string, PropCoverage> = {
  name: { shown: 'name' },
  source: { shown: 'source' },
  page: { shown: 'page' },
  objectType: { shown: 'size' },
  size: { shown: 'size' },
  creatureType: { shown: 'size' },
  ac: { shown: 'attributes' },
  hp: { shown: 'attributes' },
  speed: { shown: 'attributes' },
  str: { shown: 'attributes' },
  dex: { shown: 'attributes' },
  con: { shown: 'attributes' },
  int: { shown: 'attributes' },
  wis: { shown: 'attributes' },
  cha: { shown: 'attributes' },
  senses: { shown: 'attributes' },
  immune: { shown: 'attributes' },
  resist: { shown: 'attributes' },
  vulnerable: { shown: 'attributes' },
  conditionImmune: { shown: 'attributes' },
  entries: { shown: 'entries' },
  actionEntries: { shown: 'actionEntries' },
  reprintedAs: { shown: 'sourceNotes' },
  srd: { shown: 'sourceNotes' },
  srd52: { shown: 'sourceNotes' },
  basicRules: { shown: 'sourceNotes' },
  basicRules2024: { shown: 'sourceNotes' },

  _copy: { hidden: 'applied by the resolver (resolve.ts)' },
  isNpc: { hidden: "a filter on upstream's list; its page doesn't show it" },
  hasToken: { hidden: TOKEN },
  token: { hidden: TOKEN },
  tokenCredit: { hidden: TOKEN },
  tokenCustom: { hidden: TOKEN },
  tokenUrl: { hidden: TOKEN },
  tokenHref: { hidden: TOKEN },
  tokenHref3d: { hidden: TOKEN },
  altArt: { hidden: TOKEN },
  foundryTokenScale: { hidden: FOUNDRY },
  foundryTokenSubjectHref: { hidden: FOUNDRY },
  foundryTokenSubjectScale: { hidden: FOUNDRY },
  foundryImg: { hidden: FOUNDRY },
  foundryAdvice: { hidden: FOUNDRY },
  hasFluff: { hidden: FLUFF },
  hasFluffImages: { hidden: FLUFF },
  fluff: { hidden: FLUFF },
};
