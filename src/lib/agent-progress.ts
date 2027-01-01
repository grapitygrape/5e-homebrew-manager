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
  #fenceOpened = false;
  #fenceClosed = false;
  #openFrom = 0;
  #pos = 0;
  #key = '';
  #stack: string[] = [];
  #names: string[] = [];

  /** The line to show after this event. */
  read(e: AgentProgressEvent): string {
    if (e.kind === 'start') return 'Starting it up';
    if (e.kind === 'think') return 'Thinking';
    if (e.kind === 'tool') {
      const own = OWN_TOOLS.find(([name]) => e.title?.includes(name));
      return own?.[1] ?? (e.title?.trim() || 'Using a tool');
    }
    this.#text += e.text ?? '';
    if (!this.#fenceClosed) this.#scan();
    if (this.#fenceClosed) return 'Writing its notes';
    if (!this.#names.length) return 'Writing its reply';
    return `Writing: ${this.#names.length} ${this.#names.length === 1 ? 'entry' : 'entries'} so far, now ${this.#names.at(-1)}`;
  }

  /** Incrementally scan only the newly appended text so streaming progress stays O(N) total. */
  #scan(): void {
    if (!this.#fenceOpened) {
      const open = /```(?:jsonc?)?[ \t]*\r?\n/g;
      open.lastIndex = this.#openFrom;
      const m = open.exec(this.#text);
      if (!m) {
        // Keep enough lookback to catch an opening fence split across two chunks.
        this.#openFrom = Math.max(0, this.#text.length - 16);
        return;
      }
      this.#fenceOpened = true;
      this.#pos = m.index + m[0].length;
    }
    const token = /"((?:[^"\\]|\\.)*)"(\s*:)?|[{}[\]]|```/g;
    token.lastIndex = this.#pos;
    for (let m = token.exec(this.#text); m; m = token.exec(this.#text)) {
      const t = m[0];
      if (t === '```') {
        this.#fenceClosed = true;
        this.#pos = token.lastIndex;
        return;
      }
      if (t === '{' || t === '[') {
        this.#stack.push(t);
        this.#key = '';
      } else if (t === '}' || t === ']') {
        this.#stack.pop();
        this.#key = '';
      } else if (m[2]) {
        this.#key = m[1];
      } else {
        // A string followed only by trailing whitespace at EOF might be a key whose `:` arrives in the next chunk.
        if (/^\s*$/.test(this.#text.slice(token.lastIndex))) return;
        if (this.#key === 'name' && this.#stack.length === 3 && this.#stack[0] === '{' && this.#stack[1] === '[' && this.#stack[2] === '{') {
          this.#names.push(m[1]);
        }
        this.#key = '';
      }
      this.#pos = token.lastIndex;
    }
    // Never advance past an unclosed string quote or trailing backticks that may finish in the next chunk.
    const rest = this.#text.slice(this.#pos);
    const partial = rest.search(/["`]/);
    if (partial >= 0) this.#pos += partial;
    else this.#pos = this.#text.length;
  }
}
