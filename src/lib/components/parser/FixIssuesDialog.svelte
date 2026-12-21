<!--
  FixIssuesDialog - the Validate tab's Fix issues, in two steps. Check
  content: the prompt listing every problem with the entities and their
  guides, to copy or to run with the creator's agent (desktop). Review
  changes: the reply, the agent's or one pasted in, then Update your file
  merges its JSON into the editor, unsaved. The step and reply live on the
  controller, so a closed dialog reopens where it was left.
-->
<script lang="ts">
  import type { ParserController } from '#lib/state/parser-controller.svelte.ts';
  import { PendingAction } from '#lib/state/pending-action.svelte.ts';
  import { runtime } from '#lib/state/runtime.svelte.ts';
  import { errorText } from '#lib/util.ts';
  import Button from '#lib/ui/Button.svelte';
  import Modal from '#lib/ui/Modal.svelte';
  import Steps from '#lib/ui/Steps.svelte';
  import PasteField from '#lib/components/PasteField.svelte';
  import PromptReview from './PromptReview.svelte';
  import { REVIEW_FIELD } from './paste-fields.ts';

  let {
    ctl,
    desktop = runtime.tauri,
  }: { ctl: ParserController; desktop?: boolean } = $props();

  const STEPS = ['Check content', 'Review changes'];

  const pending = new PendingAction();
  let prompt = $state('');
  let loading = $state(false);
  let promptError = $state('');
  let running = $state(false);
  const close = () => (ctl.dialog = null);

  // Built when the step opens, from the editor as it is then.
  $effect(() => {
    if (ctl.fixStep !== 0) return;
    void ctl.docText;
    let stale = false;
    loading = true;
    promptError = '';
    ctl
      .fixPrompt()
      .then((p) => !stale && (prompt = p))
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
    ctl.fixStep = step;
  }

  async function run() {
    running = true;
    promptError = '';
    try {
      ctl.fixReply = await ctl.runFix(prompt);
      go(1);
    } catch (e) {
      promptError = errorText(e);
    } finally {
      running = false;
    }
  }

  async function update() {
    if (!(await pending.run(() => ctl.mergeReply(ctl.fixReply)))) return;
    ctl.fixReply = '';
    ctl.fixStep = 0;
    close();
  }

  const canRun = $derived(
    desktop && ctl.agent.ready && !!prompt && !loading && !running,
  );
</script>

<Modal title="Fix issues" onclose={close}>
  <div class="fix-head">
    <Steps steps={STEPS} current={ctl.fixStep} onselect={go} />
  </div>

  {#if ctl.fixStep === 0}
    <PromptReview
      title="Check content"
      {prompt}
      {loading}
      error={promptError}
      pick={ctl.agent}
      {desktop}
      {running}
    />
  {:else}
    <h3 class="fix-title">Review changes</h3>
    <PasteField
      {...REVIEW_FIELD}
      error={pending.error}
      onsubmit={update}
      bind:value={ctl.fixReply}
    />
  {/if}

  {#snippet footer()}
    {#if ctl.fixStep === 0}
      <Button variant="text" onclick={close}>Cancel</Button>
      <Button
        variant={desktop ? 'secondary' : 'primary'}
        data-action="paste-reply"
        disabled={running}
        onclick={() => go(1)}>I'll paste in the reply</Button
      >
      {#if desktop}
        <Button
          variant="primary"
          data-action="run-prompt"
          disabled={!canRun}
          title={ctl.agent.ready ? undefined : 'Pick an agent first'}
          onclick={run}>{running ? 'Running…' : 'Fix issues'}</Button
        >
      {/if}
    {:else}
      <Button variant="text" onclick={() => go(0)}>Back</Button>
      <Button
        variant="primary"
        data-action="update-file"
        onclick={update}
        disabled={pending.busy || !ctl.fixReply.trim()}
        title="Ctrl+Enter"
        >{pending.busy ? 'Updating…' : 'Update your file'}</Button
      >
    {/if}
  {/snippet}
</Modal>

<style>
  /* ── Fix Issues - Layout ──────────────────────────────────────────────── */
  .fix-head {
    padding-block-end: 0.25rem;
  }

  .fix-title {
    margin: 0;
    font-size: var(--text-lg);
  }
</style>
