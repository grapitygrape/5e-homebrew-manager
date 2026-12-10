<!--
  ListRollModal - "Roll…" on the Lists page.

  Pick some entries at random from the open list (engine/list-roll.ts): a
  table by its ranges, other lists by their counts, with or without repeats.
  Roll again as often as you like; Save as new list keeps the last picks.
-->
<script lang="ts">
  import Button from '#lib/ui/Button.svelte';
  import Modal from '#lib/ui/Modal.svelte';
  import TextInput from '#lib/ui/TextInput.svelte';
  import { importShop } from '#lib/api/index.ts';
  import { rollFromList } from '#lib/engine/list-roll.ts';
  import { fileTypeFor, isTextRow, type ListEntry, type ShopFile } from '#lib/engine/shop-list.ts';

  interface Props {
    list: ShopFile;
    onsaved: (file: string) => void;
    onclose: () => void;
  }

  let { list, onsaved, onclose }: Props = $props();

  let count = $state('1');
  let repeats = $state(false);
  let picks = $state<ListEntry[] | null>(null);
  let name = $state('');
  let saving = $state(false);
  let error = $state('');

  const n = $derived(Number(count));
  const canRoll = $derived(Number.isInteger(n) && n >= 1 && list.items.length > 0);

  function roll() {
    picks = rollFromList(list, n, { repeats, rng: Math.random });
    name ||= `${list.name} roll`;
  }

  const label = (e: ListEntry) => (isTextRow(e) ? e.text : (e.name ?? e.h));

  async function save() {
    if (!picks) return;
    saving = true;
    error = '';
    try {
      const made = await importShop(
        { fileType: fileTypeFor(list.kind), kind: list.kind, name: name.trim(), items: picks },
        name.trim() || `${list.name} roll`,
      );
      onsaved(made.file);
    } catch (e) {
      error = (e as Error).message;
    } finally {
      saving = false;
    }
  }
</script>

{#snippet footer()}
  <Button onclick={onclose}>Close</Button>
  <Button data-action="save-roll" disabled={!picks?.length || !name.trim() || saving} onclick={() => void save()}
    >{saving ? 'Saving…' : 'Save as new list'}</Button
  >
  <Button variant="primary" data-action="roll" disabled={!canRoll} onclick={roll}
    >{picks ? 'Roll again' : 'Roll'}</Button
  >
{/snippet}

<Modal title="Roll from {list.name}" {onclose} size="small" {footer}>
  <div class="list-roll">
    <div class="list-roll-options">
      <label>
        How many
        <TextInput bind:value={count} inputmode="numeric" data-field="roll-count" aria-label="How many to pick" />
      </label>
      <label>
        <input type="checkbox" bind:checked={repeats} data-field="roll-repeats" />
        The same entry can come up again
      </label>
    </div>
    {#if picks}
      {#if picks.length}
        <ul class="list-roll-picks" data-field="picks">
          {#each picks as e, i (i)}
            <li>{label(e)}{#if !isTextRow(e) && list.kind !== 'table' && e.c > 1}&nbsp;×{e.c}{/if}</li>
          {/each}
        </ul>
        <label class="list-roll-name">
          Save as
          <TextInput bind:value={name} aria-label="New list name" />
        </label>
      {:else}
        <p class="list-roll-muted">Nothing to pick from.</p>
      {/if}
    {/if}
    {#if error}<p class="list-roll-bad">{error}</p>{/if}
  </div>
</Modal>

<style>
  /* ── List roll - Layout ─────────────────────────────────────────────────── */
  .list-roll {
    display: flex;
    flex-direction: column;
    gap: 0.75rem;

    p {
      margin: 0;
    }
  }

  .list-roll-options {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 1rem;

    label {
      display: flex;
      align-items: center;
      gap: 0.5rem;
    }
  }

  .list-roll-name {
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
  }

  /* ── List roll - Picks ──────────────────────────────────────────────────── */
  .list-roll-picks {
    max-block-size: 16rem;
    margin: 0;
    padding-inline-start: 1.25rem;
    overflow-y: auto;
  }

  .list-roll-muted {
    font-size: var(--text-xs);
    color: var(--text-muted);
  }

  .list-roll-bad {
    color: var(--danger);
  }
</style>
