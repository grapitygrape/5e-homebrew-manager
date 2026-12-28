/**
 * foundry-tab/press.ts: where the keyboard goes when a Foundry card's button is
 * pressed. That button often goes away, or turns off while it works, and focus
 * would fall to the page. So the card has it meanwhile, then what the press
 * came to. Focus on anything else is left there: they moved on.
 */
import { tick } from 'svelte';

/** Elements that show what a press came to carry this, with `tabindex="-1"`. */
export const OUTCOME = '[data-outcome]';

/** Do what was pressed in the card `root` finds, then focus the first `focus` in it, or the card. */
export async function press(
  root: () => HTMLElement | undefined,
  fn: () => unknown,
  focus = OUTCOME,
): Promise<void> {
  const button = document.activeElement;
  /** Focus is nowhere, or still on what was pressed. */
  const isFree = () => {
    const now = document.activeElement;
    return !now || now === document.body || now === button;
  };
  const isUsable = () => !!button?.isConnected && !button.matches(':disabled');
  const doing = fn();
  await tick();
  const holds = isFree() && !isUsable();
  if (holds) root()?.focus();
  await doing;
  await tick();
  const card = root();
  if (!card || !(isFree() || (holds && document.activeElement === card)))
    return;
  (card.querySelector<HTMLElement>(focus) ?? card).focus();
}
