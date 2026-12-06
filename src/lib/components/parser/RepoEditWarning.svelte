<!--
  RepoEditWarning — shown once, on the first edit to a working-folder brew
  that came from the homebrew repo: the next deploy brings the repo's copy
  back, so lasting changes belong upstream. A native modal dialog, so Escape
  closes it and focus stays inside while it's open.
-->
<script lang="ts">
  import Button from '#lib/ui/Button.svelte';

  let { folder, onclose }: { folder: string; onclose: () => void } = $props();

  const open = (dialog: HTMLDialogElement) => dialog.showModal();
</script>

<dialog
  class="repo-edit-warning"
  aria-labelledby="repo-edit-warning-title"
  {@attach open}
  {onclose}
>
  <h2 id="repo-edit-warning-title">
    <i
      class="repo-edit-warning-icon fa-sharp-duotone fa-regular fa-triangle-exclamation"
      aria-hidden="true"
    ></i>
    This file is from the homebrew repo
  </h2>
  <p>
    Your changes will be overwritten on the next deploy. Add your changes to
    the 5e Homebrew repo in a new pull request to update them at the source.
  </p>
  <p class="repo-edit-warning-where">Repo folder: <code>{folder}</code></p>
  <form method="dialog" class="repo-edit-warning-actions">
    <Button type="submit" variant="primary">Got it</Button>
  </form>
</dialog>

<style>
  /* ── Repo Edit Warning - Dialog ─────────────────────────────────────────── */
  .repo-edit-warning {
    inline-size: min(32rem, 90vw);
    padding: var(--space-4);
    border: 1px solid var(--border-strong);
    border-radius: var(--radius);
    background: var(--bg-panel);
    box-shadow: 0 18px 60px hsl(0 0% 0% / 0.55);
    color: var(--text-main);

    &::backdrop {
      background: hsl(0 0% 0% / 0.6);
    }

    h2 {
      display: flex;
      align-items: center;
      gap: var(--space-2);
      margin: 0 0 var(--space-3);
      font-family: var(--font-display);
      font-size: var(--text-xl);
    }

    p {
      margin: 0 0 var(--space-3);
      font-size: var(--text-sm);
    }
  }

  /* ── Repo Edit Warning - Parts ──────────────────────────────────────────── */
  .repo-edit-warning-icon {
    color: var(--warn);
  }

  .repo-edit-warning-where {
    color: var(--text-muted);
  }

  .repo-edit-warning-actions {
    display: flex;
    justify-content: flex-end;
  }
</style>
