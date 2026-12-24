<!--
  Schema Reference — a generated, schema-driven reference + validator for EVERY
  homebrew entity type (variants, bookData, monster, …), not just the markdown
  guides. The property table and required flags come from lib/api getTypeSchema
  (engine.buildTypeSchema). Validation and preview run purely client-side via
  JsonValidatorPanel (engine.validateEntity + engine/preview). The selected
  type is `?type=`, which the Foundry tab reads too. The side list sits under
  the conversion guides' headings (GUIDE_GROUPS), each type by its guide.
-->
<script lang="ts">
  import type { PageProps } from './$types';
  import { goto } from '$app/navigation';
  import { page } from '$app/state';
  import { sampleValidatorJson } from '#lib/validate-json.ts';
  import { errorText } from '#lib/util.ts';
  import JsonValidatorPanel from '#lib/components/JsonValidatorPanel.svelte';
  import Badge from '#lib/ui/Badge.svelte';
  import EmptyState from '#lib/ui/EmptyState.svelte';
  import Button from '#lib/ui/Button.svelte';
  import ListItem from '#lib/ui/ListItem.svelte';
  import TextInput from '#lib/ui/TextInput.svelte';
  import {
    GUIDE_MAP,
    groupByGuide,
    type EntitySchema,
  } from '#lib/engine/audit/index.ts';
  import { getTypeSchema, toEntitySchema } from '#lib/api/index.ts';
  import { foundrySchemaFor } from '#lib/engine/json-renderer/foundry/index.ts';
  import { unreleased } from '#lib/state/unreleased.svelte.ts';
  import ReferenceShell from './ReferenceShell.svelte';

  let { data }: PageProps = $props();

  // Under one guide, its own type leads the others it covers (deck, then card).
  type Listed = { type: string; guide: string | null };
  const leads = (t: Listed) =>
    t.guide !== null && GUIDE_MAP[t.guide]?.arrayProp === t.type;
  const grouped = <T extends Listed>(types: T[]) =>
    groupByGuide(
      [...types.filter(leads), ...types.filter((t) => !leads(t))],
      (t) => t.guide,
    );

  // With nothing picked, the page opens on the top of the list.
  const selected = $derived(
    page.url.searchParams.get('type') ??
      grouped(data.types)[0]?.items[0]?.type ??
      null,
  );
  // The Foundry tab is unreleased: where it doesn't show, nothing links to it.
  const exportsTo = $derived(
    unreleased.on && selected ? foundrySchemaFor(selected) : undefined,
  );

  function choose(type: string) {
    void goto(`?type=${encodeURIComponent(type)}`, {
      replace: true,
      reset: false,
    });
  }
  let filter = $state('');
  let schema = $state<EntitySchema | null>(null);
  let loadError = $state('');
  let input = $state('');

  const filtered = $derived(
    filter.trim()
      ? data.types.filter((t) =>
          `${t.label} ${t.type}`.toLowerCase().includes(filter.toLowerCase()),
        )
      : data.types,
  );
  const groups = $derived(grouped(filtered));

  // Load the schema for the selected type.
  let loadSeq = 0;
  $effect(() => {
    const type = selected;
    if (!type) {
      schema = null;
      return;
    }
    const seq = ++loadSeq;
    loadError = '';
    void (async () => {
      try {
        const typeSchema = await getTypeSchema(type);
        if (seq !== loadSeq) return;
        schema = typeSchema ? toEntitySchema(typeSchema) : null;
        if (!typeSchema) loadError = `No schema declared for ${type}.`;
      } catch (e) {
        if (seq === loadSeq) loadError = errorText(e);
      }
    })();
  });

  function insertSample() {
    input = sampleValidatorJson(schema);
  }
</script>

<ReferenceShell title="Schema Types">
  {#snippet nav()}
    <TextInput
      class="filter"
      placeholder="Filter types."
      bind:value={filter}
      aria-label="Filter types"
    />
    <div class="type-list">
      {#each groups as g (g.label)}
        <h3 class="type-group">{g.label}</h3>
        {#each g.items as t (t.type)}
          <ListItem
            stacked
            data-action="pick-type"
            current={t.type === selected}
            onclick={() => choose(t.type)}
          >
            {t.label}
            {#snippet meta()}<span class="type-key">{t.type}</span>{/snippet}
          </ListItem>
        {/each}
      {/each}
      {#if filtered.length === 0}<p class="muted">
          No types match.{#if data.types.length === 0}
            Configure a schema source in Settings.{/if}
        </p>{/if}
    </div>
  {/snippet}

  {#if loadError}
    <EmptyState variant="error">{loadError}</EmptyState>
  {:else if !schema}
    <EmptyState>Select a type to see its schema reference.</EmptyState>
  {:else}
    <header class="ref-head">
      <div>
        <h1>{schema.label}</h1>
        <p class="meta">
          <code>{schema.arrayProp}</code> · renders as
          <code>{schema.entityType}</code>
          ·
          {schema.properties.length} properties · {schema.required.length} required
          {#if exportsTo}
            · exports to Foundry as
            <a href="/reference/foundry?type={encodeURIComponent(exportsTo.id)}"
              >{exportsTo.label}</a
            >
          {/if}
        </p>
      </div>
      <Button variant="primary" onclick={insertSample}>Insert example</Button>
    </header>

    {#if schema.required.length}
      <p class="required-line">
        <strong>Required:</strong>
        {#each schema.required as r (r)}<code class="req">{r}</code>{/each}
      </p>
    {/if}

    <JsonValidatorPanel {schema} bind:input showInsertSample={false} />

    <!-- Generated property reference -->
    <h2 class="props-h">Properties</h2>
    <div class="table-wrap">
      <table>
        <thead
          ><tr
            ><th>Property</th><th>Type</th><th>Req</th><th>Description</th></tr
          ></thead
        >
        <tbody>
          {#each schema.properties as p (p.name)}
            <tr>
              <td><code>{p.name}</code></td>
              <td class="ty">{p.type}</td>
              <td
                >{#if p.required}<Badge variant="danger">yes</Badge>{/if}</td
              >
              <td class="desc">{p.description}</td>
            </tr>
          {/each}
        </tbody>
      </table>
    </div>
  {/if}
</ReferenceShell>

<style>
  /* The panes, header and property table are ReferenceShell's. */
  .required-line {
    font-size: var(--text-sm);
    color: var(--text-muted);
    margin-block: 0.625rem 1.25rem;
  }
  .required-line .req {
    margin-inline-end: 0.375rem;
  }
</style>
