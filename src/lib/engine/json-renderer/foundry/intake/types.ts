// Generated copy, edits will be replaced.
/**
 * src/foundry/intake/types.ts — the shape of a dnd5e reference file
 * (`dnd5e-<version>.ts`, written by scripts/intake-reference.ts).
 *
 * The manager's LLM intake pass builds its prompts and checks its replies
 * from one of these: what dnd5e calls things in the version the export
 * targets. Pure data.
 */

export interface IntakeReference {
  /** dnd5e's version ("6.1.2"). */
  dnd5e: string;
  /** Foundry's major version it was verified on ("14"). */
  foundry: string;
  /** dnd5e's CONFIG keys, by what the prompt calls them. */
  enums: {
    abilities: string[];
    skills: string[];
    activation: string[];
    consumption: string[];
    recovery: string[];
    damage: string[];
    healing: string[];
    conditions: string[];
    /** Those counted in levels (exhaustion). An effect with one as its status
     * gives no level: dnd5e counts them on a condition of its own. */
    leveledConditions: string[];
    statuses: string[];
    consumableTypes: string[];
    /** Kinds of ammunition: a weapon offers only its own. */
    ammoTypes: string[];
    poisonTypes: string[];
    lootTypes: string[];
    featureTypes: string[];
    masteries: string[];
    properties: string[];
    miscEquipment: string[];
    armor: string[];
    weaponTypes: string[];
    toolTypes: string[];
    /** Each tool's own id ("smith", "flute"), as `system.tools` names it. */
    tools: string[];
    movement: string[];
    senses: string[];
    targets: string[];
    areas: string[];
    rangeTypes: string[];
    creatureTypes: string[];
    sizes: string[];
  };
  /** `ActiveEffect5e.SHIM_FIELDS`: an old change key → the one dnd5e reads now. */
  shim: Record<string, string>;
  /**
   * Effect change keys dnd5e reads on actors (and a token's light), current
   * names, generalised: `<abl>` an ability, `<skl>` a skill, `<tool>` a
   * tool, `<move>` a movement type, `<sense>` a sense, `<damage>` a damage
   * type, `<atk>` mwak | rwak | msak | rsak. The ones its own content uses
   * most come first.
   */
  keys: string[];
  /**
   * Change keys an enchantment (an effect of type "enchantment") may use on
   * the item it is put on: the ones dnd5e's own enchantments use most, then
   * others its code reads.
   */
  itemKeys: string[];
  /** dnd5e's own class features with uses, identifier → name, for each set of
   * rules: what another feature's activity can spend ("feat:second-wind"). */
  pools: Record<'2014' | '2024', Record<string, string>>;
  /** Its own classes' scale values, for each set of rules: class identifier →
   * scale identifier → its steps by level ("1:1d6 5:1d8"). A subclass or a feat
   * for one of them rolls `@scale.<class>.<scale>`. */
  scales: Record<'2014' | '2024', Record<string, Record<string, string>>>;
  /** The supplies in dnd5e's own packs, identifier → name, for each set of
   * rules: what an activity can use up ("alchemists-fire"). */
  materials: Record<'2014' | '2024', Record<string, string>>;
  /** Per prompt kind (`spell`, `item`, `feature`, `species`, `creature`):
   * dnd5e documents pruned to what the prompt shows. */
  examples: Record<string, Record<string, unknown>[]>;
}
