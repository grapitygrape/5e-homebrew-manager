<!--
  Header shared by the two Homebrew Files screens: title on the left, and on
  the right Create new (the Parser with an empty brew) and Add a homebrew
  source file, or Manage files to get back from the add screen, plus Deploy,
  which copies every brew in the working folder to Settings' homebrew deploy
  folders (the per-row Deploy, for all of them at once). Under the title goes
  a description, or the children in its place.
-->
<script lang="ts">
  import type { Snippet } from 'svelte';
  import Button from '#lib/ui/Button.svelte';
  import Link from '#lib/ui/Link.svelte';
  import StatusText from '#lib/ui/StatusText.svelte';
  import ViewHeader from '#lib/ui/ViewHeader.svelte';
  import { deployAllHomebrew } from '#lib/api/index.ts';
  import {
    errorText,
    formatFolderOutcome,
    plural,
    type FolderOutcome,
  } from '#lib/util.ts';

  let {
    title,
    description,
    current,
    canDeploy = true,
    children,
  }: {
    title: string;
    description?: string;
    current: 'add' | 'manage';
    canDeploy?: boolean;
    children?: Snippet;
  } = $props();

  let deploying = $state(false);
  let note = $state<FolderOutcome | null>(null);

  async function deployAll() {
    deploying = true;
    note = null;
    try {
      const { files, copied, errors, warnings } = await deployAllHomebrew();
      note = formatFolderOutcome(
        `Copied ${files} ${plural(files, 'file')} to`,
        copied.length,
        errors,
        'Deploy failed',
        warnings,
      );
    } catch (e) {
      note = { ok: false, text: errorText(e) };
    } finally {
      deploying = false;
    }
  }
</script>

<ViewHeader class="files-header">
  <div class="files-header-text">
    <h1>{title}</h1>
    {#if description}<p>{description}</p>{/if}
    {@render children?.()}
  </div>
  <div class="files-header-actions">
    {#if current === 'add'}
      <!-- Only a way back: on the manage screen it would link to itself. -->
      <Link href="/files" variant="text">Manage files</Link>
    {:else}
      <Link
        href="/parser?new=1"
        title="Open the Homebrew Builder with an empty brew to fill in"
      >
        <i class="fa-sharp-duotone fa-regular fa-file-plus" aria-hidden="true"
        ></i>
        Create a new file
      </Link>
      <Link href="/files/add" variant="primary">
        <i
          class="fa-sharp-duotone fa-regular fa-magnifying-glass"
          aria-hidden="true"
        ></i>
        Add an existing homebrew file
      </Link>
    {/if}
    <Button
      variant="outlined"
      data-action="deploy-all"
      onclick={deployAll}
      disabled={!canDeploy || deploying}
      title={canDeploy
        ? 'Copy every file in your homebrew folder into the configured Foundry and/or Deployed homebrew folders, overwriting'
        : 'Set a Foundry or Deployed homebrew folder in Settings first'}
    >
      {deploying ? 'Deploying…' : 'Deploy'}
    </Button>
  </div>
</ViewHeader>

{#if note}
  <StatusText
    as="div"
    class="files-deploy-note"
    variant={note.ok ? 'ok' : 'error'}>{note.text}</StatusText
  >
{/if}

<style>
  /* ── Files Header ───────────────────────────────────────────────────────── */
  :global(.files-header) {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: var(--space-3);
  }

  .files-header-text {
    min-inline-size: 0;
  }

  .files-header-actions {
    display: flex;
    flex-wrap: wrap;
    justify-content: flex-end;
    gap: var(--hm-space-1-5);
    flex-shrink: 0;
  }

  :global(.files-deploy-note) {
    margin-block: calc(-1 * var(--space-3)) var(--space-3);
    font-size: var(--text-sm);
  }
</style>
