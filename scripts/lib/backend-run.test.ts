import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { findFreshBackendBinary, formatPipelineLog } from './backend-run.ts';

const temps: string[] = [];

function mkTempWorkspace(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hbm-backend-run-'));
  temps.push(dir);
  fs.mkdirSync(path.join(dir, 'crates', 'hm-core', 'src'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'crates', 'hm-backend', 'src'), {
    recursive: true,
  });
  fs.writeFileSync(path.join(dir, 'Cargo.toml'), '[workspace]\n');
  fs.writeFileSync(path.join(dir, 'Cargo.lock'), '');
  fs.writeFileSync(path.join(dir, 'crates', 'hm-core', 'src', 'lib.rs'), '');
  fs.writeFileSync(
    path.join(dir, 'crates', 'hm-backend', 'src', 'main.rs'),
    '',
  );
  return dir;
}

function setTime(file: string, seconds: number) {
  const date = new Date(seconds * 1000);
  fs.utimesSync(file, date, date);
}

afterEach(() => {
  while (temps.length) {
    fs.rmSync(temps.pop()!, { recursive: true, force: true });
  }
});

describe('findFreshBackendBinary', () => {
  it('returns null when no binary has been built yet', () => {
    const dir = mkTempWorkspace();
    expect(findFreshBackendBinary(dir, 'win32')).toBeNull();
  });

  it('returns the prebuilt binary when newer than all Rust sources', () => {
    const dir = mkTempWorkspace();
    const bin = path.join(dir, 'target', 'debug', 'hm-backend.exe');
    fs.mkdirSync(path.dirname(bin), { recursive: true });
    fs.writeFileSync(bin, '');
    setTime(path.join(dir, 'Cargo.toml'), 1000);
    setTime(path.join(dir, 'Cargo.lock'), 1000);
    setTime(path.join(dir, 'crates', 'hm-core', 'src', 'lib.rs'), 1000);
    setTime(path.join(dir, 'crates', 'hm-backend', 'src', 'main.rs'), 1000);
    setTime(bin, 2000);

    expect(findFreshBackendBinary(dir, 'win32')).toBe(bin);
  });

  it('returns null when any Rust source is newer than the binary', () => {
    const dir = mkTempWorkspace();
    const bin = path.join(dir, 'target', 'debug', 'hm-backend');
    fs.mkdirSync(path.dirname(bin), { recursive: true });
    fs.writeFileSync(bin, '');
    setTime(bin, 1500);
    setTime(path.join(dir, 'crates', 'hm-core', 'src', 'lib.rs'), 2500);

    expect(findFreshBackendBinary(dir, 'linux')).toBeNull();
  });

  it('picks whichever of debug or release binary is newer', () => {
    const dir = mkTempWorkspace();
    const dbg = path.join(dir, 'target', 'debug', 'hm-backend.exe');
    const rel = path.join(dir, 'target', 'release', 'hm-backend.exe');
    fs.mkdirSync(path.dirname(dbg), { recursive: true });
    fs.mkdirSync(path.dirname(rel), { recursive: true });
    fs.writeFileSync(dbg, '');
    fs.writeFileSync(rel, '');
    for (const src of [
      'Cargo.toml',
      'Cargo.lock',
      'crates/hm-core/src/lib.rs',
      'crates/hm-backend/src/main.rs',
    ]) {
      setTime(path.join(dir, src), 1000);
    }
    setTime(dbg, 2000);
    setTime(rel, 3000);

    expect(findFreshBackendBinary(dir, 'win32')).toBe(rel);
  });
});

describe('formatPipelineLog', () => {
  it('formats error and step entries cleanly', () => {
    expect(formatPipelineLog({ level: 'error', message: 'boom' })).toEqual({
      isError: true,
      line: '  [error] boom',
    });
    expect(formatPipelineLog({ level: 'step', message: '=== Go ===' })).toEqual(
      {
        isError: false,
        line: '\n=== Go ===',
      },
    );
  });
});
