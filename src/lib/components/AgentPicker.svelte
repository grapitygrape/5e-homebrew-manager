<!--
  AgentPicker - the agent a prompt goes to, with its model and thinking, as
  Build New Source picks it (the same saved choice). A custom agent takes its
  command; an API its base URL and model. Desktop only: the caller leaves it
  out of the web app, which can't start an agent.
-->
<script lang="ts">
  import { AGENTS, agentMissing, type AgentId } from '#lib/agent-answer.ts';
  import type { AgentPick } from '#lib/state/agent-pick.svelte.ts';
  import SelectInput from '#lib/ui/SelectInput.svelte';
  import StatusText from '#lib/ui/StatusText.svelte';
  import TextInput from '#lib/ui/TextInput.svelte';

  let {
    pick,
    disabled = false,
    none = "None: I'll paste the reply",
  }: {
    pick: AgentPick;
    disabled?: boolean;
    /** What picking no agent is called. */
    none?: string;
  } = $props();
</script>

<div class="agent-picker">
  <div class="agent-picker-row">
    <label class="agent-picker-field">
      Agent
      <SelectInput
        value={pick.agent?.id ?? ''}
        data-action="agent-pick"
        {disabled}
        onchange={(e) =>
          pick.choose(
            (e.currentTarget as HTMLSelectElement).value as AgentId | '',
          )}
      >
        <option value="">{none}</option>
        {#each AGENTS as a (a.id)}<option value={a.id}>{a.label}</option
          >{/each}
      </SelectInput>
    </label>
    {#if pick.agent?.id === 'custom'}
      <TextInput
        class="agent-picker-command"
        aria-label="The command that starts your agent"
        placeholder="my-agent --acp"
        {disabled}
        value={pick.agent.command ?? ''}
        onchange={(e) => pick.setField('command', e.currentTarget.value)}
      />
    {:else if pick.agent?.id === 'api'}
      <TextInput
        class="agent-picker-command"
        aria-label="The API's base URL"
        placeholder="https://api.openai.com/v1"
        {disabled}
        value={pick.agent.baseUrl ?? ''}
        onchange={(e) => pick.setField('baseUrl', e.currentTarget.value)}
      />
      <TextInput
        class="agent-picker-model"
        aria-label="The model to ask"
        placeholder="Model"
        {disabled}
        value={pick.agent.model ?? ''}
        onchange={(e) => pick.setField('model', e.currentTarget.value)}
      />
    {:else if pick.agent}
      {#each pick.options ?? [] as o (o.category)}
        <label class="agent-picker-field">
          {o.category === 'model' ? 'Model' : 'Thinking'}
          <SelectInput
            value={pick.setting(o.category)}
            data-action={o.category === 'model'
              ? 'agent-model'
              : 'agent-thinking'}
            {disabled}
            onchange={(e) =>
              pick.setSetting(
                o.category,
                (e.currentTarget as HTMLSelectElement).value,
              )}
          >
            {#each o.choices as c (c.value)}<option value={c.value}
                >{c.name}</option
              >{/each}
          </SelectInput>
        </label>
      {/each}
    {/if}
  </div>
  {#if pick.error}<StatusText variant="error">{pick.error}</StatusText>{/if}
  {#if pick.agent && agentMissing(pick.agent)}<StatusText variant="warning"
      >{agentMissing(pick.agent)}</StatusText
    >{/if}
  {#if pick.agent && pick.reading}
    <p class="agent-picker-note">Asking {pick.label} which models it offers…</p>
  {:else if pick.agent && pick.optionsError}
    <p class="agent-picker-note">
      Couldn't ask {pick.label} for its models ({pick.optionsError}). It answers
      with its own default.
    </p>
  {/if}
</div>

<style>
  /* ── Agent Picker - Layout ────────────────────────────────────────────── */
  .agent-picker {
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
  }

  .agent-picker-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2);
  }

  .agent-picker-field {
    display: inline-flex;
    align-items: center;
    gap: var(--space-2);
    font-size: var(--text-sm);
    white-space: nowrap;
  }

  .agent-picker-note {
    margin: 0;
    color: var(--text-muted);
    font-size: var(--text-sm);
  }

  /* ── Agent Picker - Field Widths ──────────────────────────────────────── */
  .agent-picker-row :global(.agent-picker-command) {
    inline-size: 16rem;
  }

  .agent-picker-row :global(.agent-picker-model) {
    inline-size: 12rem;
  }
</style>
