<!--
  HomebrewWizard — the Builder's three-step flow for new content: paste the
  text (homebrew JSON skips straight to the merge), check the convert prompt (copy it to a chat, or run it with the
  creator's agent on the desktop), then merge the reply into the editor. A
  run moves to the last step at once, with a banner while the agent works;
  its notes show apart from the JSON, which goes in the box. The step, both
  texts, the picked types and the run live on the controller's `wizard`, so a
  closed wizard reopens where it was left. A failed run or merge stays on its step
  with the error. View history lists the brew's past runs in place of the
  steps; picking one fills the three steps from it again.
-->
<script lang="ts">
  import type { ParserController } from '#lib/state/parser-controller.svelte.ts';
  import { PendingAction } from '#lib/state/pending-action.svelte.ts';
  import { runtime } from '#lib/state/runtime.svelte.ts';
  import {
    ARRAY_PROP_TO_GUIDE,
    convertTypes,
    groupByGuide,
  } from '#lib/engine/audit/index.ts';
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
  const wizard = $derived(ctl.wizard);
  const agents = $derived(ctl.agentRuns);

  const STEPS = ['Paste content', 'Check content', 'Add to your source'];
  const TITLES = [
    'Paste content to convert or merge',
    'Check content',
    'Add converted content to your source',
  ];
  const TYPES = convertTypes();
  // The same headings and order as Schema Reference and Conversion Guides.
  const TYPE_GROUPS = groupByGuide(
    TYPES,
    (t) => (ARRAY_PROP_TO_GUIDE as Record<string, string>)[t.type],
  );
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
  const running = $derived(agents.current?.dialog === 'wizard');
  const close = () => (ctl.dialog = null);

  // Built when the step opens, and again when the text or the types change.
  $effect(() => {
    if (wizard.step !== 1) return;
    void wizard.text;
    void wizard.types;
    void wizard.images;
    let stale = false;
    loading = true;
    promptError = '';
    wizard
      .prompt()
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
    wizard.go(step);
  }

  /** Prose goes on to its prompt; JSON has nothing to convert, so it goes to the merge. */
  function next() {
    pending.error = '';
    wizard.next();
  }

  function toggleType(type: string) {
    const now = wizard.types ?? [];
    wizard.types = now.includes(type)
      ? now.filter((t) => t !== type)
      : [...now, type];
  }

  function run() {
    pending.error = '';
    void wizard.run(prompt);
  }

  /** The paste path: the box takes a whole reply, and the agent's notes go. */
  function paste() {
    pending.error = '';
    wizard.pasteReply();
  }

  function openRun(run: ConversionRun) {
    pending.error = '';
    wizard.openRun(run);
  }

  async function merge() {
    if (!(await pending.run(() => ctl.mergeReply(wizard.reply, true)))) return;
    wizard.notes = '';
    wizard.fromAgent = false;
    wizard.fromJson = false;
    wizard.step = 0;
    close();
  }

  const picking = $derived(wizard.types !== null);
  const canRun = $derived(
    desktop &&
      agents.pick.ready &&
      !!prompt &&
      !loading &&
      !agents.current &&
      (!picking || !!wizard.types?.length),
  );
</script>

<Modal title="Homebrew conversion wizard" onclose={close}>
  <div class="wizard-head">
    <div class="wizard-head-row">
      {#if wizard.history}
        <h3>Conversion history</h3>
      {:else}
        <Steps steps={STEPS} current={wizard.step} onselect={go} />
        <Button
          size="small"
          variant="text"
          data-action="wizard-history"
          disabled={running}
          onclick={() => void wizard.showHistory()}
          ><i
            class="fa-sharp-duotone fa-regular fa-clock-rotate-left"
            aria-hidden="true"
          ></i>
          View history</Button
        >
      {/if}
    </div>
    {#if !wizard.history && wizard.viewedRun}
      <StatusText as="p" data-slot="viewed-run"
        >From the run on {when(wizard.viewedRun)}: {runCount(wizard.viewedRun)}.
        Change anything and run it again, or update your file with it.
        {#if wizard.viewedRun.images}Its {pictures(wizard.viewedRun.images)}
          {wizard.viewedRun.images === 1 ? "wasn't" : "weren't"} kept: add {wizard
            .viewedRun.images === 1
            ? 'it'
            : 'them'} again to run it again.{/if}</StatusText
      >
    {/if}
    {#if !wizard.history && wizard.step !== 1}<h3>
        {TITLES[wizard.step]}
      </h3>{/if}
  </div>

  {#if wizard.history}
    {#if wizard.runsLoading}
      <StatusText>Reading the history…</StatusText>
    {:else if wizard.runsError}
      <EmptyState variant="error">{wizard.runsError}</EmptyState>
    {:else if !wizard.runs.length}
      <EmptyState
        >No conversions yet. Each run of this wizard is kept here, with what
        each step showed.</EmptyState
      >
    {:else}
      <ul class="wizard-runs">
        {#each wizard.runs as run (run.id)}
          <li>
            <ListItem
              stacked
              data-action="open-run"
              current={wizard.viewedRun?.id === run.id}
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
  {:else if wizard.step === 0}
    {#snippet paste()}
      <PasteField
        {...CONVERT_FIELD}
        error={pending.error}
        onsubmit={next}
        bind:value={wizard.text}
      />
    {/snippet}
    {#if desktop}
      <PictureField bind:pictures={wizard.images} children={paste} />
    {:else}
      {@render paste()}
    {/if}
  {:else if wizard.step === 1}
    <PromptReview
      title={TITLES[1]}
      {prompt}
      {loading}
      error={promptError}
      pick={agents.pick}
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
              onclick={() => (wizard.types = null)}>Check for me</Button
            >
            <Button
              size="small"
              variant="text"
              data-action="types-pick"
              aria-pressed={picking}
              onclick={() => (wizard.types ??= [])}>Pick types</Button
            >
          </div>
        </div>
        {#if picking}
          <div
            class="wizard-types-list"
            role="group"
            aria-label="Types to convert"
          >
            {#each TYPE_GROUPS as group, i (group.label)}
              <div
                class="wizard-types-group"
                role="group"
                aria-labelledby="wizard-types-group-{i}"
              >
                <span
                  class="wizard-types-group-label"
                  id="wizard-types-group-{i}">{group.label}</span
                >
                <div class="wizard-types-pills">
                  {#each group.items as t (t.type)}
                    <TogglePill
                      data-action="type-pill"
                      pressed={wizard.types?.includes(t.type) ?? false}
                      onclick={() => toggleType(t.type)}>{t.label}</TogglePill
                    >
                  {/each}
                </div>
              </div>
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
      {#if wizard.images.length}<StatusText data-slot="picture-note"
          >Your agent gets {pictures(wizard.images.length)} with this prompt.
          If you copy it to a chat instead, attach {wizard.images.length === 1
            ? 'it'
            : 'them'} there too.</StatusText
        >{/if}
      {#each warnings as w (w)}
        <StatusText variant="warning">{w}</StatusText>
      {/each}
    </PromptReview>
  {:else}
    {#if wizard.fromJson}<StatusText as="p" data-slot="json-skip"
        >This is homebrew JSON, so there's nothing to convert. Check it, then
        update your file to merge it in.</StatusText
      >{/if}
    <ReplyReview
      field={MERGE_FIELD}
      heading="Converted content"
      fromAgent={wizard.fromAgent}
      notes={wizard.notes}
      run={running ? agents.current : null}
      onstop={agents.stop}
      oncheck={wizard.check}
      onchanges={ctl.replyChanges}
      canAsk={desktop && wizard.canAskAgain}
      onask={wizard.askForChange}
      runError={agents.error?.dialog === 'wizard' ? agents.error.text : ''}
      agent={agents.pick.label}
      error={pending.error}
      onsubmit={merge}
      bind:value={wizard.reply}
    />
  {/if}

  {#snippet footer()}
    {#if wizard.history}
      <Button
        variant="text"
        data-action="history-back"
        onclick={() => (wizard.history = false)}>Back to the wizard</Button
      >
    {:else if wizard.step === 0}
      <Button variant="text" onclick={close}>Cancel</Button>
      <Button
        variant="primary"
        data-action="wizard-next"
        onclick={next}
        disabled={!wizard.text.trim() && !wizard.images.length}
        title="Ctrl+Enter">Next</Button
      >
    {:else if wizard.step === 1}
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
          title={agents.pick.ready ? undefined : 'Pick an agent first'}
          onclick={run}>Run validation</Button
        >
      {/if}
    {:else}
      <!-- JSON skipped Check content, so Back goes to the paste. -->
      <Button variant="text" onclick={() => go(wizard.fromJson ? 0 : 1)}
        >Back</Button
      >
      <Button
        variant="primary"
        data-action="update-file"
        onclick={merge}
        disabled={pending.busy || running || !wizard.reply.trim()}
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
    flex-direction: column;
    gap: var(--space-3);
  }

  .wizard-types-group {
    display: flex;
    flex-direction: column;
    gap: 0.375rem;
  }

  .wizard-types-group-label {
    color: var(--text-muted);
  }

  .wizard-types-pills {
    display: flex;
    flex-wrap: wrap;
    gap: 0.375rem;
  }

  .wizard-types-note {
    margin: 0;
    color: var(--text-muted);
  }
</style>
