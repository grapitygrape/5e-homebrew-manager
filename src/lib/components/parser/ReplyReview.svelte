<!--
  ReplyReview - the last step of Fix issues and the Homebrew wizard.
  From the agent (`fromAgent`): a banner while it works, then its notes (what
  it changed, Review, an INCOMPLETE line) on their own, marked as never
  merged, and only the reply's JSON under `heading`, with Copy to clipboard.
  Pasted by hand: the field's own intro, and the box takes the whole reply;
  the merge reads its JSON and skips the rest. Either way the JSON is checked
  against the file as it stands, with what it changes there above it. An
  agent's reply can be asked to change (`onask`). The step scrolls as one, and
  both boxes grow to fit their text.
-->
<script lang="ts">
  import { copyText } from '#lib/clipboard.ts';
  import { errorText } from '#lib/util.ts';
  import Button from '#lib/ui/Button.svelte';
  import StatusText from '#lib/ui/StatusText.svelte';
  import TextareaInput from '#lib/ui/TextareaInput.svelte';
  import type { AgentRun } from '#lib/state/parser-agent-runs.svelte.ts';
  import type { ReplyChange, ReplyCheck } from '#lib/reply-check.ts';
  import AgentRunBanner from './AgentRunBanner.svelte';
  import ReplyChanges from './ReplyChanges.svelte';
  import ReplyCheckList from './ReplyCheckList.svelte';

  let {
    field,
    heading,
    fromAgent,
    value = $bindable(''),
    notes,
    run = null,
    onstop,
    oncheck,
    onchanges,
    canAsk = false,
    onask,
    runError = '',
    agent,
    error = '',
    onsubmit,
  }: {
    field: { label: string; intro: string; placeholder?: string };
    /** The box's label when the reply came from the agent ("Converted content"). */
    heading: string;
    fromAgent: boolean;
    value?: string;
    /** The agent's words besides the JSON; '' when there are none. */
    notes: string;
    /** The agent's run under way; null when it isn't running. */
    run?: AgentRun | null;
    onstop: () => void;
    /** Try the text on the file. */
    oncheck: (text: string) => Promise<ReplyCheck>;
    /** What the text changes in the file. */
    onchanges: (text: string) => ReplyChange[];
    /** The agent that made the reply can be asked to change it. */
    canAsk?: boolean;
    /** Ask for a change; true when it was made. */
    onask: (request: string) => Promise<boolean>;
    /** Why the agent's run failed. */
    runError?: string;
    /** Its name, for the notes' heading. */
    agent: string;
    /** Why the merge failed. */
    error?: string;
    onsubmit: () => void;
  } = $props();

  // A source cut short is flagged on its own line, above the rest.
  const incomplete = $derived(notes.match(/^INCOMPLETE:.*$/m)?.[0] ?? '');
  const rest = $derived(
    incomplete ? notes.replace(incomplete, '').trim() : notes,
  );

  let copied = $state('');
  async function copy() {
    try {
      await copyText(value);
      copied = 'Copied';
    } catch (e) {
      copied = `Couldn't copy: ${errorText(e)}`;
    }
  }
  $effect(() => {
    void value;
    copied = '';
  });

  let check = $state.raw<ReplyCheck | null>(null);
  let changes = $state.raw<ReplyChange[]>([]);
  // Once the text is still for a moment, as it's typed or pasted.
  $effect(() => {
    const text = value;
    check = null;
    changes = [];
    if (run || !text.trim()) return;
    let stale = false;
    const timer = setTimeout(async () => {
      changes = onchanges(text);
      const found = await oncheck(text);
      if (!stale) check = found;
    }, 400);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  });

  let request = $state('');
  async function ask() {
    if (request.trim() && (await onask(request))) request = '';
  }

  const submits = (e: KeyboardEvent) =>
    e.key === 'Enter' && (e.ctrlKey || e.metaKey);
  function onkeydown(e: KeyboardEvent) {
    if (submits(e) && value.trim() && !run) onsubmit();
  }
</script>

<div class="reply-review">
  {#if run}<AgentRunBanner {run} {onstop} />{/if}
  {#if runError}<StatusText as="p" variant="error">{runError}</StatusText>{/if}
  {#if incomplete}<StatusText as="p" variant="warning">{incomplete}</StatusText
    >{/if}
  {#if check}<ReplyCheckList {check} />{/if}
  <ReplyChanges {changes} />
  {#if rest}
    <section class="reply-review-notes" aria-labelledby="reply-notes-heading">
      <h4 id="reply-notes-heading" class="reply-review-heading">
        {agent ? `${agent}'s notes` : 'Notes'}
        <span>Not merged into your file</span>
      </h4>
      <div class="reply-review-notes-text" data-slot="reply-notes">{rest}</div>
    </section>
  {/if}

  {#if canAsk && value.trim()}
    <div class="reply-review-ask">
      <TextareaInput
        compact
        rows={2}
        placeholder="Ask for a change, such as: make the save DC 15"
        aria-label="A change for {agent} to make"
        onkeydown={(e: KeyboardEvent) => submits(e) && void ask()}
        bind:value={request}
      />
      <Button data-action="ask-change" disabled={!request.trim()} onclick={ask}
        >Ask {agent}</Button
      >
    </div>
  {/if}

  {#if fromAgent}
    <div class="reply-review-head">
      <h4 class="reply-review-heading">{heading}</h4>
      <Button
        size="small"
        data-action="copy-reply"
        disabled={!!run || !value.trim()}
        onclick={copy}
      >
        <i class="fa-sharp-duotone fa-regular fa-copy" aria-hidden="true"></i>
        {copied || 'Copy to clipboard'}
      </Button>
    </div>
  {:else}
    <p class="reply-review-intro">{field.intro}</p>
  {/if}
  <!-- svelte-ignore a11y_autofocus -->
  <TextareaInput
    class={['reply-review-box', fromAgent && 'reply-review-box-fit']}
    mono
    autofocus={!fromAgent}
    disabled={!!run}
    placeholder={field.placeholder}
    aria-label={fromAgent ? heading : field.label}
    {onkeydown}
    bind:value
  />
  {#if error}<p class="reply-review-error" role="alert">{error}</p>{/if}
</div>

<style>
  /* ── Reply Review - Layout ────────────────────────────────────────────── */
  /* The step scrolls as one inside the dialog; neither box scrolls on its own. */
  .reply-review {
    flex: 1;
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
    min-block-size: 0;
    overflow-y: auto;
  }

  .reply-review-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 1rem;
  }

  .reply-review-heading {
    display: flex;
    align-items: baseline;
    gap: 0.5rem;
    margin: 0;
    font-size: var(--text-sm);

    & span {
      font-weight: normal;
      color: var(--text-faint);
      font-size: var(--text-xs);
    }
  }

  .reply-review-intro {
    margin: 0;
    color: var(--text-muted);
    font-size: var(--text-sm);
  }

  .reply-review-error {
    margin: 0;
    color: var(--danger);
    font-size: var(--text-sm);
  }

  /* ── Reply Review - Notes ─────────────────────────────────────────────── */
  .reply-review-notes {
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
  }

  /* The agent's markdown as plain text: its words can echo the source, so no HTML is drawn from them. */
  .reply-review-notes-text {
    padding-block: 0.5rem;
    padding-inline: 0.75rem;
    font-size: var(--text-sm);
    white-space: pre-wrap;
    overflow-wrap: anywhere;
    background: var(--bg-elevated);
    border-inline-start: 0.1875rem solid var(--border-strong);
    border-radius: var(--radius-sm);
  }

  /* ── Reply Review - Ask For A Change ──────────────────────────────────── */
  .reply-review-ask {
    display: flex;
    align-items: end;
    gap: var(--space-2);
  }

  /* ── Reply Review - Box ───────────────────────────────────────────────── */
  /* A pasted reply fills the step; the agent's JSON is as tall as it is. */
  .reply-review :global(.reply-review-box) {
    flex: 1 0 auto;
    resize: none;
  }

  .reply-review :global(.reply-review-box-fit) {
    flex: none;
    field-sizing: content;
    overflow: hidden;
  }
</style>
