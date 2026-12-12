// The list button beside Feeling Lucky: switch the pinned list to another saved
// list on this page, or start a new named one. Saved lists are the site's own
// (its SaveManager); list sync mirrors them with the manager's lists.

import { esc } from './list-sync-run.js';

/** This page's saved lists for the picker, by name, with the open one marked. */
export const pinnedLists = (sublistManager) => {
  const saveManager = sublistManager?._saveManager;
  if (!saveManager) return [];
  return saveManager
    ._getUsableSaves()
    .map((save) => ({
      id: save.id,
      name: String(save.entity.name),
      count: save.entity.items?.length ?? 0,
      open: save.id === saveManager._state.activeId,
    }))
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
};

/**
 * Ask before what's pinned is lost: a saved list's unsaved changes, or a list
 * that was never saved. The site's own Load drops both without asking.
 */
const isOkToLeave = async (sublistManager, nextName) => {
  const saveManager = sublistManager._saveManager;
  const exported = await sublistManager.pGetExportableSublist({ isForceIncludePlugins: true });
  if (saveManager._isWarnUnsavedChanges(exported)) {
    const name = saveManager._getActiveSave()?.entity?.name ?? 'This list';
    return !!(await InputUiUtil.pGetUserBoolean({
      title: 'Discard Unsaved Changes',
      htmlDescription: `“${esc(name)}” has unsaved changes.<br>Open “${esc(nextName)}” and discard them?`,
      textYes: 'Open',
      textNo: 'Cancel',
    }));
  }
  if (saveManager._isWarnNeverSaved(exported)) {
    return !!(await InputUiUtil.pGetUserBoolean({
      title: 'Discard Unsaved List',
      htmlDescription: `The pinned list was never saved.<br>Open “${esc(nextName)}” and discard it?`,
      textYes: 'Open',
      textNo: 'Cancel',
    }));
  }
  return true;
};

/**
 * Open what the picker chose: `{ id }` a saved list, `{ name }` a new list,
 * saved at once so it's a list like the others (and syncs to the manager).
 */
export const switchPinnedList = async (sublistManager, target) => {
  const saveManager = sublistManager?._saveManager;
  if (!saveManager) return;

  if (target.id) {
    const save = saveManager._state.saves.find((s) => s.id === target.id);
    if (!save || save.id === saveManager._state.activeId) return;
    if (!(await isOkToLeave(sublistManager, save.entity.name))) return;
    saveManager._state.activeId = save.id;
    await sublistManager.pDoLoadExportedSublist(
      ListUtil.getWithoutManagerState(MiscUtil.copyFast(save.entity)),
    );
    return;
  }

  if (!(await isOkToLeave(sublistManager, target.name))) return;
  // The site's New, without its own questions, already asked above. Its plugins
  // carry state over, such as the encounter builder's party.
  const prev = await sublistManager.pGetExportableSublist({
    isForceIncludePlugins: true,
    isMemoryOnly: true,
  });
  saveManager._doNew();
  await sublistManager.pDoSublistRemoveAll();
  await sublistManager._plugins?.pSerialAwaitMap?.((plugin) =>
    plugin.pDoInitNewState({ prevExportableSublist: prev, evt: { shiftKey: false } }),
  );
  saveManager._getActiveSave().entity.name = target.name;
  await sublistManager.pHandleClick_save();
};
