<!--
  OldModuleNote - why Send is off for a world whose module is too old
  (`tooOldToSend`, lib/foundry-send.ts).
-->
<script lang="ts">
  import StatusText from '#lib/ui/StatusText.svelte';
</script>

<StatusText as="p" variant="error">
  The module in this world is too old. Update it from Settings, then reload the
  world.
</StatusText>
