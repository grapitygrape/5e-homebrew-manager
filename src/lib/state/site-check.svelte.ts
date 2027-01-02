/**
 * state/site-check.svelte.ts — Browse Foundry's comparisons: the documents
 * picked, each with what it's compared with, what the creator's agent says of
 * the two, and the corrections made in Foundry afterwards.
 *
 * There are two of these, alike but for what a document is compared with: its
 * local entry (`siteCheck`), or text the creator pastes (`textCheck`), all at
 * once or a document at a time.
 *
 * A comparison writes nothing. "Update Foundry" does (`fix`): the agent is
 * asked what to change for the differences left ticked, the answer is checked
 * against the document and by Foundry itself, the document as it was is saved,
 * and only then is it written. One request a document, a few at a time; what
 * was done stays when one fails or the run is stopped. Desktop only: the web
 * app can't start an agent.
 */
import {
  agentLabel,
  answerWaiting,
  atOnceFor,
  type AgentAnswer,
  type AgentAsk,
} from '#lib/agent-answer.ts';
import {
  askAgent,
  backUpFoundryDocument,
  findLocalCopies,
  getFoundryBridgeFeatures,
  getFoundryStatus,
  readFoundryPack,
  resolveLocalCopy,
  stopAgentRun,
  writeFoundryPack,
} from '#lib/api/index.ts';
import { partsByName } from '#lib/engine/foundry/pasted-text.ts';
import {
  copyLabel,
  likeliest,
  pastedCopy,
  readSiteCheck,
  siteCheckPrompt,
  type LocalCopy,
  type SiteCheckResult,
} from '#lib/engine/foundry/site-check.ts';
import {
  applySiteFix,
  fixAgain,
  notKept,
  readSiteFix,
  sameDocument,
  siteFixPrompt,
  type FixAsked,
  type FixChange,
  type WorldVersions,
} from '#lib/engine/foundry/site-fix.ts';
import { BRIDGE_FEATURES, type CatalogRow } from '#lib/engine/foundry/types.ts';
import { errorText, type Obj } from '#lib/util.ts';
import { AgentPick } from './agent-pick.svelte.ts';

export interface SiteCheckIo {
  find(
    rows: { row: CatalogRow; packageId: string }[],
  ): Promise<Record<string, LocalCopy[]>>;
  resolve(copy: LocalCopy): Promise<LocalCopy>;
  /** The whole document, from its world. */
  read(clientId: string, row: CatalogRow): Promise<Obj>;
  versions(clientId: string): Promise<WorldVersions>;
  /** Throws when the world's module can't write this one. */
  writable(clientId: string, row: CatalogRow): Promise<void>;
  /** The document as Foundry would have it, writing nothing; null when it won't take it. */
  form(clientId: string, row: CatalogRow, doc: Obj): Promise<Obj | null>;
  /** Save a copy of it on this computer, and say where. */
  backUp(row: CatalogRow, doc: Obj): Promise<string>;
  /** Write it over the one in the world. Throws when Foundry refuses. */
  write(clientId: string, row: CatalogRow, doc: Obj): Promise<void>;
  ask(ask: AgentAsk): Promise<AgentAnswer>;
  stop(run: string): Promise<void>;
}

const TOO_OLD =
  "The module in this world is too old for the world's own items and actors. Update it from Settings, then reload the world.";
const isWorlds = (row: CatalogRow): boolean => row.source.startsWith('world:');

const appIo: SiteCheckIo = {
  find: findLocalCopies,
  resolve: resolveLocalCopy,
  read: async (clientId, row) => {
    if (
      isWorlds(row) &&
      !(await getFoundryBridgeFeatures(clientId)).includes(
        BRIDGE_FEATURES.worldRead,
      )
    )
      throw new Error(TOO_OLD);
    const id = row.uuid.split('.').pop()!;
    const { stored } = await readFoundryPack(clientId, row.source, [id]);
    if (!stored.length) throw new Error(`Foundry couldn't read ${row.name}.`);
    return stored[0];
  },
  versions: async (clientId) => {
    const { clients } = await getFoundryStatus();
    const client = clients.find((c) => c.clientId === clientId);
    return {
      foundry: client?.foundryVersion ?? '',
      dnd5e: client?.systemVersion ?? '',
    };
  },
  writable: async (clientId, row) => {
    if (
      isWorlds(row) &&
      !(await getFoundryBridgeFeatures(clientId)).includes(
        BRIDGE_FEATURES.worldWrite,
      )
    )
      throw new Error(TOO_OLD);
  },
  form: async (clientId, row, doc) =>
    (await readFoundryPack(clientId, row.source, [], [doc])).forms[0] ?? null,
  backUp: (row, doc) => backUpFoundryDocument(row.source, doc),
  write: async (clientId, row, doc) => {
    const { written, failed } = await writeFoundryPack(clientId, row.source, [
      doc,
    ]);
    if (failed.length) throw new Error(`Foundry: ${failed[0].error}.`);
    if (!written) throw new Error("Foundry didn't write it.");
  },
  // Not watched: what the agent asks permission for is refused, as the request holds all it needs.
  ask: askAgent,
  stop: stopAgentRun,
};

// One write at a time, whichever comparison it's for: a locked compendium is unlocked for a write and locked again after it.
let writing: Promise<unknown> = Promise.resolve();
function inTurn<T>(write: () => Promise<T>): Promise<T> {
  const done = writing.then(write);
  writing = done.catch(() => undefined);
  return done;
}

/** What "Update Foundry" came to for one document. */
export type FixState =
  | {
      state: 'done';
      changes: FixChange[];
      /** What was asked for and not changed, and why. */
      left: { what: string; why: string }[];
      before: Obj;
      /** As Foundry has it now. */
      after: Obj;
      /** Where the document as it was is saved. */
      backup: string;
    }
  | { state: 'failed'; why: string };

/** What the creator says about a document's differences, until it's updated. */
export interface FixDraft {
  /** Differences to leave as they are, by name. */
  off: string[];
  /** By the difference's name; '' for the whole document. */
  notes: Record<string, string>;
}

export class SiteCheck {
  readonly basis: 'site' | 'text';
  readonly pick: AgentPick;
  /** The window is open. */
  shown = $state(false);
  /** The documents picked. */
  rows = $state.raw<CatalogRow[]>([]);
  /** Show this one alone, by uuid: its tag in the list was clicked. */
  focus = $state('');
  /** Looking for the local entries. */
  looking = $state(false);
  /** What the run under way does; '' when there's none. */
  job = $state<'' | 'check' | 'fix'>('');
  stopping = $state(false);
  /** The documents this run is about, and how many are done. */
  progress = $state({ done: 0, total: 0 });
  /** Why it couldn't look, or the agent couldn't answer at all. */
  error = $state('');
  /** What each document came to, by uuid; kept for the session. */
  results = $state.raw<Record<string, SiteCheckResult>>({});
  /** When, to tell which comparison of a document is the latest. */
  times = $state.raw<Record<string, number>>({});
  fixes = $state.raw<Record<string, FixState>>({});
  drafts = $state<Record<string, FixDraft>>({});
  /** The uuid being put back. */
  undoing = $state('');

  // --- pasted text ---
  /** Pasting, before the comparison. */
  pasting = $state(false);
  /** Paste it all, or a document at a time. */
  mode = $state<'all' | 'each'>('all');
  /** Which document the step is at. */
  at = $state(0);
  pasted = $state('');
  /** Pasted or corrected for one document, over what `pasted` has for it. */
  #own = $state.raw<Record<string, string>>({});

  /** The connection to the documents' world. A run keeps the one it began with. */
  #clientId = '';
  /** Another world was picked during the run. */
  #clearAfter = false;
  #packageOf: (row: CatalogRow) => string = () => '';
  #known = $state.raw<Record<string, CatalogRow>>({});
  /** The ones whose box was unticked. */
  #off = $state.raw<ReadonlySet<string>>(new Set());
  #copies = $state.raw<Record<string, LocalCopy[]>>({});
  /** What each result compared the document with. */
  #compared = $state.raw<Record<string, LocalCopy>>({});
  #asking = new Set<string>();
  #stop = false;
  readonly #io: SiteCheckIo;

  constructor(
    io: SiteCheckIo = appIo,
    pick = new AgentPick(),
    basis: 'site' | 'text' = 'site',
  ) {
    this.#io = io;
    this.pick = pick;
    this.basis = basis;
  }

  readonly running: boolean = $derived(this.job !== '');
  /** The documents shown. */
  readonly view: CatalogRow[] = $derived(
    this.focus && this.#known[this.focus]
      ? [this.#known[this.focus]]
      : this.rows,
  );
  readonly #parts: Record<string, string> = $derived(
    partsByName(this.pasted, this.rows),
  );
  /** Those shown that have something to be compared with. */
  readonly found: CatalogRow[] = $derived(
    this.view.filter((r) => this.#has(r.uuid)),
  );
  readonly #selected: CatalogRow[] = $derived(
    this.view.filter((r) => this.ticked(r.uuid)),
  );
  /** Ticked, and not compared yet with what there is now. */
  readonly toAsk: CatalogRow[] = $derived(
    this.#selected.filter((r) => this.#has(r.uuid) && this.#isNew(r.uuid)),
  );
  /** Ticked and compared: these can be compared again. */
  readonly toRerun: CatalogRow[] = $derived(
    this.#selected.filter((r) => this.#has(r.uuid) && !this.#isNew(r.uuid)),
  );
  /** Ticked, with something to correct in Foundry. */
  readonly toFix: CatalogRow[] = $derived(
    this.#selected.filter((r) => this.fixable(r.uuid)),
  );

  #has = (uuid: string): boolean =>
    this.basis === 'text'
      ? !!this.textOf(uuid).trim()
      : !!this.#copies[uuid]?.length;
  #isNew = (uuid: string): boolean => {
    const result = this.results[uuid];
    return (
      !result ||
      result.state === 'failed' ||
      (this.basis === 'text' &&
        this.#compared[uuid]?.text !== this.textOf(uuid))
    );
  };

  /** What this document is compared with: the entry it was, else the one there is. */
  copiesOf = (uuid: string): LocalCopy[] => {
    const was = this.#compared[uuid];
    if (was && this.results[uuid]?.state === 'checked') return [was];
    return this.#copies[uuid] ?? [];
  };

  // --- what's ticked ---

  ticked = (uuid: string): boolean =>
    this.focus === uuid || !this.#off.has(uuid);
  readonly tickedCount: number = $derived(this.#selected.length);
  tick = (rows: CatalogRow[], on: boolean): void => {
    const next = new Set(this.#off);
    for (const { uuid } of rows)
      if (on) next.delete(uuid);
      else next.add(uuid);
    this.#off = next;
  };

  /** A document's draft, to change. */
  #draft(uuid: string): FixDraft {
    return (this.drafts[uuid] ??= { off: [], notes: {} });
  }
  wants = (uuid: string, what: string): boolean =>
    !this.drafts[uuid]?.off.includes(what);
  want = (uuid: string, what: string, on: boolean): void => {
    const draft = this.#draft(uuid);
    draft.off = draft.off.filter((w) => w !== what);
    if (!on) draft.off.push(what);
  };
  noteOf = (uuid: string, what = ''): string | undefined =>
    this.drafts[uuid]?.notes[what];
  /** Undefined takes the note away. */
  setNote = (uuid: string, what: string, text: string | undefined): void => {
    const { notes } = this.#draft(uuid);
    if (text === undefined) delete notes[what];
    else notes[what] = text;
  };

  /** The differences to correct, with their notes. */
  #asked(uuid: string): FixAsked[] {
    const result = this.results[uuid];
    if (result?.state !== 'checked') return [];
    return result.differences
      .filter((d) => this.wants(uuid, d.what))
      .map((d) => ({ ...d, note: this.noteOf(uuid, d.what) }));
  }

  /** It was compared, and something is left to correct. Once updated, it has to be compared again first. */
  fixable = (uuid: string): boolean =>
    this.results[uuid]?.state === 'checked' &&
    this.fixes[uuid]?.state !== 'done' &&
    (this.#asked(uuid).length > 0 || !!this.noteOf(uuid)?.trim());

  // --- pasted text ---

  textOf = (uuid: string): string => this.#own[uuid] ?? this.#parts[uuid] ?? '';
  setText = (uuid: string, text: string): void => {
    this.#own = { ...this.#own, [uuid]: text };
  };
  /** Nothing is pasted for these. */
  readonly missing: CatalogRow[] = $derived(
    this.rows.filter((r) => !this.textOf(r.uuid).trim()),
  );

  // --- the window ---

  /** Open the window on these documents. During a run it shows that run's. */
  open = async (
    clientId: string,
    rows: CatalogRow[],
    packageOf: (row: CatalogRow) => string,
  ): Promise<void> => {
    this.shown = true;
    this.focus = '';
    if (this.running || this.looking) return;
    void this.pick.load();
    this.#clientId = clientId;
    this.#packageOf = packageOf;
    this.rows = rows;
    this.#known = {
      ...this.#known,
      ...Object.fromEntries(rows.map((r) => [r.uuid, r])),
    };
    this.#off = new Set();
    this.error = '';
    if (this.basis === 'text') {
      this.pasting = true;
      this.at = 0;
      return;
    }
    await this.#look(rows);
  };

  /** The world connected anew, as after a reload of Foundry. */
  reconnect(clientId: string): void {
    this.#clientId = clientId;
  }

  /** Open the window on one document's comparison. */
  show = (uuid: string): void => {
    this.focus = uuid;
    this.pasting = false;
    this.shown = true;
    void this.pick.load();
  };

  /** Find the local entries; false when they couldn't be read. */
  async #look(rows: CatalogRow[]): Promise<boolean> {
    this.looking = true;
    try {
      const copies = await this.#io.find(
        rows.map((row) => ({ row, packageId: this.#packageOf(row) })),
      );
      this.#copies = { ...this.#copies, ...copies };
      for (const r of rows)
        if (!copies[r.uuid]?.length) this.#result(r.uuid, { state: 'none' });
        // Said before there was one.
        else if (
          this.results[r.uuid]?.state === 'none' &&
          !this.#compared[r.uuid]
        )
          this.#result(r.uuid, undefined);
      return true;
    } catch (e) {
      this.error = `The local content couldn't be read: ${errorText(e)}`;
      return false;
    } finally {
      this.looking = false;
    }
  }

  // --- comparing ---

  /** Ask the agent to compare these. */
  check = async (rows: CatalogRow[] = this.toAsk): Promise<void> => {
    if (this.running || this.looking || !this.pick.ready || !rows.length)
      return;
    this.pasting = false;
    this.error = '';
    // Compared before: the local entry may have been corrected since.
    const again = rows.filter((r) => this.results[r.uuid]);
    if (this.basis === 'site' && again.length && !(await this.#look(again)))
      return;
    const client = this.#clientId;
    /** What each request put to the agent, to read its answer by. */
    const put = new Map<string, LocalCopy[]>();
    await this.#run('check', rows, {
      prompt: async (row) => {
        const doc = await this.#io.read(client, row);
        const copies =
          this.basis === 'text'
            ? [pastedCopy(row.name, this.textOf(row.uuid))]
            : await Promise.all(
                likeliest(this.#copies[row.uuid] ?? [], doc).map(
                  this.#io.resolve,
                ),
              );
        put.set(row.uuid, copies);
        return siteCheckPrompt(doc, copies);
      },
      keep: async (row, text) => {
        const copies = put.get(row.uuid)!;
        const result = readSiteCheck(text, copies);
        const compared =
          result.state === 'checked'
            ? copies.find((c) => result.local === copyLabel(c))
            : copies[0];
        if (compared)
          this.#compared = { ...this.#compared, [row.uuid]: compared };
        this.#result(row.uuid, result);
        // It says how the document is now.
        if (this.fixes[row.uuid]?.state === 'done')
          delete this.drafts[row.uuid];
        this.#fix(row.uuid, undefined);
      },
      failed: (row, why) => this.#result(row.uuid, { state: 'failed', why }),
    });
  };

  // --- correcting ---

  /** Have the agent correct these, and write them in Foundry. */
  fix = async (rows: CatalogRow[] = this.toFix): Promise<void> => {
    const wanted = rows.filter((r) => this.fixable(r.uuid));
    if (this.running || this.looking || !this.pick.ready || !wanted.length)
      return;
    const client = this.#clientId;
    const put = new Map<string, { doc: Obj; prompt: string }>();
    await this.#run('fix', wanted, {
      prompt: async (row, why) => {
        const last = put.get(row.uuid);
        if (last && why) return fixAgain(last.prompt, why);
        await this.#io.writable(client, row);
        const doc = await this.#io.read(client, row);
        const prompt = siteFixPrompt(
          doc,
          this.#compared[row.uuid],
          this.#asked(row.uuid),
          this.noteOf(row.uuid),
          await this.#io.versions(client),
        );
        put.set(row.uuid, { doc, prompt });
        return prompt;
      },
      keep: async (row, text) => {
        const fix = await this.#carryOut(
          client,
          row,
          put.get(row.uuid)!.doc,
          text,
        );
        if (fix) this.#fix(row.uuid, fix);
      },
      failed: (row, why) => this.#fix(row.uuid, { state: 'failed', why }),
      retry: true,
    });
  };

  /** Check an answer and write it. Null when Stop was pressed first. */
  async #carryOut(
    client: string,
    row: CatalogRow,
    before: Obj,
    text: string,
  ): Promise<FixState | null> {
    const io = this.#io;
    let answer: ReturnType<typeof readSiteFix>;
    let changed: ReturnType<typeof applySiteFix>;
    try {
      answer = readSiteFix(text);
      changed = applySiteFix(before, answer);
    } catch (e) {
      throw new AnswerRefused(errorText(e));
    }
    const { doc, changes } = changed;
    const { left } = answer;
    if (!changes.length)
      return {
        state: 'done',
        changes,
        left,
        before,
        after: before,
        backup: '',
      };
    const form = await io.form(client, row, doc);
    if (!form)
      throw new AnswerRefused(
        "Foundry won't take the document with these changes: a value has the wrong type or isn't one dnd5e knows.",
      );
    const lost = notKept(changes, form);
    if (lost.length)
      throw new AnswerRefused(
        `dnd5e has no such field or value here, and dropped it: ${lost.join(', ')}.`,
      );
    return inTurn(async () => {
      if (!sameDocument(await io.read(client, row), before))
        throw new Error(
          'It was changed in Foundry while the agent was working, so nothing was written. Try again.',
        );
      const backup = await io.backUp(row, before);
      if (this.#stop) return null;
      await io.write(client, row, doc);
      // Written either way: a failed look only leaves Undo less to go by.
      const after = await io.read(client, row).catch(() => form);
      return { state: 'done', changes, left, before, after, backup };
    });
  }

  /** Put a document back as it was before its update. */
  undo = async (row: CatalogRow): Promise<void> => {
    const fix = this.fixes[row.uuid];
    if (fix?.state !== 'done' || this.undoing) return;
    this.undoing = row.uuid;
    this.error = '';
    try {
      await inTurn(async () => {
        const now = await this.#io.read(this.#clientId, row);
        if (!sameDocument(now, fix.after))
          throw new Error(
            `it was changed in Foundry since. The version from before the update is saved in ${fix.backup}`,
          );
        await this.#io.write(this.#clientId, row, fix.before);
      });
      this.#fix(row.uuid, undefined);
    } catch (e) {
      this.error = `${row.name} couldn't be put back: ${errorText(e)}`;
    } finally {
      this.undoing = '';
    }
  };

  // --- the run ---

  async #run(
    job: 'check' | 'fix',
    rows: CatalogRow[],
    steps: {
      /** `why`: what was wrong with the last answer, when it's asked again. */
      prompt(row: CatalogRow, why?: string): Promise<string>;
      keep(row: CatalogRow, text: string): Promise<void>;
      failed(row: CatalogRow, why: string): void;
      /** Ask once more when an answer is refused. */
      retry?: boolean;
    },
  ): Promise<void> {
    const agent = this.pick.agent!;
    const byCall = new Map(rows.map((r) => [r.uuid, r]));
    const why = new Map<string, string>();
    const done = () =>
      (this.progress = { ...this.progress, done: this.progress.done + 1 });
    this.job = job;
    this.#stop = false;
    this.error = '';
    this.progress = { done: 0, total: rows.length };
    try {
      const out = await answerWaiting({
        waiting: () => [...byCall.keys()],
        prompt: (call) => steps.prompt(byCall.get(call)!, why.get(call)),
        ask: (prompt) => this.#ask(prompt),
        keep: async (call, text) => {
          const row = byCall.get(call)!;
          try {
            await steps.keep(row, text);
            done();
          } catch (e) {
            const again = `${row.uuid} again`;
            if (
              steps.retry &&
              e instanceof AnswerRefused &&
              !byCall.has(again)
            ) {
              why.set(again, e.message);
              byCall.set(again, row);
              return;
            }
            throw e;
          }
        },
        stopped: () => this.#stop,
        atOnce: atOnceFor(agent),
      });
      for (const [call, reason] of Object.entries(out.notKept)) {
        steps.failed(byCall.get(call)!, reason);
        done();
      }
      if (out.stoppedBy && !this.#stop)
        this.error = `${agentLabel(agent)} couldn't answer: ${out.stoppedBy}`;
    } finally {
      this.job = '';
      this.stopping = false;
      if (this.#clearAfter) this.clear();
    }
  }

  /** End the run: the requests under way are dropped, and what was done stays. */
  stop = async (): Promise<void> => {
    if (!this.running) return;
    this.#stop = true;
    this.stopping = true;
    await Promise.allSettled(
      [...this.#asking].map((run) => this.#io.stop(run)),
    );
  };

  /** Another world's documents: nothing here is about them. */
  clear(): void {
    this.#clearAfter = this.running;
    if (this.running) return void this.stop();
    this.shown = false;
    this.focus = '';
    this.rows = [];
    this.results = {};
    this.times = {};
    this.fixes = {};
    this.drafts = {};
    this.pasted = '';
    this.#own = {};
    this.#known = {};
    this.#copies = {};
    this.#compared = {};
  }

  #result(uuid: string, result: SiteCheckResult | undefined): void {
    this.results = withEntry(this.results, uuid, result);
    this.times = withEntry(this.times, uuid, result && Date.now());
  }
  #fix(uuid: string, fix: FixState | undefined): void {
    this.fixes = withEntry(this.fixes, uuid, fix);
  }

  async #ask(prompt: string): Promise<AgentAnswer> {
    const run = crypto.randomUUID();
    this.#asking.add(run);
    try {
      return await this.#io.ask({ prompt, run });
    } finally {
      this.#asking.delete(run);
    }
  }
}

/** The answer can't be used as it is; asked again, the agent may put it right. */
class AnswerRefused extends Error {}

const withEntry = <T>(
  all: Record<string, T>,
  key: string,
  value: T | undefined,
): Record<string, T> => {
  const { [key]: _, ...rest } = all;
  return value === undefined ? rest : { ...rest, [key]: value };
};

/** The comparison of a document made last, for its tag in the list; "none found" only when that's all there is. */
export function latestCheck(
  uuid: string,
  checks: SiteCheck[],
): SiteCheck | undefined {
  const weight = (c: SiteCheck) =>
    c.results[uuid]?.state === 'none' ? 0 : c.times[uuid];
  return checks
    .filter((c) => c.results[uuid])
    .sort((a, b) => weight(b) - weight(a))[0];
}

/** One of each per session: a run goes on when the window or the page is left. */
export const siteCheck = new SiteCheck();
export const textCheck = new SiteCheck(appIo, siteCheck.pick, 'text');
