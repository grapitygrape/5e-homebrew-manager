<!--
  AgentRunBanner - the top of a review step while the agent answers: what it
  was asked, what it is doing now, Stop, and until it says, a word that
  permission requests come up as prompts.
-->
<script lang="ts">
  import type { AgentRun } from '#lib/state/parser-controller.svelte.ts';
  import Button from '#lib/ui/Button.svelte';
  import WorkingBanner from '#lib/ui/WorkingBanner.svelte';

  let {
    run,
    onstop,
  }: { run: Pick<AgentRun, 'phase' | 'doing' | 'stopping'>; onstop: () => void } =
    $props();
</script>

<WorkingBanner
  title="{run.phase}…"
  detail={run.doing ||
    "This can take a few minutes depending on the content you're converting. If it asks to open a file or a page, you'll be asked to allow it."}
>
  <Button
    size="small"
    data-action="stop-agent"
    disabled={run.stopping}
    onclick={onstop}>{run.stopping ? 'Stopping…' : 'Stop'}</Button
  >
</WorkingBanner>
