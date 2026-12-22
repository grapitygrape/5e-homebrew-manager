<!--
  PictureField - pictures to convert, around the wizard's paste box: paste one
  anywhere in the step, drop some on it, or pick files. Each shows as a
  thumbnail that a click removes. They go to the creator's agent beside the
  prompt, so it's only used where one can run (desktop).
-->
<script lang="ts">
  import type { Snippet } from 'svelte';
  import type { AgentImage } from '#lib/agent-answer.ts';
  import {
    isPicture,
    MAX_PICTURES,
    pictureUrl,
    readPicture,
  } from '#lib/pictures.ts';
  import { errorText } from '#lib/util.ts';
  import Button from '#lib/ui/Button.svelte';
  import StatusText from '#lib/ui/StatusText.svelte';

  let {
    pictures = $bindable([]),
    children,
  }: { pictures?: AgentImage[]; children: Snippet } = $props();

  let picker = $state<HTMLInputElement>();
  let error = $state('');

  async function add(files: Iterable<File>) {
    error = '';
    try {
      const read = await Promise.all([...files].filter(isPicture).map(readPicture));
      const all = [...pictures, ...read];
      pictures = all.slice(0, MAX_PICTURES);
      if (all.length > MAX_PICTURES)
        error = `Only the first ${MAX_PICTURES} pictures were kept. Convert the rest in another run.`;
    } catch (e) {
      error = errorText(e);
    }
  }

  /** Copied text can bring a picture of itself along; the text is what was meant. */
  function onpaste(e: ClipboardEvent) {
    const files = [...(e.clipboardData?.files ?? [])].filter(isPicture);
    if (!files.length || e.clipboardData?.getData('text/plain').trim()) return;
    e.preventDefault();
    void add(files);
  }

  function ondrop(e: DragEvent) {
    const files = [...(e.dataTransfer?.files ?? [])].filter(isPicture);
    if (!files.length) return;
    e.preventDefault();
    void add(files);
  }

  function ondragover(e: DragEvent) {
    if (e.dataTransfer?.types.includes('Files')) e.preventDefault();
  }
</script>

<svelte:window {onpaste} />

<div
  class="picture-field"
  role="group"
  aria-label="Content to convert"
  {ondrop}
  {ondragover}
>
  {@render children()}
  <div class="picture-field-row">
    {#each pictures as picture, i (picture)}
      <button
        type="button"
        class="picture-field-thumbnail"
        data-action="remove-picture"
        title="Remove this picture"
        aria-label="Remove picture {i + 1}"
        onclick={() => (pictures = pictures.filter((p) => p !== picture))}
      >
        <img src={pictureUrl(picture)} alt="" />
        <i class="fa-sharp-duotone fa-regular fa-xmark" aria-hidden="true"></i>
      </button>
    {/each}
    <Button
      size="small"
      data-action="add-picture"
      disabled={pictures.length >= MAX_PICTURES}
      onclick={() => picker?.click()}
    >
      <i class="fa-sharp-duotone fa-regular fa-image" aria-hidden="true"></i>
      Add pictures
    </Button>
    {#if !pictures.length}<span class="picture-field-hint"
        >Or paste or drop a screenshot of a stat block or table. Your agent
        reads it.</span
      >{/if}
    <input
      bind:this={picker}
      type="file"
      accept="image/*"
      multiple
      hidden
      onchange={(e) => {
        void add([...(e.currentTarget.files ?? [])]);
        e.currentTarget.value = '';
      }}
    />
  </div>
  {#if error}<StatusText as="p" variant="warning">{error}</StatusText>{/if}
</div>

<style>
  /* ── Picture Field - Layout ───────────────────────────────────────────── */
  .picture-field {
    flex: 1;
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
    min-block-size: 0;
  }

  .picture-field-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2);
  }

  .picture-field-hint {
    color: var(--text-muted);
    font-size: var(--text-sm);
  }

  /* ── Picture Field - Thumbnails ───────────────────────────────────────── */
  .picture-field-thumbnail {
    position: relative;
    padding: 0;
    background: var(--bg-field);
    border: 1px solid var(--border-strong);
    border-radius: var(--radius-sm);
    overflow: hidden;
    cursor: pointer;

    & img {
      display: block;
      inline-size: 5rem;
      block-size: 3.5rem;
      object-fit: cover;
    }

    & i {
      position: absolute;
      inset-block-start: 0;
      inset-inline-end: 0;
      padding: 0.25rem;
      font-size: var(--text-xs);
      color: var(--text-main);
      background: var(--bg-elevated);
      border-end-start-radius: var(--radius-sm);
    }
  }

  /* ── Picture Field - States ───────────────────────────────────────────── */
  .picture-field-thumbnail:is(:hover, :focus-visible) {
    border-color: var(--danger);
  }
</style>
