<!--
  ConfiguredLocations - the top of Settings: every configured path and URL at
  a glance. Each row jumps to the field that sets it and focuses it.
-->
<script lang="ts">
  import Panel from '$lib/ui/Panel.svelte';
  import type { ConfiguredLocation } from './configured-locations';

  let { locations }: { locations: ConfiguredLocation[] } = $props();

  /** Focus the field itself, or the first input in its row. */
  function jump(e: MouseEvent, field: string) {
    const el = document.getElementById(field);
    if (!el) return;
    e.preventDefault();
    el.scrollIntoView({ block: 'center', behavior: 'smooth' });
    const input = el.matches('input, select, textarea')
      ? el
      : el.querySelector<HTMLElement>(
          'input:not([type="hidden"]):not(:disabled)',
        );
    input?.focus({ preventScroll: true });
  }
</script>

<Panel flush aria-labelledby="locations-heading">
  <h2 id="locations-heading" class="locations-head">Configured data sources</h2>
  {#each locations as l (l.field)}
    <a class="location" href="#{l.field}" onclick={(e) => jump(e, l.field)}>
      <span class="location-label">{l.label}</span>
      <span class="location-targets">
        {#each l.targets as t, i (i)}<code>{t}</code>{:else}<span
            class="location-unset">Not set</span
          >{/each}
      </span>
      <i
        class="location-go fa-sharp-duotone fa-regular fa-chevron-right"
        aria-hidden="true"
      ></i>
    </a>
  {/each}
</Panel>

<style>
  /* ── Locations - Head ──────────────────────────────────────────────────── */
  h2.locations-head {
    margin: 0;
    padding: var(--hm-space-2-5) var(--space-4);
    border-block-end: 1px solid var(--border);
    font-family: var(--font-sans);
    font-size: var(--text-sm);
    letter-spacing: normal;
  }

  /* ── Locations - Rows ──────────────────────────────────────────────────── */
  .location {
    display: grid;
    grid-template-columns: 11rem minmax(0, 1fr) 1rem;
    gap: var(--space-3);
    align-items: center;
    padding-block: 0.1875rem 0.3125rem;
    padding-inline: var(--space-4) var(--space-3);
    color: var(--text-main);
    font-size: var(--text-sm);
  }

  .location + .location {
    border-block-start: 1px solid var(--border);
  }

  .location:hover {
    background: var(--bg-hover);
    color: var(--text-main);
  }

  .location:focus-visible {
    outline: var(--hm-space-0-5) solid var(--gold);
    outline-offset: calc(var(--hm-space-0-5) * -1);
  }

  .location-label {
    color: var(--text-muted);
  }

  .location-targets {
    display: flex;
    gap: var(--hm-space-1-5);
    min-inline-size: 0;
    overflow: hidden;
    white-space: nowrap;

    code {
      overflow: hidden;
      text-overflow: ellipsis;
    }
  }

  .location-unset {
    color: var(--text-faint);
    font-size: var(--text-xs);
  }

  .location-go {
    color: var(--text-faint);
    font-size: var(--hm-text-2xs);
  }

  .location:hover .location-go {
    color: var(--gold);
  }
</style>
