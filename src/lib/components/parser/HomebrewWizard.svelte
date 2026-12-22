<!--
  HomebrewWizard — the Builder's three-step flow for new content: paste the
  text (homebrew JSON skips straight to the merge), check the convert prompt (copy it to a chat, or run it with the
  creator's agent on the desktop), then merge the reply into the editor. A
  run moves to the last step at once, with a banner while the agent works;
  its notes show apart from the JSON, which goes in the box. The step, both
  texts, the picked types and the run live on the controller, so a closed
  wizard reopens where it was left. A failed run or merge stays on its step
  with the error. View history lists the brew's past runs in place of the
  steps; picking one fills the three steps from it again.
-->
<script lang="ts">
  import type { ParserController } from '#lib/state/parser-controller.svelte.ts';
  import { PendingAction } from '#lib/state/pending-action.svelte.ts';
  import { runtime } from '#lib/state/runtime.svelte.ts';
  import { convertTypes } from '#lib/engine/audit/index.ts';
  import type { ConversionRun } from '#lib/engine/conversion-runs.ts';
  import { errorText } from '#lib/util.ts';
  import Badge from '#lib/ui/Badge.svelte';
  import Button from '#lib/ui/Button.svelte';
  import EmptyState from '#lib/ui/EmptyState.svelte';
  import ListItem from '#lib/ui/ListItem.svelte';
  import Modal from '#lib/ui/Modal.svelte';
  import StatusText from '#lib/ui/StatusText.svelte';
  import Steps from '#lib/ui/Steps.svelte';
  import TogglePill from '#lib/ui/TogglePill.svelte';
  import PasteField from '#lib/components/PasteField.svelte';
  import PictureField from './PictureField.svelte';
  import PromptReview from './PromptReview.svelte';
  import ReplyReview from './ReplyReview.svelte';
  import { CONVERT_FIELD, MERGE_FIELD } from './paste-fields.ts';

  let {
    ctl,
    desktop = runtime.tauri,
  }: { ctl: ParserController; desktop?: boolean } = $props();

  const STEPS = ['Paste content', 'Check content', 'Add to your source'];
  const TITLES = [
    'Paste content to convert or merge',
    'Check content',
    'Add converted content to your source',
  ];
  const TYPES = convertTypes().sort((a, b) => a.label.localeCompare(b.label));
  const WHEN = new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
  const when = (run: ConversionRun) =>
    run.at ? WHEN.format(new Date(run.at)) : run.id;
  const typeNames = (types: string[]) =>
    types.map((t) => TYPES.find((x) => x.type === t)?.label ?? t).join(', ');
  const pictures = (n: number) => (n === 1 ? '1 picture' : `${n} pictures`);
  const plural = (n: number) => (n === 1 ? '1 item' : `${n} items`);

  /** What a run's row says it was: the first line of its paste. */
  function runTitle(run: ConversionRun): string {
    const line = run.pasted.trim().split(/\r?\n/, 1)[0] ?? '';
    return line.length > 90 ? `${line.slice(0, 89)}…` : line || (run.images ? pictures(run.images) : '(nothing pasted)');
  }

  /** Who made the reply, and the types it carried. */
  function runDetail(run: ConversionRun): string {
    const by =
      run.source === 'json'
        ? 'JSON merge'
        : run.source === 'agent'
          ? run.agent || 'Agent'
          : 'Pasted reply';
    const types = typeNames(run.types ?? run.foundTypes);
    return [when(run), by, types].filter(Boolean).join(' · ');
  }

  function runCount(run: ConversionRun): string {
    if (run.error && !run.items) return 'Failed';
    return run.merged
      ? `${plural(run.items)} converted`
      : `${plural(run.items)}, not merged`;
  }

  const pending = new PendingAction();
  let prompt = $state('');
  let warnings = $state<string[]>([]);
  let loading = $state(false);
  let promptError = $state('');
  const running = $derived(ctl.agentRun?.dialog === 'wizard');
  const close = () => (ctl.dialog = null);

  // Built when the step opens, and again when the text or the types change.
  $effect(() => {
    if (ctl.wizardStep !== 1) return;
    void ctl.convertText;
    void ctl.convertTypes;
    void ctl.convertImages;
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
    ctl.wizardGo(step);
  }

  /** Prose goes on to its prompt; JSON has nothing to convert, so it goes to the merge. */
  function next() {
    pending.error = '';
    ctl.wizardNext();
  }

  function toggleType(type: string) {
    const now = ctl.convertTypes ?? [];
    ctl.convertTypes = now.includes(type)
      ? now.filter((t) => t !== type)
      : [...now, type];
  }

  function run() {
    pending.error = '';
    void ctl.runConvert(prompt);
  }

  /** The paste path: the box takes a whole reply, and the agent's notes go. */
  function paste() {
    pending.error = '';
    ctl.wizardPaste();
  }

  function openRun(run: ConversionRun) {
    pending.error = '';
    ctl.openWizardRun(run);
  }

  async function merge() {
    if (!(await pending.run(() => ctl.mergeReply(ctl.replyText, true)))) return;
    ctl.replyNotes = '';
    ctl.replyFromAgent = false;
    ctl.wizardJson = false;
    ctl.wizardStep = 0;
    close();
  }

  const picking = $derived(ctl.convertTypes !== null);
  const canRun = $derived(
    desktop &&
      ctl.agent.ready &&
      !!prompt &&
      !loading &&
      !ctl.agentRun &&
      (!picking || !!ctl.convertTypes?.length),
  );
</script>

<Modal title="Homebrew conversion wizard" onclose={close}>
  <div class="wizard-head">
    <div class="wizard-head-row">
      {#if ctl.wizardHistory}
        <h3>Conversion history</h3>
      {:else}
        <Steps steps={STEPS} current={ctl.wizardStep} onselect={go} />
        <Button
          size="small"
          variant="text"
          data-action="wizard-history"
          disabled={running}
          onclick={() => void ctl.showWizardHistory()}
          ><i
            class="fa-sharp-duotone fa-regular fa-clock-rotate-left"
            aria-hidden="true"
          ></i>
          View history</Button
        >
      {/if}
    </div>
    {#if !ctl.wizardHistory && ctl.viewedRun}
      <StatusText as="p" data-slot="viewed-run"
        >From the run on {when(ctl.viewedRun)}: {runCount(ctl.viewedRun)}.
        Change anything and run it again, or update your file with it.
        {#if ctl.viewedRun.images}Its {pictures(ctl.viewedRun.images)}
          {ctl.viewedRun.images === 1 ? "wasn't" : "weren't"} kept: add {ctl
            .viewedRun.images === 1
            ? 'it'
            : 'them'} again to run it again.{/if}</StatusText
      >
    {/if}
    {#if !ctl.wizardHistory && ctl.wizardStep !== 1}<h3>
        {TITLES[ctl.wizardStep]}
      </h3>{/if}
  </div>

  {#if ctl.wizardHistory}
    {#if ctl.wizardRunsLoading}
      <StatusText>Reading the history…</StatusText>
    {:else if ctl.wizardRunsError}
      <EmptyState variant="error">{ctl.wizardRunsError}</EmptyState>
    {:else if !ctl.wizardRuns.length}
      <EmptyState
        >No conversions yet. Each run of this wizard is kept here, with what
        each step showed.</EmptyState
      >
    {:else}
      <ul class="wizard-runs">
        {#each ctl.wizardRuns as run (run.id)}
          <li>
            <ListItem
              stacked
              data-action="open-run"
              current={ctl.viewedRun?.id === run.id}
              onclick={() => openRun(run)}
            >
              {runTitle(run)}
              {#snippet meta()}
                <span class="wizard-run-meta">
                  <span>{runDetail(run)}</span>
                  <Badge
                    variant={run.merged
                      ? 'positive'
                      : run.error && !run.items
                        ? 'danger'
                        : 'default'}>{runCount(run)}</Badge
                  >
                </span>
              {/snippet}
            </ListItem>
          </li>
        {/each}
      </ul>
    {/if}
  {:else if ctl.wizardStep === 0}
    {#snippet paste()}
      <PasteField
        {...CONVERT_FIELD}
        error={pending.error}
        onsubmit={next}
        bind:value={ctl.convertText}
      />
    {/snippet}
    {#if desktop}
      <PictureField bind:pictures={ctl.convertImages} children={paste} />
    {:else}
      {@render paste()}
    {/if}
  {:else if ctl.wizardStep === 1}
    <PromptReview
      title={TITLES[1]}
      {prompt}
      {loading}
      error={promptError}
      pick={ctl.agent}
      {desktop}
    >
      <div class="wizard-types">
        <div class="wizard-types-row">
          <span class="wizard-types-label" id="wizard-types-label">Types</span>
          <div
            class="wizard-types-mode"
            role="group"
            aria-labelledby="wizard-types-label"
          >
            <Button
              size="small"
              variant="text"
              data-action="types-auto"
              aria-pressed={!picking}
              onclick={() => (ctl.convertTypes = null)}>Check for me</Button
            >
            <Button
              size="small"
              variant="text"
              data-action="types-pick"
              aria-pressed={picking}
              onclick={() => (ctl.convertTypes ??= [])}>Pick types</Button
            >
          </div>
        </div>
        {#if picking}
          <div
            class="wizard-types-list"
            role="group"
            aria-label="Types to convert"
          >
            {#each TYPES as t (t.type)}
              <TogglePill
                data-action="type-pill"
                pressed={ctl.convertTypes?.includes(t.type) ?? false}
                onclick={() => toggleType(t.type)}>{t.label}</TogglePill
              >
            {/each}
          </div>
        {:else}
          <p class="wizard-types-note">
            {desktop
              ? "Running it asks your agent which types the text holds, then sends the prompt with those types' guides in it. Pick types to see that prompt here."
              : 'The prompt points at the guides. Pick types to put their guides in it instead.'}
          </p>
        {/if}
      </div>
      {#if ctl.convertImages.length}<StatusText data-slot="picture-note"
          >Your agent gets {pictures(ctl.convertImages.length)} with this prompt.
          If you copy it to a chat instead, attach {ctl.convertImages.length === 1
            ? 'it'
            : 'them'} there too.</StatusText
        >{/if}
      {#each warnings as w (w)}
        <StatusText variant="warning">{w}</StatusText>
      {/each}
    </PromptReview>
  {:else}
    {#if ctl.wizardJson}<StatusText as="p" data-slot="json-skip"
        >This is homebrew JSON, so there's nothing to convert. Check it, then
        update your file to merge it in.</StatusText
      >{/if}
    <ReplyReview
      field={MERGE_FIELD}
      heading="Converted content"
      fromAgent={ctl.replyFromAgent}
      notes={ctl.replyNotes}
      run={running ? ctl.agentRun : null}
      onstop={ctl.stopAgent}
      oncheck={ctl.checkReply}
      onchanges={ctl.replyChanges}
      canAsk={desktop && ctl.canAskAgain('wizard')}
      onask={(request) => ctl.askForChange('wizard', request)}
      runError={ctl.agentError?.dialog === 'wizard' ? ctl.agentError.text : ''}
      agent={ctl.agent.label}
      error={pending.error}
      onsubmit={merge}
      bind:value={ctl.replyText}
    />
  {/if}

  {#snippet footer()}
    {#if ctl.wizardHistory}
      <Button
        variant="text"
        data-action="history-back"
        onclick={() => (ctl.wizardHistory = false)}>Back to the wizard</Button
      >
    {:else if ctl.wizardStep === 0}
      <Button variant="text" onclick={close}>Cancel</Button>
      <Button
        variant="primary"
        data-action="wizard-next"
        onclick={next}
        disabled={!ctl.convertText.trim() && !ctl.convertImages.length}
        title="Ctrl+Enter">Next</Button
      >
    {:else if ctl.wizardStep === 1}
      <Button variant="text" onclick={close}>Cancel</Button>
      <Button
        variant={desktop ? 'secondary' : 'primary'}
        data-action="paste-reply"
        onclick={paste}>I'll paste in the reply</Button
      >
      {#if desktop}
        <Button
          variant="primary"
          data-action="run-prompt"
          disabled={!canRun}
          title={ctl.agent.ready ? undefined : 'Pick an agent first'}
          onclick={run}>Run validation</Button
        >
      {/if}
    {:else}
      <!-- JSON skipped Check content, so Back goes to the paste. -->
      <Button variant="text" onclick={() => go(ctl.wizardJson ? 0 : 1)}
        >Back</Button
      >
      <Button
        variant="primary"
        data-action="update-file"
        onclick={merge}
        disabled={pending.busy || running || !ctl.replyText.trim()}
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

  .wizard-head-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-2);
  }

  /* ── Homebrew Wizard - History ────────────────────────────────────────── */
  .wizard-runs {
    display: flex;
    flex-direction: column;
    gap: var(--hm-space-0-5);
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .wizard-run-meta {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2);
  }

  /* ── Homebrew Wizard - Types ──────────────────────────────────────────── */
  .wizard-types {
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
    font-size: var(--text-sm);
  }

  .wizard-types-row {
    display: flex;
    align-items: center;
    gap: var(--space-2);
  }

  /* Two buttons joined on the fields' black; the pressed one is gold, as the type pills are. */
  .wizard-types-mode {
    display: inline-flex;
    padding: var(--hm-space-0-5);
    background: var(--bg-field);
    border: 1px solid var(--border-strong);
    border-radius: var(--radius-sm);

    & :global(.button[aria-pressed='true']) {
      background: color-mix(in oklab, var(--gold) 14%, var(--bg-field));
      box-shadow: inset 0 0 0 1px var(--gold);
      color: var(--gold);
    }
  }

  .wizard-types-list {
    display: flex;
    flex-wrap: wrap;
    gap: 0.375rem;
  }

  .wizard-types-note {
    margin: 0;
    color: var(--text-muted);
  }
</style>
