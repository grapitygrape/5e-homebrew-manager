<!--
  ReplyReview - the last step of Fix issues and the Homebrew wizard.
  From the agent (`fromAgent`): a banner while it works, then its notes (what
  it changed, Review, an INCOMPLETE line) on their own, marked as never
  merged, and only the reply's JSON under `heading`, with Copy to clipboard.
  Pasted by hand: the field's own intro, and the box takes the whole reply;
  the merge reads its JSON and skips the rest. The step scrolls as one, and
  both boxes grow to fit their text.
-->
<script lang="ts">
  import { copyText } from '#lib/clipboard.ts';
  import { errorText } from '#lib/util.ts';
  import Button from '#lib/ui/Button.svelte';
  import StatusText from '#lib/ui/StatusText.svelte';
  import TextareaInput from '#lib/ui/TextareaInput.svelte';
  import AgentRunBanner from './AgentRunBanner.svelte';

  let {
    field,
    heading,
    fromAgent,
    value = $bindable(''),
    notes,
    phase = null,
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
    /** What the agent is doing now; null when it isn't running. */
    phase?: string | null;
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

  function onkeydown(e: KeyboardEvent) {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && value.trim() && !phase)
      onsubmit();
  }
</script>

<div class="reply-review">
  {#if phase}<AgentRunBanner {phase} />{/if}
  {#if runError}<StatusText as="p" variant="error">{runError}</StatusText>{/if}
  {#if incomplete}<StatusText as="p" variant="warning">{incomplete}</StatusText
    >{/if}
  {#if rest}
    <section class="reply-review-notes" aria-labelledby="reply-notes-heading">
      <h4 id="reply-notes-heading" class="reply-review-heading">
        {agent ? `${agent}'s notes` : 'Notes'}
        <span>Not merged into your file</span>
      </h4>
      <div class="reply-review-notes-text" data-slot="reply-notes">{rest}</div>
    </section>
  {/if}

  {#if fromAgent}
    <div class="reply-review-head">
      <h4 class="reply-review-heading">{heading}</h4>
      <Button
        size="small"
        data-action="copy-reply"
        disabled={!!phase || !value.trim()}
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
    disabled={!!phase}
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
