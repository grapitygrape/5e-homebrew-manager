<!--
  OldModuleNote - why Send, or the Foundry tab's View or Update, can't be used
  in a world whose module is too old (`tooOldToSend`, lib/foundry-send.ts,
  `tooOldToView`, lib/state/foundry-tab.svelte.ts, and `tooOld`,
  lib/state/entry-update.svelte.ts).
-->
<script lang="ts">
  import StatusText from '#lib/ui/StatusText.svelte';
</script>

<StatusText as="p" variant="error">
  The module in this world is too old. Update it from Settings, then reload the
  world.
</StatusText>
