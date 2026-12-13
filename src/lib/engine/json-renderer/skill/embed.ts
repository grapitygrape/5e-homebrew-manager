// Generated copy, edits will be replaced.
/**
 * src/skill/embed.ts — a skill inside other records' text: its compact
 * view as blocks, and the embed resolver.
 */
import type { Block } from '../core/doc.ts';
import { pageEmbed, type EmbedResolver } from '../core/embed.ts';
import { simpleRecordToBlocks } from '../core/simple-record.ts';
import {
  toSkillView,
  type SkillData,
  type SkillStyle,
  type SkillView,
} from './view.ts';

/** Renderer.skill.getCompactRenderedString: the entries. */
export const skillToBlocks = (view: SkillView): Block[] =>
  simpleRecordToBlocks(view);

export const skillEmbed = (
  skills: Iterable<SkillData>,
  opts: { style: SkillStyle },
): EmbedResolver =>
  pageEmbed(['skill'], skills, (s) => skillToBlocks(toSkillView(s, opts)));
