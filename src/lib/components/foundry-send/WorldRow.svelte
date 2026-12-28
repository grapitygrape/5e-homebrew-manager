<!--
  WorldRow - which open world Send to Foundry is about, the same on every step.
  With several open nothing is picked for you, so a book can't land in the wrong
  one. While it's on screen, the page reads what the chosen world has.
-->
<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import { getSettings } from '#lib/api/index.ts';
  import type { FoundryInstall } from '#lib/data/config.ts';
  import { worldLabel } from '#lib/engine/foundry/world-label.ts';
  import { foundry } from '#lib/state/foundry.svelte.ts';
  import type { SendPage } from '#lib/state/send-page.svelte.ts';
  import SelectInput from '#lib/ui/SelectInput.svelte';
  import StatusText from '#lib/ui/StatusText.svelte';

  let {
    page,
    disabled = false,
    off = 'Send stays',
    installs = $bindable([]),
  }: {
    page: SendPage;
    disabled?: boolean;
    /** What can't be done while the chosen world is closed. */
    off?: string;
    /** The Foundry installs in Settings, whose addresses make the names clearer. */
    installs?: FoundryInstall[];
  } = $props();

  const clients = $derived(foundry.status.clients);
  const world = $derived(page.world.world(clients));
  const gone = $derived(page.world.gone(clients));
  // The bridge is polled, and each poll makes new objects: only another connection is news.
  const connection = $derived(world?.clientId);

  onMount(() => {
    getSettings().then(
      (s) => (installs = s.app.foundryInstalls ?? []),
      () => {},
    );
  });

  $effect(() => {
    void connection;
    untrack(() => void page.checkWorld(world));
  });
</script>

{#if world && clients.length === 1}
  {worldLabel(world, installs)}
{:else if clients.length}
  <SelectInput
    bind:value={() => world?.clientId ?? '', (id) => page.world.choose(clients.find((c) => c.clientId === id))}
    aria-label="World"
    data-action="choose-world"
    {disabled}
  >
    <option value="">Choose a world</option>
    {#each clients as c (c.clientId)}<option value={c.clientId}>{worldLabel(c, installs)}</option>{/each}
  </SelectInput>
{:else if !gone}
  <span
    ><StatusText variant="warning">No world is open.</StatusText> Open yours in Foundry with the Homebrew Manager module on,
    and it shows up here.</span
  >
{/if}
{#if gone}
  <StatusText as="p" variant="warning"
    >{worldLabel(gone, installs)} isn't open now. {off} off until it's back{clients.length
      ? ' or you choose another'
      : ''}.</StatusText
  >
{/if}
