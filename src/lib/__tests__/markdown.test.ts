/** Tests for markdown.ts — guide rendering for the Guides page. */
import { describe, it, expect } from 'vitest';
import { splitGuideTitle } from '../markdown.ts';

describe('splitGuideTitle', () => {
  it('takes the leading H1, shortcode and all, off the body', () => {
    const { titleHtml, body } = splitGuideTitle(
      '# Spell Fluff `spellFluff`\r\n\r\nIntro.\n\n## Fields\n',
    );
    expect(titleHtml).toBe('Spell Fluff <code>spellFluff</code>');
    expect(body).toBe('\r\nIntro.\n\n## Fields\n');
  });

  it('leaves a document without a leading H1 alone', () => {
    const md = 'Intro.\n\n# Later heading\n';
    expect(splitGuideTitle(md)).toEqual({ titleHtml: null, body: md });
  });
});
