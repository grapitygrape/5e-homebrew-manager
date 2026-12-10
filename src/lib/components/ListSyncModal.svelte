<!--
  ListSyncModal - "Sync with the site…" on the Lists page.

  The Site Browser syncs saved pinned lists on its own. Any other browser
  needs the deploy module "List sync" and these two values typed into the
  site's Settings (group "Homebrew Manager"). New key stops browsers holding
  the old one. docs/LISTS-PLAN.md, Y4.
-->
<script lang="ts">
  import Button from '#lib/ui/Button.svelte';
  import Modal from '#lib/ui/Modal.svelte';
  import { getListSyncKey, newListSyncKey, type ListSyncKey } from '#lib/api/index.ts';
  import { copyText } from '#lib/clipboard.ts';

  interface Props {
    onclose: () => void;
  }

  let { onclose }: Props = $props();

  let sync = $state<ListSyncKey | null>(null);
  let error = $state('');
  let busy = $state(false);
  let copied = $state('');

  $effect(() => {
    getListSyncKey()
      .then((k) => (sync = k))
      .catch((e) => (error = (e as Error).message));
  });

  async function copy(what: 'key' | 'address') {
    if (!sync) return;
    await copyText(sync[what]);
    copied = what;
  }

  async function replace() {
    if (!confirm('Make a new key? Browsers using the old one stop syncing until you type the new one in.')) return;
    busy = true;
    try {
      sync = await newListSyncKey();
      copied = '';
    } catch (e) {
      error = (e as Error).message;
    } finally {
      busy = false;
    }
  }
</script>

{#snippet footer()}
  <Button variant="primary" onclick={onclose}>Done</Button>
{/snippet}

<Modal title="Sync with the site" {onclose} size="small" {footer}>
  <div class="list-sync">
    <p>
      The Site Browser keeps the site's saved pinned lists in step with these lists by itself. To sync another browser,
      turn on the deploy module <strong>List sync</strong> and publish. Then, in that browser, open the site's
      Settings and type these into <strong>Homebrew Manager</strong>.
    </p>
    {#if sync}
      <dl class="list-sync-values">
        <dt>List sync key</dt>
        <dd>
          <code data-field="sync-key">{sync.key}</code>
          <Button size="small" data-action="copy-sync-key" onclick={() => void copy('key')}
            >{copied === 'key' ? 'Copied' : 'Copy'}</Button
          >
        </dd>
        <dt>Manager address</dt>
        <dd>
          <code data-field="sync-address">{sync.address}</code>
          <Button size="small" data-action="copy-sync-address" onclick={() => void copy('address')}
            >{copied === 'address' ? 'Copied' : 'Copy'}</Button
          >
        </dd>
      </dl>
      <p class="list-sync-muted">
        The browser has to reach that address, so sync works on your network but not away from it. A site on https
        can't call a manager on plain http. Ten wrong keys in a minute shut syncing off for a minute.
      </p>
      <div>
        <Button disabled={busy} data-action="new-sync-key" onclick={() => void replace()}>New key</Button>
      </div>
    {:else if error}
      <p class="list-sync-bad">{error}</p>
    {:else}
      <p class="list-sync-muted">Getting the key…</p>
    {/if}
  </div>
</Modal>

<style>
  /* ── List sync - Layout ─────────────────────────────────────────────────── */
  .list-sync {
    display: flex;
    flex-direction: column;
    gap: 0.75rem;

    p {
      margin: 0;
    }
  }

  .list-sync-values {
    display: grid;
    grid-template-columns: max-content 1fr;
    align-items: center;
    gap: 0.5rem 1rem;
    margin: 0;

    dt {
      color: var(--text-muted);
      font-size: var(--text-sm);
    }

    dd {
      display: flex;
      align-items: center;
      gap: 0.5rem;
      margin: 0;
    }

    code {
      font-size: var(--text-base);
      user-select: all;
    }
  }

  /* ── List sync - Status text ────────────────────────────────────────────── */
  .list-sync-muted {
    font-size: var(--text-xs);
    color: var(--text-muted);
  }

  .list-sync-bad {
    color: var(--danger);
  }
</style>
