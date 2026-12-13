// Generated copy, edits will be replaced.
/**
 * src/action/embed.ts — an action inside other records' text (a `statblock`
 * entry): its compact view as blocks, and the embed resolver
 * (`RenderOptions.embed`, or an entry of core's `embedResolvers`).
 * scripts/embed-parity.ts checks the blocks against upstream's compact
 * renderer.
 */
import type { Block } from '../core/doc.ts';
import { pageEmbed, type EmbedResolver } from '../core/embed.ts';
import { toActionDoc } from './doc.ts';
import {
  toActionView,
  type ActionData,
  type ActionStyle,
  type ActionView,
} from './view.ts';

/** Renderer.action's compact view: the text alone; not the page's time
 * line or its notes (optional rule, "See also"). */
export const actionToBlocks = (view: ActionView): Block[] =>
  toActionDoc(view).body;

export const actionEmbed = (
  actions: Iterable<ActionData>,
  opts: { style: ActionStyle },
): EmbedResolver =>
  pageEmbed(['action'], actions, (a) => actionToBlocks(toActionView(a, opts)));
