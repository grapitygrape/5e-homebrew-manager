<!--
  HomebrewWizard — the Builder's three-step flow for new content: paste the
  text, check the convert prompt (copy it to a chat, or run it with the
  creator's agent on the desktop), then merge the reply into the editor. The
  step, both texts and the picked types live on the controller, so a closed
  wizard reopens where it was left. A failed run or merge stays on its step
  with the error.
-->
<script lang="ts">
  import type { ParserController } from '#lib/state/parser-controller.svelte.ts';
  import { PendingAction } from '#lib/state/pending-action.svelte.ts';
  import { runtime } from '#lib/state/runtime.svelte.ts';
  import { convertTypes } from '#lib/engine/audit/index.ts';
  import { errorText } from '#lib/util.ts';
  import Button from '#lib/ui/Button.svelte';
  import Modal from '#lib/ui/Modal.svelte';
  import SelectInput from '#lib/ui/SelectInput.svelte';
  import StatusText from '#lib/ui/StatusText.svelte';
  import Steps from '#lib/ui/Steps.svelte';
  import PasteField from '#lib/components/PasteField.svelte';
  import PromptReview from './PromptReview.svelte';
  import { CONVERT_FIELD, MERGE_FIELD } from './paste-fields.ts';

  let {
    ctl,
    desktop = runtime.tauri,
  }: { ctl: ParserController; desktop?: boolean } = $props();

  const STEPS = ['Paste content', 'Check content', 'Add to your source'];
  const TITLES = [
    'Paste content to convert',
    'Check content',
    'Add converted content to your source',
  ];
  const TYPES = convertTypes();

  const pending = new PendingAction();
  let prompt = $state('');
  let warnings = $state<string[]>([]);
  let loading = $state(false);
  let promptError = $state('');
  let running = $state(false);
  /** The types the agent found, for "Check for me". */
  let found = $state<string[]>([]);
  const close = () => (ctl.dialog = null);

  // Built when the step opens, and again when the text or the types change.
  $effect(() => {
    if (ctl.wizardStep !== 1) return;
    void ctl.convertText;
    void ctl.convertTypes;
    let stale = false;
    loading = true;
    promptError = '';
    ctl
      .convertPrompt()
      .then((r) => {
        if (stale) return;
        prompt = r.text;
        warnings = r.warnings;
      })
      .catch((e) => {
        if (stale) return;
        prompt = '';
        promptError = errorText(e);
      })
      .finally(() => !stale && (loading = false));
    return () => (stale = true);
  });

  function go(step: number) {
    pending.error = '';
    ctl.wizardStep = step;
  }

  function setMode(mode: string) {
    ctl.convertTypes = mode === 'pick' ? [...found] : null;
  }

  function toggleType(type: string, on: boolean) {
    const now = ctl.convertTypes ?? [];
    ctl.convertTypes = on ? [...now, type] : now.filter((t) => t !== type);
  }

  async function run() {
    running = true;
    promptError = '';
    found = [];
    try {
      ctl.replyText = await ctl.runConvert(prompt, (types) => (found = types));
      go(2);
    } catch (e) {
      promptError = errorText(e);
    } finally {
      running = false;
    }
  }

  async function merge() {
    if (!(await pending.run(() => ctl.mergeReply(ctl.replyText, true)))) return;
    ctl.wizardStep = 0;
    close();
  }

  const picking = $derived(ctl.convertTypes !== null);
  const canRun = $derived(
    desktop &&
      ctl.agent.ready &&
      !!prompt &&
      !loading &&
      !running &&
      (!picking || !!ctl.convertTypes?.length),
  );
  const typeLabel = (type: string) =>
    TYPES.find((t) => t.type === type)?.label ?? type;
</script>

<Modal title="Homebrew conversion wizard" onclose={close}>
  <div class="wizard-head">
    <Steps steps={STEPS} current={ctl.wizardStep} onselect={go} />
    {#if ctl.wizardStep !== 1}<h3>{TITLES[ctl.wizardStep]}</h3>{/if}
  </div>

  {#if ctl.wizardStep === 0}
    <PasteField
      {...CONVERT_FIELD}
      error={pending.error}
      onsubmit={() => go(1)}
      bind:value={ctl.convertText}
    />
  {:else if ctl.wizardStep === 1}
    <PromptReview
      title={TITLES[1]}
      {prompt}
      {loading}
      error={promptError}
      pick={ctl.agent}
      {desktop}
      {running}
    >
      <div class="wizard-types">
        <label class="wizard-types-mode">
          Types
          <SelectInput
            value={picking ? 'pick' : 'auto'}
            data-action="convert-types"
            disabled={running}
            onchange={(e) =>
              setMode((e.currentTarget as HTMLSelectElement).value)}
          >
            <option value="auto">Check for me</option>
            <option value="pick">Pick types</option>
          </SelectInput>
        </label>
        {#if picking}
          <div class="wizard-types-list" role="group" aria-label="Types to convert">
            {#each TYPES as t (t.type)}
              <label class="wizard-type">
                <input
                  type="checkbox"
                  disabled={running}
                  checked={ctl.convertTypes?.includes(t.type)}
                  onchange={(e) => toggleType(t.type, e.currentTarget.checked)}
                />
                {t.label}
              </label>
            {/each}
          </div>
        {:else}
          <p class="wizard-types-note">
            {#if found.length}
              Found {found.map(typeLabel).join(', ')}.
            {/if}
            {desktop
              ? "Running it asks your agent which types the text holds, then sends the prompt with those types' guides in it. Pick types to see that prompt here."
              : 'The prompt points at the guides. Pick types to put their guides in it instead.'}
          </p>
        {/if}
      </div>
      {#each warnings as w (w)}
        <StatusText variant="warning">{w}</StatusText>
      {/each}
    </PromptReview>
  {:else}
    <PasteField
      {...MERGE_FIELD}
      error={pending.error}
      onsubmit={merge}
      bind:value={ctl.replyText}
    />
  {/if}

  {#snippet footer()}
    {#if ctl.wizardStep === 0}
      <Button variant="text" onclick={close}>Cancel</Button>
      <Button
        variant="primary"
        onclick={() => go(1)}
        disabled={!ctl.convertText.trim()}
        title="Ctrl+Enter">Next</Button
      >
    {:else if ctl.wizardStep === 1}
      <Button variant="text" onclick={close}>Cancel</Button>
      <Button
        variant={desktop ? 'secondary' : 'primary'}
        data-action="paste-reply"
        disabled={running}
        onclick={() => go(2)}>I'll paste in the reply</Button
      >
      {#if desktop}
        <Button
          variant="primary"
          data-action="run-prompt"
          disabled={!canRun}
          title={ctl.agent.ready ? undefined : 'Pick an agent first'}
          onclick={run}>{running ? 'Running…' : 'Run validation'}</Button
        >
      {/if}
    {:else}
      <Button variant="text" onclick={() => go(1)}>Back</Button>
      <Button
        variant="primary"
        data-action="update-file"
        onclick={merge}
        disabled={pending.busy || !ctl.replyText.trim()}
        title="Ctrl+Enter"
        >{pending.busy ? 'Updating…' : 'Update your file'}</Button
      >
    {/if}
  {/snippet}
</Modal>

<style>
  /* ── Homebrew Wizard - Layout ─────────────────────────────────────────── */
  .wizard-head {
    display: flex;
    flex-direction: column;
    gap: 1rem;
    padding-block-end: 0.25rem;

    & h3 {
      margin: 0;
      font-size: var(--text-lg);
    }
  }

  /* ── Homebrew Wizard - Types ──────────────────────────────────────────── */
  .wizard-types {
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
    font-size: var(--text-sm);
  }

  .wizard-types-mode {
    display: inline-flex;
    align-self: start;
    align-items: center;
    gap: var(--space-2);
  }

  .wizard-types-list {
    display: flex;
    flex-wrap: wrap;
    gap: 0.25rem 1rem;
  }

  .wizard-type {
    display: inline-flex;
    align-items: center;
    gap: 0.375rem;
    white-space: nowrap;
  }

  .wizard-types-note {
    margin: 0;
    color: var(--text-muted);
  }
</style>
