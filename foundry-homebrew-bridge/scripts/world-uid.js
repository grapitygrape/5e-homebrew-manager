/**
 * world-uid.js — an id the world keeps for itself, so the manager knows it at
 * whatever address it's open.
 *
 * A world is named by its folder, and two installs can both have one called
 * "test"; until 1.20.0 the manager told them apart by address, and so took one
 * world at two addresses for two. The id is random, in a world setting that
 * isn't shown, and the bridge says it when it connects (bridge.js).
 */
import CONSTANTS from './constants.js';
import { connect, getState } from './bridge.js';

const { MODULE_ID, SETTINGS } = CONSTANTS;

/**
 * Make the id when the world has none. One GM's client does it, the one Foundry
 * itself leaves such things to: two at once would each make their own. Without
 * one the bridge connects as before.
 */
export async function ensureWorldUid() {
  if (game.settings.get(MODULE_ID, SETTINGS.WORLD_UID)) return;
  const gm = game.users.activeGM;
  if (gm && !gm.isSelf) return;
  try {
    await game.settings.set(MODULE_ID, SETTINGS.WORLD_UID, foundry.utils.randomID());
  } catch (err) {
    console.warn(`${MODULE_ID} | could not save the world's id`, err);
  }
}

/** The id was made after this client connected without it: say it now. Every client hears of it, and only a GM's is connected. */
export function connectAgain() {
  if (getState().connections.length) connect();
}
