<!--
  DiffLines - the changed lines of two texts (engine/intake/apply-file.ts
  lineDiff). The sign says removed or added without the colour.
-->
<script lang="ts">
  let { lines }: { lines: string[] } = $props();

  const KINDS: Record<string, string> = { '-': 'removed', '+': 'added' };
</script>

<pre class="diff-lines">{#each lines as line, i (i)}<span
      class={['diff-line', KINDS[line[0]] && `diff-line-${KINDS[line[0]]}`]}
      >{line}</span
    >{/each}</pre>

<style>
  .diff-lines {
    margin-block: 0.25rem 0;
    margin-inline: 0;
    padding-block: 0.375rem;
    font-size: var(--text-xs);
    white-space: pre-wrap;
    overflow-wrap: anywhere;
    background: var(--bg-field);
    border-radius: var(--radius-sm);
  }

  .diff-line {
    --line-tone: transparent;

    display: block;
    padding-inline: 0.75rem;
    background: color-mix(in oklab, var(--line-tone) 16%, transparent);
  }

  .diff-line-removed {
    --line-tone: var(--danger);
  }

  .diff-line-added {
    --line-tone: var(--ok);
  }
</style>
