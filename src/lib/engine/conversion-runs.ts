/**
 * engine/conversion-runs.ts — the Builder conversion wizard's run log. Each
 * run is one JSON file in the app data (services/conversion-runs-service.ts)
 * holding what each of the wizard's three steps showed, so a past run can be
 * opened in the wizard again. Pure.
 */
import { parseModelReply } from './audit/index.ts';
import { isObj } from '#lib/util.ts';

/** Where step 3's reply came from: the agent, a hand-pasted reply, or a paste that was already JSON. */
export type ConversionRunSource = 'agent' | 'pasted' | 'json';

export interface ConversionRun {
  /** The file name without `.json`: the time it started, safe for a file name. */
  id: string;
  /** When it started, as an ISO time. */
  at: string;
  source: ConversionRunSource;
  /** Step 1: the text pasted to convert or merge. */
  pasted: string;
  /** Step 1: how many pictures went with it. The pictures themselves aren't kept. */
  images: number;
  /** Step 2: the types picked, or null when the agent was left to find them. */
  types: string[] | null;
  /** The types the agent found, when it was left to. */
  foundTypes: string[];
  /** Step 2: the prompt sent or copied; empty for JSON. */
  prompt: string;
  /** The agent (and model) that ran it; empty when nothing ran. */
  agent: string;
  /** The agent's whole reply, before its JSON and notes were split. */
  reply: string;
  /** Step 3: the JSON in the box; as merged, once it was. */
  json: string;
  notes: string;
  /** Why the run failed, when it did. */
  error: string;
  /** Records merged in; before a merge, the records the JSON holds. */
  items: number;
  merged: boolean;
}

const SOURCES: ConversionRunSource[] = ['agent', 'pasted', 'json'];

/** A new run's id, from its start time; later runs sort after earlier ones. */
export const conversionRunId = (now: Date): string =>
  now.toISOString().replace(/[:.]/g, '-');

/** The records a reply's JSON holds; 0 when it doesn't parse. */
export function replyItemCount(json: string): number {
  if (!json.trim()) return 0;
  try {
    const { props } = parseModelReply(json);
    return Object.values(props).reduce((n, list) => n + list.length, 0);
  } catch {
    return 0;
  }
}

const str = (v: unknown): string => (typeof v === 'string' ? v : '');
const count = (v: unknown): number =>
  typeof v === 'number' && v >= 0 ? v : 0;
const strings = (v: unknown): string[] =>
  Array.isArray(v) ? v.filter((t): t is string => typeof t === 'string') : [];

/** A run read back from its file, or null when it isn't one; missing fields read as empty. */
export function readConversionRun(value: unknown): ConversionRun | null {
  if (!isObj(value) || typeof value.id !== 'string' || !value.id) return null;
  const source = SOURCES.find((s) => s === value.source) ?? 'pasted';
  return {
    id: value.id,
    at: str(value.at),
    source,
    pasted: str(value.pasted),
    images: count(value.images),
    types: Array.isArray(value.types) ? strings(value.types) : null,
    foundTypes: strings(value.foundTypes),
    prompt: str(value.prompt),
    agent: str(value.agent),
    reply: str(value.reply),
    json: str(value.json),
    notes: str(value.notes),
    error: str(value.error),
    items: count(value.items),
    merged: value.merged === true,
  };
}
