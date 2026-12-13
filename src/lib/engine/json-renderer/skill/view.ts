// Generated copy, edits will be replaced.
/**
 * src/skill/view.ts — a skill (Athletics, Stealth, …) as display data.
 *
 * Skills have no page: a `{@skill}` link opens a hover (Renderer.skill):
 * the name, its ability in italics ("Ability: Strength"), and the entries,
 * at depth 1. Printed by src/core/simple-record.ts; scripts/skill-parity.ts
 * checks it.
 */
import { attAbvToFull } from '../core/ability.ts';
import { sourceNotes, type FooterProps } from '../core/footer.ts';
import type { SimpleRecordView } from '../core/simple-record.ts';
import type { Entry } from '../core/types.ts';

export type SkillStyle = 'classic' | 'one';
export type SkillView = SimpleRecordView;

export interface SkillData {
  name: string;
  source: string;
  page?: number;
  entries?: Entry[];
  [k: string]: unknown;
}

export function toSkillView(
  ent: SkillData,
  { style }: { style: SkillStyle },
): SkillView {
  return {
    tag: 'skill',
    name: ent.name,
    source: ent.source,
    page: ent.page,
    style,
    // `{entries}` at depth 0: its children sit at depth 1. The ability line
    // (Renderer.skill.getSkillRenderableEntriesMeta) comes first.
    entries: [
      ...(typeof ent.ability === 'string'
        ? [`{@i Ability: ${attAbvToFull(ent.ability)}}`]
        : []),
      ...(ent.entries ?? []),
    ],
    depth: 1,
    sourceNotes: sourceNotes(ent as FooterProps, { tag: 'skill' }),
  };
}
