<!--
  ReskinOffBanner - warns on a page whose site changes need Reskin the site,
  while that module is off. Says nothing until the module list has loaded.
-->
<script lang="ts">
  import { goto } from '$app/navigation';
  import Banner from '#lib/ui/Banner.svelte';
  import Button from '#lib/ui/Button.svelte';
  import { siteModules } from '#lib/state/site-modules.svelte.ts';

  let { what }: { what: string } = $props();
</script>

{#if siteModules.reskin === false}
  <Banner
    tone="warn"
    text={`Reskin the site is off, so ${what} won't work on the site. Turn it on in Customize Site.`}
  >
    <Button size="small" onclick={() => goto('/customize')}>
      Customize Site
    </Button>
  </Banner>
{/if}
