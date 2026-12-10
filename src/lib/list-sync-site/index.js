// Appended to the live site's js/listpage.js by deploy module list-sync. A
// browser holding the manager's list sync key (the site's Settings, group
// "Homebrew Manager") syncs its saved pinned lists with the manager's lists,
// the same way the Site Browser does (site-browser/list-sync-run.js), over
// HTTP to the manager's preview server with the key in a header.
// docs/LISTS-PLAN.md, Y4.

import { createListSync } from '../site-browser/list-sync-run.js';

/** Where the Settings fields keep what was typed. Read by the settings patch too. */
const SETTINGS_KEY = 'hbm-list-sync';
/** Once per tab: a wrong key is said once, not on every page. */
const WARNED_KEY = 'hbm-list-sync-warned';

const settings = () => {
  try {
    return JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? '{}') ?? {};
  } catch {
    return {};
  }
};

/** The manager's preview server; by default this host on the preview's usual port. */
const managerAddress = (typed) =>
  (typed || `${location.protocol}//${location.hostname}:5050`).replace(/\/+$/, '');

const toast = (content, type = 'info') => {
  if (typeof JqueryUtil !== 'undefined') JqueryUtil.doToast({ content, type });
};

/**
 * One call to the manager. Away from it (no network, wrong address) fails
 * quietly, so the page just doesn't sync; a refused key is said once.
 */
const invoke = async (cmd, args) => {
  const { key, address } = settings();
  if (!key?.trim()) throw new Error('No list sync key.');
  const res = await fetch(`${managerAddress(address)}/_hm-site-browser/${cmd}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-HBM-Sync-Key': key.trim() },
    body: JSON.stringify(args ?? {}),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    if ((res.status === 403 || res.status === 429) && !sessionStorage.getItem(WARNED_KEY)) {
      sessionStorage.setItem(WARNED_KEY, '1');
      toast(`Lists didn't sync with the Homebrew Manager: ${text} Check the key in Settings.`, 'warning');
    }
    throw new Error(text || `List sync failed (${res.status})`);
  }
  return res.json();
};

// The Site Browser syncs over its own connection; two syncs would race.
if (!globalThis.__hbmSiteBrowser) createListSync({ invokeFn: invoke, toastFn: toast }).hook();
