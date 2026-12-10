/**
 * lib/api/list-sync.ts — the list sync key a browser on the live site types
 * into the site's Settings to sync its saved pinned lists with this manager
 * (hm-core list_sync.rs).
 */
import { reachableFromPage } from './browser-url';
import { backendCall } from './transport';

export interface ListSyncKey {
  /** Three words, hyphenated. */
  key: string;
  /** The preview server the site calls, as this page can reach it. */
  address: string;
}

const reachable = (k: ListSyncKey): ListSyncKey => ({ ...k, address: reachableFromPage(k.address) });

/** The key, made the first time it's asked for. */
export const getListSyncKey = (): Promise<ListSyncKey> => backendCall<ListSyncKey>('list_sync_key').then(reachable);

/** A new key; browsers holding the old one stop syncing. */
export const newListSyncKey = (): Promise<ListSyncKey> => backendCall<ListSyncKey>('new_list_sync_key').then(reachable);
