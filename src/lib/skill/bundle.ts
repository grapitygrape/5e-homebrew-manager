/**
 * lib/skill/bundle.ts — the intake skills as the app ships them: the agent
 * edition (for Claude Code, with its shim) and the chat edition (for a claude.ai
 * chat). The text is the tracked source under skills/, read at build time, so
 * Settings can install it and offer it as a ZIP without a second copy.
 */
import { textHash } from '#lib/engine/intake/state.ts';
import { zipStore } from '#lib/zip-store.ts';
import intakeSkillMd from '../../../skills/homebrew-intake/SKILL.md?raw';
import intakeShim from '../../../skills/homebrew-intake/intake.mjs?raw';
import chatSkillMd from '../../../skills/homebrew-intake-chat/SKILL.md?raw';

export interface SkillBundle {
  name: string;
  /** `textHash` of every file's path and text; changes when any file does. */
  version: string;
  /** `path` is relative to the skill's folder. */
  files: { path: string; text: string }[];
}

function bundle(name: string, files: { path: string; text: string }[]): SkillBundle {
  // A Windows checkout may turn the files into CRLF; the shipped text and its
  // version shouldn't depend on that.
  const clean = files.map((f) => ({ path: f.path, text: f.text.replace(/\r\n/g, '\n') }));
  return {
    name,
    version: textHash(clean.map((f) => `${f.path}\n${f.text}`).join('\n\0')),
    files: clean,
  };
}

export const INTAKE_SKILL: SkillBundle = bundle('homebrew-intake', [
  { path: 'SKILL.md', text: intakeSkillMd },
  { path: 'intake.mjs', text: intakeShim },
]);

export const CHAT_SKILL: SkillBundle = bundle('homebrew-intake-chat', [
  { path: 'SKILL.md', text: chatSkillMd },
]);

/** The skill as a ZIP with its folder at the top level, as claude.ai's upload wants. */
export function skillZip(skill: SkillBundle): Uint8Array {
  return zipStore(skill.files.map((f) => ({ name: `${skill.name}/${f.path}`, text: f.text })));
}
