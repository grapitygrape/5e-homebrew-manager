/**
 * world-uid.js — an id the world keeps for itself, so the manager knows it at
 * whatever address it's open.
 *
 * A world is named by its folder, and two installs can both have one called
 * "test"; until 1.20.0 the manager told them apart by address, and so took one
 * world at two addresses for two. The id is random, in a world setting that
 * isn't shown, and the bridge says it when it connects (bridge.js).
 *
 * ONE ID, WHOEVER ASKS (read in Foundry 14.371)
 *   A client has the settings as they were when it began to load, and hears of
 *   changes only once it's ready, so what it has can be out of date: the server
 *   is asked. Two GM clients that load together can both find none. The server
 *   takes two settings by one key, but not two documents by one id, so the
 *   setting has a fixed id: the second is refused, and reads the first one's.
 */
import CONSTANTS from './constants.js';
import { setWorldUid } from './bridge.js';

const { MODULE_ID, SETTINGS } = CONSTANTS;

const KEY = `${MODULE_ID}.${SETTINGS.WORLD_UID}`;
/** The setting's own document id. */
const SETTING_ID = 'hmBridgeWorldUid';

/** The id the server has; '' for none. Of more than one, that of the lowest document id, which is the one Foundry itself takes after a reload. */
async function readUid(cls) {
  const all = await cls.database.get(cls, { query: { key: KEY } });
  const [first] = all
    .filter((s) => !s.user && s.value)
    .sort((a, b) => (a.id < b.id ? -1 : 1));
  return first ? String(first.value) : '';
}

/**
 * Find the world's id, make it when there is none, and have the bridge say it.
 * Any GM's client does, before it connects. Without one the bridge connects as
 * it did before 1.20.0.
 */
export async function ensureWorldUid() {
  if (!game.user.isGM) return;
  const cls = foundry.documents.Setting.implementation;
  try {
    let uid = await readUid(cls);
    if (!uid && cls.canUserCreate(game.user)) {
      const value = JSON.stringify(foundry.utils.randomID());
      let refused;
      await cls
        .create({ _id: SETTING_ID, key: KEY, value }, { keepId: true })
        .catch((err) => (refused = err));
      // Also when it was made: what everyone else reads is what counts.
      uid = await readUid(cls);
      if (!uid && refused) throw refused;
    }
    setWorldUid(uid);
  } catch (err) {
    console.warn(`${MODULE_ID} | could not read or save the world's id`, err);
  }
}
