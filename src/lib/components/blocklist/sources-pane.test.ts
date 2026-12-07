/** Server-side render test for the Blocklist's source tree. */
import { describe, it, expect } from 'vitest';
import { render } from 'svelte/server';
import SourcesPane from './SourcesPane.svelte';

describe('SourcesPane', () => {
  it('offers Add homebrew in the Allowed sources header', () => {
    const { body } = render(SourcesPane, {
      props: { dataPath: '', indexWarm: true },
    });
    // The header ends where the filter row starts.
    const header = body.slice(0, body.indexOf('class="searches'));
    expect(header).toContain('Allowed sources');
    expect(header).toContain('href="/files/add"');
    expect(header).toContain('fa-magnifying-glass');
    expect(header).toContain('Add homebrew');
  });
});
