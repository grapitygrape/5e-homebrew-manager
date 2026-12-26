/**
 * lib/nav.ts — the sidebar's entries, and which of them show. Kept apart from
 * the layout so a test can read the list without mounting the app shell.
 */
import type { Feature } from '#lib/state/unreleased.svelte.ts';

export interface NavItem {
  href: string;
  label: string;
  icon: string;
  /** Draws a rule above the item to start a new group. */
  divider?: boolean;
  /** Shows only while this feature does; the page also goes home when it doesn't (state/unreleased.svelte.ts). */
  feature?: Feature;
}

export const NAV: NavItem[] = [
  { href: '/', label: 'Dashboard', icon: 'fa-gauge-high' },
  { href: '/deploy', label: 'Deploy Site', icon: 'fa-rocket-launch', divider: true },
  { href: '/blocklist', label: 'Manage Sources & Content', icon: 'fa-books', divider: true },
  { href: '/files', label: 'Manage Homebrew Files', icon: 'fa-files' },
  { href: '/replacement', label: 'Replace Content', icon: 'fa-swap' },
  { href: '/lists', label: 'Lists, Shops, Tables', icon: 'fa-clipboard-list' },
  { href: '/foundry', label: 'Browse Foundry', icon: 'fa-magnifying-glass', feature: 'browse' },
  // Build New Source leads its group: it's where most creators start.
  { href: '/build', label: 'Build New Source', icon: 'fa-hammer', divider: true, feature: 'build' },
  { href: '/parser', label: 'Homebrew File Builder', icon: 'fa-brackets-curly' },
  { href: '/guides', label: 'Conversion Guides', icon: 'fa-book-open-cover' },
  { href: '/reference', label: 'Schema Reference', icon: 'fa-list-tree' },
  { href: '/customize', label: 'Customize Site', icon: 'fa-palette', divider: true },
  { href: '/sources', label: 'Source Data Repos', icon: 'fa-code-branch' },
  { href: '/settings', label: 'Settings', icon: 'fa-gear' },
];

/**
 * The entries to draw: a feature's only while it shows. A hidden entry that
 * started a group hands its rule to the next one shown, so the group stays.
 */
export function visibleNav(nav: readonly NavItem[], shows: (feature: Feature) => boolean): NavItem[] {
  const shown: NavItem[] = [];
  let rule = false;
  for (const item of nav) {
    if (item.feature && !shows(item.feature)) {
      rule ||= !!item.divider;
      continue;
    }
    shown.push(rule && !item.divider ? { ...item, divider: true } : item);
    rule = false;
  }
  return shown;
}
