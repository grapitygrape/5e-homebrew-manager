/**
 * engine/foundry/icon-edit.ts — the Foundry icon picker's side of the JSON:
 * which image slots an object has (`foundryImg`, and `img` on each activity
 * already in `foundryActivities`), and the editor change that sets one.
 *
 * The change is a targeted edit of the raw text rather than a re-serialised
 * object, so the user's formatting stays as it is and the pick is one undo
 * step. It never adds activities: Plutonium treats any `foundryActivities`
 * as the whole list and would drop the ones it generates.
 */
import { jsonLanguage } from '@codemirror/lang-json';
import type { SyntaxNode } from '@lezer/common';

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

const children = (node: SyntaxNode, name: string): SyntaxNode[] => {
  const out: SyntaxNode[] = [];
  for (let c = node.firstChild; c; c = c.nextSibling)
    if (c.name === name) out.push(c);
  return out;
};

/** The property's value node, matched by its unquoted name. */
function findValue(
  text: string,
  obj: SyntaxNode,
  key: string,
): SyntaxNode | null {
  for (const prop of children(obj, 'Property')) {
    const name = prop.getChild('PropertyName');
    if (!name || text.slice(name.from, name.to) !== JSON.stringify(key))
      continue;
    return name.nextSibling?.name === ':'
      ? name.nextSibling.nextSibling
      : prop.lastChild;
  }
  return null;
}

const lineIndent = (text: string, pos: number): string => {
  const start = text.lastIndexOf('\n', pos - 1) + 1;
  return /^[ \t]*/.exec(text.slice(start))![0];
};

/** Set `key` on the object node: replace its value, or add it as the last property. */
function setKey(
  text: string,
  obj: SyntaxNode,
  key: string,
  value: string,
): { from: number; to: number; insert: string } {
  const json = JSON.stringify(value);
  const existing = findValue(text, obj, key);
  if (existing) return { from: existing.from, to: existing.to, insert: json };

  const pair = `${JSON.stringify(key)}: ${json}`;
  const props = children(obj, 'Property');
  const last = props.at(-1);
  const oneLine = !text.slice(obj.from, obj.to).includes('\n');
  if (last)
    return oneLine
      ? { from: last.to, to: last.to, insert: `, ${pair}` }
      : {
          from: last.to,
          to: last.to,
          insert: `,\n${lineIndent(text, last.from)}${pair}`,
        };
  const open = obj.from + 1;
  return oneLine
    ? { from: open, to: obj.to - 1, insert: ` ${pair} ` }
    : {
        from: open,
        to: open,
        insert: `\n${lineIndent(text, obj.from)}  ${pair}`,
      };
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
): { from: number; to: number; insert: string } | null {
  const tree = jsonLanguage.parser.parse(text);
  let obj: SyntaxNode | null = tree.resolveInner(objectFrom, 1);
  while (obj && !(obj.name === 'Object' && obj.from === objectFrom))
    obj = obj.parent;
  if (!obj) return null;
  if (target.kind === 'object') return setKey(text, obj, 'foundryImg', path);

  const list = findValue(text, obj, 'foundryActivities');
  if (list?.name !== 'Array') return null;
  // Index by every element, as iconSlots does, so the two agree.
  const items: SyntaxNode[] = [];
  for (let c = list.firstChild; c; c = c.nextSibling)
    if (!['[', ']', ','].includes(c.name)) items.push(c);
  const act = items[target.index];
  return act?.name === 'Object' ? setKey(text, act, 'img', path) : null;
}
