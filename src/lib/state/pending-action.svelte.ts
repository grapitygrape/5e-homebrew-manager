/**
 * PendingAction — busy and error state for a dialog's async action. `run`
 * resolves true when the action succeeded, so the caller moves on (closes,
 * goes to the next step) only then; a failure keeps the dialog where it was
 * with the message to show.
 */
export class PendingAction {
  busy = $state(false);
  error = $state('');

  run = async (action: () => Promise<void>): Promise<boolean> => {
    this.busy = true;
    this.error = '';
    try {
      await action();
      return true;
    } catch (e) {
      this.error = (e as Error).message;
      return false;
    } finally {
      this.busy = false;
    }
  };
}
