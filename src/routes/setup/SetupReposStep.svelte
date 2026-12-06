<!--
  SetupReposStep — Step 1: GitHub URLs for the source repositories. The image
  repos can skip the download and have the site load them from GitHub.
-->
<script lang="ts">
  import StatusText from '#lib/ui/StatusText.svelte';
  import TextInput from '#lib/ui/TextInput.svelte';
  import { SOURCE_REPOS } from '#lib/data/index.ts';
  import type { SetupDraft } from '#lib/api/index.ts';
  import type { SetupPage } from '#lib/state/setup-page.svelte.ts';

  interface Props {
    page: SetupPage;
    draft: SetupDraft;
  }

  let { page, draft }: Props = $props();
</script>

{#if page.defaultsError}
  <StatusText as="p" class="setup-note" variant="warning">
    Couldn't fetch the default repo links ({page.defaultsError}). Enter them
    below.
  </StatusText>
{/if}

<p class="setup-intro">The GitHub repos to download.</p>
{#each SOURCE_REPOS as r (r.id)}
  <div class="setup-field">
    <label for="url-{r.id}">
      {r.label}{#if !r.required}<span class="setup-optional"> (optional)</span
        >{/if}
    </label>
    <div class="setup-url-row">
      <TextInput
        id="url-{r.id}"
        bind:value={draft.repos[r.id].url}
        placeholder={r.hint}
        spellcheck="false"
        autocomplete="off"
        onchange={() => page.inspect(r.id)}
      />
      {#if r.downloadable}
        <label class="setup-download-toggle">
          <input type="checkbox" bind:checked={draft.repos[r.id].download} />
          Download
        </label>
      {/if}
    </div>
  </div>
{/each}

<style>
  .setup-optional {
    margin-left: var(--space-1);
    color: var(--text-faint);
  }

  /* ── Setup Repos - Download Toggle ──────────────────────────────────────── */
  .setup-url-row {
    display: flex;
    align-items: center;
    gap: var(--hm-space-2-5);

    & :global(.text-input) {
      flex: 1;
      min-inline-size: 0;
    }
  }

  /* The setup page's field labels are blocks with a bottom margin. */
  .setup-download-toggle {
    display: flex;
    flex-shrink: 0;
    align-items: center;
    gap: var(--hm-space-1-5);
    margin-block-end: 0;
    font-size: var(--text-sm);
    color: var(--text-muted);
  }
</style>
