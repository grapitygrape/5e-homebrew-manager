<!--
  WhoDoesIt - who answers the requests: the picked agent and its model, with
  Change for another, or that they're answered by hand.
-->
<script lang="ts">
  import AgentPicker from '#lib/components/AgentPicker.svelte';
  import { runtime } from '#lib/state/runtime.svelte.ts';
  import type { SendPage } from '#lib/state/send-page.svelte.ts';
  import Button from '#lib/ui/Button.svelte';

  let { page }: { page: SendPage } = $props();

  let picking = $state(false);
</script>

{#if !runtime.tauri}
  <p class="who-does-it-note">
    In the browser you answer each request by hand. The desktop app does it for
    you.
  </p>
{:else}
  <div class="who-does-it">
    <span class="who-does-it-note">
      {page.pick.agent
        ? `Using ${page.agentLine}`
        : "No AI picked: you'll answer each request by hand"}
    </span>
    <Button
      variant="text"
      size="small"
      aria-expanded={picking}
      onclick={() => (picking = !picking)}
    >
      {picking ? 'Done' : 'Change'}
    </Button>
  </div>
  {#if picking}<AgentPicker pick={page.pick} disabled={page.busy} />{/if}
{/if}

<style>
  /* ── Who Does It - Base ───────────────────────────────────────────────── */
  .who-does-it-note {
    margin-block: var(--space-3) 0;
    color: var(--text-muted);
    font-size: var(--text-sm);
  }

  .who-does-it {
    display: flex;
    align-items: center;
    gap: var(--space-1);
    margin-block: var(--space-3) var(--space-2);

    & .who-does-it-note {
      margin: 0;
    }
  }
</style>
