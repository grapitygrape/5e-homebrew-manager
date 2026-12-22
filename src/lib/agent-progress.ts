/**
 * lib/agent-progress.ts — an agent run's progress events
 * (crates/hm-core/src/agent_runs.rs) as one line of what it is doing now.
 * Pure. An agent doesn't say how much is left, so while it writes, the line
 * counts the entries its JSON holds so far and names the last.
 */
export interface AgentProgressEvent {
  run: string;
  kind: 'start' | 'think' | 'tool' | 'text';
  /** `tool`: the call, as the agent names it. */
  title?: string;
  /** `text`: the answer's next piece. */
  text?: string;
}

/** The app's own tools (agent-tools.ts), as a person would say them. */
const OWN_TOOLS: [string, string][] = [
  ['read_guide', 'Reading a conversion guide'],
  ['find_content', 'Looking up content to link'],
  ['read_entry', 'Reading an entry'],
  ['check_entries', 'Checking its JSON'],
];

/** The names of the entries in a reply so far: `name` keys right inside an array of the JSON block. */
export function entryNames(reply: string): string[] {
  const open = /```(?:jsonc?)?[ \t]*\r?\n/.exec(reply);
  if (!open) return [];
  const names: string[] = [];
  const stack: string[] = [];
  const token = /"((?:[^"\\]|\\.)*)"(\s*:)?|[{}[\]]|```/g;
  token.lastIndex = open.index + open[0].length;
  let key = '';
  for (let m = token.exec(reply); m; m = token.exec(reply)) {
    const t = m[0];
    if (t === '```') break;
    if (t === '{' || t === '[') stack.push(t);
    else if (t === '}' || t === ']') stack.pop();
    else if (m[2]) {
      key = m[1];
      continue;
    } else if (key === 'name' && stack.join('') === '{[{') names.push(m[1]);
    key = '';
  }
  return names;
}

export class AgentProgress {
  #text = '';

  /** The line to show after this event. */
  read(e: AgentProgressEvent): string {
    if (e.kind === 'start') return 'Starting it up';
    if (e.kind === 'think') return 'Thinking';
    if (e.kind === 'tool') {
      const own = OWN_TOOLS.find(([name]) => e.title?.includes(name));
      return own?.[1] ?? (e.title?.trim() || 'Using a tool');
    }
    this.#text += e.text ?? '';
    const names = entryNames(this.#text);
    // The fence closed again: the JSON is done.
    if (/```[\s\S]*\n[ \t]*```/.test(this.#text)) return 'Writing its notes';
    if (!names.length) return 'Writing its reply';
    return `Writing: ${names.length} ${names.length === 1 ? 'entry' : 'entries'} so far, now ${names.at(-1)}`;
  }
}
