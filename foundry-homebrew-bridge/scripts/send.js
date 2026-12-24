/**
 * send.js — import what the manager's site browser sends into this world, and
 * post dice rolls directly to chat.
 *
 * WHY NOT JUST RIVET'S EVENT
 *   Neptunium's `rivet.receive` reads one saved target and gives no signal when
 *   it's done, so it can't send to a chosen actor or report the outcome. Sends
 *   to an actor use Neptunium's public importer API instead. Sends with no actor
 *   do go through the event, so they behave exactly as Rivet's do.
 *   Dice rolls are posted straight to `ChatMessage.create` in the mode chosen
 *   on the roller, so rolls don't need Neptunium at all.
 *
 * Who can receive what and roll formatting live in lib/send.js, pure and tested.
 */

import {
  addCurrency,
  buildRollChatData,
  buildTargets,
  canReceive,
  legacyRollMode,
  targetKind,
} from './lib/send.js';
import { NEPTUNIUM_ID } from './lib/neptunium.js';

/** One send at a time: currency is read, added to and written back. List sends share it. */
let queue = Promise.resolve();

/** Run `task` after every send before it; a failed one doesn't stop the queue. */
export function enqueue(task) {
  const run = queue.then(task);
  queue = run.catch(() => {});
  return run;
}

/** Whether Item Piles calls this actor a merchant. Only its merchants sell services. */
export function isItemPilesMerchant(actor) {
  try {
    return Boolean(game.itempiles?.API?.isItemPileMerchant?.(actor));
  } catch {
    // An Item Piles error mustn't hide the actor; it's then a plain NPC.
    return false;
  }
}

/** Peddler's API when that shop module is active, else null. Written from its documentation; not run. */
export function peddler() {
  const module = game.modules.get('peddler');
  return module?.active ? (module.api ?? globalThis.Peddler ?? null) : null;
}

/** Whether a shop module in this world sells from this actor: an Item Piles merchant or a Peddler shop. */
export function isMerchant(actor) {
  if (isItemPilesMerchant(actor)) return true;
  try {
    return Boolean(peddler()?.getShopConfig?.(actor));
  } catch {
    return false;
  }
}

export function neptunium() {
  const module = game.modules.get(NEPTUNIUM_ID);
  if (!module?.active || !module.api) {
    throw new Error(game.i18n.localize('HM-BRIDGE.err-no-neptunium'));
  }
  return module.api;
}

/** Just what the rules look at, from a full packet. */
const summarize = ({ type, data }) => ({ type, page: data?.page });

/** The menu's entries for what's about to be sent. */
export function listTargets({ packets }) {
  const primary = game.actors.party?.id ?? null;
  return buildTargets(game.actors.contents, primary, packets ?? [], isMerchant);
}

/** @returns {Promise<{ sent: number, failed: { name: string, error: string }[] }>} */
export function runSend(command) {
  return enqueue(() => send(command));
}

async function send({ targetUuid, packets }) {
  const rolls = [];
  const rest = [];
  for (const packet of packets ?? []) {
    if (packet?.type === 'roll') rolls.push(packet);
    else rest.push(packet);
  }

  const out = { sent: 0, failed: [] };
  for (const packet of rolls) {
    await sendRoll(packet.data, out);
  }
  // Rolls don't need Neptunium; finish before checking for it.
  if (rolls.length && !rest.length) return out;

  // Without Neptunium nothing hears the event, and we'd report a send that vanished.
  const api = neptunium();

  if (!targetUuid) {
    for (const packet of rest) {
      window.dispatchEvent(new CustomEvent('rivet.receive', { detail: packet }));
    }
    out.sent += rest.length;
    return out;
  }

  const actor = await fromUuid(targetUuid);
  if (!(actor instanceof Actor)) {
    throw new Error(game.i18n.format('HM-BRIDGE.err-no-doc', { uuid: targetUuid }));
  }

  const kind = targetKind(actor, game.actors.party?.id ?? null, isMerchant(actor));

  // Keep what landed and report what didn't, rather than stopping at a failure.
  for (const packet of rest) {
    if (!kind || !canReceive(kind, summarize(packet))) {
      out.failed.push({
        name: packet.data?.entity?.name ?? packet.type,
        error: game.i18n.format('HM-BRIDGE.send-refused', { name: actor.name }),
      });
      continue;
    }
    await sendPacket(api, packet, actor, out);
  }

  if (out.sent) {
    ui.notifications.info(
      game.i18n.format('HM-BRIDGE.sent-to', { n: out.sent, name: actor.name }),
    );
  }
  return out;
}

/** Apply v14 `ChatMessage.applyMode` or v13 `ChatMessage.applyRollMode`. */
function applyRollVisibility(chatData, mode) {
  if (typeof ChatMessage.applyMode === 'function') {
    return ChatMessage.applyMode(chatData, mode) ?? chatData;
  }
  if (typeof ChatMessage.applyRollMode === 'function') {
    return ChatMessage.applyRollMode(chatData, legacyRollMode(mode)) ?? chatData;
  }
  return chatData;
}

/**
 * Attach a real pre-evaluated `Roll` so `message.isRoll` is true, letting Foundry
 * and the active system render roll markup, visibility borders, and private-roll
 * masking natively without re-rolling.
 */
function attachRoll(chatData, rollData) {
  const RollCls = globalThis.Roll;
  if (!rollData || typeof RollCls?.fromData !== 'function') return;

  const canParseFormula =
    typeof RollCls.validate !== 'function' || RollCls.validate(rollData.formula);
  if (canParseFormula) {
    try {
      chatData.rolls = [RollCls.fromData(rollData)];
      // Plain text content lets ChatMessage#renderHTML render through Roll#render.
      chatData.content = String(rollData.total);
      return;
    } catch {
      // Fall through to the numeric-formula roll + HTML card fallback.
    }
  }

  // Site-only syntax (e.g. avg(...), dmax(...)): still attach a valid evaluated
  // Roll so message.isRoll is true (suppressing "To: ..." and masking for players),
  // while keeping our .dice-roll HTML in chatData.content to display the expression.
  try {
    chatData.rolls = [RollCls.fromData({ ...rollData, formula: String(rollData.total) })];
  } catch {
    // Keep the plain HTML card if Roll reconstruction isn't possible.
  }
}

async function sendRoll(data, out) {
  if (data?.rollMode === 'none') return;
  try {
    const { mode, chatData, rollData } = buildRollChatData(data);
    // Speak as the logged-in user without setting OOC style, which adds an inline
    // border-color that overrides system whisper/blind/card border styles.
    if (game.user?.name) chatData.speaker = { alias: game.user.name };
    if (globalThis.CONFIG?.sounds?.dice) {
      chatData.sound = globalThis.CONFIG.sounds.dice;
    }
    attachRoll(chatData, rollData);
    const prepared = applyRollVisibility(chatData, mode);
    await ChatMessage.create(prepared);
    out.sent += 1;
  } catch (err) {
    fail(out, data?.label || data?.dice || 'Roll', err);
  }
}

async function sendPacket(api, { type, data }, actor, out) {
  if (type === 'currency') {
    await sendCurrency(data.currency, actor, out);
  } else if (type === '5etools.lootgen.loot') {
    if (data.currency) await sendCurrency(data.currency, actor, out);
    for (const info of data.entityInfos ?? []) {
      await sendEntity(api, info, actor, out);
    }
  } else {
    await sendEntity(api, data, actor, out);
  }
}

async function sendCurrency(currency, actor, out) {
  try {
    await actor.update({
      'system.currency': addCurrency(actor.system.currency, currency),
    });
    out.sent += 1;
  } catch (err) {
    fail(out, game.i18n.localize('HM-BRIDGE.currency'), err);
  }
}

async function sendEntity(api, { page, entity, options }, actor, out) {
  try {
    const importer = await api.importer.pGetImporter({
      page: entity?.__prop || page,
    });
    if (!importer) throw new Error(game.i18n.format('HM-BRIDGE.err-no-importer', { page }));

    entity._isFromRivet = true;
    const { quantity, ...importOptions } = options ?? {};
    const helper = new api.importer.ActorMultiImportHelper({ actor });
    const importOpts = new api.importer.ImportOpts({
      ...importOptions,
      actor,
      actorMultiImportHelper: helper,
    });
    await importer.pImportEntry(entity, importOpts, { quantity });
    await helper.pDoFinalize();
    out.sent += 1;
  } catch (err) {
    fail(out, entity?.name ?? page, err);
  }
}

function fail(out, name, err) {
  console.error(`foundry-homebrew-bridge | could not send ${name}`, err);
  out.failed.push({ name, error: err?.message ?? String(err) });
}
