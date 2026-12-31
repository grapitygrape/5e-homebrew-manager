/**
 * engine/foundry/icon-edit.ts — the Foundry icon picker's side of the JSON:
 * which image slots an object has (`foundryImg`, and `img` on each activity
 * already in `foundryActivities`), and the editor change that sets one.
 *
 * The change is a targeted edit of the raw text (json-edit.ts) rather than a
 * re-serialised object, so the user's formatting stays as it is and the pick is one undo
 * step. It never adds activities: Neptunium treats any `foundryActivities`
 * as the whole list and would drop the ones it generates.
 */
import type { SyntaxNode } from '@lezer/common';
import {
  elements,
  findValue,
  rootOf,
  setKey,
  type TextEdit,
} from './json-edit.ts';

export type IconTarget =
  { kind: 'object' } | { kind: 'activity'; index: number };

export interface IconSlot {
  target: IconTarget;
  label: string;
  value: string;
}

const str = (v: unknown): string => (typeof v === 'string' ? v : '');

/** The object's image first, then one slot per activity it already has. */
export function iconSlots(entity: Record<string, unknown>): IconSlot[] {
  const slots: IconSlot[] = [
    {
      target: { kind: 'object' },
      label: 'Image',
      value: str(entity.foundryImg),
    },
  ];
  const acts = entity.foundryActivities;
  if (Array.isArray(acts))
    acts.forEach((a: Record<string, unknown> | null, index) => {
      const label = str(a?.name) || str(a?.type) || `Activity ${index + 1}`;
      slots.push({
        target: { kind: 'activity', index },
        label,
        value: str(a?.img),
      });
    });
  return slots;
}

/**
 * The editor change that sets one image slot on the object whose `{` is at
 * `objectFrom`. Null when there's no object there or no such activity.
 */
export function iconChange(
  text: string,
  objectFrom: number,
  target: IconTarget,
  path: string,
): TextEdit | null {
  let obj: SyntaxNode | null = rootOf(text).resolveInner(objectFrom, 1);
  while (obj && !(obj.name === 'Object' && obj.from === objectFrom))
    obj = obj.parent;
  if (!obj) return null;
  if (target.kind === 'object') return setKey(text, obj, 'foundryImg', path);

  const list = findValue(text, obj, 'foundryActivities');
  if (list?.name !== 'Array') return null;
  // Index by every element, as iconSlots does, so the two agree.
  const act = elements(list)[target.index];
  return act?.name === 'Object' ? setKey(text, act, 'img', path) : null;
}
