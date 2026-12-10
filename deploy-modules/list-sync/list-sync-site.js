// GENERATED — do not edit directly; edit src/lib/list-sync-site/ and run: npm run scripts:bundle
(function() {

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

// src/lib/site-browser/transport.js
	const HTTP_PREFIX = "/_hm-site-browser/";
	const invoke$1 = async (cmd, args) => {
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
	const toast$1 = (content, type = "info") => {
		if (typeof JqueryUtil !== "undefined") JqueryUtil.doToast({
			content,
			type
		});
	};

// src/lib/site-browser/shops.js
/** The kind of list each page's entries belong in. */
	const PAGE_KINDS = {
		"items.html": "items",
		"spells.html": "spells",
		"bestiary.html": "creatures"
	};
	const SHOP_PAGES = new Set(Object.keys(PAGE_KINDS));
	/** The pages each kind of list takes entries from. */
	const TAKES = {
		items: ["items.html", "spells.html"],
		spells: ["spells.html"],
		creatures: ["bestiary.html"],
		table: [...SHOP_PAGES]
	};
	const currentPage = () => typeof UrlUtil !== "undefined" && typeof UrlUtil.getCurrentPage === "function" ? UrlUtil.getCurrentPage() : "";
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
	const createListSync = ({ invokeFn = invoke$1, toastFn = toast$1 } = {}) => {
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

// src/lib/list-sync-site/index.js
/** Where the Settings fields keep what was typed. Read by the settings patch too. */
	const SETTINGS_KEY = "hbm-list-sync";
	/** Once per tab: a wrong key is said once, not on every page. */
	const WARNED_KEY = "hbm-list-sync-warned";
	const settings = () => {
		try {
			return JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? "{}") ?? {};
		} catch {
			return {};
		}
	};
	/** The manager's preview server; by default this host on the preview's usual port. */
	const managerAddress = (typed) => (typed || `${location.protocol}//${location.hostname}:5050`).replace(/\/+$/, "");
	const toast = (content, type = "info") => {
		if (typeof JqueryUtil !== "undefined") JqueryUtil.doToast({
			content,
			type
		});
	};
	/**
	* One call to the manager. Away from it (no network, wrong address) fails
	* quietly, so the page just doesn't sync; a refused key is said once.
	*/
	const invoke = async (cmd, args) => {
		const { key, address } = settings();
		if (!key?.trim()) throw new Error("No list sync key.");
		const res = await fetch(`${managerAddress(address)}/_hm-site-browser/${cmd}`, {
			method: "POST",
			headers: {
				"Content-Type": "application/json",
				"X-HBM-Sync-Key": key.trim()
			},
			body: JSON.stringify(args ?? {})
		});
		if (!res.ok) {
			const text = await res.text().catch(() => "");
			if ((res.status === 403 || res.status === 429) && !sessionStorage.getItem(WARNED_KEY)) {
				sessionStorage.setItem(WARNED_KEY, "1");
				toast(`Lists didn't sync with the Homebrew Manager: ${text} Check the key in Settings.`, "warning");
			}
			throw new Error(text || `List sync failed (${res.status})`);
		}
		return res.json();
	};
	if (!globalThis.__hbmSiteBrowser) createListSync({
		invokeFn: invoke,
		toastFn: toast
	}).hook();

})();
