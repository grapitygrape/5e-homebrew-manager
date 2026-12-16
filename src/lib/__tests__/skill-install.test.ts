/**
 * lib/skill/install.ts — the skill lands in the Claude Code skills folder with
 * a version marker, so Settings can tell a current install from an old one.
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { fs, setFs, type FsAdapter } from '#lib/fs/index.ts';
import { nodeFsAdapter } from '#lib/server/node-fs.ts';
import { INTAKE_SKILL } from '#lib/skill/bundle.ts';
import { installSkill, skillDir, skillInstallStatus } from '#lib/skill/install.ts';

/** Only what install touches; the rest throws so a stray call shows up. */
function memFs(files: Map<string, string>): FsAdapter {
  const no = () => {
    throw new Error('not faked');
  };
  return {
    readText: async (p) => {
      const t = files.get(p);
      if (t === undefined) throw new Error(`ENOENT ${p}`);
      return t;
    },
    writeText: async (p, text) => {
      files.set(p, text);
    },
    exists: async (p) => files.has(p),
    mkdir: async () => {},
    readManyText: no,
    readDir: no,
    walkFiles: no,
    stat: no,
    copyFile: no,
    rename: no,
    realPath: no,
  } as FsAdapter;
}

describe('skill install', () => {
  let files: Map<string, string>;
  beforeEach(() => {
    files = new Map();
    setFs(memFs(files));
  });
  afterEach(() => setFs(nodeFsAdapter));

  const dir = '/h/.claude/skills/homebrew-intake';

  it('installs every file and the version', async () => {
    expect(skillDir('/h')).toBe(dir);
    await installSkill('/h');
    for (const f of INTAKE_SKILL.files) {
      expect(await fs().readText(`${dir}/${f.path}`)).toBe(f.text);
    }
    expect(await skillInstallStatus('/h')).toEqual({ dir, installed: true, current: true });
  });

  it('an older install is not current', async () => {
    files.set(`${dir}/SKILL.md`, 'x');
    files.set(`${dir}/.hbm-skill-version`, 'old');
    expect(await skillInstallStatus('/h')).toEqual({ dir, installed: true, current: false });
  });

  it('nothing installed', async () => {
    expect(await skillInstallStatus('/h')).toEqual({ dir, installed: false, current: false });
  });
});
