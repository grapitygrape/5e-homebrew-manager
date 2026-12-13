// The site DOM decoration & list-page hooks for the site browser window:
// pinned-list send/clear/add-to-list buttons and card send/add-to-list buttons.

import { button, make } from './picker.js';
import { isShopPage, pinnedEntries, shownEntries } from './shops.js';
import {
  CARD_MENU_ICON,
  CARD_SEND_SOURCE,
  LIST_RELOAD_BUTTON,
  LUCKY_ICON,
  PINNED_ROW,
  SHOP_ICON,
  SITE_CARD_SEND,
} from './styles.js';
import { toast } from './transport.js';

export const createDomHooks = ({ state, onOpenShopPicker, onOpenListPicker }) => {
  // The site's list actions live in a module, out of reach, and only it knows about
  // scaled creatures and other custom variants. So open its menu on a pinned row
  // and press the item, all before the menu can paint.
  const pressListMenuItem = (label) => {
    const row =
      document.querySelector(`${PINNED_ROW}.list-multi-selected`) ??
      document.querySelector(PINNED_ROW);
    if (!row) return;

    const anchor = state.lastClick;
    row.dispatchEvent(
      new MouseEvent('contextmenu', { bubbles: true, cancelable: true, view: window }),
    );
    const item = [...document.querySelectorAll('.ve-ui-ctx__btn')].find(
      (btn) => btn.textContent === label,
    );
    if (item) item.click();
    else toast(`Could not find the site's "${label}" action.`, 'danger');
    // That scripted click has no position, and the picker opens at the last click.
    state.lastClick = anchor;
  };

  /** The name of the saved list the pinned list has loaded, or null for a new one. */
  const loadedListName = () => {
    const saveManager = state.listPage?._sublistManager?._saveManager;
    if (!saveManager?.isActiveListSaved?.()) return null;
    return saveManager._getActiveSave?.()?.entity?.name || null;
  };

  // A loaded saved list closes, so the saved copy keeps its entries; clearing
  // would empty it. A new list has no saved copy, so it clears. The site's New
  // does the closing, and asks first if there are unsaved changes.
  const clearPinnedList = async (evt) => {
    if (loadedListName()) {
      await state.listPage._sublistManager.pHandleClick_new(evt);
      return;
    }
    const count = document.querySelectorAll(PINNED_ROW).length;
    const isSure = await InputUiUtil.pGetUserBoolean({
      title: 'Clear Pinned List',
      htmlDescription: `Remove ${count === 1 ? 'the 1 entry' : `all ${count} entries`} from this list?`,
      textYes: 'Clear',
      textNo: 'Cancel',
    });
    if (isSure) pressListMenuItem('Clear List');
  };

  const makeListActions = () => {
    const actions = make('div', 'hm-list-actions ve-btn-group');
    actions.dataset.hbmListActions = 'true';

    // Dressed as the site's own card send button, so every send looks the same.
    const send = button('hm-send-foundry ve-btn ve-btn-5et ve-btn-xs ve-btn-primary');
    // The title also brings it under the disabled send button rules.
    send.title = 'Send to Foundry (all pinned entries)';
    send.append(make('span', 'glyphicon glyphicon-send'));
    send.addEventListener('click', () => pressListMenuItem('Send to Foundry'));

    actions.append(send);
    if (isShopPage()) {
      const shop = button('hm-add-shop ve-btn ve-btn-5et ve-btn-xs ve-btn-default');
      shop.title = 'Add everything pinned here to a list in the manager';
      shop.innerHTML = SHOP_ICON;
      shop.addEventListener('click', () => void onOpenShopPicker(pinnedEntries(state.listPage)));
      actions.append(shop);
    }
    return actions;
  };

  // Last in the row, after the site's overflow menu, like a close button on a tab.
  const makeCloseButton = () => {
    const wrap = make('div', 'hm-list-close ve-btn-group');
    wrap.dataset.hbmListClose = 'true';
    const close = button('ve-btn ve-btn-5et ve-btn-xs ve-btn-default');
    close.append(make('span', 'glyphicon glyphicon-remove'));
    close.addEventListener('click', (evt) => void clearPinnedList(evt));
    wrap.append(close);
    return wrap;
  };

  const addListActions = () => {
    const hasPins = !!document.querySelector(PINNED_ROW);
    const listName = loadedListName();
    for (const reload of document.querySelectorAll(LIST_RELOAD_BUTTON)) {
      const group = reload.parentElement;
      let actions = group.nextElementSibling;
      if (!actions?.dataset?.hbmListActions) {
        actions = makeListActions();
        group.after(actions);
      }
      for (const btn of actions.children) btn.disabled = !hasPins;

      const row = group.parentElement;
      let wrap = [...row.children].find((child) => child.dataset?.hbmListClose);
      if (!wrap) {
        wrap = makeCloseButton();
        row.append(wrap);
      }
      // An empty saved list can still be closed.
      const close = wrap.children[0];
      close.disabled = !hasPins && !listName;
      // Written only when it changes: the shell's tooltip lifts a hovered title off and
      // redraws when it's set, which would wake this observer again, forever.
      const title = listName ? `Close “${listName}” (the saved list is kept)` : 'Clear Pinned List';
      if (close.dataset.hbmTitle !== title) {
        close.dataset.hbmTitle = title;
        close.title = title;
      }
    }
  };

  // The site's own button is hidden, but keeps the job: it knows which entry it's
  // on, including scaled creatures, and reads shift for a temporary import.
  const sendCard = (evt) => {
    const source = document.querySelector(CARD_SEND_SOURCE);
    if (!source) return;
    const anchor = state.lastClick;
    source.dispatchEvent(
      new MouseEvent('click', {
        bubbles: true,
        cancelable: true,
        view: window,
        shiftKey: !!evt.shiftKey,
      }),
    );
    state.lastClick = anchor;
  };

  const addCardSend = () => {
    const tabs = document.getElementById('tabs-right');
    if (!tabs) return;
    let send = document.querySelector('.hm-send-card');
    // The reskinned site has its own, which can arrive after ours.
    if (document.querySelector(SITE_CARD_SEND)) {
      send?.remove();
      return;
    }
    if (!send) {
      send = button(
        'hm-send-card hm-send-foundry ve-ui-tab__btn-tab-head ve-btn ve-btn-default ve-pt-2p ve-px-4p ve-pb-0 ve-w-24p',
      );
      send.title = 'Send to Foundry (SHIFT for Temporary Import)';
      send.append(make('span', 'glyphicon glyphicon-send'));
      send.addEventListener('click', sendCard);
      tabs.append(send);
    }
    send.disabled = !document.querySelector(CARD_SEND_SOURCE);
  };

  const addCardShop = () => {
    const tabs = document.getElementById('tabs-right');
    if (!tabs || !isShopPage()) return;
    let shop = document.querySelector('.hm-add-shop-card');
    if (!shop) {
      shop = button(
        'hm-add-shop hm-add-shop-card ve-ui-tab__btn-tab-head ve-btn ve-btn-default ve-pt-2p ve-px-4p ve-pb-0 ve-w-24p',
      );
      shop.title = 'Add to a list in the manager';
      shop.innerHTML = SHOP_ICON;
      shop.addEventListener('click', () => void onOpenShopPicker(shownEntries(state.listPage)));
      tabs.append(shop);
    }
    // Before the overflow menu, which the site can add after this.
    const menu = document.querySelector(CARD_MENU_ICON)?.parentElement;
    if (menu && menu.previousElementSibling !== shop) menu.before(shop);
    shop.disabled = !state.listPage?._lastRender?.entity;
  };

  // Beside Feeling Lucky, dressed like it. Only where the page keeps saved lists.
  const addListPicker = () => {
    if (!state.listPage?._sublistManager?._saveManager) return;
    if (document.querySelector('.hm-list-picker')) return;
    const roll = document.querySelector(LUCKY_ICON)?.closest('button');
    if (!roll) return;
    const pick = button(`hm-list-picker ${roll.className}`);
    pick.title = 'Open a pinned list, or start a new one';
    pick.append(make('span', 'glyphicon glyphicon-th-list'));
    // Opens below the button, as a select would.
    pick.addEventListener('click', () => {
      const { left, bottom } = pick.getBoundingClientRect();
      onOpenListPicker?.({ x: left, y: bottom + 4 });
    });
    roll.after(pick);
  };

  const decoratePage = () => {
    addListActions();
    addListPicker();
    addCardSend();
    addCardShop();
  };

  // The site's page object is module-scoped, so catch it as it loads an entry.
  // It knows the entry on show and the pinned list, with counts.
  const hookListPage = () => {
    const proto = typeof ListPage === 'undefined' ? null : ListPage.prototype;
    const original = proto?.pDoLoadHash;
    if (!original || original.hbmHooked) return;
    proto.pDoLoadHash = function (...args) {
      state.listPage = this;
      return original.apply(this, args).finally(decoratePage);
    };
    proto.pDoLoadHash.hbmHooked = true;
  };

  return { hookListPage, decoratePage, pressListMenuItem, clearPinnedList, sendCard };
};
