/**
 * lib/clipboard.ts — copy text, including from a hosted copy served over plain
 * http. Browsers only expose `navigator.clipboard` on https or localhost, so a
 * LAN or Docker host (http://nas:3000) falls back to the older copy command.
 */

/** Copy `text`. Throws with a readable message when the browser refuses. */
export async function copyText(text: string): Promise<void> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return;
    } catch {
      // Denied (no focus, permissions); the fallback may still work.
    }
  }
  if (!copyWithSelection(text))
    throw new Error(
      'The browser blocked copying. Open this site over https or on localhost, or select the text and copy it by hand.',
    );
}

/** The pre-Clipboard-API route: select a hidden textarea and run "copy". */
function copyWithSelection(text: string): boolean {
  if (typeof document === 'undefined') return false;
  const area = document.createElement('textarea');
  area.value = text;
  area.setAttribute('readonly', '');
  // Off-screen but still selectable; display:none can't be selected.
  area.style.position = 'fixed';
  area.style.insetBlockStart = '-1000px';
  area.style.opacity = '0';
  const focused = document.activeElement as HTMLElement | null;
  document.body.append(area);
  area.select();
  let ok = false;
  try {
    ok = document.execCommand('copy');
  } catch {
    ok = false;
  }
  area.remove();
  focused?.focus?.();
  return ok;
}

/** Copy HTML for rich editors with plain text beside it for plain ones.
 * Falls back to the text alone where the browser can't write HTML. */
export async function copyRich(html: string, text: string): Promise<void> {
  if (
    typeof ClipboardItem !== 'undefined' &&
    typeof navigator !== 'undefined' &&
    navigator.clipboard?.write
  ) {
    try {
      await navigator.clipboard.write([
        new ClipboardItem({
          'text/html': new Blob([html], { type: 'text/html' }),
          'text/plain': new Blob([text], { type: 'text/plain' }),
        }),
      ]);
      return;
    } catch {
      // Denied or unsupported; the text alone may still copy.
    }
  }
  await copyText(text);
}
