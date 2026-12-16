/**
 * scripts/skill-sync.ts — copies the shipped intake skill (skills/homebrew-intake)
 * over .claude/skills/homebrew-intake, so Claude Code sessions in this repo use
 * the same text the app ships. .claude/ is untracked; the copy is disposable.
 *
 *   npm run skill:sync
 */
import { cpSync, mkdirSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(fileURLToPath(new URL('.', import.meta.url)), '..');
const from = join(root, 'skills', 'homebrew-intake');
const to = join(root, '.claude', 'skills', 'homebrew-intake');

mkdirSync(to, { recursive: true });
for (const name of readdirSync(from)) {
  cpSync(join(from, name), join(to, name), { recursive: true });
}
console.log(`skill:sync  ${from} -> ${to}`);
