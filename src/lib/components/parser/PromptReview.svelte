<!--
  PromptReview - the step where a prompt is checked before it goes anywhere,
  shared by Fix issues and the Homebrew wizard. The title with Copy on its
  right, then the agent to run it with (desktop only), then anything the
  caller adds (the wizard's types), then the prompt itself. The dialog's own
  footer holds "I'll paste in the reply" and the run button.
-->
<script lang="ts">
  import type { Snippet } from 'svelte';
  import type { AgentPick } from '#lib/state/agent-pick.svelte.ts';
  import { copyText } from '#lib/clipboard.ts';
  import { errorText } from '#lib/util.ts';
  import Button from '#lib/ui/Button.svelte';
  import StatusText from '#lib/ui/StatusText.svelte';
  import TextareaInput from '#lib/ui/TextareaInput.svelte';
  import AgentPicker from '#lib/components/AgentPicker.svelte';

  let {
    title,
    prompt,
    loading = false,
    error = '',
    pick,
    desktop,
    running = false,
    children,
  }: {
    title: string;
    prompt: string;
    loading?: boolean;
    /** Why there is no prompt, or why the run failed. */
    error?: string;
    pick: AgentPick;
    /** Only the desktop app can start an agent. */
    desktop: boolean;
    running?: boolean;
    children?: Snippet;
  } = $props();

  let copied = $state('');

  async function copy() {
    try {
      await copyText(prompt);
      copied = 'Copied. Paste it into a chat with an AI model, then paste its whole reply into the next step.';
    } catch (e) {
      copied = `Couldn't copy: ${errorText(e)}`;
    }
  }

  // Each run of a different prompt gets its own "copied" line.
  $effect(() => {
    void prompt;
    copied = '';
  });

  $effect(() => {
    if (desktop) void pick.load();
  });
</script>

<div class="prompt-review">
  <div class="prompt-review-head">
    <h3>{title}</h3>
    <Button
      size="small"
      data-action="copy-prompt"
      disabled={loading || !prompt}
      onclick={copy}
    >
      <i class="fa-sharp-duotone fa-regular fa-copy" aria-hidden="true"></i>
      Copy
    </Button>
  </div>
  {#if desktop}<AgentPicker {pick} disabled={running} />{/if}
  {@render children?.()}
  {#if copied}<StatusText variant="ok">{copied}</StatusText>{/if}
  {#if error}<StatusText variant="error">{error}</StatusText>{/if}
  {#if running}<StatusText
      >{pick.label} is working on it. It may ask permission to open a file or
      a page.</StatusText
    >{/if}
  <TextareaInput
    class="prompt-review-text"
    mono
    readonly
    aria-label="The prompt"
    value={loading ? 'Building the prompt…' : prompt}
  />
</div>

<style>
  /* ── Prompt Review - Layout ───────────────────────────────────────────── */
  .prompt-review {
    flex: 1;
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
    min-block-size: 0;
  }

  .prompt-review-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 1rem;

    & h3 {
      margin: 0;
      font-size: var(--text-lg);
    }
  }

  .prompt-review :global(.prompt-review-text) {
    flex: 1;
    resize: none;
  }
</style>
