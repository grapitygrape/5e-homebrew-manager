<!--
  FolderName - Send to Foundry: what the book's folder is called in the
  Compendium sidebar. Shows the name the world has for it, or the one a new
  folder gets there; `name` is sent with the export, which renames the folder.
  Compendia the GM keeps in another folder stay there, so it says that instead.
  Empty with a module older than 1.19.0, which can't say or rename.
-->
<script lang="ts">
  import { BRIDGE_FEATURES, type BridgeClientInfo } from '#lib/engine/foundry/types.ts';
  import { bookFolderIn } from '#lib/foundry-export.ts';
  import TextInput from '#lib/ui/TextInput.svelte';

  interface Props {
    file: string;
    /** The book's title, until the world answers. */
    title: string;
    client: BridgeClientInfo | undefined;
    disabled?: boolean;
    name?: string;
  }

  let { file, title, client, disabled = false, name = $bindable('') }: Props = $props();

  let found = $state<Awaited<ReturnType<typeof bookFolderIn>> | null>(null);

  // Plain values: the client itself is a new object on every status check, and what's typed must stay.
  const id = $derived(client?.clientId ?? '');
  const canName = $derived((client?.features ?? []).includes(BRIDGE_FEATURES.bookFolder));

  $effect(() => {
    found = null;
    name = '';
    if (!id || !canName) return;
    let gone = false;
    bookFolderIn(file, id).then(
      (f) => {
        if (gone) return;
        found = f;
        name = f.stays === undefined ? f.name : '';
      },
      // The send goes on with the title, as without this field.
      () => {},
    );
    return () => {
      gone = true;
    };
  });
</script>

{#if found?.stays !== undefined}
  {found.stays || 'None'}
  <p class="folder-name-note">
    {found.stays
      ? "This book's compendia are in this folder already, and stay there."
      : "This book's compendia aren't in a folder, and stay that way."}
    To move them, make or pick a folder in Foundry's Compendium tab and drag them there.
  </p>
{:else if found}
  <TextInput bind:value={name} aria-label="Compendium folder" {disabled} />
  {#if found.made}
    <p class="folder-name-note">This world already has it. A new name renames it.</p>
  {:else if found.name !== found.title}
    <p class="folder-name-note">This world has another folder called {found.title}, so this one gets its own name.</p>
  {/if}
{:else}
  {title}
  {#if client && !canName}
    <p class="folder-name-note">To change the name, update the module from Settings and reload the world.</p>
  {/if}
{/if}

<style>
  /* ── Folder Name - Note ───────────────────────────────────────────────── */
  .folder-name-note {
    margin: 0;
    margin-block-start: var(--space-1);
    color: var(--text-muted);
    font-size: var(--text-sm);
  }
</style>
