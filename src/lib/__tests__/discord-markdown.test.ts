/** Tests for discord-markdown.ts — the embed preview's Markdown reader. */
import { describe, it, expect } from 'vitest';
import { discordMarkdownToHtml as md } from '../discord-markdown.ts';

describe('discordMarkdownToHtml', () => {
  it("reads Discord's marks, with __ as underline", () => {
    expect(md('**b** *i* __u__ ~~s~~ `c`')).toBe(
      '<p><strong>b</strong> <em>i</em> <u>u</u> <s>s</s> <code>c</code></p>',
    );
  });

  it('keeps escaped marks as text and escapes HTML', () => {
    expect(md('2\*3 <b>&')).toBe('<p>2*3 &lt;b&gt;&amp;</p>');
  });

  it('links only http(s) URLs', () => {
    expect(md('[Full spell](https://x.test/a?b=1&c=2)')).toBe(
      '<p><a href="https://x.test/a?b=1&amp;c=2" target="_blank" rel="noreferrer">Full spell</a></p>',
    );
    expect(md('[x](javascript:alert(1))')).not.toContain('<a');
  });

  it('splits paragraphs, keeps line breaks, and builds lists', () => {
    expect(md('one\ntwo\n\n- a\n- b\n\n1. c')).toBe(
      '<p>one<br>two</p><ul><li>a</li><li>b</li></ul><ol><li>c</li></ol>',
    );
  });
});
