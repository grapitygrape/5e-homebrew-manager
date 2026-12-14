/**
 * engine/export/index.ts — homebrew out of the manager, into other tools.
 *
 * LAYOUT
 *   read/      what an entity does, as format-agnostic data (a spell's range,
 *              area, rolls, saves, conditions…). Shared by every format.
 *   foundry/   the Foundry VTT (dnd5e) writer: documents for the bridge to put
 *              into a world's compendia.
 *
 * A new format is a sibling of foundry/ that maps the same readings to its
 * own shapes; a new type is a reader in read/ plus one writer per format.
 * Nothing here talks to Foundry: the bridge module only writes what an
 * exporter built.
 */
export { readSpell } from './read/spell.ts';
export type { SpellReading } from './read/spell.ts';
export {
  brewRules,
  brewSource,
  defaultPackLabel,
  exportableTypes,
  exportForFoundry,
  FOUNDRY_TYPES,
  writeBatches,
} from './foundry/index.ts';
export { readClass, readSubclass } from './read/class.ts';
export type { ClassReading, SubclassReading } from './read/class.ts';
export { readProficiencies } from './read/proficiency.ts';
export type { ProficiencyReading } from './read/proficiency.ts';
export { compareClasses, compareSpells } from './foundry/compare.ts';
export {
  DND5E_VERSION,
  FOUNDRY_SCHEMA,
  FOUNDRY_SCHEMA_GROUPS,
  foundrySchemaExamples,
  foundrySchemaFor,
  undocumentedFields,
} from './foundry/reference.ts';
export type {
  FoundryField,
  FoundrySchemaGroup,
  FoundrySchemaType,
} from './foundry/reference.ts';
export type { CompareReport } from './foundry/compare.ts';
export type {
  ExportedDocument,
  ExportedPack,
  FoundryExport,
  FoundryExportContext,
  FoundryWorldInfo,
} from './foundry/index.ts';
