<!--
  Schema Reference, Foundry tab — the dnd5e documents the Foundry export
  writes: each item type, and the advancement, activities and effects inside
  them, field by field, with the homebrew field each comes from. The data and
  the examples are the exporter's own (json-renderer/foundry/dnd5e/reference.ts):
  made-up sample records run through it, so they show what an export writes.
  The selected type is `?type=`, which the JSON tab reads too.
-->
<script lang="ts">
  import { goto } from '$app/navigation';
  import { page } from '$app/state';
  import ListItem from '#lib/ui/ListItem.svelte';
  import TextInput from '#lib/ui/TextInput.svelte';
  import {
    DND5E_VERSION,
    FOUNDRY_SCHEMA,
    FOUNDRY_SCHEMA_GROUPS,
    foundrySchemaExamples,
  } from '#lib/engine/json-renderer/foundry/index.ts';
  import ReferenceShell from '../ReferenceShell.svelte';

  const examples = foundrySchemaExamples();

  let filter = $state('');

  const selected = $derived(
    FOUNDRY_SCHEMA.find((t) => t.id === page.url.searchParams.get('type')) ??
      FOUNDRY_SCHEMA[0],
  );
  const example = $derived(examples.get(selected.id)?.[0]);

  const groups = $derived(
    FOUNDRY_SCHEMA_GROUPS.map((group) => ({
      group,
      types: FOUNDRY_SCHEMA.filter(
        (t) =>
          t.group === group &&
          (!filter.trim() ||
            `${t.label} ${t.foundryType} ${t.brewKeys.join(' ')}`
              .toLowerCase()
              .includes(filter.trim().toLowerCase())),
      ),
    })).filter((g) => g.types.length),
  );

  function choose(id: string) {
    void goto(`?type=${encodeURIComponent(id)}`, {
      replace: true,
      reset: false,
    });
  }

  /** Text with `code` spans, as alternating plain and code parts. */
  const parts = (text: string) =>
    text.split('`').map((t, i) => ({ text: t, code: i % 2 === 1 }));
</script>

{#snippet inline(text: string)}
  {#each parts(text) as part, i (i)}{#if part.code}<code>{part.text}</code
      >{:else}{part.text}{/if}{/each}
{/snippet}

<ReferenceShell title="Foundry Types">
  {#snippet nav()}
    <TextInput
      class="filter"
      placeholder="Filter types."
      bind:value={filter}
      aria-label="Filter types"
    />
    <div class="type-list">
      {#each groups as g (g.group)}
        <h3 class="type-group">{g.group}</h3>
        {#each g.types as t (t.id)}
          <ListItem
            stacked
            current={t.id === selected.id}
            onclick={() => choose(t.id)}
          >
            {t.label}
            {#snippet meta()}<span class="type-key">{t.foundryType}</span
              >{/snippet}
          </ListItem>
        {/each}
      {/each}
      {#if groups.length === 0}<p class="muted">No types match.</p>{/if}
    </div>
  {/snippet}

  <header class="ref-head">
    <div>
      <h1>{selected.label}</h1>
      <p class="meta">
        {selected.document} <code>{selected.foundryType}</code> · dnd5e {DND5E_VERSION}
        · {selected.fields.length} fields · from homebrew
        {#each selected.brewKeys as key, i (key)}{i ? ', ' : ''}<a
            href="/reference?type={encodeURIComponent(key)}"
            ><code>{key}</code></a
          >{/each}
      </p>
    </div>
  </header>

  <p class="summary">{@render inline(selected.summary)}</p>

  <h2 class="props-h">Fields</h2>
  <div class="table-wrap">
    <table>
      <thead
        ><tr
          ><th>Field</th><th>Type</th><th>From homebrew</th><th>Description</th
          ></tr
        ></thead
      >
      <tbody>
        {#each selected.fields as f (f.path)}
          <tr>
            <td><code>{f.path}</code></td>
            <td class="ty">{f.type}</td>
            <td
              >{#if f.from}<code>{f.from}</code>{/if}</td
            >
            <td class="desc">{@render inline(f.description)}</td>
          </tr>
        {/each}
      </tbody>
    </table>
  </div>

  {#if example}
    <section class="example-section">
      <h2 class="props-h">Example</h2>
      <p class="meta">
        A made-up record, exported as an export writes it today.
      </p>
      <pre class="example">{JSON.stringify(example, null, 2)}</pre>
    </section>
  {/if}
</ReferenceShell>

<style>
  /* ── Foundry reference - Type list ────────────────────────────────────── */
  .type-group {
    margin-block: 0.75rem 0.25rem;
    color: var(--text-faint);
    font-size: var(--text-xs);
    font-weight: var(--font-weight-normal);

    &:first-child {
      margin-block-start: 0;
    }
  }

  /* ── Foundry reference - Body ─────────────────────────────────────────── */
  .summary {
    margin-block: 0.625rem 1.25rem;
    color: var(--text-muted);
    font-size: var(--text-sm);
  }

  .example-section {
    margin-block-start: 1.75rem;
  }

  .example {
    max-block-size: 60vh;
    margin-block: 0.625rem 0;
    padding: 0.75rem;
    border-radius: var(--radius-sm);
    background: var(--bg-sidebar);
    font-size: var(--hm-text-2xs);
    overflow: auto;
  }
</style>
