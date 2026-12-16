<!--
  AnswerRoute - how to get the requests on Prepare for Foundry answered: tell
  Claude Code with the homebrew-intake skill (installed from here on the
  desktop), or download the chat edition of the skill for Claude, ChatGPT or
  Gemini. Open until the first answer is in, then one line you can reopen.
-->
<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import Button from '#lib/ui/Button.svelte';
  import StatusText from '#lib/ui/StatusText.svelte';
  import { copyText } from '#lib/clipboard.ts';
  import { downloadBlob, errorText } from '#lib/util.ts';
  import { CHAT_SKILL, skillZip } from '#lib/skill/bundle.ts';
  import { installSkill, skillInstallStatus } from '#lib/skill/install.ts';

  let {
    message,
    answered,
    desktop,
    home,
  }: {
    /** What to say to Claude Code. */
    message: string;
    /** Requests with an answer so far. */
    answered: number;
    /** The desktop app can write the skill into ~/.claude/skills. */
    desktop: boolean;
    /** The user's home folder; known on desktop only. */
    home?: string;
  } = $props();

  // Open for a first run; shut once an answer arrives, but the creator can reopen.
  let open = $state(untrack(() => answered === 0));
  let seen: number | undefined;
  $effect(() => {
    if (seen === 0 && answered > 0) open = false;
    seen = answered;
  });

  let status = $state<{ dir: string; installed: boolean; current: boolean } | null>(null);
  let installing = $state(false);
  let installError = $state('');
  let copied = $state(false);

  async function refresh() {
    if (!desktop || !home) return;
    try {
      status = await skillInstallStatus(home);
    } catch (e) {
      installError = `Couldn't read the skills folder: ${errorText(e)}`;
    }
  }
  onMount(() => void refresh());
  $effect(() => {
    // The page learns the home folder after it mounts.
    if (home) void refresh();
  });

  async function install() {
    if (!home) return;
    installing = true;
    installError = '';
    try {
      await installSkill(home);
      await refresh();
    } catch (e) {
      installError = `Not installed: ${errorText(e)}`;
    } finally {
      installing = false;
    }
  }

  const installLabel = $derived(
    status?.installed ? (status.current ? 'Installed' : 'Update skill') : 'Install skill',
  );

  async function copyLine() {
    try {
      await copyText(message);
      copied = true;
    } catch {
      copied = false;
    }
  }

  const download = () =>
    downloadBlob(skillZip(CHAT_SKILL) as BlobPart, 'homebrew-intake-chat.zip', 'application/zip');
</script>

<details class="answer-route" bind:open>
  <summary>
    {open ? 'How to answer the requests' : 'Answer the requests with Claude Code or a chat'}
  </summary>
  <div class="answer-route-body">
    <section class="answer-route-part" aria-label="Claude Code">
      <h2>Claude Code</h2>
      <p>
        With the homebrew-intake skill installed, tell Claude Code:
        <code class="answer-route-line">{message}</code>
        <Button size="small" variant="text" data-action="copy-agent-line" onclick={copyLine}
          >{copied ? 'Copied' : 'Copy'}</Button
        >
      </p>
      <p class="answer-route-muted">
        While the manager is open, it plans the run, answers each request, checks its answers and fixes what
        fails by itself; this page updates as it goes. Review below and decide; it can accept for you only when
        you tell it what to accept.
      </p>
      {#if desktop}
        <p>
          <Button
            size="small"
            data-action="install-skill"
            disabled={installing || !home || (status?.installed && status.current)}
            onclick={install}>{installing ? 'Installing…' : installLabel}</Button
          >
          {#if status}<span class="answer-route-muted">{status.dir}</span>{/if}
        </p>
        {#if installError}<StatusText as="p" variant="error">{installError}</StatusText>{/if}
      {/if}
    </section>

    <section class="answer-route-part" aria-label="A chat">
      <h2>A chat in Claude, ChatGPT or Gemini</h2>
      <p>
        <Button size="small" data-action="download-skill" onclick={download}
          >Download skill for Claude, ChatGPT, Gemini</Button
        >
        Upload it once, then paste each request into a chat and paste the answer back below.
      </p>
      <ul class="answer-route-uploads">
        <li><strong>Claude:</strong> Customize → Skills</li>
        <li><strong>ChatGPT:</strong> Plugins → Skills</li>
        <li><strong>Gemini:</strong> Skills</li>
      </ul>
    </section>
  </div>
</details>

<style>
  /* ── Answer Route - Base ───────────────────────────────────────────────── */
  .answer-route {
    margin-block-end: var(--space-3);
    padding-block: var(--space-2);
    padding-inline: var(--space-4);
    border: 1px solid var(--border);
    border-radius: var(--radius-sm);
    background: var(--bg-panel);
    font-size: var(--text-sm);

    & summary {
      font-weight: var(--font-weight-medium);
      cursor: pointer;
    }
  }

  .answer-route-body {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(20rem, 1fr));
    gap: var(--space-4);
    margin-block-start: var(--space-2);
  }

  .answer-route-part {
    display: grid;
    align-content: start;
    gap: var(--space-2);

    & h2 {
      margin: 0;
      font-size: var(--text-base);
    }

    & p {
      margin: 0;
    }
  }

  .answer-route-muted {
    color: var(--text-muted);
    font-size: var(--text-xs);
  }

  .answer-route-uploads {
    margin: 0;
    padding-inline-start: var(--space-5);
  }
</style>
