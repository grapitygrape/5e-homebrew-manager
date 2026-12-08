<!--
  PasteDialog — a modal with one paste field and one action (the Builder's
  Merge in JSON).

  `onsubmit` does the work. It resolves to close the dialog, or throws a
  message to show here, leaving the text in place to fix and retry. The text is
  bindable so the caller can keep it between openings.
-->
<script lang="ts">
  import Button from '#lib/ui/Button.svelte';
  import Modal from '#lib/ui/Modal.svelte';
  import PasteField from '#lib/components/PasteField.svelte';
  import { PendingAction } from '#lib/state/pending-action.svelte.ts';

  interface Props {
    title: string;
    label: string;
    intro: string;
    placeholder?: string;
    action: string;
    busyAction: string;
    value?: string;
    onsubmit: (text: string) => Promise<void>;
    onclose: () => void;
  }

  let {
    title,
    label,
    intro,
    placeholder,
    action,
    busyAction,
    value = $bindable(''),
    onsubmit,
    onclose,
  }: Props = $props();

  const pending = new PendingAction();

  async function submit() {
    if (await pending.run(() => onsubmit(value))) onclose();
  }
</script>

<Modal {title} {onclose}>
  <PasteField
    {label}
    {intro}
    {placeholder}
    error={pending.error}
    onsubmit={submit}
    bind:value
  />
  {#snippet footer()}
    <Button variant="text" onclick={onclose}>Cancel</Button>
    <Button
      variant="primary"
      onclick={submit}
      disabled={pending.busy || !value.trim()}
      title="Ctrl+Enter">{pending.busy ? busyAction : action}</Button
    >
  {/snippet}
</Modal>
