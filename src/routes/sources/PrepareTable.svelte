<!--
  PrepareTable — what the next Prepare builds each repo from, with its mode.
  The plan comes from the backend (`nextPrepare`); the words from
  `source-words.ts`.
-->
<script lang="ts">
  import Button from '#lib/ui/Button.svelte';
  import SelectInput from '#lib/ui/SelectInput.svelte';
  import type { RepoStatus, RepoUpdateMode } from '#lib/api/index.ts';
  import type { SourcesPage } from '#lib/state/sources-page.svelte.ts';
  import {
    currentMode,
    modeChoices,
    nextPrepareLines,
    repoTitle,
    versionText,
  } from './source-words.ts';

  let { page }: { page: SourcesPage } = $props();

  // A repo with no folder or checkout gets one line, pointing where to fix it.
  const setupHref = (repo: RepoStatus): string | null =>
    !repo.path ? '/settings' : !repo.exists ? '/setup' : null;

  // Brew schemas that don't match the site matter unless Prepare will match them.
  const schemaDrift = (repo: RepoStatus): boolean =>
    repo.id === '5etools-utils' &&
    currentMode(repo) !== 'follow' &&
    (page.schema?.status === 'ahead' || page.schema?.status === 'behind');
</script>

<section class="prepare-table">
  <h2>Prepare will use these sources the next time you run it</h2>
  <table>
    <thead>
      <tr>
        <th scope="col">Repo</th>
        <th scope="col">Version</th>
        <th scope="col">Mode</th>
        <th scope="col">Next Prepare</th>
      </tr>
    </thead>
    <tbody>
      {#each page.overview?.repos ?? [] as repo (repo.id)}
        {@const mode = currentMode(repo)}
        <tr>
          <th scope="row">{repoTitle(repo.id)}</th>
          <td
            >{versionText(
              repo.packageVersion,
              repo.commitTimestamp || null,
            )}</td
          >
          <td>
            {#if !repo.path || !repo.exists}
              —
            {:else if mode === null}
              <a href="/settings">Loads from GitHub</a>
            {:else}
              <SelectInput
                aria-label="Mode for {repoTitle(repo.id)}"
                data-action="mode-{repo.id}"
                value={mode}
                disabled={!!page.busy}
                onchange={(e) =>
                  page.setMode(repo, e.currentTarget.value as RepoUpdateMode)}
              >
                {#each modeChoices(repo.id) as choice (choice.value)}
                  <option value={choice.value}>{choice.label}</option>
                {/each}
              </SelectInput>
            {/if}
          </td>
          <td>
            <ul class="prepare-table-lines">
              {#each nextPrepareLines(repo) as line (line.text)}
                <li
                  class={[
                    'prepare-table-line',
                    line.tone === 'warn' && 'prepare-table-warn',
                  ]}
                >
                  {#if setupHref(repo)}
                    <a href={setupHref(repo)}>{line.text}</a>
                  {:else}
                    {line.text}
                  {/if}
                </li>
              {/each}
              {#if schemaDrift(repo)}
                <li class="prepare-table-line prepare-table-warn">
                  Doesn't match the site (5e wants v{page.schema
                    ?.expectedUtilsVersion}).
                  <Button
                    size="small"
                    data-action="sync-utils"
                    disabled={!!page.busy}
                    onclick={page.syncUtils}
                  >
                    Match the site
                  </Button>
                </li>
              {/if}
            </ul>
          </td>
        </tr>
      {/each}
    </tbody>
  </table>
</section>

<style>
  /* ── Prepare Table - Base ───────────────────────────────────────────────── */
  .prepare-table {
    margin-block: var(--space-12) var(--space-6);

    h2 {
      margin-block: 0 var(--space-3);
      font-size: var(--text-lg);
    }

    table {
      inline-size: 100%;
      border-collapse: collapse;
      font-size: var(--text-sm);
    }

    :is(th, td) {
      padding-block: var(--space-2);
      padding-inline: var(--space-3);
      border-block-end: 1px solid var(--border);
      text-align: start;
      vertical-align: middle;
    }
  }

  thead th {
    color: var(--text-muted);
    font-size: var(--text-xs);
    font-weight: normal;
    letter-spacing: var(--tracking-wide);
    text-transform: uppercase;
  }

  /* ── Prepare Table - Next Prepare ───────────────────────────────────────── */
  .prepare-table-lines {
    display: flex;
    flex-direction: column;
    gap: var(--space-1);
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .prepare-table-line {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2);
  }

  .prepare-table-warn {
    color: var(--warn);
  }
</style>
