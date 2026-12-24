<!--
  ChecksPanel — submission lint + collisions for the document in the Parser.
  POSTs the editor text to /api/lint (so formatting checks see the real
  text), with the file name used for the repo's naming rules. The name comes
  from ?file= when the Parser was opened from the Files view, and is editable
  for pasted content.

  The repo checks lead, `children` (the Parser's schema and link issues)
  follow, and the file name and the repo folder the lint suggests close the
  panel as a Submission section, since they say where the file goes rather
  than what's wrong with it. Children draw their own inline padding.
-->
<script lang="ts">
  import type { Snippet } from 'svelte';
  import type { LintReport, Collision } from '#lib/engine/audit/index.ts';
  import { lintText } from '#lib/api/index.ts';
  import CheckIssueList from './CheckIssueList.svelte';
  import StatusText from '#lib/ui/StatusText.svelte';
  import TextInput from '#lib/ui/TextInput.svelte';

  let {
    raw,
    file = '',
    run = 0,
    children,
  }: {
    raw: string;
    file?: string;
    /** A new number runs the checks again on the same text. */
    run?: number;
    children?: Snippet;
  } = $props();

  let name = $state('');
  $effect.pre(() => {
    name = file || 'Author; Title.json';
  });

  let result = $state<{ lint: LintReport; collisions: Collision[] } | null>(
    null,
  );
  let error = $state('');
  let seq = 0;

  // Asked for again: show it checking, as the answer may well be the same.
  $effect(() => {
    if (!run) return;
    result = null;
    error = '';
  });

  $effect(() => {
    void run;
    const file = name;
    const text = raw;
    const mine = ++seq;
    const t = setTimeout(async () => {
      try {
        const next = await lintText(file, text);
        if (mine !== seq) return;
        result = next;
        error = '';
      } catch (e) {
        if (mine === seq) error = (e as Error).message;
      }
    }, 250);
    return () => clearTimeout(t);
  });

  // The "folder" rule is advice on where to submit, shown under Submission.
  const folderIssue = $derived(
    result?.lint.issues.find((i) => i.rule === 'folder'),
  );
  const listed = $derived(
    result?.lint.issues.filter((i) => i.rule !== 'folder') ?? [],
  );
</script>

<div class="checks-panel">
  <section class="checks-section" aria-labelledby="checks-repo">
    <h3 class="checks-heading" id="checks-repo">Homebrew repo checks</h3>
    {#if error}
      <StatusText as="div" variant="error">Lint failed — {error}</StatusText>
    {:else if result}
      <div class="sum">
        <StatusText variant={result.lint.totals.errors ? 'error' : 'ok'}
          >{result.lint.totals.errors} CI
          {result.lint.totals.errors === 1 ? 'failure' : 'failures'}</StatusText
        >
        ·
        <StatusText
          variant={result.lint.totals.warnings ? 'warning' : 'default'}
          >{result.lint.totals.warnings}
          {result.lint.totals.warnings === 1
            ? 'warning'
            : 'warnings'}</StatusText
        >
        ·
        <StatusText variant={result.collisions.length ? 'error' : 'ok'}
          >{result.collisions.length}
          {result.collisions.length === 1
            ? 'collision'
            : 'collisions'}</StatusText
        >
      </div>
      <CheckIssueList
        issues={listed}
        collisions={result.collisions}
        showFiles
      />
    {:else}
      <StatusText as="div">Checking…</StatusText>
    {/if}
  </section>

  {@render children?.()}

  <section
    class="checks-section submission"
    aria-labelledby="checks-submission"
  >
    <h3 class="checks-heading" id="checks-submission">Homebrew repo submission checks</h3>
    <label class="fname">
      File name
      <TextInput bind:value={name} aria-label="File name to lint against" />
    </label>
    <div class="fname">
      Repo folder
      <span class="folder">
        {folderIssue?.message ?? 'No folder suggestion for this file yet.'}
      </span>
    </div>
  </section>
</div>

<style>
  .checks-panel {
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
    padding-block: 0.5rem 1rem;
    font-size: var(--text-xs);
  }
  .checks-section {
    display: flex;
    flex-direction: column;
    gap: 0.625rem;
    padding-inline: 0.875rem;
  }
  .fname {
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
    color: var(--text-muted);
  }
  .checks-heading {
    margin: 0;
    font-size: var(--text-xs);
    font-weight: normal;
    text-transform: uppercase;
    letter-spacing: var(--tracking-wide);
    color: var(--text-faint);
  }
  .sum {
    display: flex;
    flex-wrap: wrap;
    gap: 0.375rem;
  }

  /* ── Checks - Submission ────────────────────────────────────────────────── */
  .submission {
    padding-block-start: 0.75rem;
    border-block-start: 1px solid var(--border);
  }
  .folder {
    color: var(--text-main);
  }
</style>
