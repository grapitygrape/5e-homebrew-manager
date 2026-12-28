/**
 * engine/foundry/html-tidy.ts: text Foundry's server tidied reads the same as
 * what was written, and an edit doesn't.
 */
import { describe, expect, it } from 'vitest';
import { tidyHtml } from '../foundry/html-tidy.ts';

describe('tidyHtml', () => {
  const same: Record<string, [wrote: string, kept: string]> = {
    'characters for their codes': [
      '<p>a&nbsp;&#8212;&#x2014; &amp; "b" &lt;</p>',
      '<p>a\u00a0\u2014\u2014 &amp; "b" &lt;</p>',
    ],
    'tags that close themselves': ['<br/><hr />', '<br><hr>'],
    'a paragraph a list ends': [
      '<p>a<ul><li>b</ul>',
      '<p>a</p><ul><li>b</li></ul>',
    ],
    'lists in lists': [
      '<ul><li>a<ul><li>b</ul><li>c</ul>',
      '<ul><li>a<ul><li>b</li></ul></li><li>c</li></ul>',
    ],
    "a table's rows and cells": [
      '<table><tr><td>1<td>2<tr><td>3</table>',
      '<table><tbody><tr><td>1</td><td>2</td></tr><tr><td>3</td></tr></tbody></table>',
    ],
    'scripts, comments and what a click runs': [
      `<p onclick='x("a>b")'>a</p><script>if (a < b) c()</script><!-- d -->`,
      '<p>a</p>',
    ],
    'quotes around a setting': ["<b class='x'>a</b>", '<b class="x">a</b>'],
    'a setting with no value': [
      '<details open><p>a</p></details>',
      '<details open=""><p>a</p></details>',
    ],
    "a secret section's own id": [
      '<section id="secret-aaaaaaaaaaaaaaaa">a</section>',
      '<section id="secret-bbbbbbbbbbbbbbbb">a</section>',
    ],
  };
  for (const [name, [wrote, kept]] of Object.entries(same))
    it(`the same: ${name}`, () => {
      expect(tidyHtml(wrote)).toBe(tidyHtml(kept));
    });

  const edits: Record<string, [string, string]> = {
    'where a tag ends': ['<p><b>a b</b></p>', '<p><b>a</b> b</p>'],
    'a tag for its codes': ['<p>&lt;b&gt;a</p>', '<p><b>a</b></p>'],
    'what a link points to': [
      '<p>@UUID[Item.a]{x}</p>',
      '<p>@UUID[Item.b]{x}</p>',
    ],
    'a setting with no value': [
      '<details>a</details>',
      '<details open>a</details>',
    ],
    'an image': ['<img src="a.webp">', '<img src="b.webp">'],
  };
  for (const [name, [a, b]] of Object.entries(edits))
    it(`an edit: ${name}`, () => {
      expect(tidyHtml(a)).not.toBe(tidyHtml(b));
    });
});
