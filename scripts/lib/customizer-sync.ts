/**
 * scripts/lib/customizer-sync.ts — single source of truth for checking whether
 * the local customizer site (`5e-testing`) matches committed
 * `customizer/upstream.json` and `customizer/upstream.patch`.
 *
 * Shared by `scripts/site-apply.ts` (to skip redundant `save-patch` runs) and
 * `scripts/release.ts` (to catch unsaved `5e-testing` edits before tagging).
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {
  buildPatch,
  findBase,
  patchHeader,
} from '../../customizer/scripts/patch.mjs';
import { siteRoot } from '../../customizer/scripts/paths.mjs';

export type CustomizerSyncStatus =
  | { status: 'no-site'; site: string | null }
  | { status: 'dirty'; site: string; dirty: string[] }
  | {
      status: 'base-mismatch';
      site: string;
      recordedDescribe: string;
      baseDescribe: string;
    }
  | { status: 'patch-mismatch'; site: string; baseDescribe: string }
  | { status: 'synced'; site: string; baseDescribe: string };

const readJson = (file: string) =>
  fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : null;

const readNormalized = (file: string) =>
  fs.existsSync(file)
    ? fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n')
    : '';

export function inspectCustomizerSync(
  root: string,
  site: string | null = siteRoot(),
): CustomizerSyncStatus {
  if (!site || !fs.existsSync(path.join(site, '.git'))) {
    return { status: 'no-site', site };
  }

  let dirty: string[] = [];
  try {
    dirty = execFileSync(
      'git',
      ['-C', site, 'status', '--porcelain', '--untracked-files=no'],
      { encoding: 'utf8' },
    )
      .trim()
      .split('\n')
      .filter(Boolean);
  } catch {
    dirty = [];
  }
  if (dirty.length) {
    return { status: 'dirty', site, dirty };
  }

  const upstream = readJson(path.join(root, 'customizer', 'upstream.json'));
  const base = findBase(site);
  if (!upstream || upstream.commit !== base.commit) {
    return {
      status: 'base-mismatch',
      site,
      recordedDescribe: upstream?.describe ?? 'missing',
      baseDescribe: base.describe,
    };
  }

  const expected =
    `${patchHeader(base)}${buildPatch(site, base.commit, { committedOnly: true })}`.replace(
      /\r\n/g,
      '\n',
    );
  const committed = readNormalized(
    path.join(root, 'customizer', 'upstream.patch'),
  );
  if (committed !== expected) {
    return { status: 'patch-mismatch', site, baseDescribe: base.describe };
  }

  return { status: 'synced', site, baseDescribe: base.describe };
}
