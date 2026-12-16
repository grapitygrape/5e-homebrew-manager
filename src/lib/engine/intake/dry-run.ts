/**
 * engine/intake/dry-run.ts — stage 4 of a reply's checks: export the brew
 * with the proposals applied, and say per record what changed.
 *
 * INTENT
 *   The exporter is the judge of whether side data applies: a proposal whose
 *   entry matches no document, or that the exporter notes it can't read, is
 *   caught here. The before/after lines ("save | action | Wis save DC
 *   spellcasting | applies Cursed") are what review shows beside the quotes.
 *
 * REUSE NOTES
 *   - Pure: the exporter is passed in (`Exporter`, a brew in, an export out),
 *     so the engine doesn't choose its options (site files, world).
 *   - Every export here carries the record markers (reading.ts), so each
 *     document is found by record.
 */
import { isObj, type Obj } from '../../util.ts';
import type { IntakeFamily } from './families.ts';
import { applyIntakeOverlay, emptyOverlay, overlayRecord, withAccepted } from './overlay.ts';
import {
  markerSideData,
  readExport,
  withSideData,
  type ExportLike,
  type ExportReading,
  type RecordDoc,
} from './reading.ts';
import type { CheckedRecord } from './reply.ts';
import type { IntakeOverlay } from './overlay.ts';

export type Exporter = (brew: Obj) => ExportLike;

/** An export with every record's marker, read by record. */
export function markedExport(
  brew: Obj,
  families: IntakeFamily[],
  exporter: Exporter,
): { exp: ExportLike; reading: ExportReading } {
  const exp = exporter(withSideData(brew, markerSideData(families)));
  return { exp, reading: readExport(exp) };
}

/** The brew with an overlay applied, exported with markers. */
export function overlayExport(
  brew: Obj,
  overlay: IntakeOverlay,
  families: IntakeFamily[],
  exporter: Exporter,
): { exp: ExportLike; reading: ExportReading } {
  return markedExport(applyIntakeOverlay(brew, overlay).brew, families, exporter);
}

// ---- lines ---------------------------------------------------------------------

const dice = (p: Obj): string => {
  if (isObj(p.custom) && p.custom.enabled) return String(p.custom.formula ?? '');
  const n = p.number ? String(p.number) : '';
  const d = p.denomination ? `d${String(p.denomination)}` : '';
  const b = p.bonus ? `${n || d ? ' + ' : ''}${String(p.bonus)}` : '';
  return `${n}${d}${b}` || '0';
};

/** One activity as a line: type, timing, roll, damage, what it spends and applies. */
export function activityLine(a: Obj, doc: Obj): string {
  const act = isObj(a.activation) ? a.activation : {};
  const bits = [
    `${String(a.type)}${a.name ? ` "${String(a.name)}"` : ''}`,
    `${act.value && Number(act.value) !== 1 ? `${String(act.value)} ` : ''}${String(act.type || '-')}${act.override ? '*' : ''}${act.condition ? ` (${String(act.condition)})` : ''}`,
  ];
  const tgt = isObj(a.target) && isObj(a.target.affects) ? a.target.affects : undefined;
  if (tgt?.type) bits.push(`${tgt.count ? `${String(tgt.count)} ` : ''}${String(tgt.type)}`);
  if (Array.isArray(a.profiles) && a.profiles.length)
    bits.push(`summons ${a.profiles.filter(isObj).map((p) => String(p.name || p.uuid || '?')).join(', ')}`);
  const spell = isObj(a.spell) ? a.spell : undefined;
  if (spell?.uuid) bits.push(`casts ${String(spell.uuid).split('.').pop()}`);
  const atk = isObj(a.attack) ? a.attack : undefined;
  if (atk) {
    const t = isObj(atk.type) ? atk.type : {};
    bits.push(`${String(t.value ?? '')} ${String(t.classification ?? '')} attack, ${String(atk.ability || 'item ability')}${atk.bonus ? ` +${String(atk.bonus)}` : ''}`);
  }
  const save = isObj(a.save) ? a.save : undefined;
  if (save) {
    const dc = isObj(save.dc) ? save.dc : {};
    bits.push(`${([] as unknown[]).concat(save.ability ?? []).join('/')} save DC ${String(dc.calculation || dc.formula || '?')}`);
  }
  const check = isObj(a.check) ? a.check : undefined;
  if (check) {
    const dc = isObj(check.dc) ? check.dc : {};
    bits.push(`${(Array.isArray(check.associated) ? check.associated : []).join('/')} check DC ${String(dc.calculation || dc.formula || '?')}`);
  }
  const dmg = isObj(a.damage) ? a.damage : undefined;
  const parts = dmg && Array.isArray(dmg.parts) ? dmg.parts.filter(isObj) : [];
  if (parts.length)
    bits.push(
      parts
        .map((p) => `${dice(p)} ${(Array.isArray(p.types) ? p.types : []).join('/') || '(type?)'}${isObj(p.scaling) && p.scaling.mode ? ` +${String(p.scaling.number ?? 1)}/step` : ''}`)
        .join(' + ') +
        (dmg?.onSave ? ` (${String(dmg.onSave)} on save)` : '') +
        (dmg?.includeBase ? ' +base' : ''),
    );
  if (isObj(a.healing)) bits.push(`heal ${dice(a.healing)} ${(Array.isArray(a.healing.types) ? a.healing.types : []).join('/')}`);
  if (isObj(a.roll) && a.roll.formula) bits.push(`roll ${String(a.roll.formula)}`);
  const cons = isObj(a.consumption) ? a.consumption : {};
  const spends = (Array.isArray(cons.targets) ? cons.targets.filter(isObj) : []).map(
    (t) => `${String(t.type)} ${String(t.value ?? '')}${isObj(t.scaling) && t.scaling.mode ? ' (scales)' : ''}`,
  );
  if (spends.length) bits.push(`spends ${spends.join(', ')}`);
  if (doc.type === 'spell' && cons.spellSlot === false) bits.push('no slot');
  const uses = isObj(a.uses) ? a.uses : {};
  if (uses.max) bits.push(`uses ${String(uses.max)}`);
  const effects = Array.isArray(doc.effects) ? doc.effects.filter(isObj) : [];
  const applied = (Array.isArray(a.effects) ? a.effects.filter(isObj) : []).map(
    (r) => String(effects.find((e) => e._id === r._id)?.name ?? `missing effect ${String(r._id)}`),
  );
  if (applied.length) bits.push(`applies ${applied.join(', ')}`);
  return bits.join(' | ');
}

/** A document as lines: its type and uses, each activity, each effect. */
export function documentLines(doc: RecordDoc | undefined): string[] {
  if (!doc) return ['(no document)'];
  const d = doc.data;
  const s = isObj(d.system) ? d.system : {};
  const t = isObj(s.type) && s.type.value ? `/${String(s.type.value)}` : '';
  const u = isObj(s.uses) && s.uses.max
    ? ` uses ${String(s.uses.max)}${(Array.isArray(s.uses.recovery) ? s.uses.recovery.filter(isObj) : []).map((x) => ` per ${String(x.period)}`).join('')}`
    : '';
  const lines = [`${String(d.type)}${t}${u}`];
  for (const a of Object.values(isObj(s.activities) ? s.activities : {})) if (isObj(a)) lines.push(`  ${activityLine(a, d)}`);
  for (const e of Array.isArray(d.effects) ? d.effects.filter(isObj) : []) {
    const sys = isObj(e.system) ? e.system : {};
    const ch = (Array.isArray(sys.changes) ? sys.changes.filter(isObj) : []).map((c) => `${String(c.key)} ${String(c.type ?? c.mode)} ${String(c.value)}`);
    const dur = isObj(e.duration) && e.duration.value ? ` for ${String(e.duration.value)} ${String(e.duration.units ?? '')}` : '';
    lines.push(`  effect "${String(e.name)}"${Array.isArray(e.statuses) && e.statuses.length ? ` [${e.statuses.join(',')}]` : ''}${ch.length ? ` ${ch.join('; ')}` : ''}${dur}${e.transfer ? ' (transfer)' : ''}`);
  }
  const adv = isObj(s.advancement) ? Object.values(s.advancement).filter(isObj) : [];
  for (const a of adv) {
    const c = isObj(a.configuration) ? a.configuration : {};
    if (a.type === 'ScaleValue') lines.push(`  scale ${String(c.identifier ?? '?')}`);
    if (a.type === 'Trait') {
      const grants = [...(Array.isArray(c.grants) ? c.grants : []), ...(Array.isArray(c.choices) ? c.choices.filter(isObj).flatMap((x) => (Array.isArray(x.pool) ? x.pool : [])) : [])];
      lines.push(`  advancement Trait${a.level !== undefined ? ` @${String(a.level)}` : ''}: ${grants.join(', ')}`);
    }
  }
  return lines;
}

// ---- the dry run ------------------------------------------------------------------

export interface DryRunRecord {
  before: string[];
  after: string[];
  /** The exporter's side-data notes on the record after. */
  notes: string[];
  /** Why the proposal didn't apply, when it didn't. */
  errors: string[];
}

/**
 * Export the brew with `records` (checked proposals) applied over `base`
 * (the overlay accepted so far), and compare each record's document with
 * `before`.
 */
export function dryRun(
  brew: Obj,
  families: IntakeFamily[],
  records: CheckedRecord[],
  exporter: Exporter,
  opts: { base?: IntakeOverlay; before?: ExportReading; dnd5e?: string } = {},
): Map<string, DryRunRecord> {
  const base = opts.base ?? emptyOverlay();
  const before = opts.before ?? overlayExport(brew, base, families, exporter).reading;
  const proposals = records
    .filter((r) => r.verdict === 'change')
    .map((r) => overlayRecord(r, { hash: '', call: '', dnd5e: opts.dnd5e ?? '', at: '' }));
  const after = overlayExport(brew, withAccepted(base, proposals), families, exporter);
  const out = new Map<string, DryRunRecord>();
  for (const r of records) {
    const b = before.byRecord.get(r.id);
    const a = after.reading.byRecord.get(r.id);
    const notes = (a?.notes ?? []).filter((n) => /side data/.test(n));
    const errors: string[] = [];
    if (r.verdict === 'change' && r.side) {
      if (!a) errors.push("dry run: the side data matched no document");
      const failed = after.exp.failed.filter(
        (f) => f.key === r.side!.array && String(f.name).toLowerCase() === r.key.name.toLowerCase(),
      );
      for (const f of failed) errors.push(`dry run: ${f.error}`);
      for (const n of notes)
        if (/activities on a loot item|not applied|doesn't have$/.test(n)) errors.push(`dry run: ${n}`);
    }
    out.set(r.id, { before: documentLines(b), after: documentLines(a), notes, errors });
  }
  return out;
}
