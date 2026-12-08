/** A failed dialog action must not move the dialog on, and must say why. */
import { describe, it, expect } from 'vitest';
import { PendingAction } from './pending-action.svelte.ts';

describe('PendingAction', () => {
  it('reports a failure without moving on, then clears it on the next try', async () => {
    const pending = new PendingAction();

    const failed = await pending.run(async () => {
      throw new Error('No JSON block in the reply.');
    });
    expect(failed).toBe(false);
    expect(pending.error).toBe('No JSON block in the reply.');
    expect(pending.busy).toBe(false);

    expect(await pending.run(async () => {})).toBe(true);
    expect(pending.error).toBe('');
  });
});
