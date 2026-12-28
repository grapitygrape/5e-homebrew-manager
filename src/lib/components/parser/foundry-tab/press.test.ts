/**
 * foundry-tab/press.ts, over a stand-in for the page's elements, as these tests
 * have no DOM: the browser's own part is that a button which goes away or turns
 * off loses focus.
 */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { press } from './press.ts';

interface El {
  isConnected: boolean;
  disabled: boolean;
  matches: () => boolean;
  focus: () => void;
}
const page = { body: {}, activeElement: null as unknown };
const el = (): El => {
  const own: El = {
    isConnected: true,
    disabled: false,
    matches: () => own.disabled,
    focus: () => (page.activeElement = own),
  };
  return own;
};
let button: El;
let editor: El;
let outcome: El | null;
let pane: El;
let card: El & { querySelector: () => El | null; closest: () => El };
let isOpen: boolean;
const root = () => (isOpen ? (card as unknown as HTMLElement) : undefined);

beforeEach(() => {
  vi.stubGlobal('document', page);
  [button, editor, outcome] = [el(), el(), el()];
  pane = el();
  isOpen = true;
  card = Object.assign(el(), {
    querySelector: () => outcome,
    closest: () => pane,
  });
  // `el` focuses itself, not the copy.
  card.focus = () => (page.activeElement = card);
  button.focus();
});
afterEach(() => vi.unstubAllGlobals());

/** A press whose button is off until `finish`. */
const long = () => {
  let finish!: () => void;
  const work = new Promise<void>((r) => (finish = r));
  const done = press(root, () => {
    button.disabled = true;
    page.activeElement = page.body;
    return work;
  });
  return { done, finish };
};

it('the card has focus while it works, and what it came to after', async () => {
  const { done, finish } = long();
  await vi.waitFor(() => expect(page.activeElement).toBe(card));
  finish();
  await done;
  expect(page.activeElement).toBe(outcome);
});

it('the card keeps it when there is nothing to show', async () => {
  outcome = null;
  const { done, finish } = long();
  finish();
  await done;
  expect(page.activeElement).toBe(card);
});

it('goes to the pane when the card closed meanwhile, unless something else has it', async () => {
  for (const elsewhere of [false, true]) {
    button = el();
    button.focus();
    const { done, finish } = long();
    await vi.waitFor(() => expect(page.activeElement).toBe(card));
    isOpen = false;
    page.activeElement = elsewhere ? editor : page.body;
    finish();
    await done;
    expect(page.activeElement).toBe(elsewhere ? editor : pane);
    isOpen = true;
  }
});

it('never takes it from something else, there before or gone to since', async () => {
  const { done, finish } = long();
  await vi.waitFor(() => expect(page.activeElement).toBe(card));
  editor.focus();
  finish();
  await done;
  expect(page.activeElement).toBe(editor);
});

it('a button that stays has it until the end', async () => {
  let during: unknown;
  await press(root, async () => {
    await new Promise((r) => setTimeout(r));
    during = page.activeElement;
  });
  expect(during).toBe(button);
  expect(page.activeElement).toBe(outcome);
});
