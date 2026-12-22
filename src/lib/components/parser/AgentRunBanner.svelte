<!--
  AgentRunBanner - the top of a review step while the agent answers: what it
  is doing now, and a word that permission requests come up as prompts.
-->
<script lang="ts">
  import WorkingBanner from '#lib/ui/WorkingBanner.svelte';

  let { phase }: { phase: string } = $props();
</script>

<WorkingBanner
  title="{phase}…"
  detail="This can take a few minutes depending on the content you're converting. If it asks to open a file or a page, you'll be asked to allow it."
/>
