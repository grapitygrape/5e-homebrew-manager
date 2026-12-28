<!--
  SendProgress - how far a send is, while it goes.
-->
<script lang="ts">
  import type { ExportProgress } from '#lib/foundry-export.ts';
  import Bar from '#lib/ui/Bar.svelte';

  let { progress }: { progress: ExportProgress | null } = $props();
</script>

<div class="send-progress" role="status">
  <Bar
    variant="live"
    value={progress?.total ? (100 * progress.done) / progress.total : 0}
  />
  <span class="send-progress-step">{progress?.step ?? 'Starting'}</span>
</div>

<style>
  /* ── Send Progress - Base ─────────────────────────────────────────────── */
  .send-progress {
    display: grid;
    gap: var(--space-1);
  }

  .send-progress-step {
    color: var(--text-muted);
    font-size: var(--text-sm);
  }
</style>
