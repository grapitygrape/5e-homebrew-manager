/**
 * state/get-started.svelte.ts - the Dashboard's "Get started" checklist: one
 * step per page a new user should visit, each dismissable, plus Dismiss all.
 *
 * Dismissals are kept in localStorage, so they survive restarts. Dismiss all
 * is its own flag rather than every current id, so a step added in a later
 * release doesn't bring the card back for someone who closed it.
 */

export interface GetStartedStep {
  id: string;
  title: string;
  text: string;
  href: string;
  /** Font Awesome icon name, without the style classes. */
  icon: string;
  /** The link's label. */
  action: string;
  recommended?: boolean;
  /** The row carries the Foundry integration switch. */
  foundrySwitch?: boolean;
}

export const GET_STARTED_STEPS: readonly GetStartedStep[] = [
  {
    id: 'customize-site',
    title: 'Customize the site',
    text: "Apply custom styling and enhanced features to the tools site. Some of this tool's functionality won't work without this on.",
    href: '/customize',
    icon: 'fa-palette',
    action: 'Customize site',
    recommended: true,
  },
  {
    id: 'pick-sources',
    title: 'Pick the sources you own',
    text: 'Choose which sources you own and want to load. By default this is just the base rules.',
    href: '/blocklist',
    icon: 'fa-books',
    action: 'Manage sources',
  },
  {
    id: 'add-homebrew',
    title: 'Add homebrew',
    text: 'Add 3rd Party or Homebrew sources to the site. If you own other books, this is where to look.',
    href: '/files/add',
    icon: 'fa-magnifying-glass',
    action: 'Add homebrew',
  },
  {
    id: 'check-homebrew',
    title: 'Check your homebrew for errors',
    text: 'Validate your files, check for specific errors against the schema, and upload it to your site.',
    href: '/files',
    icon: 'fa-files',
    action: 'Validate files',
  },
  {
    id: 'foundry-bridge',
    title: 'Set up the Foundry Bridge',
    text: 'Sync homebrew with Foundry. Send pinned lists in bulk to actors, encounters, groups, and more. Roll integration with chat visibility options. Automatically apply content replacements and blocked content.',
    href: '/settings#foundry-installs',
    icon: 'fa-dice-d20',
    action: 'Set up Foundry',
    foundrySwitch: true,
  },
];

export const GET_STARTED_STORAGE_KEY = 'hbm-get-started';

type Store = Pick<Storage, 'getItem' | 'setItem'>;

interface Saved {
  hidden: boolean;
  dismissed: string[];
}

/** localStorage in the browser; server renders and Node tests get none. */
const defaultStore = (): Store | null =>
  typeof window === 'undefined' ? null : window.localStorage;

function read(store: Store | null): Saved {
  try {
    const raw = store?.getItem(GET_STARTED_STORAGE_KEY);
    const saved = raw ? (JSON.parse(raw) as Partial<Saved>) : {};
    return {
      hidden: saved.hidden === true,
      dismissed: Array.isArray(saved.dismissed) ? saved.dismissed : [],
    };
  } catch {
    return { hidden: false, dismissed: [] };
  }
}

export class GetStarted {
  #store: Store | null;
  #saved = $state<Saved>({ hidden: false, dismissed: [] });

  constructor(
    store: Store | null = defaultStore(),
    readonly all: readonly GetStartedStep[] = GET_STARTED_STEPS,
  ) {
    this.#store = store;
    this.#saved = read(store);
  }

  /** The steps still showing, in order. */
  get steps(): GetStartedStep[] {
    if (this.#saved.hidden) return [];
    return this.all.filter((s) => !this.#saved.dismissed.includes(s.id));
  }

  dismiss(id: string): void {
    if (this.#saved.dismissed.includes(id)) return;
    this.#save({ ...this.#saved, dismissed: [...this.#saved.dismissed, id] });
  }

  dismissAll(): void {
    this.#save({ ...this.#saved, hidden: true });
  }

  #save(next: Saved): void {
    this.#saved = next;
    try {
      this.#store?.setItem(GET_STARTED_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // A full or blocked storage still hides it for this session.
    }
  }
}
