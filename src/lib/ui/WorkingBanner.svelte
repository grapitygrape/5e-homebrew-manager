<!--
  ui/WorkingBanner.svelte - a banner for a job under way that can't count its
  steps: a spinning icon, what it is doing, a line under it, and a bar
  sweeping along the bottom edge so a long wait still reads as alive. Built
  on mimic-banner in the info tone. `children` go at the end (a Stop button).
-->
<script lang="ts">
  import type { Snippet } from 'svelte';

  let {
    title,
    detail,
    children,
  }: { title: string; detail?: string; children?: Snippet } = $props();
</script>

<div class="mimic-banner mimic-tone-info working-banner" role="status">
  <i
    class="fa-sharp-duotone fa-regular fa-spinner-third working-banner-spinner"
    aria-hidden="true"
  ></i>
  <div class="working-banner-text">
    <strong>{title}</strong>
    <!-- Can change every second: not read out each time. -->
    {#if detail}<span aria-live="off">{detail}</span>{/if}
  </div>
  {#if children}<div class="working-banner-action">{@render children()}</div>{/if}
  <div class="working-banner-bar" aria-hidden="true"></div>
</div>

<style>
  /* ── Working Banner - Base ────────────────────────────────────────────── */
  .working-banner {
    position: relative;
    flex-wrap: nowrap;
    overflow: hidden;
    font-size: var(--text-base);
  }

  .working-banner-spinner {
    flex: none;
    font-size: 1.5rem;
    animation: working-banner-spin 0.9s linear infinite;
  }

  .working-banner-text {
    display: flex;
    flex-direction: column;
    gap: 0.125rem;

    & span {
      color: var(--text-muted);
      font-size: var(--text-sm);
    }
  }

  .working-banner-action {
    flex: none;
    margin-inline-start: auto;
  }

  /* ── Working Banner - Progress ────────────────────────────────────────── */
  .working-banner-bar {
    position: absolute;
    inset-inline: 0;
    inset-block-end: 0;
    block-size: 0.1875rem;

    &::before {
      display: block;
      inline-size: 30%;
      block-size: 100%;
      background: linear-gradient(
        to right,
        transparent,
        currentcolor,
        transparent
      );
      content: '';
      animation: working-banner-sweep 1.4s ease-in-out infinite;
    }
  }

  @keyframes working-banner-sweep {
    from {
      transform: translateX(-100%);
    }

    to {
      transform: translateX(340%);
    }
  }

  @keyframes working-banner-spin {
    to {
      transform: rotate(1turn);
    }
  }

  /* ── Working Banner - Reduced Motion ──────────────────────────────────── */
  @media (prefers-reduced-motion: reduce) {
    .working-banner-spinner,
    .working-banner-bar::before {
      animation-duration: 4s;
    }
  }
</style>
