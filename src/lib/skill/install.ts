/**
 * lib/skill/install.ts — put the intake skill where Claude Code looks for
 * skills (~/.claude/skills), and say whether what's there is the shipped one.
 * Desktop only: the caller supplies the home folder from Tauri.
 */
import { fs, path } from '#lib/fs/index.ts';
import { INTAKE_SKILL } from './bundle.ts';

const VERSION_FILE = '.hbm-skill-version';

export function skillDir(home: string): string {
  return path.join(home, '.claude', 'skills', INTAKE_SKILL.name);
}

export async function skillInstallStatus(
  home: string,
): Promise<{ dir: string; installed: boolean; current: boolean }> {
  const dir = skillDir(home);
  const installed = await fs().exists(path.join(dir, 'SKILL.md'));
  let current = false;
  try {
    current = (await fs().readText(path.join(dir, VERSION_FILE))).trim() === INTAKE_SKILL.version;
  } catch {
    // No version file: an install from before this, or none at all.
  }
  return { dir, installed, current };
}

export async function installSkill(home: string): Promise<{ dir: string }> {
  const dir = skillDir(home);
  await fs().mkdir(dir);
  for (const f of INTAKE_SKILL.files) await fs().writeText(path.join(dir, f.path), f.text);
  // Last, so a half-written install never reads as current.
  await fs().writeText(path.join(dir, VERSION_FILE), INTAKE_SKILL.version);
  return { dir };
}
