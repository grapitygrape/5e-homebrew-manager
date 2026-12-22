/**
 * lib/agent-tools.ts — the app's side of the tools a watched agent is offered
 * (crates/hm-core/src/agent_tools.rs has their descriptions and the server):
 * read a guide, look content up, read an entry, check its JSON. They only
 * read. A call comes to the window as an `agent-tool` event for the run that
 * made it, and is answered with `agent_tool_reply`.
 */
import { findContent, getGuide, listGuides, readContent, replyAgentTool } from '#lib/api/index.ts';
import { listenEvent } from '#lib/api/transport.ts';
import type { AgentProgressEvent } from './agent-progress.ts';
import { problemLines, type ReplyCheck } from './reply-check.ts';
import { errorText, type Obj } from './util.ts';

/** The open file, as the tools see it. */
export interface AgentToolContext {
  doc(): Obj | null;
  check(json: string): Promise<ReplyCheck>;
}

interface ToolCall {
  id: string;
  run: string;
  name: string;
  args: unknown;
}

const text = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');

export async function runAgentTool(name: string, raw: unknown, ctx: AgentToolContext): Promise<string> {
  const args = (raw ?? {}) as Record<string, unknown>;
  switch (name) {
    case 'read_guide': {
      const file = text(args.name);
      const files = (await listGuides()).map((g) => g.file);
      if (!file) return files.join('\n');
      // Only a guide by its own name: never a path the agent made up.
      if (!files.includes(file)) throw new Error(`No guide "${file}". The guides:\n${files.join('\n')}`);
      return getGuide(file);
    }
    case 'find_content': {
      const want = text(args.name);
      if (!want) throw new Error('Say the name to look for.');
      const { matches, more } = await findContent(want, text(args.type) || undefined, ctx.doc());
      if (!matches.length) return `Nothing is named like "${want}".`;
      return [...matches.map((m) => `${m.type}: ${m.name}|${m.source}`), ...(more ? [`…and ${more} more; give more of the name.`] : [])].join('\n');
    }
    case 'read_entry': {
      const [type, entry, source] = [text(args.type), text(args.name), text(args.source)];
      if (!type || !entry) throw new Error('Say the type and the name.');
      const found = await readContent(type, entry, source || undefined, ctx.doc());
      if (!found) throw new Error(`No ${type} named "${entry}"${source ? ` in ${source}` : ''}. Try find_content.`);
      return JSON.stringify(found, null, 2);
    }
    case 'check_entries': {
      const json = typeof args.json === 'string' ? args.json : JSON.stringify(args.json ?? '');
      const check = await ctx.check(json);
      if (check.unchecked) throw new Error(check.unchecked);
      return check.problems.length
        ? `Errors to fix:\n${problemLines(check)}`
        : `${check.entries} ${check.entries === 1 ? 'entry' : 'entries'} checked: no errors.`;
    }
    default:
      throw new Error(`Unknown tool: ${name}`);
  }
}

export interface AgentWatch {
  progress?(e: AgentProgressEvent): void;
  tools?: AgentToolContext;
}

/** Follow one run: its progress, and the tools it calls. Returns a stop function. */
export async function watchAgentRun(run: string, watch: AgentWatch): Promise<() => void> {
  const offs = await Promise.all([
    listenEvent<AgentProgressEvent>('agent-progress', (e) => {
      if (e.run === run) watch.progress?.(e);
    }),
    listenEvent<ToolCall>('agent-tool', (call) => {
      const ctx = watch.tools;
      if (call.run !== run || !ctx) return;
      void runAgentTool(call.name, call.args, ctx)
        .then(
          (answer) => replyAgentTool(call.id, true, answer),
          (e) => replyAgentTool(call.id, false, errorText(e)),
        )
        // A run that ended meanwhile has no one to hear it.
        .catch(() => undefined);
    }),
  ]);
  return () => offs.forEach((off) => off());
}
