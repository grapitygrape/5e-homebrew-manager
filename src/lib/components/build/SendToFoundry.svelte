<!--
  SendToFoundry - the Done section's "Send to Foundry" card on Build New Source.

  Writes the new brew's compendia into ONE connected world, the one the user
  picks. With several worlds connected nothing is picked for you, so a brew
  can't land on the wrong server by default; with one, it is picked and
  named. The send is the same export as Export to Foundry (lib/foundry-export.ts)
  with its defaults: every type the file holds, the usual compendium names,
  nothing emptied first. The result is laid out the way that dialog does.
-->
<script lang="ts">
  import { onMount } from 'svelte';
  import Button from '#lib/ui/Button.svelte';
  import SelectInput from '#lib/ui/SelectInput.svelte';
  import StatusText from '#lib/ui/StatusText.svelte';
  import { foundry } from '#lib/state/foundry.svelte.ts';
  import { foundryEnabled } from '#lib/state/foundry-enabled.svelte.ts';
  import { getSettings } from '#lib/api/index.ts';
  import { BRIDGE_FEATURES } from '#lib/engine/foundry/types.ts';
  import { worldLabel } from '#lib/engine/foundry/world-label.ts';
  import type { FoundryInstall } from '#lib/data/config.ts';
  import {
    planFoundryExport,
    runFoundryExport,
    type ExportOutcome,
    type ExportProgress,
  } from '#lib/foundry-export.ts';
  import { errorText, formatNumber, plural } from '#lib/util.ts';

  let {
    file,
    onsent,
  }: {
    file: string;
    /** After a send that worked, with the world's name, so the run can keep where it went. */
    onsent?: (world: string) => void;
  } = $props();

  let installs = $state<FoundryInstall[]>([]);
  /** Chosen in the picker; only used when more than one world is connected. */
  let chosen = $state('');
  let working = $state(false);
  let progress = $state<ExportProgress | null>(null);
  let outcome = $state<ExportOutcome | null>(null);
  let sentTo = $state('');
  let error = $state('');

  const clients = $derived(foundry.status.clients);
  // A lone world is the choice; with several, only what was picked and is still connected.
  const selected = $derived(
    clients.find((c) => c.clientId === chosen) ?? (clients.length === 1 ? clients[0] : undefined),
  );
  const tooOld = $derived(!!selected && !(selected.features ?? []).includes(BRIDGE_FEATURES.packLayout));
  const canSend = $derived(!!selected && !tooOld && !working);
  const percent = $derived(progress?.total ? Math.round((progress.done / progress.total) * 100) : 0);

  // A world that goes away takes its choice with it.
  $effect(() => {
    if (chosen && !clients.some((c) => c.clientId === chosen)) chosen = '';
  });

  onMount(() => {
    // Install URLs only make the world names clearer; without them the host shows.
    getSettings().then(
      (s) => (installs = s.app.foundryInstalls ?? []),
      () => {},
    );
  });

  async function send() {
    const target = selected;
    if (!target || working) return;
    working = true;
    error = '';
    outcome = null;
    progress = null;
    const label = worldLabel(target, installs);
    try {
      const plan = await planFoundryExport(file);
      const packs = Object.fromEntries(plan.choices.filter((c) => c.supported).map((c) => [c.key, c.packLabel]));
      if (!Object.keys(packs).length) throw new Error('Nothing in this file can be exported yet.');
      outcome = await runFoundryExport({
        file,
        clientId: target.clientId,
        packs,
        clear: false,
        onProgress: (p) => (progress = p),
      });
      sentTo = label;
      onsent?.(label);
    } catch (e) {
      error = errorText(e);
    } finally {
      working = false;
    }
  }
</script>

{#if foundryEnabled.on}
  <section class="send-to-foundry" id="build-send-to-foundry" data-slot="send-to-foundry" aria-labelledby="build-send-title">
    <h3 id="build-send-title">Send to Foundry</h3>

    <!-- ── Where it goes ───────────────────────────────────────────────── -->
    {#if !clients.length}
      <p class="send-to-foundry-muted">
        Open a world with the Homebrew Manager module to send it; the saved copy waits.
      </p>
    {:else if clients.length === 1}
      <p>Sends to <strong>{worldLabel(clients[0], installs)}</strong></p>
    {:else}
      <label class="send-to-foundry-field">
        World
        <SelectInput bind:value={chosen} data-field="world" disabled={working}>
          <option value="">Choose a world.</option>
          {#each clients as c (c.clientId)}
            <option value={c.clientId}>{worldLabel(c, installs)}</option>
          {/each}
        </SelectInput>
      </label>
    {/if}
    {#if tooOld}
      <StatusText as="p" variant="error">
        The bridge module in this world is too old to take exports. Deploy it from Settings, then reload the world.
      </StatusText>
    {/if}

    <div class="send-to-foundry-row">
      <Button variant="primary" data-action="send-to-foundry" disabled={!canSend} onclick={send}
        >{working ? 'Sending…' : 'Send'}</Button
      >
    </div>

    <!-- ── Progress ────────────────────────────────────────────────────── -->
    {#if working && progress}
      <div class="send-to-foundry-progress" role="status">
        <span>{progress.step}{progress.total ? ` · ${progress.done} of ${progress.total}` : ''}</span>
        <progress max="100" value={percent}></progress>
      </div>
    {/if}
    {#if error}<StatusText as="p" variant="error">{error}</StatusText>{/if}

    <!-- ── Result ──────────────────────────────────────────────────────── -->
    {#if outcome}
      <p class="send-to-foundry-muted">Sent to {sentTo}.</p>
      {#each outcome.warnings as w (w)}
        <StatusText as="p" variant="warning" data-slot="export-warning">{w}</StatusText>
      {/each}
      {#each outcome.packs as p (p.key)}
        <div class="send-to-foundry-result">
          <h4>
            {p.label} → {p.packLabel}
            {#if !p.existed}<span class="send-to-foundry-muted">(new)</span>{/if}
          </h4>
          <p>
            Wrote {formatNumber(p.written)} of {formatNumber(p.documents)}
            {#if p.replaced}· {formatNumber(p.replaced)} replaced the earlier export{/if}
            {#if p.cleared}· emptied {formatNumber(p.cleared)} first{/if}
            {#if p.folders}· {formatNumber(p.folders)} {plural(p.folders, 'folder')} inside{/if}
          </p>
          {#if p.reload}<p class="send-to-foundry-muted">Reload Foundry (F5) to open {p.packLabel} as a book.</p>{/if}
          {#if p.failed.length}
            <StatusText as="p" variant="error">
              {formatNumber(p.failed.length)} {plural(p.failed.length, 'document')} the world refused:
            </StatusText>
            <ul>
              {#each p.failed as f (f.name)}<li><b>{f.name}</b>: {f.error}</li>{/each}
            </ul>
          {/if}
          {#if p.notes.length}
            <details>
              <summary>
                {formatNumber(p.notes.length)}
                {plural(p.notes.length, 'entry', 'entries')} with something the exporter couldn't carry over
              </summary>
              <ul>
                {#each p.notes as n (n.name)}<li><b>{n.name}</b>: {n.notes.join('; ')}</li>{/each}
              </ul>
            </details>
          {/if}
        </div>
      {/each}
      {#if outcome.failed.length}
        <StatusText as="p" variant="error">Couldn't build:</StatusText>
        <ul>
          {#each outcome.failed as f (f.key + f.name)}<li><b>{f.name}</b>: {f.error}</li>{/each}
        </ul>
      {/if}
      <p class="send-to-foundry-muted">Took {(outcome.elapsedMs / 1000).toFixed(1)} s.</p>
    {/if}
  </section>
{/if}

<style>
  /* ── Send to Foundry - Card ────────────────────────────────────────────── */
  /* The same card as the Done section's other slot (BuildView's .build-slot). */
  .send-to-foundry {
    display: grid;
    align-content: start;
    gap: var(--space-1);
    padding: var(--space-3);
    border: 1px solid var(--border);
    border-radius: var(--radius-sm);
    background: var(--bg-panel);

    & :is(h3, h4, p, ul) {
      margin: 0;
    }

    & h3 {
      font-size: var(--text-base);
    }

    & h4 {
      font-size: var(--text-sm);
    }

    & ul {
      padding-inline-start: var(--space-5);
      font-size: var(--text-sm);
    }
  }

  .send-to-foundry-field {
    display: grid;
    gap: var(--space-1);
    font-size: var(--text-sm);
  }

  .send-to-foundry-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2);
  }

  /* ── Send to Foundry - Progress And Result ─────────────────────────────── */
  .send-to-foundry-progress {
    display: grid;
    gap: var(--space-1);
    color: var(--text-muted);
    font-size: var(--text-sm);

    & progress {
      inline-size: 100%;
    }
  }

  .send-to-foundry-result {
    display: grid;
    gap: var(--space-1);
    padding-block-start: var(--space-2);
    border-block-start: 1px solid var(--border);
  }

  .send-to-foundry-muted {
    color: var(--text-muted);
    font-size: var(--text-sm);
  }
</style>
