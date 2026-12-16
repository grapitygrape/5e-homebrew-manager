/**
 * lib/nav.ts — the sidebar's entries, and which of them show. Kept apart from
 * the layout so a test can read the list without mounting the app shell.
 */
export interface NavItem {
  href: string;
  label: string;
  icon: string;
  /** Draws a rule above the item to start a new group. */
  divider?: boolean;
  /** Only in the dev build; the page also redirects away from it outside dev. */
  devOnly?: boolean;
}

export const NAV: NavItem[] = [
  { href: '/', label: 'Dashboard', icon: 'fa-gauge-high' },
  { href: '/deploy', label: 'Deploy Site', icon: 'fa-rocket-launch', divider: true },
  { href: '/blocklist', label: 'Manage Sources & Content', icon: 'fa-books', divider: true },
  { href: '/files', label: 'Manage Homebrew Files', icon: 'fa-files' },
  { href: '/replacement', label: 'Replace Content', icon: 'fa-swap' },
  { href: '/lists', label: 'Lists, Shops, Tables', icon: 'fa-clipboard-list' },
  { href: '/foundry', label: 'Browse Foundry', icon: 'fa-magnifying-glass' },
  { href: '/parser', label: 'Homebrew File Builder', icon: 'fa-brackets-curly', divider: true },
  { href: '/build', label: 'Build New Source', icon: 'fa-hammer', devOnly: true },
  { href: '/guides', label: 'Conversion Guides', icon: 'fa-book-open-cover' },
  { href: '/reference', label: 'Schema Reference', icon: 'fa-list-tree' },
  { href: '/customize', label: 'Customize Site', icon: 'fa-palette', divider: true },
  { href: '/sources', label: 'Source Data Repos', icon: 'fa-code-branch' },
  { href: '/settings', label: 'Settings', icon: 'fa-gear' },
];

/** The entries to draw: dev-only ones only in a dev build. */
export const visibleNav = (nav: readonly NavItem[], dev: boolean): NavItem[] =>
  nav.filter((item) => !item.devOnly || dev);
