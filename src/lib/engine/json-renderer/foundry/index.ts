// Generated copy, edits will be replaced.
/**
 * src/foundry/index.ts — homebrew as Foundry VTT (dnd5e) documents, one more
 * output beside HTML, Markdown and Discord (decision 36).
 *
 * LAYOUT
 *   read/      what a record does, as format-agnostic data (a spell's range,
 *              area, rolls, saves, conditions…).
 *   dnd5e/     the dnd5e writer: documents for the manager's bridge to put
 *              into a world's compendia, and the schema reference.
 *
 * Nothing here talks to Foundry: the manager's bridge writes what this
 * builds. `npm run foundry:refs` reads the compendia it is measured against.
 */
export { readItem } from './read/item.ts';
export type { ItemReading } from './read/item.ts';
export { showTables } from './read/shown-tables.ts';
export { readSpell } from './read/spell.ts';
export type { SpellReading } from './read/spell.ts';
export {
  brewRules,
  brewSource,
  defaultPackLabel,
  exportableTypes,
  exportForFoundry,
  FOUNDRY_TYPES,
  GAP_KINDS,
  IMPORT_FOLDER,
  MODEL_GAP_KINDS,
  picturesOf,
  usePictures,
  writeBatches,
} from './dnd5e/index.ts';
export { plainTables } from './dnd5e/table.ts';
export {
  featuresNotInFile,
  isOfficialEntry,
  officialFeaturesFrom,
} from './dnd5e/official-features.ts';
export { readClass, readSubclass } from './read/class.ts';
export type { ClassReading, SubclassReading } from './read/class.ts';
export {
  readVehicle,
  vehicleAsCreature,
  vehicleParts,
} from './read/vehicle.ts';
export type { VehiclePart, VehicleReading } from './read/vehicle.ts';
export { objectParts, readObject } from './read/object.ts';
export type { ObjectPart, ObjectReading } from './read/object.ts';
export { readProficiencies } from './read/proficiency.ts';
export type { ProficiencyReading } from './read/proficiency.ts';
export {
  compareBackgrounds,
  compareClasses,
  compareCreatures,
  compareFeats,
  compareItems,
  compareRaces,
  compareSpells,
  compareTables,
  compareJournalPages,
} from './dnd5e/compare.ts';
export {
  DND5E_VERSION,
  FOUNDRY_SCHEMA,
  FOUNDRY_SCHEMA_GROUPS,
  foundrySchemaExamples,
  foundrySchemaFor,
  undocumentedFields,
} from './dnd5e/reference.ts';
export type {
  FoundryField,
  FoundrySchemaGroup,
  FoundrySchemaType,
} from './dnd5e/reference.ts';
export type { CompareReport } from './dnd5e/compare.ts';
export type {
  ExportedDocument,
  ExportedPack,
  ExportGap,
  ExportOptions,
  FoundryExport,
  FoundryExportContext,
  FoundryWorldInfo,
  GapKind,
  RecordKey,
} from './dnd5e/index.ts';
