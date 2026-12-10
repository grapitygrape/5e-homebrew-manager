/**
 * lib/send.js — who can receive what from the manager's site browser, and how
 * dice rolls turn into Foundry chat messages. Pure, so the manager's tests can
 * import it; the Foundry calls are in ../send.js.
 *
 * Spells aren't special-cased: Neptunium already imports them as scrolls onto
 * group and encounter actors, and as normal spells onto a character.
 */

/** Sending one of these makes a new actor; it can't go in another's inventory. */
const ACTOR_PAGES = new Set(['bestiary.html', 'vehicles.html', 'objects.html']);

/** What a holder can take. A sheet takes these and more. */
const HOLDABLE = new Set(['item', 'spell', 'loot', 'currency']);

/**
 * Actors with a full sheet take anything but another actor; holders take
 * items, loot, coins and spells as scrolls. lib/list-send.js builds its
 * targets from these too, so the two pickers can't disagree.
 */
export const SHEETS = new Set(['character', 'npc', 'merchant']);
export const HOLDERS = new Set(['party', 'group', 'encounter', 'vehicle']);

const KIND_ORDER = ['character', 'npc', 'merchant', 'party', 'group', 'encounter', 'vehicle'];

/** Foundry v14 message mode keys → Foundry v13 `CONST.DICE_ROLL_MODES` values. */
const V13_ROLL_MODES = {
  public: 'publicroll',
  gm: 'gmroll',
  blind: 'blindroll',
  self: 'selfroll',
};

/**
 * @param {{ type: string, page?: string }} packet
 * @returns {'loot'|'currency'|'actor'|'item'|'spell'|'other'}
 */
export function classifyPacket({ type, page }) {
  if (type === '5etools.lootgen.loot') return 'loot';
  if (type === 'currency') return 'currency';
  const name = String(page ?? '').toLowerCase();
  if (ACTOR_PAGES.has(name)) return 'actor';
  if (name === 'items.html') return 'item';
  if (name === 'spells.html') return 'spell';
  return 'other';
}

/**
 * @param {string} kind a target kind from `targetKind`
 * @param {{ type: string, page?: string }} packet
 */
export function canReceive(kind, packet) {
  const what = classifyPacket(packet);
  if (what === 'actor') return false;
  return SHEETS.has(kind) || (HOLDERS.has(kind) && HOLDABLE.has(what));
}

/**
 * dnd5e has no party type: a party is a `group` actor, so call it one if it's
 * the primary party or holds a character. An NPC is a merchant when Item Piles
 * says so (`isMerchant`).
 * @returns {'character'|'npc'|'merchant'|'party'|'group'|'encounter'|'vehicle'|null} null for factions
 */
export function targetKind(actor, primaryPartyId, isMerchant = false) {
  if (actor.type === 'npc') return isMerchant ? 'merchant' : 'npc';
  if (['character', 'encounter', 'vehicle'].includes(actor.type)) return actor.type;
  if (actor.type !== 'group') return null;
  const isParty =
    actor.id === primaryPartyId || actor.system?.playerCharacters?.length > 0;
  return isParty ? 'party' : 'group';
}

/**
 * The menu's entries: by kind, then name, with the primary party first.
 * @param {Iterable<object>} actors world actors
 * @param {string|null} primaryPartyId
 * @param {{ type: string, page?: string }[]} packets what's being sent
 * @param {(actor: object) => boolean} [isMerchant] Item Piles' check
 */
export function buildTargets(actors, primaryPartyId, packets, isMerchant = () => false) {
  const targets = [];
  for (const actor of actors) {
    const kind = targetKind(actor, primaryPartyId, isMerchant(actor));
    if (!kind) continue;
    targets.push({
      uuid: actor.uuid,
      name: actor.name,
      kind,
      // Worlds often hold several actors with one name.
      folder: actor.folder?.name ?? '',
      blocked: !packets.every((p) => canReceive(kind, p)),
      isPrimary: actor.id === primaryPartyId,
    });
  }
  return targets
    .sort(
      (a, b) =>
        KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind) ||
        Number(b.isPrimary) - Number(a.isPrimary) ||
        a.name.localeCompare(b.name),
    )
    .map(({ isPrimary, ...target }) => target);
}

/** What an actor holds once `incoming` is added. Coins it doesn't get are left alone. */
export function addCurrency(existing, incoming) {
  const out = { ...existing };
  for (const [coin, amount] of Object.entries(incoming ?? {})) {
    out[coin] = (out[coin] ?? 0) + amount;
  }
  return out;
}

/**
 * Normalise a roll packet's mode to one of Foundry v14's chat message modes.
 * @param {unknown} mode
 * @returns {'public'|'gm'|'blind'|'self'}
 */
export function normalizeRollMode(mode) {
  return Object.hasOwn(V13_ROLL_MODES, mode)
    ? /** @type {'public'|'gm'|'blind'|'self'} */ (mode)
    : 'public';
}

/**
 * Map a v14 chat message mode to Foundry v13's rollMode string.
 * @param {unknown} mode
 * @returns {'publicroll'|'gmroll'|'blindroll'|'selfroll'}
 */
export function legacyRollMode(mode) {
  return V13_ROLL_MODES[normalizeRollMode(mode)];
}

/**
 * Build a pre-evaluated Foundry `Roll.fromData()` payload that preserves the
 * site's exact formula and rolled total without re-rolling in Foundry.
 * Returns `null` when the roll result is not numeric.
 * @param {unknown} formula
 * @param {unknown} result
 */
export function buildRollData(formula, result) {
  const raw = typeof result === 'string' ? result.trim() : result;
  if (raw == null || raw === '' || typeof raw === 'boolean') return null;
  const num = Number(raw);
  if (!Number.isFinite(num)) return null;
  const expr = String(formula ?? '').trim() || String(num);
  return {
    class: 'Roll',
    options: {},
    dice: [],
    formula: expr,
    terms: [{ class: 'NumericTerm', options: {}, evaluated: true, number: num }],
    total: num,
    evaluated: true,
  };
}

function escapeHtml(text) {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** Strip markup (e.g. links from 5etools table rolls) while preserving literal `<` comparisons. */
function plainText(text) {
  return String(text ?? '')
    .replace(/<\/?[a-z][^>]*>/gi, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#0*39;|&apos;/gi, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Turn a site dice-roll packet's `data` into the Foundry `ChatMessage` data,
 * normalised visibility mode, and optional pre-evaluated `Roll` payload.
 * `chatData.content` carries a `.dice-roll` fallback card for non-numeric
 * results or 5etools-only expressions that Foundry's Roll parser rejects.
 * @param {{ dice?: string, result?: number|string, rolledBy?: string, label?: string, rollMode?: string }} [data]
 * @returns {{ mode: 'public'|'gm'|'blind'|'self', chatData: { content: string, flavor?: string }, rollData: ReturnType<typeof buildRollData> }}
 */
export function buildRollChatData(data) {
  const mode = normalizeRollMode(data?.rollMode);
  const rawWho = plainText(data?.rolledBy);
  // The site's dice roller labels freehand input rolls as "Anon".
  const who = rawWho && rawWho !== 'Anon' ? rawWho : '';
  const label = plainText(data?.label);

  const parts = [];
  if (who) parts.push(who);
  if (label && label.toLowerCase() !== who.toLowerCase()) parts.push(label);
  const flavor = parts.join(' \u2014 ');

  const rawFormula = String(data?.dice ?? '').trim();
  const formula = escapeHtml(rawFormula);
  const total = escapeHtml(data?.result != null ? String(data.result) : '');
  const content =
    `<div class="dice-roll"><div class="dice-result">` +
    `${formula ? `<div class="dice-formula">${formula}</div>` : ''}` +
    `<h4 class="dice-total">${total}</h4>` +
    `</div></div>`;

  /** @type {{ content: string, flavor?: string }} */
  const chatData = { content };
  if (flavor) chatData.flavor = escapeHtml(flavor);
  return { mode, chatData, rollData: buildRollData(rawFormula, data?.result) };
}
