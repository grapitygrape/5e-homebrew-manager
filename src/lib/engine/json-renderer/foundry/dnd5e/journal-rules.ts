// Generated copy, edits will be replaced.
/**
 * src/foundry/dnd5e/journal-rules.ts — a file's conditions, diseases,
 * statuses and variant rules as journal entries.
 *
 * INTENT
 *   dnd5e keeps rules as journal pages of type "rule" (`rules`,
 *   `content24`'s Rules Glossary), a condition's page marked as one
 *   (`system.type` "condition"), so dnd5e's rule tooltips and the
 *   condition list find it. This writes one journal entry for each kind
 *   the file has (Conditions, Diseases, Statuses, Rules), a page for each
 *   record, in one "Rules" compendium. Links between them, and to the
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
  rulesEntryId,
  unlinkedNotes,
  type RuleKind,
} from './journal-links.ts';
import { FLAG_SCOPE } from './spell.ts';
import { plainTables, type NamedTable } from './table.ts';
import type {
  ExportedDocument,
  FoundryExport,
  FoundryExportContext,
} from './types.ts';

/** Each kind's journal entry. */
const ENTRY_NAMES: Record<RuleKind, string> = {
  condition: 'Conditions',
  disease: 'Diseases',
  status: 'Statuses',
  variantrule: 'Rules',
};

/** One record as a rule page. */
export function rulePage(
  kind: RuleKind,
  rec: Entity,
  html: string,
  sort: number,
): Record<string, unknown> {
  const name = String(rec.name ?? '');
  const source = String(rec.source ?? '');
  return {
    _id: rulePageId(kind, source, name),
    name,
    type: 'rule',
    system: {
      type: kind === 'condition' ? 'condition' : 'rule',
      tooltip: '',
    },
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
        const html = linkedHtml(rec.entries ?? [], links);
        pages.push(rulePage(kind, rec, html, (pages.length + 1) * 100000));
      } catch (err) {
        failed.push({
          key: kind,
          name,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }
    if (!pages.length) continue;
    notes.push(...unlinkedNotes(links));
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
    });
  }
  const plain = plainTables((prop) => lib.records(prop) as Entity[]);
  if (plain.length) {
    links.unlinked.clear();
    documents.push({
      name: 'Tables',
      data: {
        _id: rulesEntryId('table'),
        name: 'Tables',
        pages: plain.map((t, i) =>
          tablePage(
            t,
            linkedHtml(
              [
                {
                  ...t.table,
                  type: 'table',
                  name: undefined,
                  caption: undefined,
                },
              ],
              links,
            ),
            (i + 1) * 100000,
          ),
        ),
        flags: { [FLAG_SCOPE]: { kind: 'table', exporter: 'rules@1' } },
      },
      notes: unlinkedNotes(links),
    });
  }
  return { documents, failed };
}
