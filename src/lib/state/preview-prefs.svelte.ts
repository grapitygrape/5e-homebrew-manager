/**
 * state/preview-prefs.svelte.ts - how entity previews show: which output
 * (card, Markdown, Discord, text) and which spell style (2024 or 2014).
 *
 * Shared by every preview and kept in localStorage, so picking Discord in
 * the editor also shows Discord on the Guides page, and it survives restarts.
 */
import type { SpellStyle } from '#lib/engine/preview.ts';

export type PreviewFormat = 'card' | 'markdown' | 'discord' | 'text';

export const PREVIEW_PREFS_STORAGE_KEY = 'hbm-preview-prefs';

const FORMATS: readonly PreviewFormat[] = [
  'card',
  'markdown',
  'discord',
  'text',
];
const STYLES: readonly SpellStyle[] = ['one', 'classic'];

interface Prefs {
  format: PreviewFormat;
  style: SpellStyle;
}

type Store = Pick<Storage, 'getItem' | 'setItem'>;

const defaultStore = (): Store | null =>
  typeof window === 'undefined' ? null : window.localStorage;

function read(store: Store | null): Prefs {
  const prefs: Prefs = { format: 'card', style: 'one' };
  try {
    const raw: unknown = JSON.parse(
      store?.getItem(PREVIEW_PREFS_STORAGE_KEY) ?? '{}',
    );
    const o = (raw && typeof raw === 'object' ? raw : {}) as Partial<Prefs>;
    if (o.format && FORMATS.includes(o.format)) prefs.format = o.format;
    if (o.style && STYLES.includes(o.style)) prefs.style = o.style;
  } catch {
    // Unreadable prefs fall back to the defaults.
  }
  return prefs;
}

const store = defaultStore();
const prefs = $state<Prefs>(read(store));

function save(): void {
  try {
    store?.setItem(PREVIEW_PREFS_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Storage full or blocked; the choice still holds for this session.
  }
}

/** Reactive; setting either field saves it. */
export const previewPrefs = {
  get format(): PreviewFormat {
    return prefs.format;
  },
  set format(v: PreviewFormat) {
    prefs.format = v;
    save();
  },
  get style(): SpellStyle {
    return prefs.style;
  },
  set style(v: SpellStyle) {
    prefs.style = v;
    save();
  },
};
