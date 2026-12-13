// Carries out a list sync on the items, spells and bestiary pages: reads the
// manager's lists, plans with list-sync.js, writes the manager's side through
// `list_sync_write` and the site's through the page's own SaveManager, which
// writes its whole state back after every change (so storage can't be edited
// behind it). A manager that can't be reached leaves the page as it was.

import { fingerprint, mergeFromSite, planSync, saveToShow, siteItems, siteSources, SYNC_PAGES } from './list-sync.js';
import { currentPage, toShopEntry } from './shops.js';
import { invoke, toast } from './transport.js';

/** The saveIds this browser has synced, per page, so one deleted here stays deleted. */
const SEEN_KEY = 'hbmListSyncSeen';
/** The manager's View list opens the page with this set to the list's file. */
const SHOW_PARAM = 'hbm-list';

export const esc = (text) =>
  String(text).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

/** Name, source and the rest for a hash the page has loaded. */
const snapshotter = (listPage) => {
  let byHash = null;
  return (entry) => {
    if (!byHash) {
      byHash = new Map();
      for (const entity of listPage?.dataList_ ?? []) byHash.set(UrlUtil.autoEncodeHash(entity), entity);
    }
    const entity = byHash.get(entry.h);
    if (!entity) return null;
    const { name, source, value, level, cr } = toShopEntry(entity, entry.c ?? 1, listPage);
    return { name, source, value, level, cr };
  };
};

const askWhichWins = async (name) => {
  const keepSite = await InputUiUtil.pGetUserBoolean({
    title: 'List changed in both places',
    htmlDescription: `“${esc(name)}” changed here and in the manager since they last synced.<br>Which version should both keep?`,
    textYes: 'The one on this site',
    textNo: 'The manager’s',
  });
  return keepSite == null ? null : keepSite ? 'pull' : 'push';
};

export const createListSync = ({ invokeFn = invoke, toastFn = toast } = {}) => {
  let running = null;
  let again = false;

  const sync = async (sublistManager, kind) => {
    const saveManager = sublistManager._saveManager;
    let lists;
    try {
      lists = await invokeFn('list_sync_read', { kind });
    } catch {
      return;
    }
    const seen = new Set((await StorageUtil.pGetForPage(SEEN_KEY)) ?? []);
    const saves = saveManager._state.saves;
    const steps = planSync({ kind, saves: saves.map((s) => s.entity), lists, seen });
    if (!steps.length) return;

    const active = saveManager._getActiveSave?.()?.entity ?? null;
    const exported = await sublistManager.pGetExportableSublist({ isForceIncludePlugins: true });
    // Only a list with no unsaved changes is replaced under the user.
    const activeClean = !!active && !saveManager._isWarnUnsavedChanges(exported);
    const snapshot = snapshotter(sublistManager._listPage);
    const added = [];
    const done = { pulled: 0, pushed: 0, restored: [], failed: [] };
    let reload = false;

    for (const step of steps) {
      const { save, list } = step;
      try {
        let type = step.type;
        if (type === 'conflict') type = await askWhichWins(save.name);
        if (type === 'pull') {
          const items = mergeFromSite(list ?? { kind, items: [] }, save.items ?? [], snapshot);
          await invokeFn('list_sync_write', {
            write: { file: list?.file, rev: list?.rev, name: save.name, kind, items, saveId: save.saveId },
          });
          save.manager_hbmSync = { saveId: save.saveId, fp: fingerprint(save.name, save.items ?? []) };
          done.pulled++;
        } else if (type === 'push') {
          if (save && save === active && !activeClean) continue;
          const items = siteItems(list);
          const saveId = save?.saveId ?? list.site?.saveId ?? CryptUtil.uid();
          const fields = { name: list.name, items, sources: siteSources(list), manager_hbmSync: { saveId, fp: fingerprint(list.name, items) } };
          // A locked list emptied or deleted here is put back.
          if (list.locked && (save ? !save.items?.length : seen.has(saveId))) done.restored.push(list.name);
          if (save) {
            Object.assign(save, fields);
            if (save === active) reload = true;
          } else {
            if (!list.site?.saveId) await invokeFn('list_sync_write', { write: { file: list.file, rev: list.rev, saveId } });
            added.push({ id: CryptUtil.uid(), entity: { ...fields, saveId, manager_isSaved: true, manager_loader_isExpanded: false } });
          }
          done.pushed++;
        } else if (type === 'mark') {
          save.manager_hbmSync = { saveId: save.saveId, fp: fingerprint(save.name, save.items ?? []) };
        } else if (type === 'detach') {
          save.manager_hbmDetached = true;
          delete save.manager_hbmSync;
        }
      } catch (err) {
        done.failed.push(`${save?.name ?? list?.name}: ${err?.message ?? err}`);
      }
    }

    saveManager._state.saves = [...saves, ...added];
    await saveManager.pDoSaveStateToStorage();
    for (const s of saveManager._state.saves) if (s.entity.manager_hbmSync) seen.add(s.entity.saveId);
    await StorageUtil.pSetForPage(SEEN_KEY, [...seen]);
    if (reload) await sublistManager.pDoLoadExportedSublist(ListUtil.getWithoutManagerState(MiscUtil.copyFast(active)));

    const parts = [];
    if (done.pulled) parts.push(`${done.pulled} to the manager`);
    if (done.pushed) parts.push(`${done.pushed} from the manager`);
    if (parts.length) toastFn(`Lists synced: ${parts.join(', ')}.`, 'success');
    if (done.restored.length) {
      const names = done.restored.map((n) => `“${n}”`).join(', ');
      toastFn(`Locked in the manager, so it can't be emptied or deleted. Put back: ${names}.`, 'warning');
    }
    if (done.failed.length) toastFn(`Some lists didn't sync: ${done.failed.join('; ')}`, 'warning');
  };

  /** Sync the page's kind; a call during a sync runs once more after it. */
  const run = (sublistManager) => {
    const kind = SYNC_PAGES[currentPage()];
    if (!kind || !sublistManager?._saveManager) return Promise.resolve();
    if (running) {
      again = true;
      return running;
    }
    running = sync(sublistManager, kind)
      .catch((err) => toastFn(`Lists didn't sync: ${err?.message ?? err}`, 'warning'))
      .finally(() => {
        running = null;
        if (again) {
          again = false;
          void run(sublistManager);
        }
      });
    return running;
  };

  /** Load the list View list asked for, once it has synced. Unsaved pinned changes are left alone. */
  const show = async (sublistManager) => {
    const url = new URL(location.href);
    const file = url.searchParams.get(SHOW_PARAM);
    if (!file) return;
    url.searchParams.delete(SHOW_PARAM);
    history.replaceState(history.state, '', url);
    const saveManager = sublistManager._saveManager;
    let lists;
    try {
      lists = await invokeFn('list_sync_read', { kind: SYNC_PAGES[currentPage()] });
    } catch {
      return toastFn("Couldn't reach the manager to find that list.", 'warning');
    }
    const save = saveToShow(file, lists, saveManager._state.saves);
    if (!save) return toastFn("That list isn't saved on this page yet.", 'warning');
    if (saveManager._state.activeId === save.id) return;
    const exported = await sublistManager.pGetExportableSublist({ isForceIncludePlugins: true });
    if (saveManager._isWarnUnsavedChanges(exported))
      return toastFn(`The pinned list has unsaved changes, so “${save.entity.name}” wasn't loaded. Save them, then Load it.`, 'warning');
    saveManager._state.activeId = save.id;
    await sublistManager.pDoLoadExportedSublist(ListUtil.getWithoutManagerState(MiscUtil.copyFast(save.entity)));
  };

  /** Sync once the page has loaded its saves, and after each Save. */
  const hook = () => {
    const proto = typeof SublistManager === 'undefined' ? null : SublistManager.prototype;
    if (!proto || proto.pLoadState?.hbmSyncHooked) return;
    const load = proto.pLoadState;
    const save = proto.pHandleClick_save;
    proto.pLoadState = async function (...args) {
      const out = await load.apply(this, args);
      void run(this).then(() => show(this));
      return out;
    };
    proto.pHandleClick_save = async function (...args) {
      const out = await save.apply(this, args);
      if (out) void run(this);
      return out;
    };
    proto.pLoadState.hbmSyncHooked = true;
  };

  return { hook, run, show };
};
