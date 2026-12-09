<!--
  Menu - a ⋮ button and the action menu it opens. A native popover, so a
  click outside or Escape closes it. openAt(x, y) opens it at a point, for a
  right-click on the row the menu belongs to.
-->
<script lang="ts" module>
  export interface MenuItem {
    label: string;
    /** Rendered as data-action, a stable hook for tests. */
    action?: string;
    /** A Font Awesome icon class, e.g. 'fa-code'. */
    icon?: string;
    onselect: () => void;
    disabled?: boolean;
    title?: string;
    danger?: boolean;
    /** Draw a rule above this item. */
    divider?: boolean;
  }
</script>

<script lang="ts">
  let {
    items,
    label,
    size = 'small',
  }: {
    items: MenuItem[];
    label: string;
    /** 'regular' matches a row of full-size Buttons; 'small' suits list rows. */
    size?: 'small' | 'regular';
  } = $props();

  const id = $props.id();
  let trigger = $state<HTMLButtonElement>();
  let list = $state<HTMLDivElement>();
  let open = $state(false);
  // Where a right-click asked for it; otherwise it opens under the button.
  let point: { x: number; y: number } | null = null;

  export function openAt(x: number, y: number) {
    point = { x, y };
    if (list?.matches(':popover-open')) place();
    else list?.showPopover();
  }

  /** Keep it on screen: under the button's end edge, or at the point. */
  function place() {
    if (!list || !trigger) return;
    const box = trigger.getBoundingClientRect();
    const x = point?.x ?? box.right - list.offsetWidth;
    const y = point?.y ?? box.bottom + 2;
    point = null;
    const pad = 4;
    list.style.insetInlineStart = `${Math.max(pad, Math.min(x, innerWidth - list.offsetWidth - pad))}px`;
    list.style.insetBlockStart = `${Math.max(pad, Math.min(y, innerHeight - list.offsetHeight - pad))}px`;
  }

  function ontoggle(e: ToggleEvent) {
    open = e.newState === 'open';
    if (!open) return;
    place();
    enabled()[0]?.focus();
  }

  const enabled = () => [
    ...(list?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') ??
      []),
  ];

  function onkeydown(e: KeyboardEvent) {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    const all = enabled();
    const at = all.indexOf(document.activeElement as HTMLButtonElement);
    const step = e.key === 'ArrowDown' ? 1 : -1;
    all[(at + step + all.length) % all.length]?.focus();
  }

  function choose(item: MenuItem) {
    list?.hidePopover();
    item.onselect();
  }
</script>

<button
  bind:this={trigger}
  type="button"
  class="menu-trigger"
  class:menu-trigger-regular={size === 'regular'}
  class:menu-trigger-open={open}
  aria-label={label}
  aria-haspopup="menu"
  aria-expanded={open}
  popovertarget={id}
>
  <i class="fa-sharp-duotone fa-regular fa-ellipsis-vertical" aria-hidden="true"
  ></i>
</button>

<div
  bind:this={list}
  {id}
  popover="auto"
  role="menu"
  tabindex="-1"
  aria-label={label}
  class="menu"
  {ontoggle}
  {onkeydown}
>
  {#each items as item (item.label)}
    {#if item.divider}<div class="menu-rule" role="separator"></div>{/if}
    <button
      type="button"
      role="menuitem"
      data-action={item.action}
      class={['menu-item', item.danger && 'menu-item-danger']}
      disabled={item.disabled}
      title={item.title}
      onclick={() => choose(item)}
    >
      <i
        class="menu-item-icon fa-sharp-duotone fa-regular {item.icon ?? ''}"
        aria-hidden="true"
      ></i>
      {item.label}
    </button>
  {/each}
</div>

<style>
  /* ── Menu - Trigger ────────────────────────────────────────────────────── */
  .menu-trigger {
    display: grid;
    place-items: center;
    inline-size: var(--control-block-size-small);
    block-size: var(--control-block-size-small);
    padding: 0;
    border: 1px solid transparent;
    border-radius: var(--radius-sm);
    background: transparent;
    color: var(--text-muted);
    cursor: pointer;
  }

  .menu-trigger-regular {
    inline-size: var(--control-block-size);
    block-size: var(--control-block-size);
  }

  .menu-trigger:is(:hover, .menu-trigger-open) {
    background: var(--bg-hover);
    border-color: var(--border-strong);
    color: var(--text-main);
  }

  .menu-trigger:focus-visible {
    outline: var(--hm-space-0-5) solid var(--gold);
    outline-offset: var(--hm-space-0-5);
  }

  /* ── Menu - List ───────────────────────────────────────────────────────── */
  /* Placed by script (see place()), so the popover's centring is undone. */
  .menu {
    position: fixed;
    inset: auto;
    margin: 0;
    min-inline-size: 13rem;
    padding: var(--space-1);
    border: 0;
    border-radius: var(--radius-sm);
    background: var(--bg-elevated);
    box-shadow:
      var(--panel-lip),
      inset 0 0 0 1px var(--border-strong),
      0 12px 32px -8px hsl(0 0% 0% / 0.7);
    color: var(--text-main);
  }

  .menu-item {
    display: flex;
    align-items: center;
    gap: var(--hm-space-2-5);
    inline-size: 100%;
    padding: 0.3125rem var(--space-2);
    border: 0;
    border-radius: var(--space-1);
    background: transparent;
    color: inherit;
    font: inherit;
    font-size: var(--text-xs);
    text-align: start;
    white-space: nowrap;
    cursor: pointer;
  }

  .menu-item:is(:hover, :focus-visible):not(:disabled) {
    background: var(--bg-hover);
    outline: none;
  }

  .menu-item:disabled {
    color: var(--text-faint);
    cursor: not-allowed;
  }

  .menu-item-icon {
    inline-size: 1rem;
    text-align: center;
    color: var(--text-faint);
  }

  .menu-item-danger,
  .menu-item-danger .menu-item-icon {
    color: var(--danger);
  }

  .menu-rule {
    block-size: 1px;
    margin: var(--space-1) var(--hm-space-1-5);
    background: var(--border);
  }
</style>
