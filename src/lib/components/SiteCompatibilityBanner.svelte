<!--
  SiteCompatibilityBanner — Reusable alert shown when the local `5e` checkout
  is ahead of (or optionally behind) the 5etools version bundled with this app,
  offering a one-click switch back to the supported version without touching
  `5etools-utils` or `5e-homebrew`.
-->
<script lang="ts">
  import Banner from '#lib/ui/Banner.svelte';
  import Button from '#lib/ui/Button.svelte';
  import type { SiteCompatibility, SupportedSite } from '#lib/api/index.ts';

  interface Props {
    supportedSite: SupportedSite | null;
    compatibility: SiteCompatibility;
    currentVersion?: string | null;
    busy?: boolean;
    /** Show an informational banner when `5e` is older than the supported version. */
    showBehind?: boolean;
    onSwitch: () => void;
  }

  let {
    supportedSite,
    compatibility,
    currentVersion = null,
    busy = false,
    showBehind = true,
    onSwitch,
  }: Props = $props();

  const supportedLabel = $derived(
    supportedSite ? supportedSite.tag || `v${supportedSite.version}` : '',
  );
  const currentLabel = $derived(
    currentVersion ? `v${currentVersion.replace(/^v/, '')}` : 'your checkout',
  );
  const visible = $derived(
    !!supportedSite &&
      (compatibility === 'ahead' || (showBehind && compatibility === 'behind')),
  );
</script>

{#if visible}
  {#if compatibility === 'ahead'}
    <Banner
      tone="warn"
      text={`5etools ${currentLabel} is newer than the version this app supports (${supportedLabel}). Customizations may fail until you switch 5e back or update Homebrew Manager.`}
    >
      <Button
        size="small"
        data-action="switch-supported"
        disabled={busy}
        onclick={onSwitch}
      >
        Switch 5e to supported {supportedLabel}
      </Button>
    </Banner>
  {:else if compatibility === 'behind'}
    <Banner
      tone="ok"
      text={`This app supports 5etools ${supportedLabel} (${currentLabel} is checked out).`}
    >
      <Button
        size="small"
        data-action="switch-supported"
        disabled={busy}
        onclick={onSwitch}
      >
        Update 5e to {supportedLabel}
      </Button>
    </Banner>
  {/if}
{/if}
