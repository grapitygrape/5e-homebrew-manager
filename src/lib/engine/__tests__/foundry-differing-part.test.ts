/** engine/foundry/differing-part.ts: the part of a long text that a difference shows. */
import { describe, expect, it } from 'vitest';
import { differingPart } from '../foundry/differing-part.ts';

const START =
  'When you light a candle on your turn, choose a creature you can see within reach.';
const END =
  'It smells of tallow for the next hour, and every bee within a mile of the candle knows about it.';

describe('differingPart', () => {
  it('has the words that differ, a few around them, and says where it was cut', () => {
    const text = (feet: number) =>
      `${START}\nThe creature takes fire damage within ${feet} feet of you, and is sticky.\n${END}`;
    expect(differingPart(text(30), text(60))).toEqual({
      a: '…creature takes fire damage within 30 feet of you, and is…',
      b: '…creature takes fire damage within 60 feet of you, and is…',
    });
  });

  it('shows words added in the middle, or at the end, beside the text without them', () => {
    expect(
      differingPart(`${START} ${END}`, `${START} And hum. ${END}`),
    ).toEqual({
      a: '…you can see within reach. It smells of tallow for…',
      b: '…you can see within reach. And hum. It smells of tallow for…',
    });
    expect(differingPart(START, `${START} And hum.`)).toEqual({
      a: '…you can see within reach.',
      b: '…you can see within reach. And hum.',
    });
  });

  it('has both changes and all between them when there are two', () => {
    const { b } = differingPart(
      `${START} ${END}`,
      `${START.replace('light', 'snuff')} ${END.replace('tallow', 'soot')}`,
    )!;
    expect(b).toContain('snuff');
    expect(b).toContain('soot');
    expect(b.endsWith('…')).toBe(true);
  });

  it('is nothing for a text that is short, or another one altogether', () => {
    expect(differingPart('You drip.', 'You drip wax.')).toBeNull();
    expect(differingPart(START, END)).toBeNull();
    expect(differingPart('', END)).toBeNull();
  });
});
