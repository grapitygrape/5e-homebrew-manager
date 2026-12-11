<!--
  HomebrewWizard — the Builder's three-step flow for new content: paste text
  and copy a convert prompt, take it to an AI model, then merge the model's
  reply into the editor. The step and both texts live on the controller, so
  a closed wizard reopens where it was left. A failed copy or merge stays on
  its step with the error.
-->
<script lang="ts">
  import type { ParserController } from '#lib/state/parser-controller.svelte.ts';
  import { PendingAction } from '#lib/state/pending-action.svelte.ts';
  import Button from '#lib/ui/Button.svelte';
  import Modal from '#lib/ui/Modal.svelte';
  import StatusText from '#lib/ui/StatusText.svelte';
  import Steps from '#lib/ui/Steps.svelte';
  import PasteField from '#lib/components/PasteField.svelte';
  import { CONVERT_FIELD, MERGE_FIELD } from './paste-fields.ts';

  let { ctl }: { ctl: ParserController } = $props();

  const STEPS = ['Paste content', 'Copy the prompt', 'Add to your source'];
  const TITLES = [
    'Paste content to convert',
    'Copy the prompt into an AI model for conversion',
    'Add converted content to your source',
  ];

  const pending = new PendingAction();
  const close = () => (ctl.dialog = null);

  function go(step: number) {
    pending.error = '';
    ctl.wizardStep = step;
  }

  async function copyPrompt() {
    if (await pending.run(() => ctl.copyConvert(ctl.convertText))) go(1);
  }

  async function merge() {
    if (!(await pending.run(() => ctl.mergeReply(ctl.replyText, true)))) return;
    ctl.wizardStep = 0;
    close();
  }
</script>

<Modal title="Homebrew conversion wizard" onclose={close}>
  <div class="wizard-head">
    <Steps steps={STEPS} current={ctl.wizardStep} onselect={go} />
    <h3>{TITLES[ctl.wizardStep]}</h3>
  </div>

  {#if ctl.wizardStep === 0}
    <PasteField
      {...CONVERT_FIELD}
      error={pending.error}
      onsubmit={copyPrompt}
      bind:value={ctl.convertText}
    />
  {:else if ctl.wizardStep === 1}
    <div class="wizard-copy">
      <p>
        The prompt is on your clipboard. Paste it into a chat with an AI model
        that can read web pages, send it, then copy the model's whole reply and
        go to the next step.
      </p>
      {#if ctl.note}
        <StatusText variant={ctl.note.ok ? 'ok' : 'error'}
          >{ctl.note.text}</StatusText
        >
        {#each ctl.note.warnings ?? [] as w (w)}
          <StatusText variant="warning">{w}</StatusText>
        {/each}
      {/if}
      {#if pending.error}<StatusText variant="error">{pending.error}</StatusText
        >{/if}
      <div>
        <Button
          onclick={copyPrompt}
          disabled={pending.busy || !ctl.convertText.trim()}
        >
          <i class="fa-sharp-duotone fa-regular fa-copy" aria-hidden="true"></i>
          {pending.busy ? 'Copying…' : 'Copy the prompt again'}
        </Button>
      </div>
    </div>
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
        onclick={copyPrompt}
        disabled={pending.busy || !ctl.convertText.trim()}
        title="Ctrl+Enter">{pending.busy ? 'Copying…' : 'Copy prompt'}</Button
      >
    {:else}
      <Button variant="text" onclick={() => go(ctl.wizardStep - 1)}>Back</Button
      >
      {#if ctl.wizardStep === 1}
        <Button variant="primary" onclick={() => go(2)}>Next</Button>
      {:else}
        <Button
          variant="primary"
          onclick={merge}
          disabled={pending.busy || !ctl.replyText.trim()}
          title="Ctrl+Enter">{pending.busy ? 'Merging…' : 'Merge'}</Button
        >
      {/if}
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

  .wizard-copy {
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
    font-size: var(--text-sm);

    & p {
      margin: 0;
      color: var(--text-muted);
    }
  }
</style>
