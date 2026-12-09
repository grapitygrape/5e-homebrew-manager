/**
 * Server-side render tests for FilesHeader: which links each Homebrew Files
 * screen offers, so neither screen links to itself.
 */
import { describe, it, expect } from 'vitest';
import { render } from 'svelte/server';
import FilesHeader from './FilesHeader.svelte';
import { hasAction } from '#lib/__tests__/actions.ts';

const header = (current: 'add' | 'manage') =>
  render(FilesHeader, {
    props: { title: 'T', description: 'D', current },
  }).body;

describe('FilesHeader', () => {
  it('offers Create new and Add on the manage screen, without a self-link', () => {
    const body = header('manage');
    expect(body).toContain('href="/parser?new=1"');
    expect(body).toContain('href="/files/add"');
    expect(body).not.toContain('href="/files"');
    expect(hasAction(body, 'deploy-all')).toBe(true);
  });

  it('links back to Manage files from the add screen', () => {
    const body = header('add');
    expect(body).toContain('href="/files"');
    expect(body).not.toContain('href="/parser?new=1"');
    expect(body).not.toContain('href="/files/add"');
  });
});
