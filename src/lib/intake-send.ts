/**
 * lib/intake-send.ts — "send to…" for a call's prompt on the Prepare for
 * Foundry page (2026-12-15: like Mintlify's export menu): open a
 * chat provider's new chat with the prompt filled in where the provider
 * takes it in the address, or copy it and open the provider to paste.
 *
 * Prefill, as the providers take it (December 2026): claude.ai `/new?q=`,
 * chatgpt.com `/?q=`; Gemini has no documented prefill, so its prompt is
 * always copied. Intake prompts are usually far longer than an address can
 * carry (the desktop opens links through the system shell, which has its
 * own limit), so past `MAX_PREFILL_URL` the prompt is copied instead.
 */

export type SendProvider = 'claude' | 'chatgpt' | 'gemini';

export const SEND_PROVIDERS: readonly { id: SendProvider; label: string; home: string; prefill?: string }[] = [
  { id: 'claude', label: 'Claude', home: 'https://claude.ai/new', prefill: 'https://claude.ai/new?q=' },
  { id: 'chatgpt', label: 'ChatGPT', home: 'https://chatgpt.com/', prefill: 'https://chatgpt.com/?q=' },
  { id: 'gemini', label: 'Gemini', home: 'https://gemini.google.com/app' },
];

/** The longest address to open with the prompt in it; longer prompts are copied. */
export const MAX_PREFILL_URL = 2000;

/** Where to send a prompt: the address to open, and whether the prompt rides in it (else copy it first). */
export function sendTarget(provider: SendProvider, prompt: string): { url: string; prefilled: boolean; label: string } {
  const p = SEND_PROVIDERS.find((x) => x.id === provider);
  if (!p) throw new Error(`Unknown provider: ${provider}`);
  if (p.prefill) {
    const url = p.prefill + encodeURIComponent(prompt);
    if (url.length <= MAX_PREFILL_URL) return { url, prefilled: true, label: p.label };
  }
  return { url: p.home, prefilled: false, label: p.label };
}
