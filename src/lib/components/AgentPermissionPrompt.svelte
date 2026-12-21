<!--
  AgentPermissionPrompt - an agent asks to do something (read a file, fetch a
  page) while it answers a prompt the creator is watching. Shows what it
  wants and the options it offers; the agent waits for the pick. Closing the
  prompt refuses. Drawn once, by the root layout, over whatever is open.
-->
<script lang="ts">
  import { agentPermissions } from '#lib/state/agent-permissions.svelte.ts';
  import Button from '#lib/ui/Button.svelte';
  import Modal from '#lib/ui/Modal.svelte';
  import StatusText from '#lib/ui/StatusText.svelte';

  const req = $derived(agentPermissions.current);
  const more = $derived(agentPermissions.waiting.length - 1);

  // ACP's tool kinds, as a person would say them.
  const KINDS: Record<string, string> = {
    read: 'Read a file',
    edit: 'Change a file',
    delete: 'Delete a file',
    move: 'Move a file',
    search: 'Search',
    execute: 'Run a command',
    fetch: 'Fetch from the web',
    think: 'Think',
  };
</script>

{#if req}
  <Modal
    title="{req.agent || 'Your agent'} asks permission"
    size="small"
    onclose={() => agentPermissions.answer(req.id, null)}
  >
    <div class="permission-body">
      {#if req.kind && KINDS[req.kind]}<p class="permission-kind">
          {KINDS[req.kind]}
        </p>{/if}
      <p class="permission-title">{req.title}</p>
      {#if req.paths.length}
        <ul class="permission-paths">
          {#each req.paths as p (p)}<li><code>{p}</code></li>{/each}
        </ul>
      {/if}
      {#if req.input}<pre class="permission-input">{req.input}</pre>{/if}
      <p class="permission-note">
        It waits for your answer. Closing this refuses.{#if more > 0}
          {more} more {more === 1 ? 'request waits' : 'requests wait'} after this one.{/if}
      </p>
      {#if agentPermissions.error}<StatusText variant="error"
          >{agentPermissions.error}</StatusText
        >{/if}
    </div>
    {#snippet footer()}
      {#each req.options as o (o.optionId)}
        <Button
          variant={o.kind === 'allow_once'
            ? 'primary'
            : o.kind.startsWith('allow')
              ? 'secondary'
              : 'text'}
          data-action="permission-{o.kind}"
          onclick={() => agentPermissions.answer(req.id, o.optionId)}
          >{o.name}</Button
        >
      {:else}
        <Button
          data-action="permission-refuse"
          onclick={() => agentPermissions.answer(req.id, null)}>Refuse</Button
        >
      {/each}
    {/snippet}
  </Modal>
{/if}

<style>
  /* ── Agent Permission - Body ──────────────────────────────────────────── */
  .permission-body {
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
    font-size: var(--text-sm);

    & p {
      margin: 0;
    }
  }

  .permission-kind {
    font-size: var(--text-xs);
    text-transform: uppercase;
    letter-spacing: var(--tracking-wide);
    color: var(--text-faint);
  }

  .permission-title {
    font-weight: var(--font-weight-semibold);
    overflow-wrap: anywhere;
  }

  .permission-paths {
    margin: 0;
    padding-inline-start: 1.25rem;
    overflow-wrap: anywhere;
  }

  .permission-input {
    max-block-size: 12rem;
    margin: 0;
    padding: 0.5rem;
    overflow: auto;
    font-size: var(--text-xs);
    white-space: pre-wrap;
    overflow-wrap: anywhere;
    background: var(--bg-elevated);
    border-radius: var(--radius-sm);
  }

  .permission-note {
    color: var(--text-muted);
  }
</style>
