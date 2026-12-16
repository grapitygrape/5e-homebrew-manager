<!--
  SendMenu - "Copy prompt" and the "send to…" menu beside it: copy, or open
  Claude, ChatGPT or Gemini with the prompt (lib/intake-send.ts). Shared by a
  waiting request (WaitingCall) and Make changes (build/MakeChanges). It only
  reports the choice; the parent gets the prompt and does the copy or send.
-->
<script lang="ts">
  import Button from '#lib/ui/Button.svelte';
  import Menu, { type MenuItem } from '#lib/ui/Menu.svelte';
  import { SEND_PROVIDERS, type SendProvider } from '#lib/intake-send.ts';

  let {
    oncopy,
    onsend,
    disabled = false,
  }: {
    oncopy: () => void;
    /** Open a chat provider with the prompt (filled in, or copied to paste). */
    onsend: (provider: SendProvider) => void;
    disabled?: boolean;
  } = $props();

  const sendItems = $derived<MenuItem[]>([
    { label: 'Copy prompt', action: 'copy', icon: 'fa-copy', disabled, onselect: oncopy },
    ...SEND_PROVIDERS.map((p, i) => ({
      label: `Open in ${p.label}`,
      action: `send-${p.id}`,
      icon: 'fa-arrow-up-right-from-square',
      divider: i === 0,
      disabled,
      title: p.prefill
        ? `A new ${p.label} chat with the prompt filled in (copied instead when it's too long for a link)`
        : `Copies the prompt and opens ${p.label} to paste it`,
      onselect: () => onsend(p.id),
    })),
  ]);
</script>

<Button size="small" data-action="copy-prompt" {disabled} onclick={oncopy}>Copy prompt</Button>
<Menu items={sendItems} label="Send the prompt to…" />
