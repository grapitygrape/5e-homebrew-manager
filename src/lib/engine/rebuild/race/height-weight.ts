// Generated copy of 5etools-rebuild src/race/height-weight.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/race/height-weight.ts — a race's Random Height and Weight table, and
 * rolling on it (js/render.js Renderer.race.getHeightAndWeightEntries,
 * getRenderedHeight, getRenderedWeight, bindListenersHeightAndWeight).
 */
import { rollDice } from '../core/dice.ts';
import type { Entry } from '../core/types.ts';

/** A race's `heightAndWeight`. */
export interface HeightWeight {
  baseHeight: number;
  heightMod: string;
  baseWeight: number;
  /** A number or dice; absent means 1. */
  weightMod?: string;
}

/** Renderer.race.getRenderedHeight: 56 → `4'8"`, 72 → `6'`. */
export function heightText(inches: number): string {
  const feet = Number(Math.floor(inches / 12).toFixed(3));
  const rest = Number((inches % 12).toFixed(3));
  return `${feet ? `${feet}'` : ''}${rest ? `${rest}"` : ''}`;
}

/** Renderer.race.getRenderedWeight: "113 lb.". */
export const weightText = (pounds: number) =>
  `${Number(pounds.toFixed(3))} lb.`;

/** The paragraph and table, static (as upstream's hovers print them; its
 * page adds a Roll button, which our HTML adds too). */
export function heightWeightEntries(hw: HeightWeight): Entry[] {
  return [
    "You may roll for your character's height and weight on the Random Height and Weight table. The roll in the Height Modifier column adds a number (in inches) to the character's base height. To get a weight, multiply the number you rolled for height by the roll in the Weight Modifier column and add the result (in pounds) to the base weight.",
    {
      type: 'table',
      caption: 'Random Height and Weight',
      colLabels: [
        'Base Height',
        'Base Weight',
        'Height Modifier',
        'Weight Modifier',
      ],
      colStyles: [
        'col-2-3 text-center',
        'col-2-3 text-center',
        'col-2-3 text-center',
        'col-2 text-center',
      ],
      rows: [
        [
          heightText(hw.baseHeight),
          `${hw.baseWeight} lb.`,
          `+${hw.heightMod}`,
          `× ${hw.weightMod || '1'} lb.`,
        ],
      ],
    } as Entry,
  ];
}

/** One roll on the table, as the page's Roll button makes it: height is
 * the base plus the height roll; weight is the base plus the height roll
 * times the weight roll. Null when a modifier isn't dice we can read.
 * `random` returns [0, 1), as Math.random. */
export function rollHeightWeight(
  hw: HeightWeight,
  random: () => number = Math.random,
): { height: string; weight: string } | null {
  const h = rollDice(hw.heightMod, random);
  const w = rollDice(hw.weightMod || '1', random);
  if (h == null || w == null) return null;
  return {
    height: heightText(hw.baseHeight + h),
    weight: weightText(hw.baseWeight + w * h),
  };
}
