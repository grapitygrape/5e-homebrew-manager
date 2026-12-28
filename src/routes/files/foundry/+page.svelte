<!--
  Send to Foundry - one homebrew file (?file=) into a Foundry world, from the
  file's menu. Three steps: Translate (the picked agent turns each entry into a
  Foundry document and a second read checks it against the text), Look over
  (only what needs the creator, each decision saved at once) and Send.
  Laid out like Setup: the step list, then one card with its buttons at the top.
  Logic: lib/state/send-page.svelte.ts.
-->
<script lang="ts">
  import { onMount } from 'svelte';
  import { page as route } from '$app/state';
  import EmptyState from '#lib/ui/EmptyState.svelte';
  import Link from '#lib/ui/Link.svelte';
  import Panel from '#lib/ui/Panel.svelte';
  import Steps from '#lib/ui/Steps.svelte';
  import View from '#lib/ui/View.svelte';
  import ViewHeader from '#lib/ui/ViewHeader.svelte';
  import TranslateStep from '#lib/components/foundry-send/TranslateStep.svelte';
  import LookOverStep from '#lib/components/foundry-send/LookOverStep.svelte';
  import SendStep from '#lib/components/foundry-send/SendStep.svelte';
  import { INTAKE_CHANGED } from '#lib/intake-agent.ts';
  import { SEND_STEPS, sendPageFor } from '#lib/state/send-page.svelte.ts';
  import { unreleased } from '#lib/state/unreleased.svelte.ts';

  const file = route.url.searchParams.get('file') ?? '';
  const page = sendPageFor(file);

  onMount(() => {
    if (file) void page.open();
    // A coding agent ran a step on this file (lib/intake-agent.ts): read it again.
    const changed = (e: Event) => {
      if ((e as CustomEvent<{ file: string }>).detail?.file === file) void page.refresh();
    };
    window.addEventListener(INTAKE_CHANGED, changed);
    return () => window.removeEventListener(INTAKE_CHANGED, changed);
  });
</script>

<svelte:head><title>Send to Foundry</title></svelte:head>

<View width="narrow" class="send-page">
  <ViewHeader>
    <h1>Send to Foundry</h1>
    <p>
      {page.title || file}
      {#if page.entries && unreleased.shows('build')}
        <Link size="small" variant="text" data-action="open-in-build" href="/build?file={encodeURIComponent(file)}"
          >Change the file in Build New Source</Link
        >
      {/if}
    </p>
  </ViewHeader>

  {#if !file}
    <EmptyState>Open this from a homebrew file's menu.</EmptyState>
  {:else if page.loadError}
    <EmptyState variant="error">Couldn't read {file}: {page.loadError}</EmptyState>
  {:else if !page.entries}
    <EmptyState>Reading the file…</EmptyState>
  {:else if !page.rows.length}
    <EmptyState>Nothing in this file goes to Foundry yet.</EmptyState>
  {:else}
    <Steps
      steps={SEND_STEPS}
      current={page.step}
      canGoTo={(i) => i !== page.step && (i === 0 || page.canGoOn)}
      onselect={(i) => (page.step = i)}
    />
    <Panel class="send-page-card">
      {#if page.step === 0}
        <TranslateStep {page} />
      {:else if page.step === 1}
        <LookOverStep {page} />
      {:else}
        <SendStep {page} />
      {/if}
    </Panel>
  {/if}
</View>

<style>
  :global(.send-page) {
    --steps-space-after: var(--space-4);
  }
</style>
