<!--
  WaitingCall - a request with no answer yet, on the Prepare for Foundry and
  Build New Source pages: what it asks about, "Copy prompt" to paste it into a chat (and a
  "send to…" menu beside it: copy, or open Claude, ChatGPT or Gemini with the
  prompt, lib/intake-send.ts), and a box for the chat's whole answer, kept as
  the request's reply and checked. The box also takes a dropped .json, .md or
  .txt file. After a copy or send, the box gets focus and a line says what
  happens next.
  The Claude Code skill answers the same requests without this box.
-->
<script lang="ts">
  import { tick } from 'svelte';
  import Button from '#lib/ui/Button.svelte';
  import Menu, { type MenuItem } from '#lib/ui/Menu.svelte';
  import { SEND_PROVIDERS, type SendProvider } from '#lib/intake-send.ts';
  import StatusText from '#lib/ui/StatusText.svelte';
  import TextareaInput from '#lib/ui/TextareaInput.svelte';
  import { plural } from '#lib/util.ts';
  import type { IntakeCallMeta } from '#lib/engine/intake/index.ts';

  let {
    call,
    names: shownNames,
    noun = 'record',
    error,
    disabled = false,
    oncopy,
    onsend,
    onsave,
  }: {
    call: IntakeCallMeta;
    /** What the request asks about, when not the call's records (a build request's sections). */
    names?: string[];
    /** What `names` are called, for the count. */
    noun?: string;
    /** Why the last paste wasn't kept. */
    error?: string;
    disabled?: boolean;
    oncopy: () => void;
    /** Open a chat provider with the prompt (filled in, or copied to paste). */
    onsend: (provider: SendProvider) => void;
    /** Keep the pasted text as this request's answer. */
    onsave: (text: string) => void;
  } = $props();

  let value = $state('');
  let box = $state<HTMLElement>();
  let prompted = $state(false);
  let dropError = $state('');
  let over = $state(false);

  // The next step is pasting the reply, so put the cursor there.
  async function afterPrompt() {
    prompted = true;
    await tick();
    box?.querySelector('textarea')?.focus();
  }
  const copy = () => {
    oncopy();
    void afterPrompt();
  };
  const send = (provider: SendProvider) => {
    onsend(provider);
    void afterPrompt();
  };

  const REPLY_FILE = /\.(json|md|txt)$/i;
  async function drop(e: DragEvent) {
    e.preventDefault();
    over = false;
    // Not while a check or plan is running.
    if (disabled) return;
    const f = e.dataTransfer?.files?.[0];
    if (!f) return;
    if (!REPLY_FILE.test(f.name)) {
      dropError = 'Drop a .json, .md or .txt file.';
      return;
    }
    dropError = '';
    let text: string;
    try {
      text = await f.text();
    } catch (err) {
      dropError = `Couldn't read ${f.name}: ${err instanceof Error ? err.message : String(err)}`;
      return;
    }
    // The same save as a paste.
    onsave(text);
  }

  const names = $derived(shownNames ?? call.records.map((r) => r.key.name));
  const sendItems: MenuItem[] = [
    { label: 'Copy prompt', action: 'copy', icon: 'fa-copy', onselect: copy },
    ...SEND_PROVIDERS.map((p, i) => ({
      label: `Open in ${p.label}`,
      action: `send-${p.id}`,
      icon: 'fa-arrow-up-right-from-square',
      divider: i === 0,
      title: p.prefill
        ? `A new ${p.label} chat with the prompt filled in (copied instead when it's too long for a link)`
        : `Copies the prompt and opens ${p.label} to paste it`,
      onselect: () => send(p.id),
    })),
  ];
</script>

<details class="waiting-call">
  <summary>
    <span class="waiting-call-label">{call.label}</span>
    <span class="waiting-call-meta"
      >{names.length} {plural(names.length, noun)}{call.promptTokens
        ? ` · about ${Math.round(call.promptTokens / 1000)}k tokens`
        : ''}</span
    >
  </summary>
  <div class="waiting-call-body">
    <p class="waiting-call-names">{names.join(', ')}</p>
    <div class="waiting-call-actions">
      <Button size="small" onclick={copy}>Copy prompt</Button>
      <Menu items={sendItems} label="Send the prompt to…" />
      <span class="waiting-call-hint">Paste it into a chat with Claude (or another capable model), then paste the whole answer here.</span>
    </div>
    {#if prompted}
      <StatusText as="p">Paste the reply here; it's checked as soon as it's saved.</StatusText>
    {/if}
    <div
      bind:this={box}
      class="waiting-call-drop"
      class:waiting-call-drop-over={over}
      data-action="drop-reply"
      role="group"
      ondragover={(e) => {
        e.preventDefault();
        over = !disabled;
      }}
      ondragleave={() => (over = false)}
      ondrop={drop}
    >
      <TextareaInput
        bind:value
        mono
        rows={4}
        placeholder="Paste the answer here, or drop a .json, .md or .txt file"
        aria-label="Answer for {call.label}"
      />
    </div>
    {#if dropError}<StatusText as="p" variant="error">{dropError}</StatusText>{/if}
    {#if error}<StatusText as="p" variant="error">{error}</StatusText>{/if}
    <div class="waiting-call-actions">
      <Button size="small" variant="primary" disabled={disabled || !value.trim()} onclick={() => onsave(value)}
        >Keep and check</Button
      >
    </div>
  </div>
</details>

<style>
  /* ── Waiting Call - Base ───────────────────────────────────────────────── */
  .waiting-call {
    border-block-end: 1px solid var(--border);

    & summary {
      display: flex;
      flex-wrap: wrap;
      align-items: baseline;
      gap: var(--space-2);
      padding-block: var(--space-2);
      cursor: pointer;
    }
  }

  .waiting-call-label {
    font-weight: var(--font-weight-medium);
  }

  .waiting-call-meta,
  .waiting-call-hint,
  .waiting-call-names {
    color: var(--text-muted);
    font-size: var(--text-xs);
  }

  .waiting-call-body {
    display: grid;
    gap: var(--space-2);
    padding-block-end: var(--space-3);

    & p {
      margin: 0;
    }
  }

  .waiting-call-drop {
    border-radius: var(--radius-sm);
    outline: 2px dashed transparent;
    outline-offset: 2px;
  }

  .waiting-call-drop-over {
    outline-color: var(--gold);
  }

  .waiting-call-actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2);
  }
</style>
