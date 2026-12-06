/**
 * FilesPage opens a row when an action whose result is drawn in that row
 * runs, so the result isn't hidden in a collapsed row.
 */
import { describe, it, expect, vi } from 'vitest';

vi.mock('#lib/api/index.ts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('#lib/api/index.ts')>()),
  scanHomebrewFile: vi.fn(async (file: string) => ({
    file,
    totals: { errors: 0, warnings: 0 },
    types: {},
  })),
  lintFile: vi.fn(async () => ({
    lint: { totals: { errors: 0, warnings: 0 } },
    collisions: [],
  })),
  deployHomebrew: vi.fn(async () => ({ copied: ['x'], errors: [] })),
  checkFoundry: vi.fn(async () => {
    throw new Error('no world');
  }),
}));

const { FilesPage } = await import('./files-page.svelte.ts');

const FILE = 'Me; Brew.json';

describe('FilesPage row expansion', () => {
  it.each([
    ['scan', (p: InstanceType<typeof FilesPage>) => p.scan(FILE)],
    ['lint', (p: InstanceType<typeof FilesPage>) => p.lint(FILE)],
    ['deploy', (p: InstanceType<typeof FilesPage>) => p.deploy(FILE)],
    [
      'a failed Foundry check',
      (p: InstanceType<typeof FilesPage>) => p.checkFoundry(FILE),
    ],
  ])('opens the row for %s', async (_, act) => {
    const page = new FilesPage();
    await act(page);
    expect(page.expanded.has(FILE)).toBe(true);
  });

  it('leaves an open row open, and the second lint click only hides results', async () => {
    const page = new FilesPage();
    await page.lint(FILE);
    page.toggleRow(FILE); // the user collapses it
    await page.lint(FILE); // hides the results
    expect(page.lints[FILE]).toBeUndefined();
    expect(page.expanded.has(FILE)).toBe(false);

    await page.scan(FILE);
    await page.scan(FILE);
    expect(page.expanded.has(FILE)).toBe(true);
  });
});
