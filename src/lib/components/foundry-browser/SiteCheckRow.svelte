<!--
  SiteCheckRow - one document in a comparison's window: its name and place in
  Foundry, what it's compared with right under that, the verdict, where the two
  differ, and what can be done about it. After an update, what changed, with
  Undo while the app is open.
-->
<script lang="ts">
  import { copyLabel } from '#lib/engine/foundry/site-check.ts';
  import type { CatalogRow } from '#lib/engine/foundry/types.ts';
  import type { SiteCheck } from '#lib/state/site-check.svelte.ts';
  import Button from '#lib/ui/Button.svelte';
  import StatusText from '#lib/ui/StatusText.svelte';
  import TextInput from '#lib/ui/TextInput.svelte';
  import { formatNumber, plural } from '#lib/util.ts';
  import DifferenceTable from './DifferenceTable.svelte';
  import VerdictBadge from './VerdictBadge.svelte';

  let {
    check,
    row,
    place,
    onopen,
  }: {
    check: SiteCheck;
    row: CatalogRow;
    /** Where the document is: its book or module, and its compendium. */
    place: string;
    onopen: (row: CatalogRow) => void;
  } = $props();

  const uuid = $derived(row.uuid);
  const result = $derived(check.results[uuid]);
  const fix = $derived(check.fixes[uuid]);
  const note = $derived(check.noteOf(uuid));
  const pasted = $derived(check.basis === 'text');
  const theirs = $derived(pasted ? 'Pasted text' : 'Local');
  const local = $derived.by(() => {
    if (pasted) {
      const text = check.textOf(uuid).trim();
      return text
        ? { name: row.name, from: `${formatNumber(text.length)} characters` }
        : { name: '', from: 'Nothing pasted' };
    }
    const copies = check.copiesOf(uuid);
    if (!copies.length) return { name: '', from: 'None found' };
    if (copies.length > 1)
      return {
        name: `${copies.length} entries`,
        from: copies.map(copyLabel).join(', '),
      };
    const [{ name, source, file }] = copies;
    return { name, from: [source, file].filter(Boolean).join(' · ') };
  });
  const busy = $derived(
    check.running || check.looking || !check.pick.ready || !!check.undoing,
  );
  const focus = (field: HTMLElement) => field.focus();
  const short = (v: unknown): string => {
    const text =
      v === undefined || v === null || v === ''
        ? 'Nothing'
        : typeof v === 'string'
          ? v
          : JSON.stringify(v);
    return text.length > 300 ? `${text.slice(0, 300)}…` : text;
  };
</script>

<li class="site-check-row">
  <input
    type="checkbox"
    data-action="tick-document"
    aria-label="Select {row.name}"
    checked={check.ticked(uuid)}
    onchange={(e) => check.tick([row], e.currentTarget.checked)}
  />
  <div class="site-check-row-body">
    <div class="site-check-row-head">
      <dl class="site-check-row-pair">
        <dt>Foundry</dt>
        <dd><strong>{row.name}</strong> <span>{place}</span></dd>
        <dt>{theirs}</dt>
        <dd>
          {#if local.name}<strong>{local.name}</strong>{/if}
          <span>{local.from}</span>
        </dd>
      </dl>
      {#if result}<VerdictBadge {result} {fix} />{/if}
      <div class="site-check-row-actions">
        <Button
          size="small"
          variant="text"
          data-action="open-in-foundry"
          aria-label="Open {row.name} in Foundry"
          onclick={() => onopen(row)}
        >
          Open in Foundry
        </Button>
        {#if result?.state === 'checked' && fix?.state !== 'done' && note === undefined}
          <Button
            size="small"
            variant="text"
            data-action="add-document-note"
            aria-label="Add a note about {row.name}"
            onclick={() => check.setNote(uuid, '', '')}
          >
            Add note
          </Button>
        {/if}
        {#if result && result.state !== 'none'}
          <Button
            size="small"
            variant="text"
            data-action="rerun-check"
            aria-label="Rerun the check of {row.name}"
            disabled={busy}
            onclick={() => check.check([row])}
          >
            Rerun check
          </Button>
        {/if}
        {#if result?.state === 'checked' && fix?.state !== 'done' && (result.differences.length || note !== undefined)}
          <Button
            size="small"
            variant="outlined"
            data-action="update-foundry"
            aria-label="Update {row.name} in Foundry"
            disabled={busy || !check.fixable(uuid)}
            onclick={() => check.fix([row])}
          >
            Update Foundry
          </Button>
        {/if}
      </div>
    </div>

    {#if result?.state === 'failed'}
      <StatusText as="p" variant="warning">{result.why}</StatusText>
    {/if}
    {#if fix?.state === 'failed'}
      <StatusText as="p" variant="error">Not updated. {fix.why}</StatusText>
    {/if}

    {#if fix?.state === 'done'}
      {#if fix.changes.length}
        <div class="site-check-row-done">
          <details>
            <summary>
              {formatNumber(fix.changes.length)}
              {plural(fix.changes.length, 'field')} changed in Foundry. Rerun the
              check to compare it again.
            </summary>
            <dl class="site-check-row-changes">
              {#each fix.changes as c (c.path)}
                <dt>{c.path}</dt>
                <dd><del>{short(c.before)}</del></dd>
                <dd>{short(c.after)}</dd>
              {/each}
            </dl>
            <p>The version from before is also saved in {fix.backup}</p>
          </details>
          <Button
            size="small"
            variant="text"
            data-action="undo-update"
            aria-label="Undo the update of {row.name}"
            disabled={check.running || !!check.undoing}
            onclick={() => check.undo(row)}
          >
            {check.undoing === uuid ? 'Undoing…' : 'Undo'}
          </Button>
        </div>
      {/if}
      {#each fix.left as l, i (i)}
        <StatusText as="p" variant="warning">
          Not changed: {l.what}. {l.why}
        </StatusText>
      {/each}
    {:else if result?.state === 'checked'}
      {#if result.summary}<p>{result.summary}</p>{/if}
      {#if result.differences.length}
        <DifferenceTable
          differences={result.differences}
          {theirs}
          draft={{
            wants: (what) => check.wants(uuid, what),
            want: (what, on) => check.want(uuid, what, on),
            noteOf: (what) => check.noteOf(uuid, what),
            setNote: (what, text) => check.setNote(uuid, what, text),
          }}
        />
      {/if}
      {#if note !== undefined}
        <TextInput
          data-action="document-note"
          aria-label="Note about {row.name}"
          placeholder="What should change in Foundry?"
          {@attach note ? undefined : focus}
          value={note}
          oninput={(e) => check.setNote(uuid, '', e.currentTarget.value)}
          onblur={(e) => {
            if (!e.currentTarget.value.trim())
              check.setNote(uuid, '', undefined);
          }}
        />
      {/if}
    {/if}
  </div>
</li>

<style>
  /* ── Site Check Row - Layout ────────────────────────────────────────────── */
  .site-check-row {
    display: flex;
    gap: var(--space-3);
    padding-block: var(--space-3);
    border-block-end: 1px solid var(--border);

    & > input {
      flex: none;
      inline-size: 1rem;
      block-size: 1rem;
      margin: 0.125rem 0 0;
      accent-color: var(--gold);
    }

    & :global(p) {
      margin: 0;
    }
  }

  .site-check-row-body {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: var(--space-1);
    min-inline-size: 0;
  }

  /* ── Site Check Row - Names ─────────────────────────────────────────────── */
  .site-check-row-head {
    display: flex;
    align-items: flex-start;
    gap: var(--space-3);
  }

  .site-check-row-pair {
    display: grid;
    flex: 1;
    grid-template-columns: max-content minmax(0, 1fr);
    column-gap: var(--space-3);
    min-inline-size: 0;
    margin: 0;

    & dd {
      margin: 0;
      overflow-wrap: anywhere;
    }

    & :is(dt, span) {
      color: var(--text-muted);
    }

    & strong {
      margin-inline-end: var(--space-2);
      font-weight: var(--font-weight-medium);
    }
  }

  .site-check-row-actions {
    display: flex;
    flex: none;
    gap: var(--space-1);
  }

  /* ── Site Check Row - Update ────────────────────────────────────────────── */
  .site-check-row-done {
    display: flex;
    align-items: flex-start;
    gap: var(--space-3);

    & > details {
      flex: 1;
      min-inline-size: 0;
    }

    & summary {
      cursor: pointer;
    }
  }

  .site-check-row-changes {
    display: grid;
    grid-template-columns: 1fr 1fr 1fr;
    gap: 0.125rem var(--space-3);
    margin-block: var(--space-1);
    margin-inline: 0;
    font-size: var(--text-xs);

    & :is(dt, dd) {
      margin: 0;
      overflow-wrap: anywhere;
    }

    & :is(dt, del) {
      color: var(--text-muted);
    }
  }
</style>
