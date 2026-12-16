/** Tests for lib/intake-send.ts — the "send to…" menu's addresses. */
import { describe, it, expect } from 'vitest';
import { MAX_PREFILL_URL, sendTarget } from '../intake-send.ts';

describe('sendTarget', () => {
  it('prefills Claude and ChatGPT when the prompt fits in the address', () => {
    expect(sendTarget('claude', 'Hi & bye?')).toEqual({ url: 'https://claude.ai/new?q=Hi%20%26%20bye%3F', prefilled: true, label: 'Claude' });
    expect(sendTarget('chatgpt', 'x').url).toBe('https://chatgpt.com/?q=x');
  });

  it('copies instead when the prompt is too long, and always for Gemini', () => {
    const long = 'a'.repeat(MAX_PREFILL_URL);
    expect(sendTarget('claude', long)).toEqual({ url: 'https://claude.ai/new', prefilled: false, label: 'Claude' });
    expect(sendTarget('gemini', 'x')).toEqual({ url: 'https://gemini.google.com/app', prefilled: false, label: 'Gemini' });
  });
});
