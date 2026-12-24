<!--
  ListSendModal - "Send to Foundry" on the Lists page.

  Pick a world (when more than one is connected), a target the bridge offers
  for this kind of list, and a mode. Check asks the bridge for a dry run and
  shows its plan; Send runs it, asking first when Replace would change or
  remove things (engine/foundry/list-send.ts). The bridge does the matching
  and importing (foundry-homebrew-bridge/scripts/list-send.js); this only
  asks and lays out the answer. What landed is kept and what failed listed.
-->
<script lang="ts">
  import { onDestroy } from 'svelte';
  import Button from '#lib/ui/Button.svelte';
  import Modal from '#lib/ui/Modal.svelte';
  import SelectInput from '#lib/ui/SelectInput.svelte';
  import ListTargetTable from './ListTargetTable.svelte';
  import { getListTargets, sendListToFoundry, type ListSendResult } from '#lib/api/index.ts';
  import { foundry } from '#lib/state/foundry.svelte.ts';
  import type { ListSendMode, ListTarget } from '#lib/engine/foundry/types.ts';
  import {
    LIST_SEND_FEATURES,
    creatableTargets,
    importsMissing,
    isNewTarget,
    oneClientPerWorld,
    sendConfirm,
    tableForFoundry,
  } from '#lib/engine/foundry/list-send.ts';
  import type { ShopFile } from '#lib/engine/shop-list.ts';
  import { formatValue } from '#lib/engine/index.ts';
  import { formatNumber, plural } from '#lib/util.ts';

  interface Props {
    file: string;
    list: ShopFile;
    onclose: () => void;
  }

  let { file, list, onclose }: Props = $props();

  const AS_NOTES: Record<string, string> = { scroll: 'as a scroll', service: 'as a service' };
  /** After this long a send says it's still going, so a big list doesn't look stuck. */
  const SLOW_MS = 10_000;

  const feature = $derived(LIST_SEND_FEATURES[list.kind]);
  const worlds = $derived(
    oneClientPerWorld(foundry.status.clients.filter((c) => !!feature && (c.features ?? []).includes(feature))),
  );
  let clientId = $state('');
  let targets = $state<ListTarget[] | null>(null);
  let targetUuid = $state('');
  /**
   * Where what the world lacks gets imported: an encounter's or activity's
   * creatures ('' is the world directory) or a spell list's spells ('' leaves
   * them unlinked).
   */
  let importTo = $state('');
  let mode = $state<ListSendMode>('add');
  // A table is always rebuilt to match the list.
  let checked = $state<ListSendResult | null>(null);
  let result = $state<ListSendResult | null>(null);
  let confirming = $state<string | null>(null);
  let working = $state<'' | 'targets' | 'check' | 'send'>('');
  let slow = $state(false);
  let error = $state('');
  let slowTimer: ReturnType<typeof setTimeout> | undefined;

  onDestroy(() => clearTimeout(slowTimer));

  // One world is picked for you; a gone world drops its choice.
  $effect(() => {
    if (!worlds.some((w) => w.clientId === clientId)) clientId = worlds.length === 1 ? worlds[0].clientId : '';
  });

  $effect(() => {
    const id = clientId;
    targets = null;
    targetUuid = '';
    if (id) void loadTargets(id);
  });

  const target = $derived(targets?.find((t) => t.uuid === targetUuid));
  // A roll table is always rebuilt to match the list, whatever kind of list it is.
  const toTable = $derived(list.kind === 'table' || target?.kind === 'rolltable');
  const sendMode = $derived<ListSendMode>(toTable ? 'replace' : mode);
  const destinations = $derived(
    (targets ?? []).filter((t) => (t.kind === 'folder' || t.kind === 'pack') && !t.blocked && !isNewTarget(t.uuid)),
  );
  // A bridge that can make targets on send gets New buttons, for what it and its world can make.
  const creatable = $derived(
    creatableTargets(list.kind, foundry.status.clients.find((c) => c.clientId === clientId)?.features ?? []),
  );
  const missing = $derived(target ? importsMissing(target.kind) : null);
  const outdated = $derived(
    !worlds.length && foundry.status.clients.length > 0
      ? 'The bridge module in the connected world is too old to take this kind of list. Deploy it from Settings, then reload the world.'
      : '',
  );

  async function loadTargets(id: string) {
    working = 'targets';
    error = '';
    try {
      const found = await getListTargets(id, list.kind);
      if (id === clientId) targets = found;
    } catch (e) {
      error = (e as Error).message;
    } finally {
      working = '';
    }
  }

  /** A new target or mode makes the last check stale. */
  function reset() {
    checked = null;
    result = null;
    confirming = null;
    error = '';
  }

  async function run(dryRun: boolean) {
    if (!target) return;
    working = dryRun ? 'check' : 'send';
    error = '';
    slow = false;
    slowTimer = setTimeout(() => (slow = true), SLOW_MS);
    try {
      const into = missing ? importTo || undefined : undefined;
      // Any list sent to a roll table goes with its rows' ranges and a formula, one each as likely.
      const sent = target.kind === 'rolltable' ? tableForFoundry(list) : list;
      const newName = isNewTarget(target.uuid) ? target.name : undefined;
      const answer = await sendListToFoundry(clientId, file, sent, target.uuid, sendMode, dryRun, into, newName);
      if (dryRun) checked = answer;
      else result = answer;
    } catch (e) {
      error = (e as Error).message;
    } finally {
      clearTimeout(slowTimer);
      working = '';
      slow = false;
      confirming = null;
    }
  }

  function send() {
    if (!checked || !target) return;
    const ask = confirming ? null : sendConfirm(checked.plan, sendMode, target);
    if (ask) confirming = ask;
    else void run(false);
  }

  const plan = $derived((result ?? checked)?.plan ?? null);
  const nothingToDo = $derived(!!plan && !plan.add.length && !plan.update.length && !plan.remove.length);
</script>

{#snippet footer()}
  {#if result}
    <Button variant="primary" onclick={onclose}>Done</Button>
  {:else}
    <Button onclick={onclose}>Cancel</Button>
    <Button
      data-action="check-send"
      disabled={!target || target.blocked || !!working}
      onclick={() => void run(true)}>{working === 'check' ? 'Checking…' : 'Check'}</Button
    >
    <Button
      variant="primary"
      data-action={confirming ? 'confirm-send' : 'send-list'}
      disabled={!checked || nothingToDo || !!working}
      title={checked ? undefined : 'Check first, to see what the send would do'}
      onclick={send}
      >{working === 'send' ? 'Sending…' : confirming ? 'Yes, send' : 'Send'}</Button
    >
  {/if}
{/snippet}

<Modal title="Send to Foundry" {onclose} {footer}>
  <div class="list-send">
    <p class="list-send-muted">{list.name} &middot; {formatNumber(list.items.length)} {plural(list.items.length, 'entry', 'entries')}</p>

    {#if !foundry.status.clients.length}
      <p class="list-send-muted">
        No Foundry world is connected. Open a world with the Homebrew Manager Bridge module enabled; this updates on its own.
      </p>
    {:else if outdated}
      <p class="list-send-bad">{outdated}</p>
    {:else}
      {#if worlds.length > 1}
        <label class="list-send-field">
          World
          <SelectInput bind:value={clientId} data-field="world">
            <option value="">Choose a world.</option>
            {#each worlds as w (w.clientId)}
              <option value={w.clientId}>{w.world}</option>
            {/each}
          </SelectInput>
        </label>
      {/if}

      <div class="list-send-field list-send-target">
        <span>Send to</span>
        <ListTargetTable
          {targets}
          bind:value={targetUuid}
          loading={working === 'targets'}
          label="Where to send it"
          onpick={reset}
          {creatable}
          defaultName={list.name}
          oncreate={(t) => (targets = [...(targets ?? []), t])}
        />
      </div>
      {#if target?.reason}<p class="list-send-bad">{target.reason}</p>{/if}
      {#if missing}
        <label class="list-send-field">
          {missing === 'creatures' ? "Import creatures the world doesn't have into" : "Spells the world doesn't have"}
          <SelectInput bind:value={importTo} data-field="import-to" onchange={reset}>
            <option value="">{missing === 'creatures' ? 'The world directory' : 'Leave them unlinked on the list'}</option>
            {#each destinations as d (d.uuid)}
              <option value={d.uuid}
                >{missing === 'spells' ? 'Import into ' : ''}{d.name}{d.kind === 'pack' ? ' (compendium)' : ''}</option
              >
            {/each}
          </SelectInput>
        </label>
      {/if}

      {#if list.kind === 'table'}
        <p class="list-send-muted">The roll table is rebuilt to match the list, with its ranges and formula.</p>
      {:else if toTable}
        <p class="list-send-muted">
          The roll table is rebuilt from the list: one result per entry, each as likely. For other odds, make a table
          list.
        </p>
      {:else}
      {#if target?.kind === 'transform' || target?.kind === 'summon'}
        <p class="list-send-muted">
          {target.kind === 'transform'
            ? 'Using the feature in Foundry then offers these creatures to turn into.'
            : 'Using the feature in Foundry then offers these creatures to summon, each as many as its count.'}
          It's this copy that changes: one on a character's sheet is that character's own.
        </p>
      {/if}
      <fieldset class="list-send-modes">
        <legend>Mode</legend>
        <label
          ><input type="radio" bind:group={mode} value="add" data-action="mode-add" onchange={reset} /> Add missing:
          leave what's there alone</label
        >
        <label
          ><input type="radio" bind:group={mode} value="replace" data-action="mode-replace" onchange={reset} /> Replace:
          make it match the list, removing what isn't on it</label
        >
      </fieldset>
      {/if}
    {/if}

    {#if plan}
      <div class="list-send-plan" data-field="plan">
        {#if result}
          <p>
            Done: {formatNumber(result.sent ?? 0)} {plural(result.sent ?? 0, 'change', 'changes')} landed{#if result.failed?.length},
              <span class="list-send-bad">{result.failed.length} failed</span>{/if}.
          </p>
        {:else if nothingToDo}
          <p>Nothing to do: {target?.name} already has everything on the list.</p>
        {/if}
        {#if result?.failed?.length}
          <h3>Failed</h3>
          <ul>
            {#each result.failed as f, i (i)}<li>{f.name}: <span class="list-send-bad">{f.error}</span></li>{/each}
          </ul>
        {/if}
        {#if plan.add.length}
          <h3>{result ? 'Added' : 'Adds'} {formatNumber(plan.add.length)}</h3>
          <ul>
            {#each plan.add as a, i (i)}
              <li>
                {a.name}{#if a.quantity && a.quantity > 1}&nbsp;×{a.quantity}{/if}{#if a.price !== undefined}, {formatValue(
                    Math.round(a.price * 100),
                  )}{/if}{#if AS_NOTES[a.as]}, {AS_NOTES[a.as]}{/if}
                {#if a.note}<span class="list-send-muted">{a.note}</span>{/if}
              </li>
            {/each}
          </ul>
        {/if}
        {#if plan.update.length}
          <h3>{result ? 'Updated' : 'Updates'} {formatNumber(plan.update.length)}</h3>
          <ul>
            {#each plan.update as u (u.id)}
              <li>
                {u.name}{#if u.quantity !== undefined}: quantity {u.quantity}{/if}{#if u.price !== undefined}: price {formatValue(
                    Math.round(u.price * 100),
                  )}{/if}
              </li>
            {/each}
          </ul>
        {/if}
        {#if plan.remove.length}
          <h3>{result ? 'Removed' : 'Removes'} {formatNumber(plan.remove.length)}</h3>
          <ul>
            {#each plan.remove as r (r.id)}<li>{r.name}</li>{/each}
          </ul>
        {/if}
        {#if plan.refuse.length}
          <h3>Can't send {formatNumber(plan.refuse.length)}</h3>
          <ul>
            {#each plan.refuse as r, i (i)}<li>{r.name}: <span class="list-send-muted">{r.reason}</span></li>{/each}
          </ul>
        {/if}
      </div>
    {/if}

    {#if confirming}<p class="list-send-warn" data-field="confirm">{confirming}</p>{/if}
    {#if slow}<p class="list-send-muted">Still working. A long list can take a few minutes.</p>{/if}
    {#if error}<p class="list-send-bad">{error}</p>{/if}
  </div>
</Modal>

<style>
  /* ── List send - Layout ─────────────────────────────────────────────────── */
  /* Fills the dialog; scrolls only if the plan and the picker can't both fit. */
  .list-send {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: 0.75rem;
    min-block-size: 0;
    overflow-y: auto;

    p {
      margin: 0;
    }
  }

  .list-send-field {
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
  }

  /* The target picker takes the height the rest doesn't need. */
  .list-send-target {
    flex: 1;
  }

  .list-send-modes {
    display: flex;
    flex-direction: column;
    gap: 0.375rem;
    border: 1px solid var(--border);
    border-radius: var(--radius-sm);
    padding-block: 0.75rem;
    padding-inline: 1rem;

    legend {
      padding-inline: 0.375rem;
    }
  }

  /* ── List send - Plan ───────────────────────────────────────────────────── */
  .list-send-plan {
    max-block-size: 18rem;
    overflow-y: auto;

    h3 {
      margin-block: 0.5rem 0.25rem;
      font-size: var(--text-xs);
      text-transform: uppercase;
      letter-spacing: var(--tracking-caps);
      color: var(--text-faint);
    }

    ul {
      margin: 0;
      padding-inline-start: 1.25rem;
    }
  }

  /* ── List send - Status text ────────────────────────────────────────────── */
  .list-send-muted {
    font-size: var(--text-xs);
    color: var(--text-muted);
  }

  .list-send-plan li .list-send-muted {
    display: block;
  }

  .list-send-warn {
    color: var(--warn);
  }

  .list-send-bad {
    color: var(--danger);
  }
</style>
