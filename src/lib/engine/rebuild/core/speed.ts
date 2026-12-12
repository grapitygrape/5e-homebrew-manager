// Generated copy of 5etools-rebuild src/core/speed.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/core/speed.ts — speeds in upstream's wording (js/parser.js
 * Parser.getSpeedString), for creatures, races and vehicles.
 */
import { toTitleCase } from './case.ts';
import { joinConjunct } from './join.ts';

type Obj = Record<string, unknown>;

const SPEED_MODES = ['walk', 'burrow', 'climb', 'fly', 'swim'];

/** Parser.getSpeedString: "30 ft., Fly 60 ft. (hover)"; with `isLongForm`
 * (races), "30 feet, Climb equal to your walking speed"; with
 * `isSkipZeroWalk` (vehicles), no "0 ft." walk. */
export function speedText(
  mon: object,
  style: 'classic' | 'one',
  {
    isLongForm = false,
    isSkipZeroWalk = false,
  }: { isLongForm?: boolean; isSkipZeroWalk?: boolean } = {},
): string {
  const speed = (mon as Obj).speed as Obj | number | string | undefined;
  const ft = isLongForm ? 'feet' : 'ft.';
  if (speed == null) return '—';
  if (typeof speed !== 'object')
    return `${speed}${speed === 'Varies' ? '' : ` ${ft} `}`;
  const name = (mode: string) =>
    mode === 'walk' ? '' : `${style === 'classic' ? mode : toTitleCase(mode)} `;
  const one = (mode: string, v: unknown) => {
    const val =
      v === true && mode !== 'walk'
        ? 'equal to your walking speed'
        : v === true
          ? 0
          : ((v as Obj).number ?? v);
    const unit = v === true ? '' : ` ${ft}`;
    const cond = (v as Obj)?.condition ? ` ${(v as Obj).condition}` : '';
    return `${name(mode)}${val}${unit}${cond}`;
  };
  const hidden = (speed.hidden as string[] | undefined) ?? [];
  const alternate = speed.alternate as Record<string, unknown[]> | undefined;
  const stack: string[] = [];
  for (const mode of SPEED_MODES) {
    if (hidden.includes(mode)) continue;
    if (speed[mode] || (!isSkipZeroWalk && mode === 'walk'))
      stack.push(one(mode, speed[mode] || 0));
    for (const alt of alternate?.[mode] ?? []) stack.push(one(mode, alt));
  }
  let joiner = ', ';
  const choose = speed.choose as
    { from: string[]; amount: number; note?: string } | undefined;
  if (choose && !hidden.includes('choose')) {
    joiner = '; ';
    stack.push(
      `${joinConjunct(
        [...choose.from].sort().map((m) => name(m)),
        ', ',
        ' or ',
      )} ${choose.amount} ${ft}${choose.note ? ` ${choose.note}` : ''}`,
    );
  }
  return stack.join(joiner) + (speed.note ? ` ${speed.note}` : '');
}
