// Injected into the site browser window before each page's own scripts. It plays
// the part of the Rivet extension, so the site's own send buttons work with no
// site patch: it turns on `ExtensionUtil.ACTIVE`, catches `rivet.send`, and passes
// sends to the app. If the real extension is also there (a plain browser on the
// preview site), it takes the sends while no world's bridge can.
// The picker borrows the site's menu classes for its theme.
// Blocklist rules the user adds on the site are copied to the app too, and on
// the items and spells pages entries can be added to the manager's shop lists.
// Saved pinned lists on the items, spells and bestiary pages sync with the
// manager's lists (list-sync-run.js).

import { createBlocklistBridge } from './blocklist.js';
import { createDomHooks } from './dom-hooks.js';
import { showListPicker, showShopPicker, showTargetPicker } from './picker.js';
import { pinnedLists, switchPinnedList } from './pinned-lists.js';
import { addToShop, openShopPicker } from './shops.js';
import { createListSync } from './list-sync-run.js';
import { SEND_BUTTON, STYLES } from './styles.js';
import {
  invoke,
  markPage,
  notReadyMessage,
  pollStatus,
  sendPackets,
  toast,
} from './transport.js';

// Tells the live site's own list sync (deploy module list-sync) to stand aside.
globalThis.__hbmSiteBrowser = true;

// The app prepends this when Foundry integration is off in Settings. Then the
// script doesn't play Rivet's part, so the site draws no send buttons; a real
// Rivet extension still works on its own.
const FOUNDRY_OFF = globalThis.__hbmFoundryOff === true;

const POLL_MS = 3000;
// A pinned list fires one event per entry; gather them into one picker.
const BATCH_MS = 250;
// Only these can go to a chosen actor. Blocklist and encounter builder sends
// have no target, so they pass straight through.
const TARGETED_TYPES = new Set(['entity', 'currency', '5etools.lootgen.loot']);

const state = {
  status: { canSend: false, connected: false, disabled: FOUNDRY_OFF },
  /** The real Rivet extension announced itself, so it can take sends we can't. */
  rivet: false,
  announcing: false,
  lastClick: null,
  pending: [],
  batchTimer: null,
  gathering: false,
  picker: null,
  /** Closes the open shop picker. Apart from the send picker, which owns `picker`. */
  shopPicker: null,
  /** Closes the open pinned list picker. */
  listPicker: null,
  listPage: null,
};

// Held from opening: clicks inside the picker mustn't move it.
const clickAnchor = () => ({
  x: state.lastClick?.clientX ?? 8,
  y: state.lastClick?.clientY ?? 8,
});

const blocklist = createBlocklistBridge({ batchMs: BATCH_MS });
// Keeps the site's saved pinned lists and the manager's lists in step.
const listSync = createListSync();

const launchShopPicker = (shops, entries, kinds) => {
  state.shopPicker?.();
  const close = showShopPicker(shops, entries, kinds, {
    anchor: clickAnchor(),
    onChoose: (target) => void addToShop(target, entries),
    onClose: (closer) => {
      if (state.shopPicker === closer) state.shopPicker = null;
    },
  });
  state.shopPicker = close;
};

const launchListPicker = (anchor) => {
  state.listPicker?.();
  const sublistManager = state.listPage?._sublistManager;
  if (!sublistManager) return;
  const close = showListPicker(pinnedLists(sublistManager), {
    anchor,
    onChoose: (target) =>
      void switchPinnedList(sublistManager, target).catch((err) =>
        toast(`Couldn't open that list: ${err?.message ?? err}`, 'danger'),
      ),
    onClose: (closer) => {
      if (state.listPicker === closer) state.listPicker = null;
    },
  });
  state.listPicker = close;
};

const domHooks = createDomHooks({
  state,
  onOpenShopPicker: (entries) => openShopPicker(entries, launchShopPicker),
  onOpenListPicker: launchListPicker,
});

const gatherDone = async () => {
  // Sends arriving while this runs or the picker is up join this same batch.
  const batch = state.pending;
  let targets;
  try {
    const summaries = batch.map(({ type, data }) => ({ type, page: data?.page }));
    ({ targets } = await invoke('targets', { packets: summaries }));
  } catch (err) {
    state.gathering = false;
    state.pending = [];
    toast(`Could not read the world's actors: ${err?.message ?? err}`, 'danger');
    return;
  }

  // Nothing can take this, such as a creature, which makes its own actor.
  if (targets.every((t) => t.blocked)) {
    state.gathering = false;
    state.pending = [];
    void sendPackets(null, 'the world directory', batch);
    return;
  }

  state.picker = showTargetPicker(targets, batch, {
    anchor: clickAnchor(),
    onChoose: (target) =>
      void sendPackets(target.uuid, target.uuid ? target.name : 'the world directory', batch),
    onClose: () => {
      state.picker = null;
      state.gathering = false;
      state.pending = [];
    },
  });
};

const onReady = () => {
  if (!FOUNDRY_OFF) {
    state.announcing = true;
    window.dispatchEvent(new CustomEvent('rivet.active'));
    state.announcing = false;
  }
  markPage(state.status);
  blocklist.hookBlocklist();
  domHooks.hookListPage();
  listSync.hook();
  const style = document.createElement('style');
  style.textContent = STYLES;
  document.head.append(style);

  // The site builds its toolbar, and changes the pinned rows, whenever it likes.
  domHooks.decoratePage();
  new MutationObserver(domHooks.decoratePage).observe(document.body, {
    childList: true,
    subtree: true,
  });
};

// Registered before the site's own listener, so we hear whatever it hears.
window.addEventListener('rivet.active', () => {
  if (!state.announcing) state.rivet = true;
});

window.addEventListener(
  'click',
  (evt) => {
    state.lastClick = evt;
    if (state.status.canSend || state.status.disabled || state.rivet) return;
    if (!evt.target?.closest?.(SEND_BUTTON)) return;
    evt.preventDefault();
    evt.stopPropagation();
    toast(notReadyMessage(state.status), 'warning');
  },
  true,
);

// Every roll would toast on success, so only failures are shown.
const toastFailures = (content, type) => {
  if (type !== 'success') toast(content, type);
};

// The site reports every dice roll here. Only a site with the roller's send-mode row
// tags a roll with its mode; untagged rolls, and rolls with no world to take them, drop.
const forwardRoll = (packet) => {
  if (packet?.type === 'roll' && packet.data?.rollMode && state.status.canSend) {
    void sendPackets(null, 'Foundry', [packet], undefined, toastFailures);
  }
};

// Bridge-only roll event fired when `data-hbm-foundry="on"` so Rivet doesn't double-send.
window.addEventListener('hbm.roll', (evt) => forwardRoll(evt.detail));

window.addEventListener('rivet.send', (evt) => {
  const packet = evt.detail;
  if (!packet) return;
  if (packet.type === 'roll') {
    forwardRoll(packet);
    return;
  }

  if (!state.status.canSend) {
    // Rivet handles it from here, and with Foundry off nothing else does.
    if (state.rivet || state.status.disabled) return;
    toast(notReadyMessage(state.status), 'warning');
    return;
  }
  if (!TARGETED_TYPES.has(packet.type) || packet.data?.isTemp) {
    void sendPackets(null, 'Foundry', [packet]);
    return;
  }

  state.pending.push(packet);
  state.picker?.updateTitle();
  if (state.gathering) return;
  clearTimeout(state.batchTimer);
  state.batchTimer = setTimeout(() => {
    state.gathering = true;
    void gatherDone();
  }, BATCH_MS);
});

// The site reads ACTIVE as it renders, which can beat any event we could fire,
// so set it the moment the class is defined.
if (!FOUNDRY_OFF) {
  let extensionUtil;
  Object.defineProperty(globalThis, 'ExtensionUtil', {
    configurable: true,
    get: () => extensionUtil,
    set: (value) => {
      extensionUtil = value;
      value.ACTIVE = true;
    },
  });
}

document.addEventListener('DOMContentLoaded', onReady);

// Off at load stays off for this page; turned off later, the poll says so.
if (!FOUNDRY_OFF) {
  void pollStatus(state);
  setInterval(() => void pollStatus(state), POLL_MS);
}
