/**
 * lib/api — unified client API facade across Tauri desktop and Node/container HTTP.
 */
export * from './app-update';
export * from './capabilities';
export * from './tauri-core';
export * from './repos';
export * from './pipeline';
export * from './desktop-shell';
export * from './list-sync';
export * from './guides';
export * from './schema';
export * from './checks';
export { findContent, readContent } from '../services/content-lookup-service.ts';
export { findLocalCopies, resolveLocalCopy } from '../services/local-copy-service.ts';
export { backUpFoundryDocument } from '../services/foundry-backup-service.ts';
export * from './homebrew';
export * from './blocklist';
export * from './replacement';
export * from './dashboard';
export * from './settings';
export * from './foundry';
export * from './setup';
export * from './fonts';
export * from './site-icons';
export * from './item-prices';
export * from './intake';
export * from './foundry-snapshot';
export * from './shops';
