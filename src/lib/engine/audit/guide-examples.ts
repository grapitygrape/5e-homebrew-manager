/**
 * engine/audit/guide-examples.ts — check that a guide's complete examples still
 * validate against the brew schemas.
 *
 * INTENT
 *   A guide teaches by example, and a model copies the example before it reads
 *   the prose. An upstream schema change can break an example without touching
 *   the property list the coverage audit counts, so this validates the examples
 *   themselves.
 *
 * WHAT COUNTS AS AN EXAMPLE
 *   Only fenced `json` blocks that parse. Of those:
 *   - an object with `_meta` is a whole file and is checked as one;
 *   - an object (or array of objects) with the type's identity keys (`name` +
 *     `source`; `id` + `source` for book data; every required key for a type
 *     with no `source`) is an entry of the guide's type;
 *   - an object whose keys are brew arrays (`{ "reward": [...], ... }`) is a file
 *     excerpt: its entries are checked, a missing `_meta` is not.
 *   An entry's own `source` has to be one homebrew can use, not an official code.
 *   What it copies from or refers to can be official.
 *   Everything else is a fragment and is left alone: property snippets, blocks
 *   elided with `...`, `jsonc` blocks, and anything inside `<pre>`.
 *
 *   An entry of another type says so in the prose just above it, as the weapon
 *   guide does: "Goes in `baseitem`."
 *
 * PURE
 *   Takes the loaded SchemaMap and the guide's markdown; no I/O.
 */
import type { SchemaMap } from './schema.ts';
import { createSchemaValidator } from './schema-validate.ts';
import { buildTypeSchema } from './type-schema.ts';

export interface GuideExample {
  /** 1-based line of the block's first line of JSON. */
  line: number;
  /** `file`, or the array key the entry was checked under. */
  kind: string;
  name: string;
  /** Top-level key count, a rough measure of minimal against full. */
  keys: number;
  valid: boolean;
}

export interface GuideExampleProblem {
  line: number;
  message: string;
}

export interface GuideExamplesResult {
  examples: GuideExample[];
  problems: GuideExampleProblem[];
}

export type GuideExampleChecker = (
  markdown: string,
  arrayProp: string,
) => GuideExamplesResult;

interface JsonBlock {
  line: number;
  text: string;
  /** Prose between the previous heading or code block and this one. */
  lead: string;
}

const isObject = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === 'object' && !Array.isArray(v);

// Enough of a `_meta` for a file excerpt that leaves its own out.
const STAND_IN_META = {
  sources: [
    {
      json: 'MyHomebrew',
      abbreviation: 'MHB',
      full: 'My Homebrew',
      version: '1.0.0',
    },
  ],
  dateAdded: 1768435200,
  dateLastModified: 1768435200,
  edition: 'classic',
};

/** The sources entries give themselves; a generic variant keeps it in `inherits`. */
const sourcesOf = (entries: unknown[]): string[] => [
  ...new Set(
    entries
      .filter(isObject)
      .map((e) => e.source ?? (isObject(e.inherits) && e.inherits.source))
      .filter((s): s is string => typeof s === 'string'),
  ),
];

/** The stand-in with the entries' own sources, so the schema's rules for a source apply. */
function metaFor(entries: unknown[]): Record<string, unknown> {
  const own = sourcesOf(entries).map((json) => ({
    ...STAND_IN_META.sources[0],
    json,
  }));
  return own.length ? { ...STAND_IN_META, sources: own } : STAND_IN_META;
}

const STRING_RE = /"(?:[^"\\]|\\.)*"/g;
// "Goes in `baseitem`.", "They go in the **`magicvariant`** array".
const GOES_IN_RE = /\bgo(?:es)? in (?:the )?\**`([A-Za-z]+)`/gi;

function jsonBlocks(markdown: string): JsonBlock[] {
  const out: JsonBlock[] = [];
  const lines = markdown.split(/\r?\n/);
  let lead: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    const fence = /^\s*```(\w*)\s*$/.exec(lines[i]);
    if (!fence) {
      if (/^#{1,6}\s/.test(lines[i])) lead = [];
      else lead.push(lines[i]);
      continue;
    }
    const body: string[] = [];
    const line = i + 2;
    for (i++; i < lines.length && !/^\s*```\s*$/.test(lines[i]); i++)
      body.push(lines[i]);
    if (fence[1] === 'json')
      out.push({ line, text: body.join('\n'), lead: lead.join('\n') });
    lead = [];
  }
  return out;
}

/** `...` outside a string: the block is cut short on purpose. */
const isElided = (text: string): boolean =>
  /\.\.\.|…/.test(text.replace(STRING_RE, '""'));

/**
 * Build the checker once per schema set (compiling the schemas is the slow
 * part). Throws when the folder has no `homebrew.json`, as the validator does.
 */
export function createGuideExampleChecker(
  schemas: SchemaMap,
): GuideExampleChecker {
  const validator = createSchemaValidator(schemas);
  const identityCache = new Map<string, string[]>();
  // Not the full required list: an example missing a required property must
  // fail, not pass as a fragment.
  const identityOf = (prop: string): string[] => {
    let keys = identityCache.get(prop);
    if (!keys) {
      const required = buildTypeSchema(schemas, prop)?.required ?? [];
      keys = ['name', 'id', 'source'].filter((k) => required.includes(k));
      if (required.length && !required.includes('source')) keys = required;
      else if (keys.length < 2) keys = ['name', 'source'];
      identityCache.set(prop, keys);
    }
    return keys;
  };

  return (markdown, arrayProp) => {
    const examples: GuideExample[] = [];
    const problems: GuideExampleProblem[] = [];

    const check = (
      line: number,
      kind: string,
      name: string,
      keys: number,
      doc: Record<string, unknown>,
      strip: string,
      standIn = true,
    ): void => {
      const issues = validator.validate(doc, 'brew');
      examples.push({ line, kind, name, keys, valid: !issues.length });
      const badSources = new Set<string>();
      for (const i of issues) {
        // The rest of the stand-in `_meta` is valid, so a problem there is a source.
        const sourceAt = /^\/_meta\/sources\/(\d+)/.exec(i.pointer);
        if (standIn && sourceAt) {
          const { sources } = doc._meta as typeof STAND_IN_META;
          badSources.add(sources[Number(sourceAt[1])].json);
          continue;
        }
        const at = i.pointer.startsWith(strip)
          ? i.pointer.slice(strip.length)
          : i.pointer;
        problems.push({
          line,
          message: `${name}${at ? ` ${at}` : ''}: ${i.message}`,
        });
      }
      for (const source of badSources)
        problems.push({
          line,
          message: `${name}: homebrew can't use the source "${source}" (see meta.md)`,
        });
    };

    for (const block of jsonBlocks(markdown)) {
      let value: unknown;
      try {
        value = JSON.parse(block.text);
      } catch (e) {
        if (/^\s*[[{]/.test(block.text) && !isElided(block.text))
          problems.push({
            line: block.line,
            message: `Not valid JSON (${(e as Error).message}). Mark a cut with "..." if it is a fragment.`,
          });
        continue;
      }

      if (isObject(value) && '_meta' in value) {
        check(block.line, 'file', 'file', Object.keys(value).length, value, '', false);
        continue;
      }

      const named = [...block.lead.matchAll(GOES_IN_RE)]
        .map((m) => m[1])
        .filter((p) => validator.brewProps.has(p));
      const prop = named[named.length - 1] ?? arrayProp;
      const identity = identityOf(prop);
      const isEntry = (v: unknown): v is Record<string, unknown> =>
        isObject(v) &&
        identity.every(
          (k) =>
            typeof v[k] === 'string' ||
            // A generic variant keeps its source inside `inherits`.
            (k === 'source' &&
              isObject(v.inherits) &&
              typeof v.inherits.source === 'string'),
        );

      const list = Array.isArray(value) ? value : [value];
      if (list.length && list.every(isEntry)) {
        for (const entry of list)
          check(
            block.line,
            prop,
            `${prop} "${String(entry.name ?? entry.id)}"`,
            Object.keys(entry).length,
            { _meta: metaFor([entry]), [prop]: [entry] },
            `/${prop}/0`,
          );
        continue;
      }

      if (
        isObject(value) &&
        Object.keys(value).length &&
        Object.entries(value).every(
          ([k, v]) => validator.brewProps.has(k) && Array.isArray(v),
        )
      )
        check(
          block.line,
          'file',
          'file excerpt',
          Object.keys(value).length,
          { _meta: metaFor(Object.values(value).flat()), ...value },
          '',
        );
    }
    return { examples, problems };
  };
}
