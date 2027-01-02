<!--
  VerdictBadge - what a comparison came to for one document: a word and its
  color, in the tree and in the comparison's window. Once Foundry was updated
  from it, it says that instead, until the document is compared again.
-->
<script lang="ts">
  import type { SiteCheckResult } from '#lib/engine/foundry/site-check.ts';
  import type { FixState } from '#lib/state/site-check.svelte.ts';
  import Badge from '#lib/ui/Badge.svelte';

  let { result, fix }: { result: SiteCheckResult; fix?: FixState } = $props();

  const VERDICTS = {
    right: { label: 'Matches', variant: 'positive' },
    minor: { label: 'Small differences', variant: 'warning' },
    wrong: { label: 'Wrong', variant: 'danger' },
  } as const;
</script>

{#if fix?.state === 'done' && fix.changes.length}
  <Badge variant="accent">Updated</Badge>
{:else if result.state === 'none'}
  <Badge>None found</Badge>
{:else if result.state === 'failed'}
  <Badge variant="warning">Not checked</Badge>
{:else}
  <Badge variant={VERDICTS[result.verdict].variant}>
    {VERDICTS[result.verdict].label}
  </Badge>
{/if}
