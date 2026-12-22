/**
 * §395 : « Lancer sans DAS » — une utilisation passe par dnd5e seul, et tout ce qui en découle jusqu'à sa fin (décision de
 * l'utilisateur, 2026-11-07 : zone qui dure, concentration, effets, cartes, jets). MJ et joueurs, par le menu du clic droit d'un objet
 * de la fiche (ui/item-menu.mjs) ou d'une case de la barre d'une interface voisine (`api.vanilla.use`).
 *
 * Le routeur saute toutes les inscriptions non `always` d'un hook dont les arguments viennent d'une telle action
 * (adapter/table/vanilla-state.mjs, `concernsVanilla`). Ce fichier pose le marqueur là où dnd5e ne garde pas de lien vers la carte :
 *  - la configuration d'utilisation porte `{ "dnd5e-combat": { vanilla: true } }` (posée par `useWithoutDas`) ; au
 *    `dnd5e.preUseActivity`, la carte d'utilisation reçoit le drapeau (`messageConfig.data.flags`) et l'activité est notée sur ce client ;
 *  - l'effet de concentration (`dnd5e.preBeginConcentrating`, actor.mjs:1104 : les données de l'effet), la zone posée
 *    (`preCreateRegion` / `preCreateMeasuredTemplate` : `flags.dnd5e.activity`, `origin`, `item`) et la créature invoquée
 *    (`dnd5e.preSummonToken` : `tokenUpdates`) reçoivent le drapeau tant que l'activité est notée.
 * Ces inscriptions sont `always` (elles marquent même quand la suite du hook se tait) et `marks` (les suivantes relisent l'état).
 *
 * The world's "without DAS" list (world setting `withoutDas`, core/content/vanilla-list.mjs): dnd5e identifiers whose items ALWAYS go that
 * way, for the GM and the players, whoever uses them and from wherever (sheet, bar, click, macro) — `onPreUse` marks the use itself
 * when the item is listed, and everything above follows. Their passive rules are cut where content is read (adapter/content/content.mjs
 * `contentOf`). Managed through `api.vanilla` (`list`, `listed`, `add`, `remove`); the hook `dnd5e-combat.withoutDasList` tells
 * every client the list changed.
 */

import { MODULE_ID } from "../../constants.mjs";
import { route } from "../router.mjs";
import { log, loc, locEsc, say } from "../shared.mjs";
import { markPending, clearPending, isPending, isVanilla } from "../../adapter/table/vanilla-state.mjs";
import { WITHOUT_DAS_SETTING, withoutDasList, forgetWithoutDasList, writeWithoutDasList } from "../../adapter/content/vanilla-list.mjs";
import { identifierOf, withoutDasOf } from "../../adapter/content/content.mjs";
import { addToList, removeFromList } from "../../core/content/vanilla-list.mjs";

const FLAG = `flags.${MODULE_ID}.vanilla`;
const LISTED_FLAG = `flags.${MODULE_ID}.vanillaListed`;

/** Whether this use card was made by an item that was on the world's "without DAS" list at the time (§635). */
export const usedFromList = message => message?.flags?.[MODULE_ID]?.vanillaListed === true;

/**
 * Utilise un objet ou une activité par dnd5e seul (§395). Un objet à plusieurs activités ouvre le choix de dnd5e.
 * @param {Item|object} subject  Item5e ou activité.
 * @param {object} [options]
 * @param {Event} [options.event]  L'évènement d'origine (Alt / Ctrl lus par dnd5e : avantage / désavantage).
 */
export async function useWithoutDas(subject, { event=null }={}) {
  if ( !subject?.use ) return null;
  log(`${subject.name ?? subject.item?.name}: used without DAS (dnd5e alone)`);
  // §611: marked before dnd5e's activity choice opens, so the engine leaves that choice to the player (runtime/engine/activity-choice.mjs).
  markPending([subject.uuid]);
  return subject.use({ event, [MODULE_ID]: { vanilla: true } }, {}, { data: { flags: { [MODULE_ID]: { vanilla: true } } } });
}

function onPreUse(activity, usageConfig, _dialogConfig, messageConfig) {
  const uuids = [activity?.uuid, activity?.item?.uuid];
  // An item on the world's list: this use is marked here, as the "Use without DAS" entry would have marked it.
  const listed = !!usageConfig && withoutDasOf(activity?.item);
  if ( listed && !usageConfig[MODULE_ID]?.vanilla ) {
    usageConfig[MODULE_ID] = { ...usageConfig[MODULE_ID], vanilla: true };
    log(`${activity.item.name}: on the world's "without DAS" list — used by dnd5e alone`);
  }
  if ( !usageConfig?.[MODULE_ID]?.vanilla ) { clearPending(uuids); return; }
  markPending(uuids);
  if ( messageConfig ) foundry.utils.setProperty(messageConfig, `data.${FLAG}`, true);
  // §635: the card remembers the use went that way because of the list (not a one-off "Use without DAS"): its pill, ui/vanilla-mark.mjs.
  if ( messageConfig && listed ) foundry.utils.setProperty(messageConfig, `data.${LISTED_FLAG}`, true);
}

function onPreConcentrate(_actor, _item, effectData, activity) {
  if ( effectData && isPending(activity?.uuid) ) foundry.utils.setProperty(effectData, FLAG, true);
}

/** Une zone ou un gabarit créés par ce client pour une activité lancée sans DAS. */
function onPreCreatePlaced(doc, _data, _options, userId) {
  if ( userId !== game.user.id ) return;
  const f = doc.flags?.dnd5e ?? {};
  if ( [f.activity, f.origin, f.item].some(u => isPending(u)) ) doc.updateSource({ [FLAG]: true });
}

/** dnd5e makes the token's data from `actor`, `placement`, `tokenUpdates` and `actorUpdates` alone (summon.mjs, `getTokenData`): the rest of `config` is lost. */
function onPreSummonToken(activity, _profile, config) {
  if ( isPending(activity?.uuid) ) config.tokenUpdates[FLAG] = true;
}

/** The identifiers designated by items or identifiers, each once; what designates nothing is kept as it is (it will be refused). */
const identifiersOf = subjects => [...new Set([subjects].flat().map(s => ((s && (typeof s === "object")) ? identifierOf(s).id : s)))];

/** The engine's own basic actions (their items carry the module's prefix): they are the engine, they cannot be listed. */
const reserved = id => id.startsWith(`${MODULE_ID}-`);

/** Whether this item can be put on the list: it has an identifier, and is not one of the engine's own actions. */
export function listableWithoutDas(item) {
  const id = item ? identifierOf(item).id : null;
  return !!id && !reserved(id);
}

/** One line in the chat, seen by the whole table: which items changed side. */
function announce(key, ids, names) {
  if ( !ids.length ) return;
  const label = id => names.get(id) ?? id;
  say({ alias: loc("SansDAS.Liste.Titre") }, locEsc(key, { items: ids.map(label).join(", ") }), { withoutDasList: true });
}

/** The name an item gave to each identifier it designated: what the table reads, where an identifier means nothing to players. */
function namesOf(subjects) {
  const names = new Map();
  for ( const s of [subjects].flat() ) if ( s && (typeof s === "object") && s.name ) names.set(identifierOf(s).id, s.name);
  return names;
}

/**
 * Puts items on the world's "without DAS" list: from now on every item read under these identifiers is used by dnd5e alone and
 * the engine reads no rule for it. GM only.
 * @param {Item|string|Array<Item|string>} subjects  Items, or dnd5e identifiers.
 * @param {object} [options]
 * @param {boolean} [options.announce=true]  A chat line seen by the whole table.
 * @returns {Promise<{list: string[], added: string[], refused: Array<{id: unknown, reason: "invalid"|"reserved"}>}>}
 */
export async function addWithoutDas(subjects, { announce: tell=true }={}) {
  if ( !game.user.isGM ) throw new Error(`${MODULE_ID} | vanilla.add: only a GM changes the "without DAS" list`);
  const result = addToList(withoutDasList(), identifiersOf(subjects), reserved);
  if ( result.added.length ) {
    await writeWithoutDasList(result.list);
    log(`"without DAS" list: added ${result.added.join(", ")}`);
    if ( tell ) announce("SansDAS.Liste.Ajoute", result.added, namesOf(subjects));
  }
  return result;
}

/**
 * Takes items off the world's "without DAS" list: DAS automates them again. GM only.
 * @param {Item|string|Array<Item|string>} subjects  Items, or dnd5e identifiers.
 * @param {object} [options]
 * @param {boolean} [options.announce=true]  A chat line seen by the whole table.
 * @returns {Promise<{list: string[], removed: string[]}>}
 */
export async function removeWithoutDas(subjects, { announce: tell=true }={}) {
  if ( !game.user.isGM ) throw new Error(`${MODULE_ID} | vanilla.remove: only a GM changes the "without DAS" list`);
  const result = removeFromList(withoutDasList(), identifiersOf(subjects));
  if ( result.removed.length ) {
    await writeWithoutDasList(result.list);
    log(`"without DAS" list: removed ${result.removed.join(", ")}`);
    if ( tell ) announce("SansDAS.Liste.Retire", result.removed, namesOf(subjects));
  }
  return result;
}

/** The hook every client gets when the list changes: `(identifiers: string[])`. */
export const WITHOUT_DAS_HOOK = `${MODULE_ID}.withoutDasList`;

export const vanillaApi = Object.freeze({
  use: useWithoutDas,
  is: isVanilla,
  /** `list()`: the dnd5e identifiers on the world's "without DAS" list, sorted. */
  list: withoutDasList,
  /** `listed(itemOrIdentifier)`: is this item (or this identifier) on the list — always used by dnd5e alone, no rule read? */
  listed: withoutDasOf,
  /** `add(itemsOrIdentifiers, { announce? })`: GM only. `{ list, added, refused }`. */
  add: addWithoutDas,
  /** `remove(itemsOrIdentifiers, { announce? })`: GM only. `{ list, removed }`. */
  remove: removeWithoutDas
});

export function registerVanilla() {
  // `onChange`: on every client when the GM writes the list — what was read of it is forgotten, and who shows it is told.
  game.settings.register(MODULE_ID, WITHOUT_DAS_SETTING, { scope: "world", config: false, type: Array, default: [],
    onChange: () => {
      forgetWithoutDasList();
      Hooks.callAll(WITHOUT_DAS_HOOK, withoutDasList());
      // What an aura gave from a listed item falls now (and comes back when it is taken off), without waiting for a token to move.
      Hooks.callAll(`${MODULE_ID}.refreshAuras`);
    } });
  const opts = label => ({ always: true, marks: true, label: `without DAS: ${label}` });
  route("dnd5e.preUseActivity", onPreUse, opts("usage not marked"));
  route("dnd5e.preBeginConcentrating", onPreConcentrate, opts("concentration not marked"));
  route("preCreateRegion", onPreCreatePlaced, opts("region not marked"));
  route("preCreateMeasuredTemplate", onPreCreatePlaced, opts("template not marked"));
  route("dnd5e.preSummonToken", onPreSummonToken, opts("summon not marked"));
}
