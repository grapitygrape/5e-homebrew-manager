/**
 * engine/audit/schema-markdown.ts — render Schema Reference pages as Markdown.
 *
 * INTENT
 *   Produces the per-type `<arrayProp>.md` and `index.md` markdown pages that
 *   mirror the app's Schema Reference view. Both this module and Rust
 *   (`crates/hm-core/src/schema_ref.rs`) run against a shared schema fixture so
 *   their outputs stay byte-for-byte identical.
 */
import type { TypeSchema } from './type-schema.ts';

function asciiCmp(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function escapeCell(text: string): string {
  const collapsed = text.replace(/\s+/g, ' ').trim();
  if (!collapsed) return '—';
  return collapsed.replace(/\|/g, '\\|');
}

function formatCodeList(items: readonly string[]): string {
  if (!items.length) return 'none';
  return items.map((s) => `\`${s}\``).join(', ');
}

/** Render one homebrew array type's Schema Reference page as Markdown. */
export function renderTypeSchemaMarkdown(
  schema: TypeSchema,
  schemaVersion?: string | null,
): string {
  const props = [...schema.properties].sort((a, b) =>
    a.required !== b.required
      ? a.required
        ? -1
        : 1
      : asciiCmp(a.name, b.name),
  );
  const required = props.filter((p) => p.required).map((p) => p.name);
  const version = schemaVersion?.trim().replace(/^v/i, '') || '';

  const lines: string[] = [
    `# ${schema.label} (\`${schema.arrayProp}\`)`,
    '',
    `- **Array property:** \`${schema.arrayProp}\``,
    `- **Renders as:** \`${schema.entityType}\``,
  ];
  if (version) {
    lines.push(`- **Schema version:** 5etools-utils v${version}`);
  }
  lines.push(
    `- **Required fields:** ${formatCodeList(required)}`,
    `- **Total properties:** ${props.length}`,
    '',
    '## Properties',
    '',
    '| Property | Type | Required | Description |',
    '| --- | --- | --- | --- |',
  );

  for (const prop of props) {
    const propType = prop.type.replace(/\|/g, '\\|');
    lines.push(
      `| \`${prop.name}\` | \`${propType}\` | ${prop.required ? 'yes' : 'no'} | ${escapeCell(prop.description)} |`,
    );
  }

  return lines.join('\n') + '\n';
}

/** Render the `schema/index.md` listing every homebrew type and its reference file. */
export function renderSchemaIndexMarkdown(
  types: readonly TypeSchema[],
  schemaVersion?: string | null,
): string {
  const sorted = [...types].sort((a, b) => {
    const la = a.label.toLowerCase();
    const lb = b.label.toLowerCase();
    if (la !== lb) return asciiCmp(la, lb);
    return asciiCmp(a.arrayProp, b.arrayProp);
  });
  const version = schemaVersion?.trim().replace(/^v/i, '') || '';

  const lines: string[] = ['# Homebrew Schema Reference', ''];
  if (version) {
    lines.push(`Schema version: 5etools-utils v${version}`, '');
  }
  lines.push(
    'Each homebrew array property has a reference page in this folder listing its top-level properties and required fields.',
    '',
    '| Type | Array property | Required | Properties | Reference |',
    '| --- | --- | --- | --- | --- |',
  );

  for (const t of sorted) {
    const required = [...t.required].sort(asciiCmp);
    lines.push(
      `| ${escapeCell(t.label)} | \`${t.arrayProp}\` | ${formatCodeList(required)} | ${t.properties.length} | [\`${t.arrayProp}.md\`](./${t.arrayProp}.md) |`,
    );
  }

  return lines.join('\n') + '\n';
}
