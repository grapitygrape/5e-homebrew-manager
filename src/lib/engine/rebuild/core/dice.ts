// Generated copy of 5etools-rebuild src/core/dice.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/core/dice.ts — rolling a plain dice expression ("2d10", "1d4+2",
 * "3"), for outputs that show a sample roll (a race's height and weight).
 * Upstream rolls through its full dice parser (Renderer.dice.pRoll2); the
 * data these serve only uses sums of dice and numbers.
 */

/** The total of `expr`: terms "NdM" or numbers joined by + or −; null
 * when it isn't one. `random` returns [0, 1), as Math.random. */
export function rollDice(
  expr: string,
  random: () => number = Math.random,
): number | null {
  const terms = expr
    .replace(/\s+/g, '')
    .replace(/−/g, '-')
    .match(/[+-]?[^+-]+/g);
  if (!terms) return null;
  let total = 0;
  for (const term of terms) {
    const sign = term.startsWith('-') ? -1 : 1;
    const body = term.replace(/^[+-]/, '');
    const dice = /^(\d*)d(\d+)$/i.exec(body);
    if (dice) {
      const [count, faces] = [Number(dice[1] || 1), Number(dice[2])];
      for (let i = 0; i < count; i++)
        total += sign * (1 + Math.floor(random() * faces));
    } else if (/^\d+(\.\d+)?$/.test(body)) total += sign * Number(body);
    else return null;
  }
  return total;
}
