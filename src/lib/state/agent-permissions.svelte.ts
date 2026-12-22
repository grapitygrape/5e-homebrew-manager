/**
 * lib/state/agent-permissions.svelte.ts - the permission requests an agent
 * makes while the creator watches it answer (a confirmed `askAgent`): what it
 * wants to do and the options it offers. The app holds the agent until one is
 * picked (crates/hm-core/src/acp_agent.rs); the root layout shows the first
 * waiting request (AgentPermissionPrompt). Desktop only.
 */
import { listenEvent } from '#lib/api/transport.ts';
import { replyAgentPermission } from '#lib/api/intake.ts';
import { errorText } from '#lib/util.ts';

export interface PermissionOption {
  optionId: string;
  name: string;
  /** ACP's kind: `allow_once`, `allow_always`, `reject_once`, `reject_always`. */
  kind: string;
}

export interface PermissionRequest {
  id: string;
  agent: string;
  /** What the tool call does, as the agent puts it ("Fetch https://…"). */
  title: string;
  /** ACP's tool kind (`read`, `edit`, `fetch`, `execute`…), when given. */
  kind: string | null;
  paths: string[];
  /** The tool's input, shortened. */
  input: string | null;
  options: PermissionOption[];
}

export const PERMISSION_EVENT = 'agent-permission';
/** A waiting request needs no answer any more: its run was stopped. */
export const PERMISSION_GONE_EVENT = 'agent-permission-gone';

class AgentPermissions {
  waiting = $state<PermissionRequest[]>([]);
  error = $state('');

  /** The request to show now. */
  get current(): PermissionRequest | null {
    return this.waiting[0] ?? null;
  }

  /** Listen in this window. Returns a stop function. Once per window (the root layout). */
  start(): () => void {
    let stopped = false;
    const unlisten: (() => void)[] = [];
    const keep = (u: () => void) => {
      if (stopped) u();
      else unlisten.push(u);
    };
    void listenEvent<PermissionRequest>(PERMISSION_EVENT, (req) => {
      if (stopped) return;
      this.waiting = [...this.waiting, { ...req, options: Array.isArray(req.options) ? req.options : [] }];
    }).then(keep);
    void listenEvent<{ id: string }>(PERMISSION_GONE_EVENT, ({ id }) => {
      this.waiting = this.waiting.filter((r) => r.id !== id);
    }).then(keep);
    return () => {
      stopped = true;
      unlisten.forEach((u) => u());
    };
  }

  /** Answer the request with one of its options, or refuse it (null). */
  async answer(id: string, optionId: string | null): Promise<void> {
    this.waiting = this.waiting.filter((r) => r.id !== id);
    this.error = '';
    try {
      await replyAgentPermission(id, optionId);
    } catch (e) {
      // The app never heard: the agent waits until its time runs out, then goes on as refused.
      this.error = errorText(e);
    }
  }
}

export const agentPermissions = new AgentPermissions();
