/**
 * Every modal is a Modal: a native <dialog> named by its own heading, with
 * no hand-rolled scrim. Rendered server-side, so this checks markup only;
 * modal-dialog.test.ts covers what happens once it's open.
 */
import { describe, it, expect } from 'vitest';
import { render } from 'svelte/server';
import type { Component } from 'svelte';
import ChildCascadeModal from '#lib/components/blocklist/ChildCascadeModal.svelte';
import DuplicatesModal from '#lib/components/replacement/DuplicatesModal.svelte';
import FoundryScanModal from '#lib/components/replacement/FoundryScanModal.svelte';
import PasteDialog from '#lib/components/PasteDialog.svelte';

const noop = () => {};

/** The dialog's accessible name: the text of the element it's labelled by. */
function dialogName(body: string): string {
  const html = body.replace(/<!--[\s\S]*?-->/g, '');
  const id = /<dialog[^>]*aria-labelledby="([^"]+)"/.exec(html)?.[1];
  expect(id, 'no <dialog aria-labelledby> in the markup').toBeTruthy();
  const heading = new RegExp(`<h2[^>]*id="${id}"[^>]*>([^<]*)</h2>`).exec(html);
  expect(heading, `no heading with id ${id}`).toBeTruthy();
  return heading![1];
}

const cases: [string, Component<any>, Record<string, unknown>, string][] = [
  [
    'ChildCascadeModal',
    ChildCascadeModal,
    {
      mode: 'block',
      parentLabel: 'Fighter',
      children: [
        { prop: 'subclass', source: 'PHB', hash: 'h', name: 'Champion' },
      ],
      onchoose: noop,
    },
    'Also block related content?',
  ],
  [
    'DuplicatesModal',
    DuplicatesModal,
    { duplicates: [], onadd: noop, ondismiss: noop, onclose: noop },
    'Duplicates',
  ],
  [
    'FoundryScanModal',
    FoundryScanModal,
    { rules: [], onclose: noop },
    'Scan Foundry',
  ],
  [
    'PasteDialog',
    PasteDialog,
    {
      title: 'Merge in JSON',
      label: 'Reply',
      intro: 'Paste it.',
      action: 'Merge',
      busyAction: 'Merging.',
      onsubmit: async () => {},
      onclose: noop,
    },
    'Merge in JSON',
  ],
];

describe('modals', () => {
  it.each(cases)(
    '%s is a native dialog named by its title',
    (_, C, props, title) => {
      const { body } = render(C, { props });
      expect(dialogName(body)).toBe(title);
      expect(body).not.toMatch(/class="[^"]*\bscrim\b/);
    },
  );
});
