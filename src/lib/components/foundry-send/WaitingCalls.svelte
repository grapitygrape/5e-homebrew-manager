<!--
  WaitingCalls - the requests to answer by hand, with what the last copy did.
-->
<script lang="ts">
  import WaitingCall from '#lib/components/intake/WaitingCall.svelte';
  import type { IntakeCallMeta } from '#lib/engine/intake/index.ts';
  import type { SendPage } from '#lib/state/send-page.svelte.ts';

  let {
    page,
    calls,
    disabled = false,
    onsave,
  }: {
    page: SendPage;
    calls: IntakeCallMeta[];
    /** No answer can be taken now, though the page isn't busy. */
    disabled?: boolean;
    onsave: (call: string, reply: string) => void;
  } = $props();
</script>

{#if page.note}<p class="waiting-calls-note" role="status">{page.note}</p>{/if}
<div class="waiting-calls">
  {#each calls as call (call.id)}
    <WaitingCall
      {call}
      noun="entry"
      nouns="entries"
      error={page.pasteError[call.id]}
      disabled={disabled || page.busy}
      oncopy={() => page.copyPrompt(call.id)}
      onsend={(provider) => page.sendPrompt(call.id, provider)}
      onsave={(reply) => onsave(call.id, reply)}
    />
  {/each}
</div>

<style>
  /* ── Waiting Calls - List ─────────────────────────────────────────────── */
  .waiting-calls-note {
    margin-block: var(--space-3) 0;
    color: var(--text-muted);
    font-size: var(--text-sm);
  }

  .waiting-calls {
    display: grid;
    gap: var(--space-2);
  }
</style>
