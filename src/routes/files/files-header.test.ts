/**
 * Server-side render tests for FilesHeader: which links each Homebrew Files
 * screen offers, so neither screen links to itself.
 */
import { describe, it, expect } from 'vitest';
import { render } from 'svelte/server';
import FilesHeader from './FilesHeader.svelte';

const header = (current: 'add' | 'manage') =>
  render(FilesHeader, {
    props: { title: 'T', description: 'D', current },
  }).body;

describe('FilesHeader', () => {
  it('offers Create new and Add on the manage screen, without a self-link', () => {
    const body = header('manage');
    expect(body).toContain('href="/parser?new=1"');
    expect(body).toContain('Create new');
    expect(body).toContain('href="/files/add"');
    expect(body).toContain('Add a homebrew source file');
    expect(body).not.toContain('Manage files');
  });

  it('links back to Manage files from the add screen', () => {
    const body = header('add');
    expect(body).toContain('href="/files"');
    expect(body).toContain('Manage files');
    expect(body).not.toContain('Create new');
  });
});
