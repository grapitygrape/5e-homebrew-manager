/**
 * lib/skill-bundle.ts — the intake skill ships as source: the chat edition
 * fits claude.ai's limits, its ZIP has the skill folder at the top level, the
 * agent edition carries its shim, and neither names anyone's local paths.
 */
import { describe, it, expect } from 'vitest';
import { CHAT_SKILL, INTAKE_SKILL, skillZip } from '#lib/skill/bundle.ts';
import { listZipEntries, readZipEntry } from '../../../scripts/lib/zip.ts';

const skillMd = (files: { path: string; text: string }[]) =>
  files.find((f) => f.path === 'SKILL.md')?.text ?? '';

/** Name and description from the frontmatter block. */
function frontmatter(text: string): Record<string, string> {
  const block = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text)?.[1] ?? '';
  const out: Record<string, string> = {};
  for (const line of block.split(/\r?\n/)) {
    const m = /^([a-z-]+):\s*(.*)$/.exec(line);
    if (m) out[m[1]] = m[2];
  }
  return out;
}

describe('skill bundles', () => {
  it('chat skill fits claude.ai', () => {
    const fm = frontmatter(skillMd(CHAT_SKILL.files));
    expect(fm.name).toBe('homebrew-intake-chat');
    expect(fm.description.length).toBeGreaterThan(0);
    expect(fm.description.length).toBeLessThanOrEqual(200);
  });

  it('zip has the skill folder at its top level', () => {
    const zip = Buffer.from(skillZip(CHAT_SKILL));
    expect(listZipEntries(zip)).toEqual(['homebrew-intake-chat/SKILL.md']);
    expect(readZipEntry(zip, 'homebrew-intake-chat/SKILL.md')?.toString('utf8')).toBe(
      skillMd(CHAT_SKILL.files),
    );
  });

  it('agent skill carries its shim', () => {
    const paths = INTAKE_SKILL.files.map((f) => f.path);
    expect(paths).toContain('SKILL.md');
    expect(paths).toContain('intake.mjs');
  });

  it('skill text names no local paths', () => {
    for (const bundle of [INTAKE_SKILL, CHAT_SKILL]) {
      for (const f of bundle.files) {
        expect(f.text, `${bundle.name}/${f.path}`).not.toMatch(/[A-Z]:\\|Users\\/);
      }
    }
  });

  it('versions change with the text', () => {
    expect(INTAKE_SKILL.version).toMatch(/^[0-9a-f]{16}$/);
    expect(INTAKE_SKILL.version).not.toBe(CHAT_SKILL.version);
  });
});
