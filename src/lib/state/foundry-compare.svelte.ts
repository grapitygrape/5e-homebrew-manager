/**
 * CompareSession — one homebrew entry set beside its Foundry copies, and the
 * picks to merge back into it. The Parser's Foundry tab renders this; the
 * pure rules live in engine/foundry (facts.ts, pull.ts).
 *
 * Foundry → file only. A pull changes the editor text through the controller
 * as one undoable change; saving stays a separate step.
 */
import { dehydrateCopy, findCopies, srdTags } from '#lib/api/foundry.ts';
import { buildCandidates } from '#lib/engine/foundry/candidates.ts';
import { compareFacts, factsFromHomebrew, groupCopies } from '#lib/engine/foundry/facts.ts';
import { isPortableImg, pullIntoFile, sideRecord, type Picks } from '#lib/engine/foundry/pull.ts';
import { copyRelation, type CopyRelation } from '#lib/engine/foundry/report.ts';
import {
  BRIDGE_FEATURES,
  type BridgeClientInfo,
  type Candidate,
  type DehydratedCopy,
  type CopyFailure,
  type CopyGroup,
  type CopyMatch,
  type FactRow,
  type FactStatus,
  type SystemPath,
  type TakeKey,
} from '#lib/engine/foundry/types.ts';
import { isObj, type Obj } from '#lib/util.ts';
import type { ParsedNode } from '#lib/engine/audit/homebrew-parse.ts';
import type { ParserController } from './parser-controller.svelte.ts';
import { foundry } from './foundry.svelte.ts';
import { PendingAction } from './pending-action.svelte.ts';

export interface CompareDeps {
  ctl: Pick<ParserController, 'docRecord' | 'replaceEntity'>;
  find?: typeof findCopies;
  dehydrate?: typeof dehydrateCopy;
  srdTags?: typeof srdTags;
  /** The connected worlds; the shared bridge status unless a test says otherwise. */
  clients?: () => BridgeClientInfo[];
}

const SYSTEM_PREFIX = 'system:';

const emptyPicks = (): Picks => ({ img: false, activities: false, system: [] });

// Every status but "No Foundry equivalent", which no copy could match.
const DIFFERENT = new Set<FactStatus>(['differs', 'missing', 'textOnly', 'foundryOnly']);

const RELATION_RANK: Record<CopyRelation, number> = { imported: 3, source: 2, unknown: 1, other: 0 };

const objs = (v: unknown): Obj[] => (Array.isArray(v) ? v.filter(isObj) : []);

export class CompareSession {
  node = $state.raw<ParsedNode | null>(null);
  copies = $state.raw<CopyMatch[]>([]);
  /** Copies the bridge found but couldn't read. */
  failures = $state.raw<CopyFailure[]>([]);
  groups = $state.raw<CopyGroup[]>([]);
  selected = $state.raw<CopyMatch | null>(null);
  rows = $state.raw<FactRow[]>([]);
  picks = $state<Picks>(emptyPicks());
  note = $state('');
  /** The selected copy's activities and effects, loaded when it's picked. */
  detail = $state.raw<DehydratedCopy | null>(null);
  detailError = $state('');
  /** What the last find searched for, to judge each copy's source. */
  candidate = $state.raw<Candidate | null>(null);

  #deps: CompareDeps;
  #action = new PendingAction();
  #picked = $state<string | null>(null);
  /** Bumped by each find and world change, so a late answer can tell it's stale. */
  #seq = 0;
  /** The world the copies came from; later calls go there or stop. */
  #foundIn = $state.raw<{ id: string; name: string } | null>(null);

  constructor(deps: CompareDeps) {
    this.#deps = deps;
  }

  get busy(): boolean {
    return this.#action.busy;
  }

  get error(): string {
    return this.#action.error;
  }

  /** The world the copies on show came from; null until a find succeeds, and after a reset. */
  get foundIn(): { id: string; name: string } | null {
    return this.#foundIn;
  }

  /** Connected worlds whose bridge can compare. */
  get worlds(): BridgeClientInfo[] {
    const clients = this.#deps.clients?.() ?? foundry.status.clients;
    return clients.filter((c) => c.features.includes(BRIDGE_FEATURES.compare));
  }

  /** The picked world, else the only one; null while there are several. */
  get clientId(): string | null {
    const worlds = this.worlds;
    if (this.#picked && worlds.some((w) => w.clientId === this.#picked)) return this.#picked;
    return worlds.length === 1 ? worlds[0].clientId : null;
  }

  set clientId(id: string | null) {
    if (id === this.#picked) return;
    this.#picked = id;
    this.#reset();
  }

  find = (node: ParsedNode): Promise<void> => {
    this.#reset();
    this.node = node;
    const seq = this.#seq;
    return this.#action
      .run(async () => {
        const clientId = this.clientId;
        if (!clientId) throw new Error('Pick a world first.');
        const doc = this.#deps.ctl.docRecord;
        if (!doc) throw new Error('Open a file first.');
        const id = `${node.type}:${node.entityIdx}`;
        const candidate = buildCandidates(doc).find((c) => c.id === id);
        if (!candidate)
          throw new Error(`Comparing with Foundry isn't supported for ${node.type} entries.`);
        let found: Awaited<ReturnType<typeof findCopies>>;
        try {
          found = await (this.#deps.find ?? findCopies)(clientId, candidate);
        } catch (e) {
          if (seq !== this.#seq) return;
          throw e;
        }
        // A newer find or a world change came first; this answer is for something else.
        if (seq !== this.#seq) return;
        this.#foundIn = {
          id: clientId,
          name: this.worlds.find((w) => w.clientId === clientId)?.world ?? clientId,
        };
        this.candidate = candidate;
        // Best matches first; sort is stable, so the bridge's order breaks ties.
        // Older modules searched with fuzzy names too; a copy has the entry's name.
        this.copies = found.copies.filter((c) => c.matchKind !== 'fuzzy').sort(
          (a, b) => RELATION_RANK[this.relation(b)] - RELATION_RANK[this.relation(a)],
        );
        this.failures = found.failures;
        this.groups = groupCopies(found.copies);
      })
      .then(() => {});
  };

  select(uuid: string): void {
    const copy = this.copies.find((c) => c.uuid === uuid);
    if (!copy || !this.node) return;
    this.selected = copy;
    this.note = '';
    this.#refreshRows();
    this.#loadDetail(copy.uuid);
  }

  /** How sure it is that a copy is this entry; see `copyRelation`. */
  relation(copy: CopyMatch): CopyRelation {
    return this.candidate ? copyRelation(this.candidate, copy) : 'unknown';
  }

  /** The entry's own activities and effects: on the entry, or in a feature's side record. */
  get fileSide(): { activities: Obj[]; effects: Obj[] } {
    const { node } = this;
    const doc = this.#deps.ctl.docRecord;
    if (!node || !doc) return { activities: [], effects: [] };
    const entity = this.#current(node) ?? (node.entity as Obj);
    const side = sideRecord(entity, node.type, doc);
    return side
      ? { activities: objs(side.activities), effects: objs(side.effects) }
      : { activities: objs(entity.foundryActivities), effects: objs(entity.foundryEffects) };
  }

  #loadDetail(uuid: string): void {
    const found = this.#foundIn;
    this.detail = null;
    this.detailError = '';
    if (!found) return;
    const seq = this.#seq;
    const current = () => seq === this.#seq && this.selected?.uuid === uuid;
    Promise.resolve()
      .then(() => (this.#deps.dehydrate ?? dehydrateCopy)(found.id, uuid, []))
      .then((d) => {
        if (current()) this.detail = d;
      })
      .catch((e: unknown) => {
        if (current()) this.detailError = e instanceof Error ? e.message : String(e);
      });
  }

  /** Closes the comparison. The note stays, so the result of a merge is still shown. */
  close(): void {
    this.selected = null;
    this.rows = [];
    this.picks = emptyPicks();
    this.detail = null;
    this.detailError = '';
  }

  /**
   * How many facts differ between the entry and a copy, for the copies list.
   * Copies in a group share their facts, so one count serves the group.
   */
  differences(copy: CopyMatch): number {
    const { node } = this;
    const doc = this.#deps.ctl.docRecord;
    if (!node || !doc) return 0;
    const entity = this.#current(node) ?? (node.entity as never);
    return compareFacts(factsFromHomebrew(entity, node.type, doc), copy.facts, node.type).filter(
      (r) => DIFFERENT.has(r.status),
    ).length;
  }

  toggle(take: TakeKey): void {
    if (!this.canTake(take).ok) return;
    if (take === 'img') this.picks.img = !this.picks.img;
    else if (take === 'activities') this.picks.activities = !this.picks.activities;
    else {
      const path = take.slice(SYSTEM_PREFIX.length) as SystemPath;
      const at = this.picks.system.indexOf(path);
      if (at >= 0) this.picks.system.splice(at, 1);
      else this.picks.system.push(path);
    }
  }

  canTake(take: TakeKey): { ok: boolean; why?: string } {
    const copy = this.selected;
    if (!copy) return { ok: false, why: 'Pick a copy first.' };
    if (!this.rows.some((r) => r.take === take))
      return { ok: false, why: 'Nothing differs here.' };
    if (take === 'img' && !isPortableImg(copy.img))
      return {
        ok: false,
        why: `Art at "${copy.img}" can't be taken: only icons/, systems/dnd5e/ and web addresses work in every install.`,
      };
    if (take === 'activities' && !copy.facts.activities?.length)
      return { ok: false, why: 'This copy has no activities.' };
    return { ok: true };
  }

  pull = (): Promise<void> => {
    this.note = '';
    return this.#action
      .run(async () => {
        const { node, selected: copy } = this;
        const found = this.#foundIn;
        if (!node || !copy || !found) throw new Error('Pick a copy first.');
        if (!this.#current(node)) throw new Error('The entry changed. Find copies again.');
        if (!this.worlds.some((w) => w.clientId === found.id))
          throw new Error(`${found.name} disconnected. Find copies again.`);
        const picks: Picks = { ...this.picks, system: [...this.picks.system] };
        if (!picks.img && !picks.activities && !picks.system.length) {
          this.note = 'Nothing picked.';
          return;
        }
        const dehydrate = this.#deps.dehydrate ?? dehydrateCopy;
        let dehydrated = await dehydrate(found.id, copy.uuid, picks.system);
        // dnd5e's own spells and creatures have no 5etools source, but 5etools
        // knows them by their SRD names; ask again with the tags that gives.
        const srd = dehydrated.srd ?? {};
        if (picks.activities && dehydrated.blocked.length && Object.keys(srd).length) {
          const tags = await (this.#deps.srdTags ?? srdTags)(srd);
          if (Object.keys(tags).length) dehydrated = await dehydrate(found.id, copy.uuid, picks.system, tags);
        }
        // Merge into the entry as it is now, so edits made during the wait stay.
        const current = this.#current(node);
        if (!current) throw new Error('The entry changed. Find copies again.');
        const doc = this.#deps.ctl.docRecord ?? {};
        const { entity, side, changed } = pullIntoFile(current, node.type, doc, dehydrated, picks);
        await this.#deps.ctl.replaceEntity(node, entity as never, side);
        // The controller reparses; read the entry back so the next pull builds on this one.
        this.node = { ...node, entity: (this.#current(node) ?? entity) as never };
        this.picks = emptyPicks();
        this.#refreshRows();
        const dropped = picks.activities ? (dehydrated.droppedImages ?? 0) : 0;
        const left = dropped
          ? ` Left out ${dropped} ${dropped === 1 ? 'image' : 'images'} only that world has.`
          : '';
        this.note = `Merged ${changed.join(', ')} into ${node.entity.name}.${left} Save to keep it.`;
      })
      .then(() => {});
  };

  /**
   * The entry's current text-side value in the parsed file. Null when that
   * place now holds another entry, as after one is inserted above it.
   */
  #current(node: ParsedNode): Obj | null {
    const list = this.#deps.ctl.docRecord?.[node.type];
    const entry = Array.isArray(list) ? list[node.entityIdx] : null;
    return isObj(entry) && entry.name === node.entity.name ? entry : null;
  }

  #refreshRows(): void {
    const { node, selected: copy } = this;
    const doc = this.#deps.ctl.docRecord;
    if (!node || !copy || !doc) return;
    this.picks = emptyPicks();
    const entity = this.#current(node) ?? (node.entity as never);
    this.rows = compareFacts(factsFromHomebrew(entity, node.type, doc), copy.facts, node.type);
  }

  #reset(): void {
    this.#seq++;
    this.#foundIn = null;
    this.copies = [];
    this.failures = [];
    this.groups = [];
    this.selected = null;
    this.rows = [];
    this.picks = emptyPicks();
    this.note = '';
    this.detail = null;
    this.detailError = '';
    this.candidate = null;
  }
}
