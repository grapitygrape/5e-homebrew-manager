// Generated copy, edits will be replaced.
/**
 * src/foundry/dnd5e/journal-rules.ts — a file's conditions, diseases,
 * statuses and variant rules as journal entries, and what dnd5e has no
 * document for: its actions, cults, deities, languages and item groups.
 *
 * INTENT
 *   dnd5e keeps rules as journal pages of type "rule" (`rules`,
 *   `content24`'s Rules Glossary), a condition's page marked as one
 *   (`system.type` "condition"), so dnd5e's rule tooltips and the
 *   condition list find it. This writes one journal entry for each kind
 *   the file has (Conditions, Diseases, Statuses, Rules, Actions, Cults,
 *   Deities, Languages, Item Groups), a page for each
 *   record, in one "Rules" compendium; what a page of the last five says
 *   is `journal-pages.ts`'s. A deity or a language isn't a rule, so its page
 *   is plain text; an action's is a rule's. Links between them, and to the
 *   file's tables and books, are `@UUID` links (journal-links.ts).
 *   The file's tables that aren't rolled on are an entry beside them
 *   (Tables), a text page for each: Foundry has no document for one, and
 *   `{@table}` links need somewhere to go.
 *
 * REUSE NOTES
 *   - Pure. Ids from the kind and the record's source and name
 *     (`rulesEntryId`, `rulePageId`), so other documents link to a page.
 */
import { resolveFile } from '../../api/index.ts';
import { copyProblem } from '../../core/copy.ts';
import type { Entity } from '../entity.ts';
import type { ExportFiles } from './index.ts';
import {
  fileLinks,
  linkedHtml,
  RULE_KINDS,
  rulePageId,
  rulePageName,
  rulesEntryId,
  unlinkedNotes,
  type RuleKind,
} from './journal-links.ts';
import { leftOut, pageText, take } from './journal.ts';
import { isRule, pageEntries } from './journal-pages.ts';
import { loreEntries, loreImages } from './lore.ts';
import { markPictures, splitPictures } from './picture-marks.ts';
import { FLAG_SCOPE } from './spell.ts';
import { plainTables, type NamedTable } from './table.ts';
import type {
  ExportedDocument,
  FoundryExport,
  FoundryExportContext,
  TextPicture,
  TextPictures,
} from './types.ts';

/** Each kind's journal entry. */
const ENTRY_NAMES: Record<RuleKind, string> = {
  condition: 'Conditions',
  disease: 'Diseases',
  status: 'Statuses',
  variantrule: 'Rules',
  action: 'Actions',
  cult: 'Cults',
  deity: 'Deities',
  language: 'Languages',
  itemGroup: 'Item Groups',
};

const lower = (v: unknown) => String(v ?? '').toLowerCase();

/** One record as a page: a rule's, or a text page for what isn't one. */
export function rulePage(
  kind: RuleKind,
  rec: Entity,
  html: string,
  sort: number,
): Record<string, unknown> {
  const name = String(rec.name ?? '');
  const source = String(rec.source ?? '');
  return {
    _id: rulePageId(kind, source, rulePageName(kind, rec)),
    name,
    ...(isRule(kind)
      ? {
          type: 'rule',
          system: {
            type: kind === 'condition' ? 'condition' : 'rule',
            tooltip: '',
          },
        }
      : { type: 'text' }),
    title: { show: true, level: 1 },
    text: { format: 1, content: html },
    sort,
    flags: {
      [FLAG_SCOPE]: {
        source,
        name,
        ...(rec.page != null && { page: String(rec.page) }),
      },
    },
  };
}

/** One table that isn't rolled on as a page, which has its name for it. */
function tablePage(
  t: NamedTable,
  html: string,
  sort: number,
): Record<string, unknown> {
  const { source } = t.record;
  return {
    _id: rulePageId('table', source, t.name),
    name: t.name,
    type: 'text',
    title: { show: true, level: 1 },
    text: { format: 1, content: html },
    sort,
    flags: {
      [FLAG_SCOPE]: {
        source,
        name: t.name,
        ...(t.page != null && { page: String(t.page) }),
      },
    },
  };
}

export function rulesToFoundry(
  brew: Record<string, unknown>,
  ctx: FoundryExportContext,
  files: ExportFiles,
): { documents: ExportedDocument[]; failed: FoundryExport['failed'] } {
  const lib = resolveFile(brew, files);
  const links = fileLinks(brew, ctx, files);
  const documents: ExportedDocument[] = [];
  const failed: FoundryExport['failed'] = [];
  for (const kind of RULE_KINDS) {
    const recs = lib.records(kind) as Entity[];
    // Kinds read together fail together: said once.
    for (const f of lib.failed(kind))
      if (f.name === kind) failed.push({ key: kind, ...f });
    if (!recs.length) continue;
    links.unlinked.clear();
    const notes: string[] = [];
    const pages: Record<string, unknown>[] = [];
    const shown: unknown[] = [];
    const written: Entity[] = [];
    const textPictures: TextPictures[] = [];
    for (const rec of recs) {
      const name = String(rec.name ?? '?');
      if (rec._copy) {
        failed.push({
          key: kind,
          name,
          error: copyProblem(rec),
        });
        continue;
      }
      try {
        const page = pageEntries(kind, rec, {
          style: ctx.rules === '2024' ? 'one' : 'classic',
          itemFiles: [
            ...(files.siteFiles ?? []),
            ...(files.dependencies ?? []),
            brew,
          ],
        });
        const lore = loreEntries(rec, kind, ctx);
        const list: TextPicture[] = [];
        const entries = markPictures(
          [
            ...page,
            ...(page.length && lore.length ? [{ type: 'hr' }] : []),
            ...lore,
            ...(rec.symbolImg ? [rec.symbolImg] : []),
            ...loreImages(rec, kind, ctx),
          ],
          name,
          ctx,
          list,
        );
        shown.push(entries);
        const html = take(
          splitPictures(
            linkedHtml(entries, links),
            list,
            pageText(pages.length),
          ),
          textPictures,
        );
        pages.push(rulePage(kind, rec, html, (pages.length + 1) * 100000));
        written.push(rec);
      } catch (err) {
        failed.push({
          key: kind,
          name,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }
    if (!pages.length) continue;
    // Two pantheons' gods of one name.
    for (const [i, rec] of written.entries())
      if (
        rec.pantheon &&
        written.some((r) => r !== rec && lower(r.name) === lower(rec.name))
      )
        pages[i].name = `${String(rec.name)} (${String(rec.pantheon)})`;
    notes.push(...leftOut(shown), ...unlinkedNotes(links));
    const name = ENTRY_NAMES[kind];
    documents.push({
      name,
      data: {
        _id: rulesEntryId(kind),
        name,
        pages,
        flags: { [FLAG_SCOPE]: { kind, exporter: 'rules@1' } },
      },
      notes,
      ...(textPictures.length && { textPictures }),
    });
  }
  const tableText = (t: NamedTable, i: number, into: TextPictures[]) => {
    const list: TextPicture[] = [];
    const entries = markPictures(
      [{ ...t.table, type: 'table', name: undefined, caption: undefined }],
      t.name,
      ctx,
      list,
    );
    return take(
      splitPictures(linkedHtml(entries, links), list, pageText(i)),
      into,
    );
  };
  const plain = plainTables((prop) => lib.records(prop) as Entity[]);
  if (plain.length) {
    links.unlinked.clear();
    const textPictures: TextPictures[] = [];
    documents.push({
      name: 'Tables',
      data: {
        _id: rulesEntryId('table'),
        name: 'Tables',
        pages: plain.map((t, i) =>
          tablePage(t, tableText(t, i, textPictures), (i + 1) * 100000),
        ),
        flags: { [FLAG_SCOPE]: { kind: 'table', exporter: 'rules@1' } },
      },
      notes: unlinkedNotes(links),
      ...(textPictures.length && { textPictures }),
    });
  }
  return { documents, failed };
}
