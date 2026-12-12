import { afterEach, describe, expect, it, vi } from 'vitest';
import { createBlocklistBridge, toRule } from '../blocklist.js';
import { createDomHooks } from '../dom-hooks.js';
import { switchPinnedList } from '../pinned-lists.js';
import { fold, loadOpenGroups, matches, OPEN_GROUPS_KEY, saveOpenGroups } from '../picker.js';
import {
  listTakes,
  newListKinds,
  openShopPicker,
  pinnedEntries,
  shownEntries,
  toShopEntry,
} from '../shops.js';
import { HTTP_PREFIX, invoke, notReadyMessage, sendPackets } from '../transport.js';

describe('site-browser transport', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('uses Tauri IPC when __TAURI_INTERNALS__.invoke is present', async () => {
    const tauriInvoke = vi.fn().mockResolvedValue({ canSend: true, connected: true });
    vi.stubGlobal('window', {
      __TAURI_INTERNALS__: { invoke: tauriInvoke },
    });

    const res = await invoke('status', { extra: 1 });
    expect(tauriInvoke).toHaveBeenCalledWith('plugin:site-browser|status', { extra: 1 });
    expect(res).toEqual({ canSend: true, connected: true });
  });

  it('falls back to HTTP POST when __TAURI_INTERNALS__ is absent', async () => {
    vi.stubGlobal('window', {});
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ sent: 2, failed: [] }),
    });
    vi.stubGlobal('fetch', fetchMock);

    const res = await invoke('send', { targetUuid: null, packets: [{ type: 'entity' }] });
    expect(fetchMock).toHaveBeenCalledWith(`${HTTP_PREFIX}send`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ targetUuid: null, packets: [{ type: 'entity' }] }),
    });
    expect(res).toEqual({ sent: 2, failed: [] });
  });

  it('throws a descriptive error when HTTP fallback returns non-OK', async () => {
    vi.stubGlobal('window', {});
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        status: 503,
        text: async () => 'Bridge offline',
      }),
    );

    await expect(invoke('status')).rejects.toThrow('Bridge offline');
  });

  it('formats notReadyMessage for disconnected vs outdated bridge', () => {
    expect(notReadyMessage({ connected: false, canSend: false })).toMatch(/No Foundry world/);
    expect(notReadyMessage({ connected: true, canSend: false })).toMatch(/too old to receive sends/);
  });

  it('reports success, partial failure, and transport errors via sendPackets', async () => {
    const toasts: [string, string][] = [];
    const toastFn = (msg: string, type = 'info') => toasts.push([msg, type]);

    await sendPackets(
      'Actor.1',
      'Aria',
      [{ type: 'entity' }],
      vi.fn().mockResolvedValue({ sent: 1, failed: [] }),
      toastFn,
    );
    await sendPackets(
      'Actor.1',
      'Aria',
      [{ type: 'entity' }, { type: 'entity' }],
      vi.fn().mockResolvedValue({ sent: 1, failed: [{ name: 'Bad Item' }] }),
      toastFn,
    );
    await sendPackets(
      null,
      'Foundry',
      [{ type: 'entity' }],
      vi.fn().mockRejectedValue(new Error('timeout')),
      toastFn,
    );

    expect(toasts).toEqual([
      ['Sent it to Aria.', 'success'],
      ['Sent 1 to Aria. Could not send: Bad Item.', 'warning'],
      ['Could not send to Foundry: timeout', 'danger'],
    ]);
  });
});

describe('site-browser blocklist', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('normalizes rules and unwraps nested source objects', () => {
    expect(
      toRule({
        displayName: 'Fireball',
        hash: 'fireball_phb',
        category: 'spell',
        source: { source: 'PHB' },
      }),
    ).toEqual({
      displayName: 'Fireball',
      hash: 'fireball_phb',
      category: 'spell',
      source: 'PHB',
      isAuto: false,
    });

    expect(toRule({ displayName: null, hash: 'foo_xphb', category: 'item', source: 'XPHB' })).toEqual(
      {
        displayName: 'foo_xphb',
        hash: 'foo_xphb',
        category: 'item',
        source: 'XPHB',
        isAuto: false,
      },
    );
  });

  it('batches rapid queueBlocked calls and skips incomplete entries', async () => {
    vi.useFakeTimers();
    const invokeFn = vi.fn().mockResolvedValue({});
    const toastFn = vi.fn();
    const bridge = createBlocklistBridge({ batchMs: 100, invokeFn, toastFn });

    bridge.queueBlocked([
      { displayName: 'A', hash: 'a_phb', category: 'spell', source: 'PHB' },
      { displayName: 'Incomplete', hash: '', category: 'spell', source: 'PHB' },
    ]);
    bridge.queueBlocked([{ displayName: 'B', hash: 'b_phb', category: 'spell', source: 'PHB' }]);

    await vi.advanceTimersByTimeAsync(120);

    expect(invokeFn).toHaveBeenCalledTimes(1);
    expect(invokeFn).toHaveBeenCalledWith('blocklist_add', {
      entries: [
        { displayName: 'A', hash: 'a_phb', category: 'spell', source: 'PHB', isAuto: false },
        { displayName: 'B', hash: 'b_phb', category: 'spell', source: 'PHB', isAuto: false },
      ],
    });
    expect(toastFn).toHaveBeenCalledWith(
      "Also sent 2 rules to the manager's Choose Content page. Save there to keep.",
      'success',
    );
  });
});

describe('site-browser shops', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('builds item and spell shop entries with page-specific metadata', () => {
    let page = 'items.html';
    vi.stubGlobal('UrlUtil', {
      getCurrentPage: () => page,
      autoEncodeHash: (ent: { name: string; source: string }) =>
        `${ent.name.toLowerCase()}_${ent.source.toLowerCase()}`,
    });

    const listPage = {
      _sublistManager: {
        _getCustomHashId: ({ entity }: { entity: { custom?: string } }) => entity.custom ?? null,
        getSublistedEntityMetas: () => [
          { entity: { name: 'Rope', source: 'PHB', value: 100 }, count: 2 },
        ],
      },
      _lastRender: {
        entity: { name: 'Potion', _displayName: 'Healing Potion', source: 'DMG', value: 5000 },
      },
    };

    expect(toShopEntry({ name: 'Sword', source: 'PHB', value: 1500, custom: 'v1' }, 3, listPage)).toEqual(
      {
        h: 'sword_phb',
        c: 3,
        name: 'Sword',
        source: 'PHB',
        customHashId: 'v1',
        value: 1500,
      },
    );
    expect(shownEntries(listPage)).toEqual([
      { h: 'potion_dmg', c: 1, name: 'Healing Potion', source: 'DMG', value: 5000 },
    ]);
    expect(pinnedEntries(listPage)).toEqual([
      { h: 'rope_phb', c: 2, name: 'Rope', source: 'PHB', value: 100 },
    ]);

    page = 'spells.html';
    expect(toShopEntry({ name: 'Shield', source: 'PHB', level: 1, value: 999 }, 1, null)).toEqual({
      h: 'shield_phb',
      c: 1,
      name: 'Shield',
      source: 'PHB',
      page: 'spells.html',
      level: 1,
    });
  });

  it('openShopPicker ignores empty arrays and reports shop_list errors', async () => {
    const show = vi.fn();
    const invokeFn = vi.fn().mockRejectedValue(new Error('disk full'));
    const toastFn = vi.fn();

    await openShopPicker([], show, invokeFn, toastFn);
    expect(invokeFn).not.toHaveBeenCalled();

    await openShopPicker([{ h: 'rope_phb', c: 1 }], show, invokeFn, toastFn);
    expect(show).not.toHaveBeenCalled();
    expect(toastFn).toHaveBeenCalledWith("Could not read the manager's lists: disk full", 'danger');
  });

  it('builds a creature entry with its page, CR and scaled id', () => {
    vi.stubGlobal('UrlUtil', {
      getCurrentPage: () => 'bestiary.html',
      autoEncodeHash: (ent: { name: string; source: string }) =>
        `${ent.name.toLowerCase()}_${ent.source.toLowerCase()}`,
    });
    const listPage = { _sublistManager: { _getCustomHashId: () => 'scaled:3' } };
    expect(toShopEntry({ name: 'Goblin', source: 'XMM', cr: '1/4', value: 9 }, 2, listPage)).toEqual({
      h: 'goblin_xmm',
      c: 2,
      name: 'Goblin',
      source: 'XMM',
      customHashId: 'scaled:3',
      page: 'bestiary.html',
      cr: '1/4',
    });
    // A creature with a lair or coven CR keeps the plain one.
    expect(toShopEntry({ name: 'Lich', source: 'XMM', cr: { cr: '21', lair: '22' } }, 1, null)).toMatchObject({
      cr: '21',
    });
    expect(toShopEntry({ name: 'Blob', source: 'XMM' }, 1, null)).not.toHaveProperty('cr');
  });

  it('says which lists take an entry from each page', () => {
    expect(listTakes('items', 'items.html')).toBe(true);
    expect(listTakes('items', 'spells.html')).toBe(true);
    expect(listTakes('items', 'bestiary.html')).toBe(false);
    expect(listTakes('spells', 'spells.html')).toBe(true);
    expect(listTakes('spells', 'items.html')).toBe(false);
    expect(listTakes('creatures', 'bestiary.html')).toBe(true);
    expect(listTakes('creatures', 'spells.html')).toBe(false);
    expect(listTakes('table', 'bestiary.html')).toBe(true);
    // A list from before kinds is an items list.
    expect(listTakes(undefined, 'items.html')).toBe(true);
    expect(listTakes(undefined, 'bestiary.html')).toBe(false);
  });

  it('offers a new list of the page’s own kind first', () => {
    expect(newListKinds('items.html')).toEqual(['items', 'table']);
    expect(newListKinds('spells.html')).toEqual(['spells', 'items', 'table']);
    expect(newListKinds('bestiary.html')).toEqual(['creatures', 'table']);
  });

  it('openShopPicker offers only the lists that take the page’s entries', async () => {
    vi.stubGlobal('UrlUtil', { getCurrentPage: () => 'bestiary.html' });
    const lists = [
      { file: 'goods.json', name: 'Goods', count: 1, kind: 'items' },
      { file: 'pack.json', name: 'Pack', count: 2, kind: 'creatures' },
      { file: 'weather.json', name: 'Weather', count: 3, kind: 'table' },
    ];
    const show = vi.fn();
    const entries = [{ h: 'wolf_xmm', c: 1 }];
    await openShopPicker(entries, show, vi.fn().mockResolvedValue(lists), vi.fn());
    expect(show).toHaveBeenCalledWith([lists[1], lists[2]], entries, ['creatures', 'table']);
  });
});

describe('site-browser picker helpers', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('folds accents and matches multi-word queries across name and folder', () => {
    expect(fold('Áriá Stórm')).toBe('aria storm');
    expect(matches({ name: 'Áriá', folder: 'Party Alpha' }, 'aria alpha')).toBe(true);
    expect(matches({ name: 'Áriá', folder: 'Party Alpha' }, 'aria beta')).toBe(false);
    expect(matches({ name: 'Goblin' }, '')).toBe(true);
  });

  it('round-trips open groups and survives corrupt storage', () => {
    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => store.set(k, v),
    });

    saveOpenGroups(new Set(['character', 'party']));
    expect([...loadOpenGroups()]).toEqual(['character', 'party']);

    store.set(OPEN_GROUPS_KEY, '{not-json');
    expect([...loadOpenGroups()]).toEqual([]);
  });
});

describe('site-browser pinned list close button', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const setup = (active: { name: string | null; manager_isSaved: boolean }) => {
    const pGetUserBoolean = vi.fn().mockResolvedValue(false);
    vi.stubGlobal('InputUiUtil', { pGetUserBoolean });
    vi.stubGlobal('document', { querySelectorAll: () => [] });
    const pHandleClick_new = vi.fn().mockResolvedValue(undefined);
    const save = { entity: active };
    const listPage = {
      _sublistManager: {
        pHandleClick_new,
        _saveManager: {
          isActiveListSaved: () => save.entity.manager_isSaved,
          _getActiveSave: () => save,
        },
      },
    };
    const hooks = createDomHooks({ state: { listPage }, onOpenShopPicker: vi.fn(), onOpenListPicker: vi.fn() });
    return { hooks, pGetUserBoolean, pHandleClick_new };
  };

  it('closes a loaded saved list instead of emptying it', async () => {
    const { hooks, pGetUserBoolean, pHandleClick_new } = setup({
      name: 'Bard List',
      manager_isSaved: true,
    });
    await hooks.clearPinnedList({});
    expect(pHandleClick_new).toHaveBeenCalledOnce();
    expect(pGetUserBoolean).not.toHaveBeenCalled();
  });

  it('still clears a list that was never saved', async () => {
    const { hooks, pGetUserBoolean, pHandleClick_new } = setup({
      name: 'Bard List',
      manager_isSaved: false,
    });
    await hooks.clearPinnedList({});
    expect(pGetUserBoolean).toHaveBeenCalledOnce();
    expect(pHandleClick_new).not.toHaveBeenCalled();
  });
});

describe('site-browser pinned list picker', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  /** A page whose open list is "Bard List", with `dirty` unsaved changes, and a saved "Quick Spells". */
  const page = ({ dirty, confirm }: { dirty: boolean; confirm: boolean }) => {
    const pGetUserBoolean = vi.fn().mockResolvedValue(confirm);
    vi.stubGlobal('InputUiUtil', { pGetUserBoolean });
    vi.stubGlobal('ListUtil', { getWithoutManagerState: (e: object) => e });
    vi.stubGlobal('MiscUtil', { copyFast: (e: object) => structuredClone(e) });
    const bard = { id: 'a', entity: { name: 'Bard List', manager_isSaved: true, items: [{ h: 'x' }] } };
    const quick = { id: 'b', entity: { name: 'Quick Spells', manager_isSaved: true, items: [] } };
    const saveManager = {
      _state: { activeId: 'a', saves: [bard, quick] as { id: string; entity: Record<string, unknown> }[] },
      _getActiveSave: () => saveManager._state.saves.find((s) => s.id === saveManager._state.activeId),
      _isWarnUnsavedChanges: () => dirty,
      _isWarnNeverSaved: () => false,
      _doNew: () => {
        saveManager._state.saves.push({ id: 'c', entity: { name: null, manager_isSaved: false } });
        saveManager._state.activeId = 'c';
      },
    };
    const sublistManager = {
      _saveManager: saveManager,
      pGetExportableSublist: vi.fn().mockResolvedValue({}),
      pDoLoadExportedSublist: vi.fn().mockResolvedValue(undefined),
      pDoSublistRemoveAll: vi.fn().mockResolvedValue(undefined),
      pHandleClick_save: vi.fn().mockResolvedValue(true),
    };
    return { saveManager, sublistManager, pGetUserBoolean };
  };

  it('asks before dropping unsaved changes, and stays put when told no', async () => {
    const { saveManager, sublistManager, pGetUserBoolean } = page({ dirty: true, confirm: false });
    await switchPinnedList(sublistManager, { id: 'b' });
    expect(pGetUserBoolean).toHaveBeenCalledOnce();
    expect(saveManager._state.activeId).toBe('a');
    expect(sublistManager.pDoLoadExportedSublist).not.toHaveBeenCalled();
  });

  it('opens the chosen saved list', async () => {
    const { saveManager, sublistManager, pGetUserBoolean } = page({ dirty: false, confirm: true });
    await switchPinnedList(sublistManager, { id: 'b' });
    expect(pGetUserBoolean).not.toHaveBeenCalled();
    expect(saveManager._state.activeId).toBe('b');
    expect(sublistManager.pDoLoadExportedSublist).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'Quick Spells' }),
    );
  });

  it('starts a new list by the typed name and saves it, leaving the old one as saved', async () => {
    const { saveManager, sublistManager } = page({ dirty: false, confirm: true });
    await switchPinnedList(sublistManager, { name: 'Wizard List' });
    expect(saveManager._getActiveSave()!.entity.name).toBe('Wizard List');
    expect(sublistManager.pDoSublistRemoveAll).toHaveBeenCalledOnce();
    expect(sublistManager.pHandleClick_save).toHaveBeenCalledOnce();
    expect(saveManager._state.saves[0].entity.items).toEqual([{ h: 'x' }]);
  });
});
