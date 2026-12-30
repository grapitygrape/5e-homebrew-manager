/**
 * lib/state/book-send.svelte.ts: one way the Send to Foundry page sends its
 * ticked entries (its Send button, or More options): the send, what came of it,
 * and what has to be answered first.
 *
 * WHAT'S THERE ALREADY
 *   `sendTicked` (lib/foundry-send.ts) keeps edits made in Foundry, and writes
 *   nothing while something is there that it can't tell the edits of. Then
 *   `asks` has the question, once for all of them, and `answer` sends again with
 *   the options Send was pressed with, for what the question was about: when more
 *   turns up by then, nothing is written and it asks again. It's dropped when it may not
 *   hold any more: other entries are ticked, another world is chosen, or the book
 *   went to a world meanwhile.
 *
 * AN OLDER MODULE
 *   It can't say what was edited, so a send replaces what's there, as it always
 *   did. The page names that before (`overwrites`), and pressing Send is the yes,
 *   for what was named; anything else it finds is asked about.
 *
 * REPLACING EVERYTHING
 *   `look` counts the edits a send would lose that replaces, or empties first. Those
 *   in a document only the app still has count too, unless an Undo has it after.
 *   In what's emptied, so do what was made there and the edits in what left the
 *   file. All of these are named; what left the file unedited goes untold.
 *   When Foundry changed after that, "Empty first" sends and empties nothing:
 *   `changed` says so, and the count that's made after any send is the new one.
 */
import { listsSpells, type SendRow } from '#lib/engine/foundry/send-rows.ts';
import {
  BRIDGE_FEATURES,
  type BridgeClientInfo,
} from '#lib/engine/foundry/types.ts';
import {
  MANUAL_STEPS,
  type ExportOutcome,
  type ExportProgress,
  type SendAsks,
} from '#lib/foundry-export.ts';
import type { LostEdits } from '#lib/foundry-keep.ts';
import { foundry } from '#lib/state/foundry.svelte.ts';
import type { SendOptions, SendPage } from '#lib/state/send-page.svelte.ts';
import { errorText, formatNumber, plural } from '#lib/util.ts';

/** The world's module hands its documents over, so a send can keep what was edited there. */
export const canKeepEdits = (
  world: Pick<BridgeClientInfo, 'features'>,
): boolean => (world.features ?? []).includes(BRIDGE_FEATURES.packRead);

interface Asked {
  asks: SendAsks;
  to: BridgeClientInfo;
  options: SendOptions;
  /** `#about` when it was asked. */
  about: string;
}

export class BookSend {
  readonly page: SendPage;

  working = $state(false);
  progress = $state.raw<ExportProgress | null>(null);
  outcome = $state.raw<ExportOutcome | null>(null);
  /** What `outcome` left as it was because "Leave them" was the answer; '' for none. */
  leftNote = $state('');
  /** The world `outcome` is about. */
  sentTo = $state('');
  /** Why the last send stopped, with the step it was at. */
  error = $state('');
  #asked = $state.raw<Asked | null>(null);

  /** What a send that replaces would lose; null while nothing says. */
  lost = $state.raw<LostEdits | null>(null);
  /** Why that couldn't be found out. */
  lookProblem = $state('');
  looking = $state(false);
  /** Nothing was emptied: what would be lost isn't what was counted any more. */
  changed = $state(false);
  #looks = 0;

  constructor(page: SendPage) {
    this.page = page;
  }

  /** What a question here is about: another when its answer may not hold. */
  get #about(): string {
    const { page } = this;
    const world = page.world.world(foundry.status.clients);
    return JSON.stringify([
      world?.clientId,
      page.written,
      page.tickedRows.map((r) => r.id),
    ]);
  }

  get #question(): Asked | null {
    return this.#asked?.about === this.#about ? this.#asked : null;
  }

  /** Nothing was sent: this has to be answered first. */
  get asks(): SendAsks | null {
    return this.#question?.asks ?? null;
  }

  /** The same, of the Manual Steps journal, which goes with any of them. */
  get overwritesSteps(): boolean {
    const { page } = this;
    const world = page.world.world(foundry.status.clients);
    return !!world && !canKeepEdits(world) && page.hasStepsThere;
  }

  /** The ticked entries whose edits in Foundry a send loses, as the chosen world's module can't tell them. */
  get overwrites(): SendRow[] {
    const { page } = this;
    const world = page.world.world(foundry.status.clients);
    if (!world || canKeepEdits(world)) return [];
    return page.tickedRows.filter((r) => page.isThere(r));
  }

  /** Send the ticked entries. Whether they went; otherwise `asks` or `error` says why not. */
  async send(
    to: BridgeClientInfo,
    options: SendOptions = {},
  ): Promise<boolean> {
    if (this.working) return false;
    const named = this.overwrites;
    const namedSteps = this.overwritesSteps;
    this.working = true;
    this.error = '';
    this.outcome = null;
    this.leftNote = '';
    this.changed = false;
    this.progress = null;
    this.#asked = null;
    let step = '';
    const send = (more: SendOptions = {}): Promise<ExportOutcome> =>
      this.page.send(to, {
        ...options,
        ...more,
        onProgress: (p) => {
          this.progress = p;
          step = p.step;
        },
      });
    try {
      let outcome = await send();
      if (outcome.asks && isNamed(outcome.asks, named, namedSteps))
        outcome = await send({ existing: 'replace' });
      if (outcome.asks?.why === 'changed') {
        this.changed = true;
        return false;
      }
      if (outcome.asks) {
        this.#asked = { asks: outcome.asks, to, options, about: this.#about };
        return false;
      }
      this.outcome = outcome;
      this.sentTo = to.world;
      return true;
    } catch (e) {
      this.error = [step, errorText(e)].filter(Boolean).join(': ');
      return false;
    } finally {
      this.working = false;
    }
  }

  /** Send again, with what to do about the entries it asked about. */
  async answer(how: 'replace' | 'leave'): Promise<boolean> {
    const q = this.#question;
    if (!q) return false;
    const went = await this.send(q.to, {
      ...q.options,
      ...(q.asks.why === 'old-module' && how === 'replace'
        ? { existing: 'replace' }
        : { withoutCopy: how, asked: q.asks.stamps }),
    });
    if (went && how === 'leave') {
      const n = askedAbout(q.asks).length;
      this.leftNote = `${formatNumber(n)} ${plural(n, 'entry was left as it is', 'entries were left as they are')} in Foundry.`;
    }
    return went;
  }

  dropQuestion(): void {
    this.#asked = null;
  }

  /** Count the edits a send would lose that replaces what's there; `emptied`: one that empties the compendia first. */
  async look(
    to: BridgeClientInfo,
    { emptied = false }: { emptied?: boolean } = {},
  ): Promise<void> {
    this.dropLook();
    const turn = this.#looks;
    this.looking = true;
    let lost: LostEdits | null = null;
    let problem = '';
    try {
      lost = await this.page.editsLost(to, { emptied });
    } catch (e) {
      problem = errorText(e);
    }
    if (turn !== this.#looks) return;
    this.lost = lost;
    this.lookProblem = problem;
    this.looking = false;
  }

  /** What was counted doesn't count any more, nor what is being counted now. */
  dropLook(): void {
    this.#looks++;
    this.lost = null;
    this.lookProblem = '';
    this.looking = false;
  }
}

/** What a question is about: each entry once, and what goes along with many by its own name. */
export const askedAbout = (asks: SendAsks): { name: string }[] => [
  ...new Map(
    asks.documents.map((d) => [
      d.row ?? `document ${d.name}`,
      { name: d.entry ?? d.name },
    ]),
  ).values(),
];

/** Whether everything it asks about was named by the warning. The book's Spell Lists journal goes with the entries it lists the spells of. `steps`: the Manual Steps journal was named. */
function isNamed(
  { why, documents }: SendAsks,
  named: SendRow[],
  steps: boolean,
): boolean {
  if (why !== 'old-module') return false;
  const rows = new Set(named.map((r) => r.id));
  return documents.every((d) =>
    d.row
      ? rows.has(d.row)
      : d.name.startsWith(MANUAL_STEPS)
        ? steps
        : named.some(listsSpells),
  );
}
