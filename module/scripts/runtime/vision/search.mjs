/**
 * Chercher (Search, SPEC §16.49, règles 2024), sur le client de celui qui cherche — comme la Furtivité (runtime/vision/hide.mjs),
 * c'est lui qui lance le dé :
 *  - l'item Chercher utilisé : les créatures cachées hostiles de la scène sont jugées (adapter/vision/search.mjs) ; un test de
 *    Sagesse (Perception), au Désavantage si l'une d'elles est en zone légèrement obscurcie pour lui (core/vision/search.mjs) ;
 *  - une créature trouvée cesse d'être cachée (« si un ennemi vous trouve ») : son effet de Furtivité est retiré — par le MJ
 *    actif quand elle n'appartient pas à celui qui cherche.
 * The roll is hidden from every player (VIS-175): « ? » on the searcher's card, the total for the GMs only (adapter/rolls/hidden-roll.mjs).
 * Before the roll, « Search: add a die? » when the character has something to spend (VIS-177 to VIS-182, runtime/vision/search-die.mjs).
 * A neighbour may make the roll wait for its own bar (hook `dnd5e-combat.beforeSearch`, VIS-112 to VIS-114): interrupted, no roll.
 * One that finds something with the same roll says so (hook `dnd5e-combat.searched`, VIS-115): the engine then does not say « finds nothing ».
 * Chercher un objet ou un indice reste au MJ : le test est lancé de toute façon.
 */

import { MODULE_ID } from "../../constants.mjs";
import { actsFor, needsCheck } from "../../core/engine/requests.mjs";
import { basicActionOf } from "../../adapter/turn/basics.mjs";
import { hiddenEffectsOf } from "../../adapter/vision/hide.mjs";
import { searchCandidates, perceptionRollParts, hiddenDcOf } from "../../adapter/vision/search.mjs";
import { areEnemies } from "../../adapter/table/factions.mjs";
import { usageTokenOf } from "../../adapter/turn/turn.mjs";
import { isHiddenRoll } from "../../adapter/rolls/hidden-roll.mjs";
import { searchRollMode, searchVerdicts, searchBonuses } from "../../core/vision/search.mjs";
import { wornOrNotEquipment } from "../../adapter/engine/triggers.mjs";
import { contentOf } from "../../adapter/content/content.mjs";
import { route } from "../router.mjs";
import { log, loc, notice, viaOwnerOrGM, rolledAndShown } from "../shared.mjs";
import { spendItemUses } from "../../adapter/turn/uses.mjs";
import { askSearchDie, registerSearchDie, rollSearchCheck } from "./search-die.mjs";

export const SEARCH_QUERY = `${MODULE_ID}.search`;

async function removeHiding(targetUuid, searcherUuid=null, user=null) {
  const target = await fromUuid(targetUuid);
  // §472 : d'un joueur, seulement un ennemi caché de son propre fouilleur, sur la même scène (refus de sécurité, non forçable).
  if ( needsCheck(user) ) {
    const searcher = searcherUuid ? await fromUuid(searcherUuid) : null;
    if ( !searcher?.actor || !target?.actor || !actsFor(user, searcher.actor) || (searcher.parent !== target.parent)
      || !areEnemies(searcher, target) || (hiddenDcOf(target.actor) === null) ) {
      console.warn(`${MODULE_ID} | search query from ${user.name} refused: ${target?.name ?? targetUuid} is not a hidden enemy of their searcher`);
      return 0;
    }
  }
  const actor = target?.actor;
  const ids = hiddenEffectsOf(actor).map(e => e.id);
  if ( ids.length ) await actor.deleteEmbeddedDocuments("ActiveEffect", ids);
  return ids.length;
}

async function reveal(token, searcher) {
  return viaOwnerOrGM(!!token.actor?.isOwner, SEARCH_QUERY, ({ target, searcher: by }) => removeHiding(target, by),
    { target: token.uuid, searcher: searcher?.uuid ?? null }, { fallback: 0 });
}

/** The actors whose Search is waiting on this client (UUID): one search at a time (VIS-114). */
const waiting = new Set();

/**
 * Lets the neighbours delay the roll (VIS-112). False: interrupted, or the searcher's token is gone (VIS-113).
 * @param {Actor} actor
 * @param {TokenDocument} searcher
 * @returns {Promise<boolean>}
 */
async function waitForNeighbours(actor, searcher) {
  const waits = [];
  // On the searcher's client, once the Search action is used and before its Perception roll (in or out of combat): `({ actor, token, waits })` — `token` the searcher's TokenDocument. A neighbour whose search takes time pushes a promise into `waits`, synchronously; the roll comes when all have settled. One that resolves to `false` cancels the Search (no roll, no `searched`): the neighbour tells the player why. Each promise must settle.
  Hooks.callAll(`${MODULE_ID}.beforeSearch`, { actor, token: searcher, waits });
  if ( !waits.length ) return true;
  const ended = await Promise.allSettled(waits);
  for ( const e of ended ) if ( e.status === "rejected" ) log("search: a neighbour's wait failed, the roll is made", e.reason);
  if ( ended.some(e => e.value === false) ) { log(`search: ${actor.name} interrupted, no roll`); return false; }
  return searcher.parent?.tokens.has(searcher.id) === true;
}

/**
 * How long « finds nothing » waits for the neighbours' answers. One that asks a GM's client may have to be patient (Loot & Trade: 90
 * seconds); past this, one that never answers counts as nothing found, and the searcher is told.
 */
const NEIGHBOURS_WAIT_MS = 100000;

/**
 * Did a neighbour find something with this roll (VIS-115)? Only `true` says so: a failure, any other answer or none in time counts as
 * nothing found.
 * @param {Promise<boolean>[]} alsoFound
 * @returns {Promise<boolean>}
 */
async function foundByNeighbours(alsoFound) {
  let timer;
  const late = new Promise(resolve => { timer = setTimeout(resolve, NEIGHBOURS_WAIT_MS, false); });
  const answers = await Promise.allSettled(alsoFound.map(answer => Promise.race([answer, late])));
  clearTimeout(timer);
  for ( const a of answers ) if ( a.status === "rejected" ) log("search: a neighbour's answer failed, counted as nothing found", a.reason);
  return answers.some(a => a.value === true);
}

async function onPostUse(activity) {
  if ( basicActionOf(activity.item) !== "search" ) return;
  const actor = activity.actor;
  const searcher = usageTokenOf(activity);
  if ( !actor || !searcher ) return;
  if ( waiting.has(actor.uuid) ) { ui.notifications.info(loc("Chercher.EnCours", { name: actor.name })); return; }
  waiting.add(actor.uuid);
  let die = null;
  try {
    if ( !(await waitForNeighbours(actor, searcher)) ) return;
    die = await askSearchDie(actor);   // VIS-177: once nothing can interrupt the search any more, before every roll
  } finally { waiting.delete(actor.uuid); }
  const candidates = searchCandidates(searcher);
  const mode = searchRollMode(candidates);
  // §94 : ce que les traits ajoutent à la fouille — un dé (Guetteurs), l'Avantage (Œil vif, une utilisation de l'item s'il en reste).
  // Un objet (Yeux de l'aigle, Robe aux yeux) ne compte que porté, et harmonisé s'il l'exige.
  const { parts, keen } = searchBonuses(actor.items.map(i => ({ item: i, rule: contentOf(i).entry?.searchBonus ?? null,
    counts: wornOrNotEquipment(i), usesMax: i.system.uses?.max, usesLeft: i.system.uses?.value })));
  // §252 : le verdict attend la fin des dés 3D, puis se voit et s'entend chez tous.
  const checked = await rolledAndShown(() => rollSearchCheck(actor, "prc", die, { parts, card: true,
    config: { disadvantage: mode === "disadvantage", ...(keen ? { advantage: true } : {}) } }));
  if ( !checked ) return;
  const { roll } = checked;
  const verdicts = searchVerdicts(candidates, perceptionRollParts(roll));
  const byId = new Map(candidates.map(c => [c.id, c.token]));
  log(`search: ${actor.name} (${roll.total}, ${mode}) - `
    + (verdicts.map(v => `${byId.get(v.id)?.name} DC ${v.dc}: ${v.found ? "found" : "no"} (${v.reason}${v.total !== undefined ? ` ${v.total}` : ""})`).join("; ") || "no hidden creature"));
  const found = verdicts.filter(v => v.found).map(v => byId.get(v.id)).filter(Boolean);
  // Œil vif : « si le test échoue, l'utilisation n'est pas dépensée ».
  if ( keen && found.length && Number(keen.item.system.uses?.max) ) await spendItemUses(keen.item);
  if ( parts.length || keen ) log(`search: ${[...parts, ...(keen ? [`Advantage (${keen.item.name})`] : [])].join(", ")}`);
  for ( const token of found ) {
    await reveal(token, searcher);
    notice(token, { key: "Chercher.Trouve" }, "ended", { all: true, sound: null });
  }
  const alsoFound = [];
  // Core#327: on the searcher's client, after the Perception roll of the Search action (in or out of combat) and its verdicts: `({ actor, token, roll, total, found, alsoFound, die })` — `die`: what the player chose to add to this search (VIS-177), already in `total`, or null: `{ kind, label, formula, total, before }` (`before`: the Perception total without it), to hand to `api.searchDie.roll` for every other roll of this search; never shown to a player. `token` the searcher's TokenDocument, `found` the creature tokens found. A neighbour judges what else this same total finds (objects, traps, secret doors); no second roll. Read only, except `alsoFound`: that neighbour pushes a promise into it, synchronously, resolved to `true` once it has found something and told the player. When no creature is found, « finds nothing » waits for these answers and is not said if one is `true`. Each promise must settle (after 100 seconds the line is said anyway), and must not say that something was missed.
  Hooks.callAll(`${MODULE_ID}.searched`, { actor, token: searcher, roll, total: roll.total, found, alsoFound, die: die && { ...die, before: checked.before } });
  const elsewhere = foundByNeighbours(alsoFound);   // listened to in every case: an answer that fails is always caught
  if ( !found.length && await elsewhere ) { log(`search: ${actor.name}, no creature, but a neighbour found something`); return; }
  notice(searcher, { key: found.length ? "Retour.Action.Trouve" : "Retour.Action.Rien" }, found.length ? "gain" : "ended",
    { all: true, action: "search", outcome: found.length ? "success" : "failure" });
  if ( found.length ) ui.notifications.info(loc("Chercher.Trouves", { name: actor.name, names: found.map(t => t.name).join(", ") }));
  else ui.notifications.info(loc("Chercher.Rien", { name: actor.name }));
}

/**
 * VIS-175, 3D dice: Dice So Nice shows a player no dice for a hidden roll, or blank ones, unless the world turned off its « hide on
 * secret rolls » setting — then the real faces. On a client that may not read the Search roll, its dice are always blank
 * (`context.roll.ghost`, read after this hook: module/throw/ThrowPipeline.js `showForRoll`, 6.4.5).
 */
function blankDice(messageId, context) {
  const message = game.messages.get(messageId);
  const dice = context?.dsnRoll ?? context?.roll;
  if ( dice && message && !message.isContentVisible && message.rolls.some(isHiddenRoll) ) dice.ghost = true;
}

export function registerSearch() {
  route("diceSoNiceRollStart", blankDice, { always: true, label: "search: 3D dice not hidden from a player" });
  registerSearchDie();
  CONFIG.queries[SEARCH_QUERY] = ({ target, searcher=null }={}, { user=null }={}) => removeHiding(target, searcher, user);
  route("dnd5e.postUseActivity", activity => { onPostUse(activity).catch(err => console.error(`${MODULE_ID} | search`, err)); },
    { label: "search" });
}
