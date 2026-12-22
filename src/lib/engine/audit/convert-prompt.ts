/**
 * engine/audit/convert-prompt.ts — a prompt that tells a model how to convert
 * pasted text into entries for a brew file.
 *
 * INTENT
 *   The app doesn't convert anything itself. It assembles what a model needs to
 *   convert: where the guides, data and homebrew live, which guide covers which
 *   type, the target file's sources and edition, the rules that are easy to get
 *   wrong, and a reply format that brew-merge.ts can merge back. When guides
 *   are reachable by URL (published site or GitHub release), the model always
 *   converts first: unclear points become its own calls, listed for review
 *   after the JSON, and source defects are fixed and listed rather than left
 *   for me to decide. When guides aren't at a public URL (`ask` source), the
 *   prompt asks the model to request the needed guide files first rather than
 *   converting from memory. A file with no source gets UNKNOWN. The reply also
 *   asks for "Guide gaps", so each conversion shows where the guides fall
 *   short. A source that is cut off or missing a table it refers to is flagged
 *   on an INCOMPLETE: line above the JSON, where it can't be scrolled past;
 *   parseModelReply ignores prose outside the fence. The source goes first and
 *   the instructions after it, which long sources need. The manager runs the
 *   schema and link checks, so the model is told not to, and not to load a
 *   conversion skill (that one is for editing brew files directly).
 *
 * REUSE NOTES
 *   - Pure. prompt-client.ts gathers the folder paths, published guide sources,
 *     and schema version.
 *   - The guide list comes from GUIDE_MAP, so a new guide shows up here
 *     without a code change. Only guides that break the naming rule are
 *     spelled out.
 *   - STANDARD_HANDLING is the house answer to defects that keep coming up.
 *     When a conversion's Review or Guide gaps raises a new recurring one, add
 *     it there (or to the type's guide, if it's specific to one type).
 */
import { GUIDE_MAP } from './guide-map.ts';
import {
  contentsLine,
  editionOf,
  guideSection,
  type Edition,
} from './fix-prompt.ts';
import type { GuideSource, SchemaSource } from './published-guides.ts';
import { isObj, type Obj } from '../../util.ts';

export interface ConvertPromptPaths {
  guides?: string;
  data?: string;
  homebrew?: string;
  schema?: string;
  /** Resolved public/fallback guide source; omits to keep local-folder wording. */
  guideSource?: GuideSource;
  /** Resolved public/fallback schema source; omits to keep local-folder wording. */
  schemaSource?: SchemaSource;
}

export interface ConvertPromptInput {
  /** The text to convert, as pasted; may be empty when there are `images`. */
  source: string;
  /** How many pictures of the content go beside the prompt. */
  images?: number;
  file: string;
  /** Where the file lives on disk, when known. */
  filePath?: string;
  /** The brew being added to; null when the editor is empty. */
  doc: Record<string, unknown> | null;
  paths: ConvertPromptPaths;
  /** 5etools-utils version the schemas came from, when known. */
  schemaVersion?: string | null;
  /**
   * The guides' text by file name, put at the end of the prompt, for an agent
   * that can open no file or page. Folders and URLs are left out then.
   */
  guideText?: Record<string, string>;
}

/** The placeholder source for a file that has none yet. */
export const UNKNOWN_SOURCE = 'UNKNOWN';

/** Reference docs in the guides folder that conversions lean on. */
const REFERENCE_DOCS: [string, string][] = [
  [
    'meta.md',
    '`_meta`, including `dependencies` for content that links to or copies another brew',
  ],
  ['Spec_Copy.md', '`_copy` and `_mod`, for an entry based on an existing one'],
  ['prerequisite-reference.md', 'the `prerequisite` field'],
  [
    'additionalspells-reference.md',
    '`additionalSpells`, for spells granted by a feat, ancestry, subclass and so on',
  ],
  ['item-properties-reference.md', 'item property and type codes'],
];

/**
 * The standard handling for defects that keep turning up in source text. Each
 * one the model applies is listed under Fixes, so I can still see it.
 */
const STANDARD_HANDLING: string[] = [
  'A save with no DC where a parent rule already sets it (Channel Divinity, or a class that says its features use its spell save DC): not a defect. Leave it as written.',
  'A save with no DC anywhere else in a class or subclass feature: add "against your spell save DC". In a statblock: 8 + proficiency bonus + the ability modifier.',
  '"A number of times equal to your <ability> modifier": add "(minimum of once)".',
  'Conflicting numbers: use the one in the table, else the more specific statement. Also list it under "Review".',
  'Scaling with no threshold: use the class\'s usual breakpoints (5th, 11th and 17th level for cantrip-style scaling). Also list it under "Review".',
  'A gap in a numbered list: keep the numbering as written, since there is nothing to fill it with. List it under "Review".',
  'Fixed damage with no dice ("takes 1 lightning damage"): plain text, no tag.',
  "A name spelled two ways: use the form in the feature's own heading, everywhere.",
  'Names: keep the source\'s names for features and options, even where official content names the same thing differently (a domain whose first feature is "Domain Spells", not the domain\'s name).',
  'Wording that reads oddly but isn\'t wrong: keep it. List it under "Review" only if it might be a mistake.',
];

/** The guide a type gets by the naming rule, before exceptions. */
const ruleGuide = (prop: string) => `${prop.toLowerCase()}-conversion.md`;

/**
 * One naming rule, the types it covers, and the types that break it. Derived
 * from GUIDE_MAP, so a guide that doesn't follow the rule still gets listed.
 */
function guideLines(guideBaseUrl?: string): string[] {
  const byProp = new Map<string, string[]>();
  for (const [guide, v] of Object.entries(GUIDE_MAP))
    byProp.set(v.arrayProp, [...(byProp.get(v.arrayProp) ?? []), guide]);
  const ref = (g: string) =>
    guideBaseUrl ? `${guideBaseUrl}/${g}` : `\`${g}\``;
  const exceptions: string[] = [];
  for (const [prop, guides] of byProp) {
    const rule = ruleGuide(prop);
    const extra = guides.filter((g) => g !== rule);
    if (!extra.length) continue;
    const named = extra
      .map((g) => `${ref(g)} (${GUIDE_MAP[g].label.toLowerCase()})`)
      .join(' and ');
    exceptions.push(
      guides.includes(rule)
        ? `- \`${prop}\` also has ${named}.`
        : `- \`${prop}\` uses ${extra.map(ref).join(' and ')}.`,
    );
  }
  const pattern = guideBaseUrl
    ? `${guideBaseUrl}/<type, lowercased>-conversion.md`
    : '`<type, lowercased>-conversion.md`';
  return [
    `Each type's guide is ${pattern}, where the type is the homebrew property (\`legendaryGroup\` → ${ref(ruleGuide('legendaryGroup'))}). Exceptions:`,
    '',
    ...exceptions,
    '',
    `Types with a guide: ${[...byProp.keys()].map((p) => `\`${p}\``).join(', ')}.`,
  ];
}

function sourceList(doc: Obj | null): { json: string; full?: string }[] {
  const meta = doc?._meta;
  const sources =
    isObj(meta) && Array.isArray(meta.sources) ? meta.sources : [];
  return sources.flatMap((s) =>
    isObj(s) && typeof s.json === 'string'
      ? [
          {
            json: s.json,
            full: typeof s.full === 'string' ? s.full : undefined,
          },
        ]
      : [],
  );
}

/** Which source entries take: the file's one, the best fit of several, or UNKNOWN. */
function sourceLine(sources: { json: string; full?: string }[]): string {
  const list = sources
    .map((s) => `\`${s.json}\`${s.full ? ` (${s.full})` : ''}`)
    .join(', ');
  if (sources.length === 1) return `- Source: ${list}. Every entry uses it.`;
  if (sources.length)
    return `- Sources: ${list}. Use the one the text belongs to; if that isn't clear, use the first and list it under "Review".`;
  return `- Source: none yet. Use \`"${UNKNOWN_SOURCE}"\` for every entry, and wherever a tag or reference names this content's source. I'll rename it when the file gets a source.`;
}

/** Tag sourcing and casing for the file's edition, or how to pick one. */
function editionLines(edition: Edition | null): string[] {
  if (edition === 'one')
    return [
      '- This file uses the 2024 rules (`"edition": "one"`). Tag official content with its 2024 source: `{@spell fireball|xphb}`, `{@item dagger|xphb}`.',
      '- Casing follows the 2024 books: conditions and damage types are capitalized in running text ("the Poisoned condition", "Fire damage").',
    ];
  if (edition === 'classic')
    return [
      '- This file uses the 2014 rules (`"edition": "classic"`). Tag official content with its 2014 source: `{@spell fireball}` (PHB is the default), `{@item dagger|phb}`. A 2024 source (`xphb`, `xdmg`, `xmm`) anywhere is an error.',
      '- Casing follows the 2014 books: conditions and damage types are lowercase in running text ("the poisoned condition", "fire damage").',
    ];
  return [
    '- This file has no edition yet. Decide it from the text: 2024 rules capitalize conditions and damage types ("the Poisoned condition", "Fire damage") and use terms like species, Weapon Mastery and the Magic action. Otherwise use classic (2014). Put your choice in the reply\'s `_meta.edition` and list it under "Review".',
    '- Then tag and case to match: 2024 tags official content with its 2024 source (`{@spell fireball|xphb}`) and capitalizes conditions and damage types; 2014 tags with `{@spell fireball}` and `{@item dagger|phb}` and lowercases them.',
  ];
}

/** A fence longer than any backtick run in the text, so the text can't close it. */
function fenceFor(text: string): string {
  const longest = Math.max(
    0,
    ...[...text.matchAll(/`+/g)].map((m) => m[0].length),
  );
  return '`'.repeat(Math.max(3, longest + 1));
}

function guideBaseUrlOf(source: GuideSource | undefined): string | undefined {
  if (!source) return undefined;
  if (source.kind === 'published' || source.kind === 'github') {
    return source.baseUrl.replace(/\/+$/, '');
  }
  return undefined;
}

/** The source block of a prompt: the text, the pictures sent with it, or both. */
function sourceBlock(source: string, images = 0): string[] {
  const text = source.trim();
  const fence = fenceFor(text);
  const pictures = images === 1 ? 'the attached picture' : `the ${images} attached pictures`;
  const read =
    "Read every word, number and table cell in it. Where something can't be read, say so instead of guessing.";
  return [
    ...(text || !images ? [fence + 'text', text, fence] : []),
    ...(images
      ? [
          ...(text ? [''] : []),
          text
            ? `More of the source is in ${pictures}. ${read} Where a picture repeats the text above, go by the text.`
            : `The source is ${pictures}. ${read}`,
        ]
      : []),
  ];
}

export function buildConvertPrompt(input: ConvertPromptInput): string {
  const { doc, paths, file } = input;
  const sources = sourceList(doc);
  const edition = editionOf(doc);
  // Attached guides stand in for every folder and URL: the agent reading it can open neither.
  const attached = input.guideText;
  const guideSource = attached ? undefined : paths.guideSource;
  const schemaSource = attached ? undefined : paths.schemaSource;
  const guideBaseUrl = guideBaseUrlOf(guideSource);
  const askForGuides = guideSource?.kind === 'ask';
  const out: string[] = [];

  // Source first: instructions placed after a long document are followed
  // better than ones it buries.
  out.push(
    `Convert the source text below into homebrew JSON for my file \`${file}\`. I'll paste your reply into my homebrew manager, which merges the JSON into the file, so follow the reply format exactly. The instructions come after the source text.`,
    '',
    '## Source text',
    '',
    ...sourceBlock(input.source, input.images),
    '',
    '## Instructions',
    '',
    askForGuides
      ? 'Before converting, you need the conversion guide for each homebrew type in the source text and any reference docs it uses (see "Guides by type" and "Where things are" below). Because these aren\'t at a public URL you can fetch, ask me to attach the exact files you need first and wait for them before writing JSON. Once you have them, do the whole conversion in one reply: where something is unclear, make the best call, carry on, and list the call under "Review" at the end.'
      : 'Do the whole conversion in this reply. Don\'t stop to ask first: where something is unclear, make the best call, carry on, and list the call under "Review" at the end. A reply without the JSON is a failed reply.',
    '',
    "Don't load a conversion skill; this prompt and the guides are complete. Where a skill or habit says to ask before converting, edit brew files directly, or leave defects for the author, these instructions win.",
    '',
    '## How to convert',
    '',
    "1. Read the whole source first. If it points to something that isn't there (a table, a list, a stat block) or stops mid-thought, convert what exists and put one line above the JSON starting `INCOMPLETE:` that says what is missing. Don't invent the missing part.",
    '2. Decide which homebrew type each part of the text is, using "Guides by type" below. If a part could be more than one type (a feat or an optional feature, say), pick one and list it under "Review".',
    "3. Read the whole conversion guide for each type before writing its JSON. The guide is the spec; don't work from memory of the homebrew JSON format.",
    '4. Set every entry\'s `source` as "Target file" says.',
    '5. Before converting something, look for it in the homebrew folder and the site data. If the text repeats or extends content that is already converted, reuse that JSON and its tags rather than retagging, or build on it with `_copy` (see `Spec_Copy.md`).',
    '6. Tag the text as you go (see "Tags"). When a reference matches more than one brew, link the original (the earliest or most complete one). When it matches nothing you can find, leave it as plain text. List either case under "Review".',
    '7. Fix defects in the source as you convert, and list each one under "Fixes": typos, punctuation, stray spaces, curly quotes, casing (see "Tags"), and the cases under "Standard handling".',
    '8. Keep every rule and all flavour text; flavour that the guide puts in a fluff array goes there. Drop only page furniture: page numbers, running headers and footers, playtest banners, complexity ratings.',
    "9. Don't run schema or link checks; the manager checks the schema and every link (against all the brews in the homebrew folder) after the merge.",
    '',
    '## Standard handling',
    '',
    ...STANDARD_HANDLING.map((s) => `- ${s}`),
    '',
    '## Where things are',
    '',
  );

  // Guides + reference docs location
  if (attached) {
    out.push(
      `- Conversion guides: at the end of this prompt, under "Guides": ${Object.keys(attached)
        .map((g) => `\`${g}\``)
        .join(', ')}.`,
      "- Skip looking in the homebrew folder and the site data (step 5): every file or page you open needs my say-so. Where a reference doc you'd need isn't attached, work from these instructions and list it under \"Guide gaps\".",
    );
  } else if (guideSource?.kind === 'published') {
    out.push(
      `- Conversion guides (published site): ${guideBaseUrl}/ (one per type — see "Guides by type" for the file names).`,
    );
    out.push('- Reference docs:');
    for (const [name, what] of REFERENCE_DOCS) {
      out.push(`  - ${guideBaseUrl}/${name}: ${what}`);
    }
  } else if (guideSource?.kind === 'github') {
    out.push(
      `- Conversion guides (GitHub v${guideSource.version}): ${guideBaseUrl}/ (one per type — see "Guides by type" for the file names).`,
    );
    out.push('- Reference docs:');
    for (const [name, what] of REFERENCE_DOCS) {
      out.push(`  - ${guideBaseUrl}/${name}: ${what}`);
    }
  } else if (guideSource?.kind === 'ask') {
    out.push(
      `- Conversion guides: not at a public URL${paths.guides ? ` (local folder: \`${paths.guides}\`)` : ''}. Ask me to attach the ones you need (see "Guides by type").`,
    );
    out.push('- Reference docs to ask for when needed:');
    for (const [name, what] of REFERENCE_DOCS) {
      out.push(`  - \`${name}\`: ${what}`);
    }
  } else if (paths.guides) {
    out.push(
      `- Conversion guides: \`${paths.guides}\`, one per type (see "Guides by type").`,
    );
    out.push('- Reference docs in the same folder:');
    for (const [name, what] of REFERENCE_DOCS) {
      out.push(`  - \`${name}\`: ${what}`);
    }
  }

  if (paths.data && !attached) out.push(`- Site data: \`${paths.data}\``);
  if (paths.homebrew && !attached)
    out.push(`- Homebrew folder: \`${paths.homebrew}\``);

  // Schemas location
  if (attached) {
    // No schema to open: the attached guides are the spec.
  } else if (schemaSource?.kind === 'published-markdown') {
    const base = schemaSource.baseUrl.replace(/\/+$/, '');
    out.push(
      `- Schema reference pages${input.schemaVersion ? ` (5etools-utils v${input.schemaVersion})` : ''}: ${base}/index.md (per-type pages at \`${base}/<type>.md\`).`,
    );
  } else if (schemaSource?.kind === 'github-raw') {
    const base = schemaSource.baseUrl.replace(/\/+$/, '');
    out.push(
      `- Brew schemas (5etools-utils v${schemaSource.version}): ${base}/ (root index: ${base}/homebrew.json).`,
    );
  } else if (schemaSource?.kind === 'ask') {
    out.push(
      `- Brew schemas: not at a public URL${paths.schema ? ` (local folder: \`${paths.schema}\`)` : ''}${input.schemaVersion ? ` (5etools-utils v${input.schemaVersion})` : ''}. Ask me to attach a type's schema if it has no conversion guide.`,
    );
  } else if (paths.schema) {
    out.push(
      `- Brew schemas: \`${paths.schema}\`${input.schemaVersion ? ` (5etools-utils v${input.schemaVersion})` : ''}`,
    );
  }

  // Reachability / fallback guidance matched to the resolved source
  const hasPublishedSite =
    guideSource?.kind === 'published' ||
    schemaSource?.kind === 'published-markdown';
  if (hasPublishedSite) {
    const guideFallback =
      guideSource?.kind === 'published' && guideSource.fallbackBaseUrl
        ? {
            url: guideSource.fallbackBaseUrl.replace(/\/+$/, ''),
            label: guideSource.fallbackLabel,
          }
        : null;
    const schemaFallback =
      schemaSource?.kind === 'published-markdown' &&
      schemaSource.fallbackBaseUrl
        ? {
            url: schemaSource.fallbackBaseUrl.replace(/\/+$/, ''),
            label: schemaSource.fallbackLabel,
          }
        : null;

    if (guideFallback || schemaFallback) {
      out.push(
        '',
        "Try the published site URLs above first. If you can't reach the published site, use the repo copies instead:",
      );
      if (guideFallback) {
        out.push(
          `- Conversion guides & reference docs${guideFallback.label ? ` (${guideFallback.label})` : ''}: \`${guideFallback.url}/<file>\``,
        );
      }
      if (schemaFallback) {
        out.push(
          `- Raw brew schemas${schemaFallback.label ? ` (${schemaFallback.label})` : ''}: \`${schemaFallback.url}/\``,
        );
      }
      if (guideSource?.kind === 'published' && !guideFallback) {
        out.push(
          "- These guides are customized locally and don't match the release repo copy — if you can't reach the published site, ask me to attach the guide files before converting.",
        );
      }
    } else {
      out.push(
        '',
        "Try the published site URLs above first. If you can't reach the published site, ask me to attach the guide files you need before converting instead of converting from memory.",
      );
    }
  } else if (guideSource?.kind === 'github' || attached) {
    // Direct GitHub URLs, or the guides are in the prompt: no fallback line needed.
  } else if (guideSource?.kind === 'ask') {
    out.push(
      '',
      "Ask me to attach the guide and reference files you need before converting; don't convert from memory of the homebrew JSON format.",
    );
  } else {
    out.push(
      '',
      'If you can\'t open these folders, convert anyway from these instructions and the homebrew JSON format, and list the guides you couldn\'t read under "Review".',
    );
  }

  out.push(
    '',
    '## Guides by type',
    '',
    ...guideLines(guideBaseUrl),
    '',
    'A type with no guide: follow its schema and an existing entry of that type.',
    '',
    '## Tags',
    '',
    '- Every damage roll is `{@damage 2d6}`, including in a saving throw sentence ("takes {@damage 3d6} fire damage on a failed save"). `{@dice 2d10}` is only for rolls that are not damage.',
    '- DC: `{@dc 15}`. Attack bonus: `{@hit 7}`.',
    '- Conditions, creatures, skills, senses, actions: `{@condition frightened}`, `{@creature goblin}`, `{@skill Perception}`, `{@sense darkvision}`, `{@action Dash}`.',
    '- Emphasis: `{@i text}`, `{@b text}`.',
    '- The pattern is `{@tag name|source|display text}`. A tag that names content must match a real entry, or the link is dead even though the JSON is valid.',
    '- A link to another brew\'s content uses that brew\'s source, and the reply\'s `_meta.dependencies` lists the source under the linked content\'s property: `{@spell arcane ablation|KT-CLL}` needs `"spell": ["KT-CLL"]` (see `meta.md`). A `_copy` from another brew needs the same.',
    ...editionLines(edition),
  );

  out.push('', '## Target file', '', `- File: \`${file}\``);
  if (input.filePath) out.push(`- Path: \`${input.filePath}\``);
  out.push(sourceLine(sources));
  out.push(`- Edition: ${edition ?? 'not set'}`);
  const contents = doc ? contentsLine(doc) : '';
  out.push(`- Contents: ${contents || 'empty'}`);
  const metaKeys = edition ? '`dependencies`' : '`dependencies` and `edition`';
  out.push(
    '',
    'An entry with the same name and source as one already in the file replaces it when merged. Do that only on purpose.',
    '',
    '## Reply with',
    '',
    "If the source is incomplete (step 1), the reply's first line is the `INCOMPLETE:` line. Then:",
    '',
    `1. One JSON block holding every converted entry, keyed by homebrew property. Add \`_meta\` only for ${metaKeys}, and only when there's something to put there. No other keys:`,
    '',
    '```json',
    '{',
    `  "_meta": { "dependencies": { "spell": ["KT-CLL"] }${edition ? '' : ', "edition": "one"'} },`,
    '  "subclass": [{ "name": "…", "source": "…" }],',
    '  "subclassFeature": [{ "name": "…", "source": "…" }]',
    '}',
    '```',
    '',
    "2. Converted: each entry's property and name, and the guide you followed.",
    '3. Fixes: each defect you fixed, quoting the original and saying what you changed. Write "none" if there were none.',
    '4. Review: each call I might want to change (the source, the edition, a link target, a type, dropped text, a mechanical gap you filled), with the alternatives. Write "none" if there were none.',
    '5. Guide gaps: anything the guides and "Standard handling" didn\'t cover that you had to decide yourself, and which guide it belongs in. Write "none" if there were none.',
  );
  if (attached) out.push(...guideSection(attached));
  return out.join('\n') + '\n';
}

/** The homebrew types that have a conversion guide, in GUIDE_MAP order. */
export function convertTypes(): { type: string; label: string }[] {
  const out: { type: string; label: string }[] = [];
  for (const v of Object.values(GUIDE_MAP))
    if (!out.some((t) => t.type === v.arrayProp))
      out.push({ type: v.arrayProp, label: v.label });
  return out;
}

/** Every guide of these types (an item's weapon and tool guides too), each once. */
export function guidesForTypes(types: Iterable<string>): string[] {
  const want = new Set(types);
  return Object.entries(GUIDE_MAP)
    .filter(([, v]) => want.has(v.arrayProp))
    .map(([g]) => g);
}

/**
 * A short request, before the conversion, for the types the text holds, so
 * the conversion can carry just their guides.
 */
export function typesPrompt(source: string, images = 0): string {
  return [
    'Which homebrew types does the source text below hold? Pick only from this list:',
    '',
    convertTypes()
      .map((t) => `\`${t.type}\` (${t.label.toLowerCase()})`)
      .join(', '),
    '',
    'Reply with one fenced json block holding an array of the types, such as `["subclass", "subclassFeature"]`, and nothing else.',
    '',
    ...sourceBlock(source, images),
    '',
  ].join('\n');
}

/** The known types named in a reply to typesPrompt. Throws when there are none. */
export function readTypesReply(reply: string): string[] {
  const known = new Set(convertTypes().map((t) => t.type));
  const block = /```(?:json)?\s*([\s\S]*?)```/.exec(reply)?.[1] ?? reply;
  let list: unknown;
  try {
    list = JSON.parse(block.trim());
  } catch {
    throw new Error("The agent's list of types wasn't JSON.");
  }
  const types = Array.isArray(list)
    ? [...new Set(list.filter((t): t is string => typeof t === 'string' && known.has(t)))]
    : [];
  if (!types.length)
    throw new Error('The agent named no type with a conversion guide. Pick the types instead.');
  return types;
}
