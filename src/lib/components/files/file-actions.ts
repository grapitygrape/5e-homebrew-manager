/**
 * components/files/file-actions.ts - the ⋮ menu for one homebrew file, the
 * same on its Files row and in the Builder. FilesPage runs the actions and
 * keeps their results for the row; the Builder shows them its own way
 * (`validate`, `onnote`).
 */
import { goto } from '$app/navigation';
import type { FilesPage } from '#lib/state/files-page.svelte.ts';
import { foundryEnabled } from '#lib/state/foundry-enabled.svelte.ts';
import type { MenuItem } from '#lib/ui/Menu.svelte';
import type { FolderOutcome } from '#lib/util.ts';

export interface FileActionOptions {
  /** The file isn't valid JSON, so only opening and removing it work. */
  invalid: boolean;
  /** Offer Export to Foundry and Prepare for Foundry. */
  offerUnreleased: boolean;
  /** Open it in the Builder; left out where it's already open. */
  open?: () => void;
  /** Left out when there's nowhere to deploy to. */
  deploy?: { busy: boolean; title: string; run: () => void };
  remove: () => void;
  /** Scan and lint do this instead: the Builder's Validate tab shows both. */
  validate?: () => void;
  /** Told how Copy fixes went, and why a Foundry check failed. */
  onnote?: (note: FolderOutcome) => void;
  /** The editor holds changes the file on disk doesn't. The actions that use
   * the disk copy wait for a save; Deploy saves first, `validate` reads the
   * editor. */
  unsaved?: boolean;
}

export function fileActions(
  page: FilesPage,
  file: string,
  {
    invalid,
    offerUnreleased,
    open,
    deploy,
    remove,
    validate,
    onnote,
    unsaved = false,
  }: FileActionOptions,
): MenuItem[] {
  const cannotRead = invalid || unsaved;
  // While an action runs, its item says so and waits.
  const busy = (set: { has(file: string): boolean }) => set.has(file);
  const items: MenuItem[] = [
    ...(open
      ? [
          {
            label: 'Open in Parser',
            action: 'open-parser',
            icon: 'fa-brackets-curly',
            onselect: open,
          },
        ]
      : []),
    {
      label: busy(page.scanning) ? 'Scanning…' : 'Scan for errors',
      action: 'scan',
      icon: 'fa-magnifying-glass',
      disabled: !validate && (cannotRead || busy(page.scanning)),
      onselect: validate ?? (() => page.scan(file)),
    },
    {
      label: busy(page.linting) ? 'Linting…' : 'Submission lint',
      action: 'lint',
      icon: 'fa-list-check',
      title:
        "Run the homebrew repo's contribution checks (_meta, timestamps, file name, sources, edition, dependencies) and list this file's collisions",
      disabled: !validate && (cannotRead || busy(page.linting)),
      onselect: validate ?? (() => page.lint(file)),
    },
    {
      label: busy(page.prompting) ? 'Copying…' : 'Copy fixes',
      action: 'copy-fixes',
      icon: 'fa-clipboard',
      title:
        "Scan and lint this file, then copy a prompt listing every problem, the entities' JSON and the guides to follow, for a model to fix",
      disabled: cannotRead || busy(page.prompting),
      onselect: async () => {
        await page.copyPrompt(file);
        onnote?.(page.promptNote[file]);
      },
    },
    ...(foundryEnabled.on
      ? [
          {
            label: busy(page.checking) ? 'Checking…' : 'Check Foundry',
            action: 'check-foundry',
            icon: 'fa-dice-d20',
            title: page.bridge.connected
              ? 'Look for this file’s items, spells and features in the connected world'
              : 'Needs a Foundry world connected via the Homebrew Manager Bridge module',
            disabled:
              cannotRead || !page.bridge.connected || busy(page.checking),
            onselect: async () => {
              await page.checkFoundry(file);
              const text = page.checkErrors[file];
              if (text) onnote?.({ ok: false, text });
            },
          },
        ]
      : []),
    ...(foundryEnabled.on && offerUnreleased
      ? [
          {
            label: 'Export to Foundry',
            action: 'export-foundry',
            icon: 'fa-file-export',
            title: page.bridge.connected
              ? 'Build Foundry documents from this file and write them into compendia in the connected world'
              : 'Needs a Foundry world connected via the Homebrew Manager Bridge module',
            disabled: cannotRead || !page.bridge.connected,
            onselect: () => page.exportToFoundry(file),
          },
          {
            label: 'Prepare for Foundry',
            action: 'prepare-foundry',
            icon: 'fa-wand-magic-sparkles',
            title:
              'Have Claude fill in the actions, saves and uses the Foundry export misses, and review what it proposes. Needs no world.',
            disabled: cannotRead,
            onselect: () =>
              goto(`/files/foundry-prep?file=${encodeURIComponent(file)}`),
          },
        ]
      : []),
    ...(deploy
      ? [
          {
            label: deploy.busy ? 'Deploying…' : 'Deploy',
            action: 'deploy',
            icon: 'fa-rocket-launch',
            title: deploy.title,
            disabled: invalid || deploy.busy,
            divider: true,
            onselect: deploy.run,
          },
        ]
      : []),
    {
      label: busy(page.removing) ? 'Removing…' : 'Remove',
      action: 'remove',
      icon: 'fa-trash-can',
      title:
        'Move this file into unused/ in the homebrew + Deployed homebrew folders and drop it from index.json',
      disabled: unsaved || busy(page.removing),
      danger: true,
      divider: true,
      onselect: remove,
    },
  ];
  if (!unsaved) return items;
  const usesEditor = validate ? ['scan', 'lint', 'deploy'] : ['deploy'];
  return items.map((item) =>
    usesEditor.includes(item.action ?? '')
      ? item
      : { ...item, title: 'Save or discard your changes first' },
  );
}
