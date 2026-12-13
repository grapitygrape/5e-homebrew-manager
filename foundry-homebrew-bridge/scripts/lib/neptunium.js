/**
 * lib/neptunium.js — Neptunium's module id. Pure; no Foundry globals.
 *
 * Neptunium still runs under its original module id, and that id also names
 * its world settings (`<id>.config`), its document flags (`flags.<id>`) and
 * its hooks. Build all of those from this constant so the id is written once.
 */
export const NEPTUNIUM_ID = 'plutonium';

/** Neptunium's flags on a document (hash, page, source), or undefined. */
export const neptuniumFlags = (doc) => doc?.flags?.[NEPTUNIUM_ID];
