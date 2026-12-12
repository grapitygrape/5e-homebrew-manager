// Generated copy of 5etools-rebuild src/core/money.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/core/money.ts — prices in upstream's wording (js/parser.js), with the
 * default coins: Parser._moneyToFull ("50,000 gp", a vehicle's cost, an
 * item's travel cost) and Parser._moneyToFullMultiCurrency ("1 GP, 5 SP",
 * an item's value, a vehicle upgrade's cost). Homebrew
 * `currencyConversion` tables aren't read.
 */
import { formatNumber } from './number.ts';

type Obj = Record<string, unknown>;
export type MoneyStyle = 'classic' | 'one';

const COINS = [
  { coin: 'cp', mult: 1 },
  { coin: 'sp', mult: 0.1 },
  { coin: 'gp', mult: 0.01 },
];

/** Parser._moneyToFull: copper pieces `o[prop]` in the largest coin that
 * keeps them whole ("50,000 gp"), else "base value ×N" from `o[propMult]`;
 * "" when neither. */
export function moneyToFull(o: object, prop: string, propMult: string): string {
  const v = (o as Obj)[prop] as number | undefined;
  const mult = (o as Obj)[propMult];
  if (v != null) {
    // Parser.getCurrencyAndMultiplier, default coins.
    const pick = !v
      ? COINS[2]
      : !Number.isInteger(v) && v < COINS[0].mult
        ? COINS[0]
        : ([...COINS].reverse().find((c) => Number.isInteger(v * c.mult)) ??
          COINS[2]);
    return `${formatNumber(v * pick.mult)} ${pick.coin}`;
  }
  if (mult != null) return `base value ×${mult}`;
  return '';
}

/** Parser._moneyToFullMultiCurrency: copper pieces `value` as "1 GP, 5 SP"
 * ("1 gp, 5 sp" classic), else "base value ×N" from `mult`; "" when
 * neither. */
export function moneyToFullMultiCurrency(
  value: number | null | undefined,
  mult: unknown,
  style: MoneyStyle,
): string {
  const coin = (c: string) => (style === 'classic' ? c : c.toUpperCase());
  if (value) {
    // CurrencyUtil.doSimplifyCoins: 10 cp to the sp, 10 sp to the gp.
    let cp = value;
    let sp = 0;
    let gp = 0;
    if (Math.abs(cp) >= 10) {
      sp = cp >= 0 ? Math.floor(cp / 10) : Math.ceil(cp / 10);
      cp %= 10;
    }
    if (Math.abs(sp) >= 10) {
      gp = sp >= 0 ? Math.floor(sp / 10) : Math.ceil(sp / 10);
      sp %= 10;
    }
    return (
      [
        [gp, 'gp'],
        [sp, 'sp'],
        [cp, 'cp'],
      ] as const
    )
      .filter(([n]) => n)
      .map(([n, c]) => `${formatNumber(n)} ${coin(c)}`)
      .join(', ');
  }
  if (value === 0) return `0 ${coin('gp')}`;
  if (mult) return `base value ×${mult}`;
  return '';
}
