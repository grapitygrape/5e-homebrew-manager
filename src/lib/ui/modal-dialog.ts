/**
 * lib/ui/modal-dialog.ts - what Modal.svelte does to its native <dialog>:
 * open it modally, report Escape and backdrop clicks to the caller, and give
 * focus back to whatever had it when the modal goes away.
 *
 * Kept out of the component so the behaviour can be tested without a DOM.
 * The caller owns whether the modal is open: Escape and the backdrop only
 * ask it to close, and it closes by unmounting the component.
 */

/** The parts of HTMLDialogElement this needs. */
export interface DialogLike extends EventTarget {
  readonly open: boolean;
  showModal(): void;
  contains(node: unknown): boolean;
}

interface Focusable {
  focus(): void;
  readonly isConnected?: boolean;
}

/** The focused element, in a browser; null anywhere else. */
function focusedElement(): Focusable | null {
  if (typeof document === 'undefined') return null;
  return document.activeElement as Focusable | null;
}

/**
 * Show `dialog` as a modal and wire it to `onclose`. Returns the teardown,
 * which the component runs as it unmounts.
 */
export function openModal(
  dialog: DialogLike,
  onclose: () => void,
  active: () => Focusable | null = focusedElement,
): () => void {
  const opener = active();
  if (!dialog.open) dialog.showModal();
  // showModal() moves focus to the first control. Something inside that took
  // focus as it mounted (an autofocus field) keeps it.
  if (opener && opener !== active() && dialog.contains(opener)) opener.focus();

  let gone = false;
  const close = () => {
    if (!gone) onclose();
  };

  // Escape. The dialog would close itself; the caller decides instead.
  const onCancel = (e: Event) => {
    e.preventDefault();
    close();
  };
  // A browser lets a second, unrequested Escape close the dialog anyway.
  const onClose = () => close();

  // Clicks on the backdrop land on the dialog itself, since its frame fills
  // it. Both ends must be there: a text selection dragged out of the frame
  // ends with a click on the dialog too, and that must not close it.
  let downOnBackdrop = false;
  const onPointerDown = (e: Event) => {
    downOnBackdrop = e.target === dialog;
  };
  const onClick = (e: Event) => {
    if (downOnBackdrop && e.target === dialog) close();
    downOnBackdrop = false;
  };

  dialog.addEventListener('cancel', onCancel);
  dialog.addEventListener('close', onClose);
  dialog.addEventListener('pointerdown', onPointerDown);
  dialog.addEventListener('click', onClick);

  return () => {
    gone = true;
    dialog.removeEventListener('cancel', onCancel);
    dialog.removeEventListener('close', onClose);
    dialog.removeEventListener('pointerdown', onPointerDown);
    dialog.removeEventListener('click', onClick);
    // Removing an open dialog doesn't hand focus back the way close() does.
    if (opener && !dialog.contains(opener) && opener.isConnected !== false)
      opener.focus();
  };
}
