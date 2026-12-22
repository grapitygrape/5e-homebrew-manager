/** Tests for engine/audit/convert-prompt.ts — the convert-to-homebrew prompt. */
import { describe, it, expect } from 'vitest';
import {
  buildConvertPrompt,
  guidesForTypes,
  readTypesReply,
  typesPrompt,
  type ConvertPromptInput,
} from '../audit/convert-prompt.ts';

const base: ConvertPromptInput = {
  source: 'Ember Lash\n1st-level evocation\nTake 2d6 fire damage.',
  file: 'Me; My Brew.json',
  filePath: 'C:/repos/5e/homebrew/Me; My Brew.json',
  doc: {
    _meta: {
      sources: [{ json: 'MyBrew', full: 'My Brew' }],
      edition: 'classic',
    },
    spell: [{ name: 'Frost Step', source: 'MyBrew' }],
  },
  paths: {
    guides: 'C:/repos/5e-homebrew-manager/guides',
    data: 'C:/repos/5e/data',
    homebrew: 'C:/repos/5e/homebrew',
    schema: 'C:/repos/5etools-utils/schema/brew',
  },
  schemaVersion: '0.17.23',
};

describe('buildConvertPrompt', () => {
  const text = buildConvertPrompt(base);

  it('sends the agent to the pictures, with the text or in place of it', () => {
    expect(text).not.toContain('attached picture');
    const both = buildConvertPrompt({ ...base, images: 2 });
    expect(both).toContain('Ember Lash');
    expect(both).toContain('More of the source is in the 2 attached pictures');
    const alone = buildConvertPrompt({ ...base, source: '', images: 1 });
    expect(alone).toContain('The source is the attached picture');
    expect(alone).not.toContain('```text');
    expect(typesPrompt('', 1)).toContain('The source is the attached picture');
  });

  it('points at every folder the model needs', () => {
    expect(text).toContain(
      'Conversion guides: `C:/repos/5e-homebrew-manager/guides`',
    );
    expect(text).toContain('Site data: `C:/repos/5e/data`');
    expect(text).toContain('Homebrew folder: `C:/repos/5e/homebrew`');
    expect(text).toContain(
      'Brew schemas: `C:/repos/5etools-utils/schema/brew` (5etools-utils v0.17.23)',
    );
    expect(text).toContain('`Spec_Copy.md`');
  });

  it('names guides by one rule and lists only the exceptions', () => {
    expect(text).toContain(
      "Each type's guide is `<type, lowercased>-conversion.md`",
    );
    expect(text).toContain(
      '- `item` also has `weapon-conversion.md` (weapon) and `tool-conversion.md` (tool).',
    );
    expect(text).toContain('- `race` uses `ancestry-conversion.md`.');
    expect(text).toContain('`legendaryGroup`, ');
    // Types that follow the rule get no line of their own.
    expect(text).not.toContain('`spell-conversion.md`');
    expect(text).not.toContain('`racefluff-conversion.md`');
  });

  it('flags an incomplete source above the JSON instead of filling it in', () => {
    expect(text).toContain('Read the whole source first.');
    expect(text).toContain("Don't invent the missing part.");
    expect(text).toContain(
      "If the source is incomplete (step 1), the reply's first line is the `INCOMPLETE:` line.",
    );
  });

  it('leaves the checks to the manager and skips the conversion skill', () => {
    expect(text).toContain("Don't run schema or link checks");
    expect(text).not.toContain('temporary file');
    expect(text).toContain("Don't load a conversion skill");
  });

  it('puts the source text before the instructions', () => {
    const at = text.indexOf('Ember Lash');
    expect(at).toBeGreaterThan(-1);
    expect(at).toBeLessThan(text.indexOf('## How to convert'));
  });

  it("describes the target file's sources, edition and contents", () => {
    expect(text).toContain('- Path: `C:/repos/5e/homebrew/Me; My Brew.json`');
    expect(text).toContain(
      '- Source: `MyBrew` (My Brew). Every entry uses it.',
    );
    expect(text).toContain('- Edition: classic');
    expect(text).toContain('- Contents: 1 spell');
    expect(text).toContain('{@item dagger|phb}');
  });

  it('switches tag sourcing for a 2024 file', () => {
    const one = buildConvertPrompt({
      ...base,
      doc: { _meta: { sources: [{ json: 'MyBrew' }], edition: 'one' } },
    });
    expect(one).toContain('{@item dagger|xphb}');
    expect(one).not.toContain('{@item dagger|phb}');
    expect(one).toContain('"the Poisoned condition", "Fire damage"');
  });

  it('lowercases conditions and damage types for a 2014 file', () => {
    expect(text).toContain('"the poisoned condition", "fire damage"');
  });

  it('has the model pick the edition when the file has none', () => {
    const p = buildConvertPrompt({ ...base, doc: null });
    expect(p).toContain('- Edition: not set');
    expect(p).toContain("Put your choice in the reply's `_meta.edition`");
    expect(p).toContain('Add `_meta` only for `dependencies` and `edition`');
    expect(text).toContain('Add `_meta` only for `dependencies`,');
  });

  it('gives standard handling for recurring defects', () => {
    expect(text).toContain('## Standard handling');
    expect(text).toContain('add "(minimum of once)"');
    expect(text).toContain('Channel Divinity');
    expect(text).toContain('Fixed damage with no dice');
  });

  it('asks for dependencies on links into other brews', () => {
    expect(text).toContain('`meta.md`');
    expect(text).toContain(
      '`{@spell arcane ablation|KT-CLL}` needs `"spell": ["KT-CLL"]`',
    );
  });

  it('falls back to UNKNOWN when the file has no source', () => {
    const empty = buildConvertPrompt({
      ...base,
      doc: null,
      filePath: undefined,
    });
    expect(empty).toContain('Use `"UNKNOWN"` for every entry');
    expect(empty).not.toMatch(/ask me/i);
    expect(empty).toContain('- Contents: empty');
    expect(empty).not.toContain('- Path:');
  });

  it('asks for the reply the merge reads, plus defects and guide gaps', () => {
    expect(text).toContain(
      'One JSON block holding every converted entry, keyed by homebrew property',
    );
    expect(text).toContain('Fixes:');
    expect(text).toContain('Review:');
    expect(text).toContain('Guide gaps:');
  });

  it('fences the source so its own backticks cannot close the block', () => {
    const p = buildConvertPrompt({
      ...base,
      source: 'see ```this``` and ````that````',
    });
    expect(p).toContain('`````text\nsee ```this``` and ````that````\n`````\n');
  });

  it('converts first and never waits on an answer', () => {
    expect(text).toContain('Do the whole conversion in this reply');
    expect(text).not.toMatch(/ask me/i);
  });

  it('picks among several sources rather than asking', () => {
    const p = buildConvertPrompt({
      ...base,
      doc: { _meta: { sources: [{ json: 'A1brew' }, { json: 'B2brew' }] } },
    });
    expect(p).toContain(
      '- Sources: `A1brew`, `B2brew`. Use the one the text belongs to',
    );
  });

  it('leaves out folders it was not given', () => {
    const p = buildConvertPrompt({ ...base, paths: {} });
    expect(p).not.toContain('Conversion guides:');
    expect(p).toContain("If you can't open these folders");
  });

  it('links published guides and schema markdown with repo fallback instructions', () => {
    const p = buildConvertPrompt({
      ...base,
      paths: {
        ...base.paths,
        guideSource: {
          kind: 'published',
          baseUrl: 'https://tools.example.com/hbm-guides',
          fallbackBaseUrl:
            'https://raw.githubusercontent.com/grapitygrape/5e-homebrew-manager/v0.8.0/guides',
          fallbackLabel: 'GitHub v0.8.0',
        },
        schemaSource: {
          kind: 'published-markdown',
          baseUrl: 'https://tools.example.com/hbm-guides/schema',
          types: ['spell', 'item'],
          fallbackBaseUrl:
            'https://raw.githubusercontent.com/brew-owner/brew-utils/v0.17.23/schema/brew',
          fallbackLabel: '5etools-utils v0.17.23',
        },
      },
    });
    expect(p).toContain(
      'https://tools.example.com/hbm-guides/<type, lowercased>-conversion.md',
    );
    expect(p).toContain(
      'https://tools.example.com/hbm-guides/ancestry-conversion.md',
    );
    expect(p).toContain('https://tools.example.com/hbm-guides/Spec_Copy.md');
    expect(p).toContain(
      'https://tools.example.com/hbm-guides/schema/index.md',
    );
    expect(p).toContain('Try the published site URLs above first.');
    expect(p).toContain(
      'https://raw.githubusercontent.com/grapitygrape/5e-homebrew-manager/v0.8.0/guides/<file>',
    );
    expect(p).toContain(
      'https://raw.githubusercontent.com/brew-owner/brew-utils/v0.17.23/schema/brew/',
    );
    expect(p).not.toContain("If you can't open these folders");
    expect(p).toContain('Do the whole conversion in this reply');
  });

  it('asks for files if custom published guides are unreachable', () => {
    const p = buildConvertPrompt({
      ...base,
      paths: {
        ...base.paths,
        guideSource: {
          kind: 'published',
          baseUrl: 'https://tools.example.com/hbm-guides',
        },
        schemaSource: {
          kind: 'published-markdown',
          baseUrl: 'https://tools.example.com/hbm-guides/schema',
          types: ['spell'],
        },
      },
    });
    expect(p).toContain('Try the published site URLs above first.');
    expect(p).toContain('ask me to attach the guide files you need');
    expect(p).not.toContain('raw.githubusercontent.com');
  });

  it('links GitHub raw copies directly without a folder fallback line', () => {
    const p = buildConvertPrompt({
      ...base,
      paths: {
        ...base.paths,
        guideSource: {
          kind: 'github',
          baseUrl:
            'https://raw.githubusercontent.com/grapitygrape/5e-homebrew-manager/v0.8.0/guides',
          version: '0.8.0',
        },
        schemaSource: {
          kind: 'github-raw',
          baseUrl:
            'https://raw.githubusercontent.com/brew-owner/brew-utils/v0.17.23/schema/brew',
          version: '0.17.23',
        },
      },
    });
    expect(p).toContain(
      'https://raw.githubusercontent.com/grapitygrape/5e-homebrew-manager/v0.8.0/guides/weapon-conversion.md',
    );
    expect(p).toContain(
      'https://raw.githubusercontent.com/grapitygrape/5e-homebrew-manager/v0.8.0/guides/meta.md',
    );
    expect(p).toContain(
      'https://raw.githubusercontent.com/brew-owner/brew-utils/v0.17.23/schema/brew/homebrew.json',
    );
    expect(p).not.toContain("If you can't open these folders");
    expect(p).toContain('Do the whole conversion in this reply');
  });

  it('asks for guide files before converting when no public copy exists', () => {
    const p = buildConvertPrompt({
      ...base,
      paths: {
        ...base.paths,
        guideSource: { kind: 'ask' },
        schemaSource: { kind: 'ask' },
      },
    });
    expect(p).toContain('ask me to attach the exact files you need first');
    expect(p).toContain("don't convert from memory of the homebrew JSON format");
    expect(p).not.toContain('convert anyway from these instructions');
    expect(p).not.toContain('A reply without the JSON is a failed reply');
    expect(p).toContain('`<type, lowercased>-conversion.md`');
    expect(p).toContain('`Spec_Copy.md`');
  });
});

describe('buildConvertPrompt with the guides in it', () => {
  const text = buildConvertPrompt({
    ...base,
    paths: {
      ...base.paths,
      guideSource: {
        kind: 'published',
        baseUrl: 'https://tools.example/hbm-guides',
      },
    },
    guideText: { 'spell-conversion.md': '# Spells\nLevel goes in `level`.' },
  });

  it('drops the folders and URLs the agent cannot open', () => {
    expect(text).not.toContain('https://tools.example');
    expect(text).not.toContain('C:/repos/5e/homebrew`');
    expect(text).not.toContain('C:/repos/5etools-utils');
    expect(text).not.toContain('ask me to attach');
    expect(text).toContain(
      '- Conversion guides: at the end of this prompt, under "Guides": `spell-conversion.md`.',
    );
  });

  it('carries the guides after the reply format', () => {
    expect(text.indexOf('=== GUIDE: spell-conversion.md ===')).toBeGreaterThan(
      text.indexOf('## Reply with'),
    );
    expect(text).toContain('# Spells\nLevel goes in `level`.\n=== END GUIDE ===');
  });
});

describe('guides by type', () => {
  it("takes every guide of a type, an item's weapon and tool guides too", () => {
    expect(guidesForTypes(['item', 'race'])).toEqual([
      'item-conversion.md',
      'weapon-conversion.md',
      'tool-conversion.md',
      'ancestry-conversion.md',
    ]);
  });

  it('reads the types the agent named, keeping only known ones', () => {
    expect(
      readTypesReply('Here:\n```json\n["spell", "potion", "spell", "feat"]\n```'),
    ).toEqual(['spell', 'feat']);
    expect(() => readTypesReply('```json\n["potion"]\n```')).toThrow(
      'Pick the types instead',
    );
    expect(() => readTypesReply('spells, I think')).toThrow("wasn't JSON");
  });
});
