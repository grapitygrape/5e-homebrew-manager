/**
 * openModal() wires Modal.svelte's native <dialog>. A fake dialog stands in
 * for the DOM: these tests run in node.
 */
import { describe, it, expect, vi } from 'vitest';
import { openModal, type DialogLike } from '../modal-dialog.ts';

class FakeElement {
  focused = 0;
  isConnected = true;
  focus() {
    this.focused++;
    focus.current = this;
  }
}

/** What the fake document has focused. */
const focus: { current: FakeElement | null } = { current: null };
const active = () => focus.current;

class FakeDialog extends EventTarget implements DialogLike {
  open = false;
  readonly children: FakeElement[] = [];
  /** What showModal() focuses, as a browser focuses the first control. */
  firstControl = new FakeElement();
  showModal() {
    this.open = true;
    focus.current = this.firstControl;
  }
  contains(node: unknown) {
    return (
      node === this.firstControl || this.children.includes(node as FakeElement)
    );
  }
}

/** Fire `type` on the dialog as if it came from `target`. */
function fire(dialog: FakeDialog, type: string, target?: object): Event {
  const e = new Event(type, { cancelable: true });
  if (target) Object.defineProperty(e, 'target', { value: target });
  dialog.dispatchEvent(e);
  return e;
}

function setup() {
  focus.current = null;
  const dialog = new FakeDialog();
  const inside = new FakeElement();
  dialog.children.push(inside);
  const onclose = vi.fn();
  return { dialog, inside, onclose };
}

describe('openModal', () => {
  it('opens the dialog modally', () => {
    const { dialog, onclose } = setup();
    openModal(dialog, onclose, active);
    expect(dialog.open).toBe(true);
    expect(onclose).not.toHaveBeenCalled();
  });

  it('asks the caller to close on Escape and keeps the dialog open', () => {
    const { dialog, onclose } = setup();
    openModal(dialog, onclose, active);
    const e = fire(dialog, 'cancel');
    expect(e.defaultPrevented).toBe(true);
    expect(onclose).toHaveBeenCalledTimes(1);
  });

  it('closes on a click that starts and ends on the backdrop', () => {
    const { dialog, onclose } = setup();
    openModal(dialog, onclose, active);
    fire(dialog, 'pointerdown');
    fire(dialog, 'click');
    expect(onclose).toHaveBeenCalledTimes(1);
  });

  it('stays open for a click inside the frame', () => {
    const { dialog, inside, onclose } = setup();
    openModal(dialog, onclose, active);
    fire(dialog, 'pointerdown', inside);
    fire(dialog, 'click', inside);
    expect(onclose).not.toHaveBeenCalled();
  });

  it('stays open when a selection dragged out of the frame ends on the backdrop', () => {
    const { dialog, inside, onclose } = setup();
    openModal(dialog, onclose, active);
    fire(dialog, 'pointerdown', inside);
    fire(dialog, 'click');
    expect(onclose).not.toHaveBeenCalled();
  });

  it('reports a native close, but not after it has gone', () => {
    const { dialog, onclose } = setup();
    const teardown = openModal(dialog, onclose, active);
    fire(dialog, 'close');
    expect(onclose).toHaveBeenCalledTimes(1);
    teardown();
    fire(dialog, 'close');
    fire(dialog, 'cancel');
    expect(onclose).toHaveBeenCalledTimes(1);
  });

  it('gives focus back to the opener when it goes', () => {
    const { dialog, onclose } = setup();
    const opener = new FakeElement();
    focus.current = opener;
    const teardown = openModal(dialog, onclose, active);
    expect(focus.current).toBe(dialog.firstControl);
    teardown();
    expect(focus.current).toBe(opener);
  });

  it('leaves focus alone when the opener has left the page', () => {
    const { dialog, onclose } = setup();
    const opener = new FakeElement();
    focus.current = opener;
    const teardown = openModal(dialog, onclose, active);
    opener.isConnected = false;
    teardown();
    expect(opener.focused).toBe(0);
  });

  it('lets a field that focused itself while mounting keep focus', () => {
    const { dialog, inside, onclose } = setup();
    focus.current = inside;
    openModal(dialog, onclose, active);
    expect(focus.current).toBe(inside);
  });
});
