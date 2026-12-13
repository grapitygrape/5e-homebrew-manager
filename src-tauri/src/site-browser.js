// GENERATED — do not edit directly; edit src/lib/site-browser/ and run: npm run scripts:bundle
(function() {

// src/lib/site-browser/transport.js
	const HTTP_PREFIX = "/_hm-site-browser/";
	const invoke = async (cmd, args) => {
		if (typeof window !== "undefined" && window.__TAURI_INTERNALS__?.invoke) return window.__TAURI_INTERNALS__.invoke(`plugin:site-browser|${cmd}`, args);
		const res = await fetch(`${HTTP_PREFIX}${cmd}`, {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify(args ?? {})
		});
		if (!res.ok) {
			const text = await res.text().catch(() => "");
			throw new Error(text || `Site browser request failed (${res.status})`);
		}
		return res.json();
	};
	const toast = (content, type = "info") => {
		if (typeof JqueryUtil !== "undefined") JqueryUtil.doToast({
			content,
			type
		});
	};
	const notReadyMessage = (status) => status.connected ? "This world's Homebrew Manager Bridge module is too old to receive sends. Update it from the manager and reload the world." : "No Foundry world is connected. Open your world as a GM, then try again.";
	const markPage = (status) => {
		const root = document.documentElement;
		if (!root) return;
		root.dataset.hbmFoundry = status.disabled ? "disabled" : status.canSend ? "on" : "off";
	};
	const pollStatus = async (state, invokeFn = invoke) => {
		if (document.hidden) return;
		try {
			state.status = await invokeFn("status");
		} catch {
			state.status = {
				canSend: false,
				connected: false
			};
		}
		markPage(state.status);
	};
	const sendPackets = async (targetUuid, name, packets, invokeFn = invoke, toastFn = toast) => {
		try {
			const { sent, failed } = await invokeFn("send", {
				targetUuid,
				packets
			});
			if (failed?.length) toastFn(`Sent ${sent} to ${name}. Could not send: ${failed.map((f) => f.name).join(", ")}.`, "warning");
			else toastFn(`Sent ${packets.length > 1 ? `${packets.length} entries` : "it"} to ${name}.`, "success");
		} catch (err) {
			toastFn(`Could not send to Foundry: ${err?.message ?? err}`, "danger");
		}
	};

// src/lib/site-browser/blocklist.js
	const toRule = ({ displayName, hash, category, source }) => ({
		displayName: String(displayName ?? hash ?? ""),
		hash: String(hash ?? ""),
		category: String(category ?? ""),
		source: String(source?.source ?? source ?? ""),
		isAuto: false
	});
	const createBlocklistBridge = ({ batchMs = 250, invokeFn = invoke, toastFn = toast } = {}) => {
		let blockQueue = [];
		let blockTimer = null;
		const flushBlocked = async () => {
			const entries = blockQueue;
			blockQueue = [];
			if (!entries.length) return;
			try {
				await invokeFn("blocklist_add", { entries });
				toastFn(`Also sent ${entries.length === 1 ? "it" : `${entries.length} rules`} to the manager's Choose Content page. Save there to keep.`, "success");
			} catch (err) {
				toastFn(`Could not send to the manager: ${err?.message ?? err}`, "danger");
			}
		};
		const queueBlocked = (rules) => {
			blockQueue.push(...rules.map(toRule).filter((r) => r.hash && r.category && r.source));
			clearTimeout(blockTimer);
			blockTimer = setTimeout(() => void flushBlocked(), batchMs);
		};
		const hookBlocklist = () => {
			const listPage = typeof ListPage === "undefined" ? null : ListPage.prototype;
			const original = listPage?._pDoMassBlocklist;
			if (original && !original.hbmHooked) {
				listPage._pDoMassBlocklist = async function(ents) {
					const result = await original.call(this, ents);
					queueBlocked((ents ?? []).filter(Boolean).map((ent) => ({
						displayName: ent._displayName || ent.name,
						hash: UrlUtil.autoEncodeHash(ent),
						category: ent.__prop,
						source: ent.source
					})));
					return result;
				};
				listPage._pDoMassBlocklist.hbmHooked = true;
			}
			const blocklistUi = typeof BlocklistUi === "undefined" ? null : BlocklistUi.prototype;
			const addExclude = blocklistUi?._addExclude;
			if (addExclude && !addExclude.hbmHooked) {
				blocklistUi._addExclude = function(displayName, hash, category, source) {
					const added = addExclude.call(this, displayName, hash, category, source);
					if (added) queueBlocked([{
						displayName,
						hash,
						category,
						source
					}]);
					return added;
				};
				blocklistUi._addExclude.hbmHooked = true;
			}
		};
		return {
			queueBlocked,
			flushBlocked,
			hookBlocklist
		};
	};

// src/lib/site-browser/picker.js
	const OPEN_GROUPS_KEY = "hm-foundry-open-groups";
	const GROUPS = [
		["character", "Player characters"],
		["npc", "NPCs"],
		["merchant", "Merchants"],
		["party", "Parties"],
		["group", "Groups"],
		["encounter", "Encounters"],
		["vehicle", "Vehicles"]
	];
	const WORLD_DIRECTORY = {
		uuid: null,
		name: "World directory",
		blocked: false
	};
	const make = (tag, className, text) => {
		const element = document.createElement(tag);
		element.className = className;
		if (text != null) element.textContent = text;
		return element;
	};
	const button = (className) => {
		const element = make("button", className);
		element.type = "button";
		return element;
	};
	/** Folds case and accents, so "aria" finds "Áriá". */
	const fold = (text) => String(text).normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
	/** Every word must appear somewhere in the name or folder. */
	const matches = ({ name, folder = "" }, query) => {
		const haystack = fold(`${name} ${folder ?? ""}`);
		return fold(query).split(/\s+/).filter(Boolean).every((word) => haystack.includes(word));
	};
	const loadOpenGroups = () => {
		try {
			return new Set(JSON.parse(localStorage.getItem("hm-foundry-open-groups") ?? "[]"));
		} catch {
			return /* @__PURE__ */ new Set();
		}
	};
	const saveOpenGroups = (open) => {
		try {
			localStorage.setItem(OPEN_GROUPS_KEY, JSON.stringify([...open]));
		} catch {}
	};
	/** Shared floating picker shell: viewport-clamped anchor, keyboard nav, outside-click close. */
	const mountPicker = ({ titleText, placeholder, anchor, onChoose, onClose, renderRows }) => {
		const root = make("div", "hm-target-picker ve-ui-ctx__wrp");
		const title = make("div", "hm-target-title", titleText);
		const search = make("input", "ve-form-control ve-input-xs");
		search.placeholder = placeholder;
		const list = make("div", "hm-target-list");
		root.append(title, search, list);
		let rows = [];
		let active = -1;
		const setActive = (index) => {
			if (rows[active]) delete rows[active].element.dataset.active;
			active = index;
			if (!rows[active]) return;
			rows[active].element.dataset.active = "true";
			rows[active].element.scrollIntoView({ block: "nearest" });
		};
		const place = () => {
			const { width, height } = root.getBoundingClientRect();
			const margin = 8;
			const x = Math.min(anchor.x, window.innerWidth - width - margin);
			const y = Math.min(anchor.y, window.innerHeight - height - margin);
			root.style.insetInlineStart = `${Math.max(x, margin)}px`;
			root.style.insetBlockStart = `${Math.max(y, margin)}px`;
		};
		const onOutside = (evt) => {
			if (!root.contains(evt.target)) close();
		};
		function close() {
			window.removeEventListener("pointerdown", onOutside, true);
			root.remove();
			onClose?.(close);
		}
		const choose = (target) => {
			close();
			onChoose(target);
		};
		function render() {
			const query = search.value.trim();
			list.replaceChildren();
			rows = [];
			active = -1;
			renderRows({
				query,
				list,
				search,
				render,
				choose,
				registerRow: (element, target) => rows.push({
					element,
					target
				}),
				rowCount: () => rows.length
			});
			if (query) setActive(rows.length ? 0 : -1);
			place();
		}
		search.addEventListener("input", render);
		search.addEventListener("keydown", (evt) => {
			evt.stopPropagation?.();
			if (evt.key === "Escape") close();
			else if (evt.key === "Enter") {
				evt.preventDefault?.();
				if (rows[active]) choose(rows[active].target);
			} else if (rows.length && (evt.key === "ArrowDown" || evt.key === "ArrowUp")) {
				evt.preventDefault?.();
				const step = evt.key === "ArrowDown" ? 1 : -1;
				setActive(((active === -1 && step === -1 ? 0 : active) + step + rows.length) % rows.length);
			}
		});
		window.addEventListener("pointerdown", onOutside, true);
		document.body.append(root);
		render();
		search.focus();
		return {
			root,
			title,
			close
		};
	};
	const showTargetPicker = (targets, batch, { anchor, onChoose, onClose }) => {
		const open = loadOpenGroups();
		const titleFor = () => batch.length > 1 ? `Send ${batch.length} entries to` : "Send to";
		const mounted = mountPicker({
			titleText: titleFor(),
			placeholder: "Search actors and folders…",
			anchor,
			onChoose,
			onClose,
			renderRows: ({ query, list, search, render, choose, registerRow }) => {
				const addRow = (target, isIndented) => {
					const row = button(`hm-target-row ve-ui-ctx__btn${isIndented ? " hm-target-row-indented" : ""}`);
					row.append(make("span", "hm-target-name", target.name));
					if (target.folder) row.append(make("span", "hm-target-folder", target.folder));
					row.disabled = !!target.blocked;
					if (target.blocked) row.title = `${target.name} can't hold this.`;
					row.addEventListener("click", () => choose(target));
					list.append(row);
					if (!target.blocked) registerRow(row, target);
				};
				const addGroupHead = (kind, label, count, isOpen) => {
					const head = button("hm-target-group-head ve-ui-ctx__btn");
					const text = make("span", "hm-target-name");
					text.append(make("span", "hm-target-chevron", isOpen ? "▾" : "▸"), make("span", "", label));
					head.append(text, make("span", "hm-target-count", count));
					head.addEventListener("click", () => {
						if (open.has(kind)) open.delete(kind);
						else open.add(kind);
						saveOpenGroups(open);
						render();
						search.focus();
					});
					list.append(head);
				};
				if (matches(WORLD_DIRECTORY, query)) addRow(WORLD_DIRECTORY, false);
				for (const [kind, label] of GROUPS) {
					const inGroup = targets.filter((t) => t.kind === kind && matches(t, query));
					if (!inGroup.length) continue;
					const isOpen = !!query || open.has(kind);
					addGroupHead(kind, label, inGroup.length, isOpen);
					if (isOpen) inGroup.forEach((target) => addRow(target, true));
				}
				if (!list.children.length) list.append(make("div", "hm-target-empty", "No matches"));
			}
		});
		return {
			updateTitle: () => {
				mounted.title.textContent = titleFor();
			},
			close: mounted.close
		};
	};
	const NEW_LIST_LABELS = {
		items: "items list",
		spells: "spells list",
		creatures: "creatures list",
		table: "table"
	};
	/**
	* Pick a list to add to, or type a new list's name and pick its kind from
	* `kinds`, the first being the one the page suggests.
	*/
	const showShopPicker = (shops, entries, kinds, { anchor, onChoose, onClose }) => {
		return mountPicker({
			titleText: entries.length > 1 ? `Add ${entries.length} entries to a list` : "Add to a list",
			placeholder: "Search lists, or name a new one…",
			anchor,
			onChoose,
			onClose,
			renderRows: ({ query, list, choose, registerRow, rowCount }) => {
				const addRow = (label, detail, target) => {
					const row = button("hm-target-row ve-ui-ctx__btn");
					row.append(make("span", "hm-target-name", label));
					if (detail) row.append(make("span", "hm-target-count", detail));
					row.addEventListener("click", () => choose(target));
					list.append(row);
					registerRow(row, target);
				};
				const found = shops.filter((shop) => matches(shop, query));
				const exact = shops.some((shop) => fold(shop.name) === fold(query));
				if (query && !exact) for (const kind of kinds) addRow(`New ${NEW_LIST_LABELS[kind]} “${query}”`, "", {
					name: query,
					kind
				});
				for (const shop of found) addRow(shop.name, shop.count, { file: shop.file });
				if (!rowCount()) list.append(make("div", "hm-target-empty", "No lists for this yet. Type a name to make one."));
			}
		}).close;
	};
	/**
	* Pick a saved pinned list to open, or type a name to start a new one.
	* `lists` are `{ id, name, count, open }`; chooses `{ id }` or `{ name }`.
	*/
	const showListPicker = (lists, { anchor, onChoose, onClose }) => {
		return mountPicker({
			titleText: "Open a pinned list",
			placeholder: "Search lists, or name a new one…",
			anchor,
			onChoose,
			onClose,
			renderRows: ({ query, list, choose, registerRow, rowCount }) => {
				const addRow = (label, detail, target) => {
					const row = button("hm-target-row ve-ui-ctx__btn");
					row.append(make("span", "hm-target-name", label));
					if (detail !== "") row.append(make("span", "hm-target-count", detail));
					row.addEventListener("click", () => choose(target));
					list.append(row);
					registerRow(row, target);
				};
				const exact = lists.some((l) => fold(l.name) === fold(query));
				if (query && !exact) addRow(`New list “${query}”`, "", { name: query });
				for (const l of lists.filter((l) => matches(l, query))) addRow(l.name, l.open ? `${l.count} · open` : l.count, { id: l.id });
				if (!rowCount()) list.append(make("div", "hm-target-empty", "No saved lists yet. Type a name to make one."));
			}
		}).close;
	};

// src/lib/site-browser/shops.js
/** The kind of list each page's entries belong in. */
	const PAGE_KINDS = {
		"items.html": "items",
		"spells.html": "spells",
		"bestiary.html": "creatures"
	};
	const SHOP_PAGES = new Set(Object.keys(PAGE_KINDS));
	const KINDS = [
		"items",
		"spells",
		"creatures",
		"table"
	];
	/** The pages each kind of list takes entries from. */
	const TAKES = {
		items: ["items.html", "spells.html"],
		spells: ["spells.html"],
		creatures: ["bestiary.html"],
		table: [...SHOP_PAGES]
	};
	/** Whether a list of `kind` takes entries from `page`. A list with no kind predates kinds: items. */
	const listTakes = (kind, page) => (TAKES[kind] ?? TAKES.items).includes(page);
	/** The kinds a new list could be for entries from `page`, the page's own first. */
	const newListKinds = (page) => {
		const own = PAGE_KINDS[page];
		return [own, ...KINDS.filter((kind) => kind !== own && listTakes(kind, page))].filter(Boolean);
	};
	const currentPage = () => typeof UrlUtil !== "undefined" && typeof UrlUtil.getCurrentPage === "function" ? UrlUtil.getCurrentPage() : "";
	const isShopPage = () => SHOP_PAGES.has(currentPage());
	/** The site's CR: a string, or `{ cr, lair, coven }` for a creature with more than one. */
	const crText = (cr) => {
		const plain = cr && typeof cr === "object" ? cr.cr : cr;
		return typeof plain === "string" || typeof plain === "number" ? String(plain) : "";
	};
	/**
	* A list entry: the site's hash and count, plus what it shows for the manager.
	* @param {any} entity
	* @param {number} [count]
	* @param {any} [listPage]
	*/
	const toShopEntry = (entity, count = 1, listPage = null) => {
		const entry = {
			h: UrlUtil.autoEncodeHash(entity),
			c: count,
			name: String(entity._displayName || entity.name || ""),
			source: String(entity.source ?? "")
		};
		const customHashId = listPage?._sublistManager?._getCustomHashId?.({ entity });
		if (customHashId) entry.customHashId = String(customHashId);
		const page = currentPage();
		if (page === "spells.html") {
			entry.page = page;
			if (Number.isInteger(entity.level)) entry.level = entity.level;
		} else if (page === "bestiary.html") {
			entry.page = page;
			const cr = crText(entity.cr);
			if (cr) entry.cr = cr;
		} else if (typeof entity.value === "number") entry.value = entity.value;
		return entry;
	};
	const shownEntries = (listPage) => {
		const entity = listPage?._lastRender?.entity;
		return entity ? [toShopEntry(entity, 1, listPage)] : [];
	};
	const pinnedEntries = (listPage) => (listPage?._sublistManager?.getSublistedEntityMetas?.() ?? []).map(({ entity, count }) => toShopEntry(entity, count ?? 1, listPage));
	const addToShop = async (target, entries, invokeFn = invoke, toastFn = toast) => {
		try {
			const added = await invokeFn("shop_add", {
				...target,
				entries
			});
			toastFn(`Added ${entries.length === 1 ? entries[0].name || "it" : `${entries.length} entries`} to ${added.name} in the manager.`, "success");
		} catch (err) {
			toastFn(`Could not add to the list: ${err?.message ?? err}`, "danger");
		}
	};
	/** Opens the picker on the lists that take this page's entries, and the kinds a new one could be. */
	const openShopPicker = async (entries, showShopPicker, invokeFn = invoke, toastFn = toast) => {
		if (!entries.length) return;
		let lists;
		try {
			lists = await invokeFn("shop_list");
		} catch (err) {
			toastFn(`Could not read the manager's lists: ${err?.message ?? err}`, "danger");
			return;
		}
		const page = currentPage();
		showShopPicker(lists.filter((list) => listTakes(list.kind, page)), entries, newListKinds(page));
	};

// src/lib/site-browser/styles.js
	const SEND_BUTTON = "button[title^=\"Send to Foundry\"]";
	const LIST_RELOAD_BUTTON = "button[title=\"Reload Pinned List\"]";
	const PINNED_ROW = "#sublist .ve-lst__row";
	const LUCKY_ICON = "#filter-search-group .glyphicon-random";
	const CARD_SEND_SOURCE = `#pagecontent ${SEND_BUTTON}`;
	const SITE_CARD_SEND = ".detail-bar-send-to-foundry";
	const CARD_MENU_ICON = "#tabs-right .glyphicon-option-vertical";
	const SHOP_ICON = `<span class="glyphicon"><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" aria-hidden="true"><path d="M2 2h12l1.5 4a2 2 0 0 1-3.75.9 2 2 0 0 1-3.75 0 2 2 0 0 1-3.75 0A2 2 0 0 1 .5 6zM2 8.5V14h12V8.5M6.5 14v-3.5h3V14"/></svg></span>`;
	const STYLES = `
  /* ── Site Browser - Disabled Send Buttons ───────────────────────────────── */
  html[data-hm-foundry="off"] ${SEND_BUTTON} {
    opacity: 0.5;
    cursor: not-allowed;
  }

  /* ── Site Browser - Foundry Off ─────────────────────────────────────────── */
  /* Turned off in the manager while this page was open. */
  html[data-hbm-foundry="disabled"] :is(${SEND_BUTTON}, ${SITE_CARD_SEND}, .hm-send-foundry) {
    display: none;
  }

  /* ── Site Browser - Pinned List Buttons ─────────────────────────────────── */
  .hm-list-actions,
  .hm-list-close {
    flex-shrink: 0;
    margin-inline-start: 0.4rem;
  }
  /* Send hidden and no shop button: nothing left to show, so no gap either. */
  html[data-hbm-foundry="disabled"] .hm-list-actions:not(:has(.hm-add-shop)),
  html[data-hbm-foundry="disabled"][data-view="player"] .hm-list-actions {
    display: none;
  }

  /* ── Site Browser - Item Card Send Button ───────────────────────────────── */
  /* Only on a site without its own card send button. After the site's buttons. */
  .hm-send-card {
    order: 1;
  }
  :where(html:has(.hm-send-card)) #pagecontent ${SEND_BUTTON} {
    display: none;
  }

  /* ── Site Browser - Add To Shop Buttons ─────────────────────────────────── */
  .hm-add-shop svg {
    display: inline-block;
    inline-size: 1em;
    block-size: 1em;
    vertical-align: -0.125em;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.3;
    stroke-linejoin: round;
  }

  /* ── Site Browser - Player View ─────────────────────────────────────────── */
  /* The reskin sets data-view; shops are a DM tool, like its other hidden parts. */
  :root[data-view="player"] .hm-add-shop {
    display: none;
  }

  /* ── Target Picker - Layout ─────────────────────────────────────────────── */
  /* The site sets its root font to 10px, so 1rem here is 10px. */
  .hm-target-picker {
    position: fixed;
    display: flex;
    flex-direction: column;
    gap: 0.8rem;
    inline-size: 36rem;
    max-block-size: min(80vh, 56rem);
    padding: 0.8rem;
  }
  .hm-target-title {
    padding-inline: 0.8rem;
    font-weight: bold;
  }
  .hm-target-list {
    display: flex;
    flex-direction: column;
    min-block-size: 0;
    overflow-y: auto;
  }

  /* ── Target Picker - Rows ───────────────────────────────────────────────── */
  /* Layout must beat the reskin's display: block on .ve-ui-ctx__btn. */
  .hm-target-list :is(.hm-target-row, .hm-target-group-head) {
    display: flex;
    flex-shrink: 0;
    align-items: baseline;
    justify-content: space-between;
    gap: 1.2rem;
    inline-size: 100%;
  }
  /* In :where() so the site's menu classes win on color and hover. */
  :where(.hm-target-row, .hm-target-group-head) {
    padding-block: 0.4rem;
    padding-inline: 0.8rem;
    border: 0;
    background: transparent;
    font: inherit;
    text-align: start;
  }
  .hm-target-group-head {
    font-weight: bold;
  }
  .hm-target-chevron {
    display: inline-block;
    inline-size: 1.6rem;
  }
  .hm-target-row-indented {
    padding-inline-start: 2.4rem;
  }
  .hm-target-name,
  .hm-target-folder {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .hm-target-folder,
  .hm-target-count,
  .hm-target-empty {
    opacity: 0.6;
  }
  .hm-target-folder {
    flex-shrink: 1;
    font-size: 0.85em;
  }
  .hm-target-empty {
    padding: 0.8rem;
  }

  /* ── Target Picker - States ─────────────────────────────────────────────── */
  .hm-target-row:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }
  .hm-target-row[data-active] {
    outline: 0.0625rem solid currentColor;
    outline-offset: -0.0625rem;
  }
`;

// src/lib/site-browser/dom-hooks.js
	const createDomHooks = ({ state, onOpenShopPicker, onOpenListPicker }) => {
		const pressListMenuItem = (label) => {
			const row = document.querySelector(`${"#sublist .ve-lst__row"}.list-multi-selected`) ?? document.querySelector("#sublist .ve-lst__row");
			if (!row) return;
			const anchor = state.lastClick;
			row.dispatchEvent(new MouseEvent("contextmenu", {
				bubbles: true,
				cancelable: true,
				view: window
			}));
			const item = [...document.querySelectorAll(".ve-ui-ctx__btn")].find((btn) => btn.textContent === label);
			if (item) item.click();
			else toast(`Could not find the site's "${label}" action.`, "danger");
			state.lastClick = anchor;
		};
		/** The name of the saved list the pinned list has loaded, or null for a new one. */
		const loadedListName = () => {
			const saveManager = state.listPage?._sublistManager?._saveManager;
			if (!saveManager?.isActiveListSaved?.()) return null;
			return saveManager._getActiveSave?.()?.entity?.name || null;
		};
		const clearPinnedList = async (evt) => {
			if (loadedListName()) {
				await state.listPage._sublistManager.pHandleClick_new(evt);
				return;
			}
			const count = document.querySelectorAll(PINNED_ROW).length;
			if (await InputUiUtil.pGetUserBoolean({
				title: "Clear Pinned List",
				htmlDescription: `Remove ${count === 1 ? "the 1 entry" : `all ${count} entries`} from this list?`,
				textYes: "Clear",
				textNo: "Cancel"
			})) pressListMenuItem("Clear List");
		};
		const makeListActions = () => {
			const actions = make("div", "hm-list-actions ve-btn-group");
			actions.dataset.hbmListActions = "true";
			const send = button("hm-send-foundry ve-btn ve-btn-5et ve-btn-xs ve-btn-primary");
			send.title = "Send to Foundry (all pinned entries)";
			send.append(make("span", "glyphicon glyphicon-send"));
			send.addEventListener("click", () => pressListMenuItem("Send to Foundry"));
			actions.append(send);
			if (isShopPage()) {
				const shop = button("hm-add-shop ve-btn ve-btn-5et ve-btn-xs ve-btn-default");
				shop.title = "Add everything pinned here to a list in the manager";
				shop.innerHTML = SHOP_ICON;
				shop.addEventListener("click", () => void onOpenShopPicker(pinnedEntries(state.listPage)));
				actions.append(shop);
			}
			return actions;
		};
		const makeCloseButton = () => {
			const wrap = make("div", "hm-list-close ve-btn-group");
			wrap.dataset.hbmListClose = "true";
			const close = button("ve-btn ve-btn-5et ve-btn-xs ve-btn-default");
			close.append(make("span", "glyphicon glyphicon-remove"));
			close.addEventListener("click", (evt) => void clearPinnedList(evt));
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
				const close = wrap.children[0];
				close.disabled = !hasPins && !listName;
				const title = listName ? `Close “${listName}” (the saved list is kept)` : "Clear Pinned List";
				if (close.dataset.hbmTitle !== title) {
					close.dataset.hbmTitle = title;
					close.title = title;
				}
			}
		};
		const sendCard = (evt) => {
			const source = document.querySelector(CARD_SEND_SOURCE);
			if (!source) return;
			const anchor = state.lastClick;
			source.dispatchEvent(new MouseEvent("click", {
				bubbles: true,
				cancelable: true,
				view: window,
				shiftKey: !!evt.shiftKey
			}));
			state.lastClick = anchor;
		};
		const addCardSend = () => {
			const tabs = document.getElementById("tabs-right");
			if (!tabs) return;
			let send = document.querySelector(".hm-send-card");
			if (document.querySelector(".detail-bar-send-to-foundry")) {
				send?.remove();
				return;
			}
			if (!send) {
				send = button("hm-send-card hm-send-foundry ve-ui-tab__btn-tab-head ve-btn ve-btn-default ve-pt-2p ve-px-4p ve-pb-0 ve-w-24p");
				send.title = "Send to Foundry (SHIFT for Temporary Import)";
				send.append(make("span", "glyphicon glyphicon-send"));
				send.addEventListener("click", sendCard);
				tabs.append(send);
			}
			send.disabled = !document.querySelector(CARD_SEND_SOURCE);
		};
		const addCardShop = () => {
			const tabs = document.getElementById("tabs-right");
			if (!tabs || !isShopPage()) return;
			let shop = document.querySelector(".hm-add-shop-card");
			if (!shop) {
				shop = button("hm-add-shop hm-add-shop-card ve-ui-tab__btn-tab-head ve-btn ve-btn-default ve-pt-2p ve-px-4p ve-pb-0 ve-w-24p");
				shop.title = "Add to a list in the manager";
				shop.innerHTML = SHOP_ICON;
				shop.addEventListener("click", () => void onOpenShopPicker(shownEntries(state.listPage)));
				tabs.append(shop);
			}
			const menu = document.querySelector(CARD_MENU_ICON)?.parentElement;
			if (menu && menu.previousElementSibling !== shop) menu.before(shop);
			shop.disabled = !state.listPage?._lastRender?.entity;
		};
		const addListPicker = () => {
			if (!state.listPage?._sublistManager?._saveManager) return;
			if (document.querySelector(".hm-list-picker")) return;
			const roll = document.querySelector(LUCKY_ICON)?.closest("button");
			if (!roll) return;
			const pick = button(`hm-list-picker ${roll.className}`);
			pick.title = "Open a pinned list, or start a new one";
			pick.append(make("span", "glyphicon glyphicon-th-list"));
			pick.addEventListener("click", () => {
				const { left, bottom } = pick.getBoundingClientRect();
				onOpenListPicker?.({
					x: left,
					y: bottom + 4
				});
			});
			roll.after(pick);
		};
		const decoratePage = () => {
			addListActions();
			addListPicker();
			addCardSend();
			addCardShop();
		};
		const hookListPage = () => {
			const proto = typeof ListPage === "undefined" ? null : ListPage.prototype;
			const original = proto?.pDoLoadHash;
			if (!original || original.hbmHooked) return;
			proto.pDoLoadHash = function(...args) {
				state.listPage = this;
				return original.apply(this, args).finally(decoratePage);
			};
			proto.pDoLoadHash.hbmHooked = true;
		};
		return {
			hookListPage,
			decoratePage,
			pressListMenuItem,
			clearPinnedList,
			sendCard
		};
	};

// src/lib/site-browser/list-sync.js
/** The site page that holds each kind of list. Tables have none. */
	const SYNC_PAGES = {
		"items.html": "items",
		"spells.html": "spells",
		"bestiary.html": "creatures"
	};
	/** The page a new entry of each kind gets; an item has none. */
	const ENTRY_PAGES = {
		items: void 0,
		spells: "spells.html",
		creatures: "bestiary.html"
	};
	/** Whether an entry of a list of `kind` can be on the site's page: an items list's spells can't. */
	const onSitePage = (kind, entry) => !!entry.h && (kind !== "items" || !entry.page);
	const keyOf = (e) => `${e.h}\u0000${e.customHashId ?? ""}`;
	/** A list's entries as the site saves them. */
	const siteItems = (list) => list.items.filter((e) => onSitePage(list.kind, e)).map((e) => ({
		h: e.h,
		c: e.c ?? 1,
		...e.customHashId ? { customHashId: e.customHashId } : {}
	}));
	/** The snapshot sources of the entries the site holds, for its Load list. */
	const siteSources = (list) => [...new Set(list.items.filter((e) => onSitePage(list.kind, e) && e.source).map((e) => e.source))];
	/** FNV-1a, as hex. Only compared with itself, so any stable hash will do. */
	const hash = (text) => {
		let h = 0x811c9dc5;
		for (let i = 0; i < text.length; i++) {
			h ^= text.charCodeAt(i);
			h = Math.imul(h, 16777619);
		}
		return (h >>> 0).toString(16).padStart(8, "0");
	};
	/** A list's name and entries, ignoring order. */
	const fingerprint = (name, items) => hash([String(name ?? ""), ...items.map((e) => `${keyOf(e)}\u0000${e.c ?? 1}`).sort()].join("\n"));
	/**
	* The list's entries after taking the site's: entries still on the site keep
	* the manager's own fields with the site's count, ones gone from the site go,
	* and new ones come from `snapshot` (the page's data) where it knows them.
	* Entries the site can't hold are kept.
	* @param {{ kind: string, items: any[] }} list
	* @param {any[]} saveItems
	* @param {(entry: any) => any} [snapshot]
	*/
	const mergeFromSite = (list, saveItems, snapshot = () => null) => {
		const site = new Map(saveItems.filter((e) => e?.h).map((e) => [keyOf(e), e]));
		const out = [];
		for (const entry of list.items) {
			if (!onSitePage(list.kind, entry)) {
				out.push(entry);
				continue;
			}
			const there = site.get(keyOf(entry));
			if (!there) continue;
			out.push({
				...entry,
				c: there.c ?? 1
			});
			site.delete(keyOf(entry));
		}
		for (const e of site.values()) {
			const page = ENTRY_PAGES[list.kind];
			out.push({
				...snapshot(e) ?? {},
				h: e.h,
				c: e.c ?? 1,
				...e.customHashId ? { customHashId: e.customHashId } : {},
				...page ? { page } : {}
			});
		}
		return out;
	};
	/**
	* What to do to bring one page's saves and the manager's lists of its kind
	* into step. Each step is one of:
	* - `pull`: the save onto `list`, or into a new list when `list` is null;
	* - `push`: `list` onto `save`, or into a new save when `save` is null;
	* - `mark`: both already match, so only the save's base moves;
	* - `detach`: the save's list was deleted in the manager, so it stops syncing;
	* - `conflict`: both changed since the last sync.
	* @param {{
	*   kind: string,
	*   saves: any[],
	*   lists: any[],
	*   seen?: Set<string>,
	* }} input `saves` are the site's saved entities; `seen` the saveIds this
	*   browser has synced, so one deleted here isn't brought back.
	*/
	const planSync = ({ kind, saves, lists, seen = /* @__PURE__ */ new Set() }) => {
		const mine = lists.filter((l) => l.kind === kind);
		const byId = new Map(mine.filter((l) => l.site?.saveId).map((l) => [l.site.saveId, l]));
		const steps = [];
		const here = /* @__PURE__ */ new Set();
		for (const save of saves) {
			if (!save?.manager_isSaved || !save.name || !save.saveId || save.manager_hbmDetached) continue;
			here.add(save.saveId);
			const list = byId.get(save.saveId);
			const base = save.manager_hbmSync?.saveId === save.saveId ? save.manager_hbmSync.fp : null;
			if (!list) {
				steps.push(base ? {
					type: "detach",
					save
				} : {
					type: "pull",
					save,
					list: null
				});
				continue;
			}
			const siteFp = fingerprint(save.name, save.items ?? []);
			const listFp = fingerprint(list.name, siteItems(list));
			if (siteFp === listFp) {
				if (base !== siteFp) steps.push({
					type: "mark",
					save,
					list
				});
			} else if (base === siteFp || list.locked && !save.items?.length) steps.push({
				type: "push",
				save,
				list
			});
			else if (base === listFp) steps.push({
				type: "pull",
				save,
				list
			});
			else steps.push({
				type: "conflict",
				save,
				list
			});
		}
		for (const list of mine) {
			const id = list.site?.saveId;
			if (id && (here.has(id) || seen.has(id) && !list.locked)) continue;
			steps.push({
				type: "push",
				save: null,
				list
			});
		}
		return steps;
	};
	/** The site save that manager list `file` is synced to, or null. Saves are the SaveManager's rows. */
	const saveToShow = (file, lists, saves) => {
		const id = lists.find((l) => l.file === file)?.site?.saveId;
		return id && saves.find((s) => s.entity.saveId === id && !s.entity.manager_hbmDetached) || null;
	};

// src/lib/site-browser/list-sync-run.js
/** The saveIds this browser has synced, per page, so one deleted here stays deleted. */
	const SEEN_KEY = "hbmListSyncSeen";
	/** The manager's View list opens the page with this set to the list's file. */
	const SHOW_PARAM = "hbm-list";
	const esc = (text) => String(text).replace(/[&<>"]/g, (c) => ({
		"&": "&amp;",
		"<": "&lt;",
		">": "&gt;",
		"\"": "&quot;"
	})[c]);
	/** Name, source and the rest for a hash the page has loaded. */
	const snapshotter = (listPage) => {
		let byHash = null;
		return (entry) => {
			if (!byHash) {
				byHash = /* @__PURE__ */ new Map();
				for (const entity of listPage?.dataList_ ?? []) byHash.set(UrlUtil.autoEncodeHash(entity), entity);
			}
			const entity = byHash.get(entry.h);
			if (!entity) return null;
			const { name, source, value, level, cr } = toShopEntry(entity, entry.c ?? 1, listPage);
			return {
				name,
				source,
				value,
				level,
				cr
			};
		};
	};
	const askWhichWins = async (name) => {
		const keepSite = await InputUiUtil.pGetUserBoolean({
			title: "List changed in both places",
			htmlDescription: `“${esc(name)}” changed here and in the manager since they last synced.<br>Which version should both keep?`,
			textYes: "The one on this site",
			textNo: "The manager’s"
		});
		return keepSite == null ? null : keepSite ? "pull" : "push";
	};
	const createListSync = ({ invokeFn = invoke, toastFn = toast } = {}) => {
		let running = null;
		let again = false;
		const sync = async (sublistManager, kind) => {
			const saveManager = sublistManager._saveManager;
			let lists;
			try {
				lists = await invokeFn("list_sync_read", { kind });
			} catch {
				return;
			}
			const seen = new Set(await StorageUtil.pGetForPage(SEEN_KEY) ?? []);
			const saves = saveManager._state.saves;
			const steps = planSync({
				kind,
				saves: saves.map((s) => s.entity),
				lists,
				seen
			});
			if (!steps.length) return;
			const active = saveManager._getActiveSave?.()?.entity ?? null;
			const exported = await sublistManager.pGetExportableSublist({ isForceIncludePlugins: true });
			const activeClean = !!active && !saveManager._isWarnUnsavedChanges(exported);
			const snapshot = snapshotter(sublistManager._listPage);
			const added = [];
			const done = {
				pulled: 0,
				pushed: 0,
				restored: [],
				failed: []
			};
			let reload = false;
			for (const step of steps) {
				const { save, list } = step;
				try {
					let type = step.type;
					if (type === "conflict") type = await askWhichWins(save.name);
					if (type === "pull") {
						const items = mergeFromSite(list ?? {
							kind,
							items: []
						}, save.items ?? [], snapshot);
						await invokeFn("list_sync_write", { write: {
							file: list?.file,
							rev: list?.rev,
							name: save.name,
							kind,
							items,
							saveId: save.saveId
						} });
						save.manager_hbmSync = {
							saveId: save.saveId,
							fp: fingerprint(save.name, save.items ?? [])
						};
						done.pulled++;
					} else if (type === "push") {
						if (save && save === active && !activeClean) continue;
						const items = siteItems(list);
						const saveId = save?.saveId ?? list.site?.saveId ?? CryptUtil.uid();
						const fields = {
							name: list.name,
							items,
							sources: siteSources(list),
							manager_hbmSync: {
								saveId,
								fp: fingerprint(list.name, items)
							}
						};
						if (list.locked && (save ? !save.items?.length : seen.has(saveId))) done.restored.push(list.name);
						if (save) {
							Object.assign(save, fields);
							if (save === active) reload = true;
						} else {
							if (!list.site?.saveId) await invokeFn("list_sync_write", { write: {
								file: list.file,
								rev: list.rev,
								saveId
							} });
							added.push({
								id: CryptUtil.uid(),
								entity: {
									...fields,
									saveId,
									manager_isSaved: true,
									manager_loader_isExpanded: false
								}
							});
						}
						done.pushed++;
					} else if (type === "mark") save.manager_hbmSync = {
						saveId: save.saveId,
						fp: fingerprint(save.name, save.items ?? [])
					};
					else if (type === "detach") {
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
			if (parts.length) toastFn(`Lists synced: ${parts.join(", ")}.`, "success");
			if (done.restored.length) toastFn(`Locked in the manager, so it can't be emptied or deleted. Put back: ${done.restored.map((n) => `“${n}”`).join(", ")}.`, "warning");
			if (done.failed.length) toastFn(`Some lists didn't sync: ${done.failed.join("; ")}`, "warning");
		};
		/** Sync the page's kind; a call during a sync runs once more after it. */
		const run = (sublistManager) => {
			const kind = SYNC_PAGES[currentPage()];
			if (!kind || !sublistManager?._saveManager) return Promise.resolve();
			if (running) {
				again = true;
				return running;
			}
			running = sync(sublistManager, kind).catch((err) => toastFn(`Lists didn't sync: ${err?.message ?? err}`, "warning")).finally(() => {
				running = null;
				if (again) {
					again = false;
					run(sublistManager);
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
			history.replaceState(history.state, "", url);
			const saveManager = sublistManager._saveManager;
			let lists;
			try {
				lists = await invokeFn("list_sync_read", { kind: SYNC_PAGES[currentPage()] });
			} catch {
				return toastFn("Couldn't reach the manager to find that list.", "warning");
			}
			const save = saveToShow(file, lists, saveManager._state.saves);
			if (!save) return toastFn("That list isn't saved on this page yet.", "warning");
			if (saveManager._state.activeId === save.id) return;
			const exported = await sublistManager.pGetExportableSublist({ isForceIncludePlugins: true });
			if (saveManager._isWarnUnsavedChanges(exported)) return toastFn(`The pinned list has unsaved changes, so “${save.entity.name}” wasn't loaded. Save them, then Load it.`, "warning");
			saveManager._state.activeId = save.id;
			await sublistManager.pDoLoadExportedSublist(ListUtil.getWithoutManagerState(MiscUtil.copyFast(save.entity)));
		};
		/** Sync once the page has loaded its saves, and after each Save. */
		const hook = () => {
			const proto = typeof SublistManager === "undefined" ? null : SublistManager.prototype;
			if (!proto || proto.pLoadState?.hbmSyncHooked) return;
			const load = proto.pLoadState;
			const save = proto.pHandleClick_save;
			proto.pLoadState = async function(...args) {
				const out = await load.apply(this, args);
				run(this).then(() => show(this));
				return out;
			};
			proto.pHandleClick_save = async function(...args) {
				const out = await save.apply(this, args);
				if (out) run(this);
				return out;
			};
			proto.pLoadState.hbmSyncHooked = true;
		};
		return {
			hook,
			run,
			show
		};
	};

// src/lib/site-browser/pinned-lists.js
/** This page's saved lists for the picker, by name, with the open one marked. */
	const pinnedLists = (sublistManager) => {
		const saveManager = sublistManager?._saveManager;
		if (!saveManager) return [];
		return saveManager._getUsableSaves().map((save) => ({
			id: save.id,
			name: String(save.entity.name),
			count: save.entity.items?.length ?? 0,
			open: save.id === saveManager._state.activeId
		})).sort((a, b) => a.name.localeCompare(b.name, void 0, { sensitivity: "base" }));
	};
	/**
	* Ask before what's pinned is lost: a saved list's unsaved changes, or a list
	* that was never saved. The site's own Load drops both without asking.
	*/
	const isOkToLeave = async (sublistManager, nextName) => {
		const saveManager = sublistManager._saveManager;
		const exported = await sublistManager.pGetExportableSublist({ isForceIncludePlugins: true });
		if (saveManager._isWarnUnsavedChanges(exported)) {
			const name = saveManager._getActiveSave()?.entity?.name ?? "This list";
			return !!await InputUiUtil.pGetUserBoolean({
				title: "Discard Unsaved Changes",
				htmlDescription: `“${esc(name)}” has unsaved changes.<br>Open “${esc(nextName)}” and discard them?`,
				textYes: "Open",
				textNo: "Cancel"
			});
		}
		if (saveManager._isWarnNeverSaved(exported)) return !!await InputUiUtil.pGetUserBoolean({
			title: "Discard Unsaved List",
			htmlDescription: `The pinned list was never saved.<br>Open “${esc(nextName)}” and discard it?`,
			textYes: "Open",
			textNo: "Cancel"
		});
		return true;
	};
	/**
	* Open what the picker chose: `{ id }` a saved list, `{ name }` a new list,
	* saved at once so it's a list like the others (and syncs to the manager).
	*/
	const switchPinnedList = async (sublistManager, target) => {
		const saveManager = sublistManager?._saveManager;
		if (!saveManager) return;
		if (target.id) {
			const save = saveManager._state.saves.find((s) => s.id === target.id);
			if (!save || save.id === saveManager._state.activeId) return;
			if (!await isOkToLeave(sublistManager, save.entity.name)) return;
			saveManager._state.activeId = save.id;
			await sublistManager.pDoLoadExportedSublist(ListUtil.getWithoutManagerState(MiscUtil.copyFast(save.entity)));
			return;
		}
		if (!await isOkToLeave(sublistManager, target.name)) return;
		const prev = await sublistManager.pGetExportableSublist({
			isForceIncludePlugins: true,
			isMemoryOnly: true
		});
		saveManager._doNew();
		await sublistManager.pDoSublistRemoveAll();
		await sublistManager._plugins?.pSerialAwaitMap?.((plugin) => plugin.pDoInitNewState({
			prevExportableSublist: prev,
			evt: { shiftKey: false }
		}));
		saveManager._getActiveSave().entity.name = target.name;
		await sublistManager.pHandleClick_save();
	};

// src/lib/site-browser/index.js
	globalThis.__hbmSiteBrowser = true;
	const FOUNDRY_OFF = globalThis.__hbmFoundryOff === true;
	const POLL_MS = 3e3;
	const BATCH_MS = 250;
	const TARGETED_TYPES = /* @__PURE__ */ new Set([
		"entity",
		"currency",
		"5etools.lootgen.loot"
	]);
	const state = {
		status: {
			canSend: false,
			connected: false,
			disabled: FOUNDRY_OFF
		},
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
		listPage: null
	};
	const clickAnchor = () => ({
		x: state.lastClick?.clientX ?? 8,
		y: state.lastClick?.clientY ?? 8
	});
	const blocklist = createBlocklistBridge({ batchMs: BATCH_MS });
	const listSync = createListSync();
	const launchShopPicker = (shops, entries, kinds) => {
		state.shopPicker?.();
		const close = showShopPicker(shops, entries, kinds, {
			anchor: clickAnchor(),
			onChoose: (target) => void addToShop(target, entries),
			onClose: (closer) => {
				if (state.shopPicker === closer) state.shopPicker = null;
			}
		});
		state.shopPicker = close;
	};
	const launchListPicker = (anchor) => {
		state.listPicker?.();
		const sublistManager = state.listPage?._sublistManager;
		if (!sublistManager) return;
		const close = showListPicker(pinnedLists(sublistManager), {
			anchor,
			onChoose: (target) => void switchPinnedList(sublistManager, target).catch((err) => toast(`Couldn't open that list: ${err?.message ?? err}`, "danger")),
			onClose: (closer) => {
				if (state.listPicker === closer) state.listPicker = null;
			}
		});
		state.listPicker = close;
	};
	const domHooks = createDomHooks({
		state,
		onOpenShopPicker: (entries) => openShopPicker(entries, launchShopPicker),
		onOpenListPicker: launchListPicker
	});
	const gatherDone = async () => {
		const batch = state.pending;
		let targets;
		try {
			const summaries = batch.map(({ type, data }) => ({
				type,
				page: data?.page
			}));
			({targets} = await invoke("targets", { packets: summaries }));
		} catch (err) {
			state.gathering = false;
			state.pending = [];
			toast(`Could not read the world's actors: ${err?.message ?? err}`, "danger");
			return;
		}
		if (targets.every((t) => t.blocked)) {
			state.gathering = false;
			state.pending = [];
			sendPackets(null, "the world directory", batch);
			return;
		}
		state.picker = showTargetPicker(targets, batch, {
			anchor: clickAnchor(),
			onChoose: (target) => void sendPackets(target.uuid, target.uuid ? target.name : "the world directory", batch),
			onClose: () => {
				state.picker = null;
				state.gathering = false;
				state.pending = [];
			}
		});
	};
	const onReady = () => {
		if (!FOUNDRY_OFF) {
			state.announcing = true;
			window.dispatchEvent(new CustomEvent("rivet.active"));
			state.announcing = false;
		}
		markPage(state.status);
		blocklist.hookBlocklist();
		domHooks.hookListPage();
		listSync.hook();
		const style = document.createElement("style");
		style.textContent = STYLES;
		document.head.append(style);
		domHooks.decoratePage();
		new MutationObserver(domHooks.decoratePage).observe(document.body, {
			childList: true,
			subtree: true
		});
	};
	window.addEventListener("rivet.active", () => {
		if (!state.announcing) state.rivet = true;
	});
	window.addEventListener("click", (evt) => {
		state.lastClick = evt;
		if (state.status.canSend || state.status.disabled || state.rivet) return;
		if (!evt.target?.closest?.("button[title^=\"Send to Foundry\"]")) return;
		evt.preventDefault();
		evt.stopPropagation();
		toast(notReadyMessage(state.status), "warning");
	}, true);
	const toastFailures = (content, type) => {
		if (type !== "success") toast(content, type);
	};
	const forwardRoll = (packet) => {
		if (packet?.type === "roll" && packet.data?.rollMode && state.status.canSend) sendPackets(null, "Foundry", [packet], void 0, toastFailures);
	};
	window.addEventListener("hbm.roll", (evt) => forwardRoll(evt.detail));
	window.addEventListener("rivet.send", (evt) => {
		const packet = evt.detail;
		if (!packet) return;
		if (packet.type === "roll") {
			forwardRoll(packet);
			return;
		}
		if (!state.status.canSend) {
			if (state.rivet || state.status.disabled) return;
			toast(notReadyMessage(state.status), "warning");
			return;
		}
		if (!TARGETED_TYPES.has(packet.type) || packet.data?.isTemp) {
			sendPackets(null, "Foundry", [packet]);
			return;
		}
		state.pending.push(packet);
		state.picker?.updateTitle();
		if (state.gathering) return;
		clearTimeout(state.batchTimer);
		state.batchTimer = setTimeout(() => {
			state.gathering = true;
			gatherDone();
		}, BATCH_MS);
	});
	if (!FOUNDRY_OFF) {
		let extensionUtil;
		Object.defineProperty(globalThis, "ExtensionUtil", {
			configurable: true,
			get: () => extensionUtil,
			set: (value) => {
				extensionUtil = value;
				value.ACTIVE = true;
			}
		});
	}
	document.addEventListener("DOMContentLoaded", onReady);
	if (!FOUNDRY_OFF) {
		pollStatus(state);
		setInterval(() => void pollStatus(state), POLL_MS);
	}

})();
