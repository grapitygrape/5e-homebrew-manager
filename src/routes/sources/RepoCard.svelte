<!--
  RepoCard — one repository's git details under Advanced in `/sources`:
  commit, ahead/behind and working tree, switching to an exact ref, and the
  rollbacks. Modes live in PrepareTable.
-->
<script lang="ts">
  import Badge from '#lib/ui/Badge.svelte';
  import Button from '#lib/ui/Button.svelte';
  import Card from '#lib/ui/Card.svelte';
  import SelectInput from '#lib/ui/SelectInput.svelte';
  import TextInput from '#lib/ui/TextInput.svelte';
  import type { RepoStatus } from '#lib/api/index.ts';
  import {
    formatGitDateTime,
    formatGitDay,
    type SourcesPage,
  } from '#lib/state/sources-page.svelte.ts';
  import { plural } from '#lib/util.ts';

  interface Props {
    repo: RepoStatus;
    page: SourcesPage;
  }

  let { repo, page }: Props = $props();

  const offPin = $derived(
    repo.lock.locked && !repo.atPinnedCommit && !!repo.lock.pinnedCommit,
  );
  const homebrewAhead = $derived(
    repo.id === '5e-homebrew' && (page.schema?.homebrewCommitsAfter5e ?? 0) > 0,
  );
</script>

<Card class="repo-card">
  <div class="repo-card-head">
    <div>
      <h3>{repo.label}</h3>
      {#if repo.path}
        <code class="repo-path">{repo.path}</code>
      {/if}
    </div>
  </div>

  {#if !repo.path}
    <p class="repo-missing">
      Not set. Choose its folder in <a href="/settings">Settings</a>.
    </p>
  {:else if !repo.exists}
    <p class="repo-missing">
      No git checkout in that folder. Download it from
      <a href="/setup">Setup</a>.
    </p>
  {:else}
    <dl class="repo-facts">
      <div class="repo-fact">
        <dt>Commit</dt>
        <dd class="repo-fact-value">{formatGitDay(repo.commitTimestamp)}</dd>
        <dd
          class="repo-fact-sub"
          title={formatGitDateTime(repo.commitTimestamp)}
        >
          {repo.commitSubject} · <code>{repo.commit}</code>
        </dd>
      </div>

      <div class="repo-fact">
        <dt>Your copy</dt>
        <dd class="repo-fact-value">
          {#if repo.behindCount}
            {repo.behindCount}
            {plural(repo.behindCount, 'commit', 'commits')} behind
          {:else}
            Up to date
          {/if}
        </dd>
        <dd class="repo-fact-sub">
          {repo.aheadCount
            ? `${repo.aheadCount} local ${plural(repo.aheadCount, 'commit', 'commits')} ahead`
            : 'As of the last fetch'}
        </dd>
      </div>

      <div class="repo-fact">
        <dt>Working tree</dt>
        <dd class="repo-fact-value">
          {#if repo.dirtyFiles.length}
            <Badge
              variant="warning"
              title={repo.dirtyFiles.slice(0, 20).join('\n')}
            >
              {repo.dirtyFiles.length} changed
            </Badge>
          {:else}
            Clean
          {/if}
        </dd>
      </div>
    </dl>

    <div class="repo-card-foot">
      <div class="ref-switcher">
        <SelectInput
          aria-label="Recent tags for {repo.label}"
          bind:value={page.tagChoice[repo.id]}
          disabled={!!page.busy || !repo.recentTags.length}
        >
          <option value="">
            {repo.recentTags.length ? 'Pick a tag…' : 'No tags'}
          </option>
          {#each repo.recentTags as tag (tag.name)}
            <option value={tag.name}>
              {tag.name} · {formatGitDay(tag.timestamp)}
            </option>
          {/each}
        </SelectInput>
        <TextInput
          aria-label="Custom ref for {repo.label}"
          placeholder="or branch / tag / commit"
          bind:value={page.customRef[repo.id]}
          disabled={!!page.busy}
        />
        <Button
          disabled={!!page.busy || !page.targetRefFor(repo)}
          onclick={() => page.checkout(repo)}
        >
          Switch now and pin
        </Button>
      </div>

      {#if offPin}
        <Button
          size="small"
          data-action="roll-back"
          disabled={!!page.busy}
          onclick={() => page.rollBack(repo)}
        >
          Roll back to {repo.lock.pinnedCommit}
        </Button>
      {/if}
      {#if homebrewAhead}
        <Button
          size="small"
          data-action="sync-homebrew"
          disabled={!!page.busy}
          onclick={page.syncHomebrew}
        >
          Roll back to 5e's date
        </Button>
      {/if}
    </div>
  {/if}
</Card>

<style>
  .repo-card-head {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: var(--space-2);

    h3 {
      margin: 0;
      font-size: var(--text-lg);
    }
  }

  .repo-path {
    color: var(--text-faint);
    font-size: var(--text-xs);
  }

  .repo-missing {
    margin: 0;
    color: var(--danger);
    font-size: var(--text-sm);
  }

  /* ── Repos - Facts ──────────────────────────────────────────────────────── */
  .repo-facts {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(11rem, 1fr));
    gap: var(--space-4) var(--space-6);
    margin: 0;

    dt {
      color: var(--text-muted);
      font-size: var(--text-xs);
      letter-spacing: var(--tracking-wide);
      text-transform: uppercase;
    }

    dd {
      margin: 0;
    }
  }

  .repo-fact-value {
    margin-block-start: var(--space-1);
    overflow-wrap: anywhere;
  }

  .repo-fact-sub {
    color: var(--text-faint);
    font-size: var(--text-xs);
  }

  /* ── Repos - Ref Switcher ───────────────────────────────────────────────── */
  .repo-card-foot {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2) var(--space-4);
    padding-block-start: var(--space-4);
    border-block-start: 1px solid var(--border);
  }

  .ref-switcher {
    display: grid;
    flex: 1 1 32rem;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) auto;
    gap: var(--space-2);
    align-items: center;
  }

  @media (max-width: 720px) {
    .ref-switcher {
      grid-template-columns: 1fr;
    }
  }
</style>
