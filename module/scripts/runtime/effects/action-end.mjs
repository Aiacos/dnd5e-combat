/**
 * Une action met fin à un effet (SPEC §43.2, contenu `actionEnds`).
 *
 *  - Le porteur : par « S'échapper » (action de base, menu de son propre token — runtime/attack/grapple.mjs les ajoute à ce dont on
 *    s'échappe). `roll: "check"` : le test de l'item, comme une entrave ; `roll: "save"` : la sauvegarde du sort rejouée
 *    (carte de sauvegarde répétée : réussie, l'effet tombe) ; sans jet : l'effet tombe.
 *  - Une autre créature : par le menu contextuel du porteur (« Réveiller », « Libérer ») — elle vient au contact, y laisse son
 *    action, fait le test s'il y en a un.
 * L'effet d'une autre créature ne se retire pas depuis le client d'un joueur, et une carte de sauvegarde répétée se joue chez
 * le MJ : le MJ actif fait le geste (requête du cœur), après avoir relu la règle dans le contenu.
 */

import { MODULE_ID } from "../../constants.mjs";
import { actsFor, needsCheck } from "../../core/engine/requests.mjs";
import { checkUse, spendUse } from "../../core/turn/turn.mjs";
import { actionEndingsOf } from "../../adapter/effects/action-end.mjs";
import { resaveAgainst } from "../../adapter/areas/areas.mjs";
import { tokenOf } from "../../adapter/engine/facts.mjs";
import { setStatus } from "../../adapter/effects/conditions.mjs";
import { combatantFor, readBudget, writeBudget, isOwnTurn } from "../../adapter/turn/turn.mjs";
import { joinToken } from "../engine/actions.mjs";
import { saveActivityOf } from "../engine/triggers.mjs";
import { log, loc, locEsc, notice, rolledAndShown, say, viaActiveGM } from "../shared.mjs";
import { shownName } from "../table/shown-name.mjs";
import { askAnyway } from "../turn/turn.mjs";
import { askChoice } from "../../adapter/engine/choices.mjs";
import { concentrationOn } from "../../adapter/summons/summons.mjs";
import { route } from "../router.mjs";
import { enqueue } from "../queue.mjs";

export const ACTION_END_QUERY = `${MODULE_ID}.actionEnd`;

/** MJ actif : l'effet tombe, ou sa sauvegarde est rejouée. La règle est relue ici — un client ne fait pas tomber n'importe quoi. */
async function handleActionEnd({ effect: uuid }, { user=null }={}) {
  const effect = await fromUuid(uuid ?? "");
  const actor = effect?.parent;
  if ( actor?.documentName !== "Actor" ) return false;
  const own = actionEndingsOf(actor, "bearer").find(e => e.effect === effect);
  const ending = own ?? actionEndingsOf(actor, "other").find(e => e.effect === effect);
  if ( !ending ) return false;
  // §472 : d'un joueur, le porteur met fin à son propre effet ; un autre doit avoir une créature à lui sur la même scène.
  if ( needsCheck(user) ) {
    const scene = tokenOf(actor)?.parent ?? null;
    const allowed = (own && actsFor(user, actor))
      || (!own && !!scene && scene.tokens.some(t => t.actor && (t.actor !== actor) && actsFor(user, t.actor)));
    if ( !allowed ) { console.warn(`${MODULE_ID} | actionEnd query from ${user.name} refused: ${effect.name} on ${actor.name} is not theirs to end`); return false; }
  }
  const token = tokenOf(actor);
  if ( ending.rule.roll === "save" ) {
    const origin = await fromUuid(effect.system?.origin?.activity ?? "");
    const activity = saveActivityOf(origin ?? ending.item.system.activities?.find?.(a => a.type === "save") ?? null);
    if ( (activity?.type !== "save") || !token ) { log(`${ending.item.name}: saving throw as an action impossible (save activity or token not found)`); return false; }
    log(`${ending.item.name}: ${actor.name} repeats the saving throw (action)`);
    await resaveAgainst(effect, activity, token, "action");
    return true;
  }
  log(`${ending.item.name}: "${effect.name}" ends on ${actor.name} (action)`);
  if ( token ) notice(token, effect.name, "effectOff");
  await effect.delete();
  // §49 : « en vous infligeant l'état À terre et en vous roulant par terre » (feu grégeois).
  if ( ending.rule.status ) await setStatus(actor, ending.rule.status, true);
  // §288 : « elle s'évade et le sort prend fin » (Dédale) — la concentration du lanceur sur l'item.
  if ( ending.rule.spell ) {
    const concentration = concentrationOn(ending.item);
    if ( concentration ) await ending.item.actor.endConcentration(concentration);
  }
  return true;
}

function askExecutor(effect) {
  return viaActiveGM(ACTION_END_QUERY, handleActionEnd, { effect: effect.uuid }, { noGm: "Fin.SansMJ", fallback: false });
}

/** Les effets du porteur qu'il fait cesser lui-même par une action. */
export const ownEndingsOf = actor => actionEndingsOf(actor, "bearer");

/** Les effets de `target` (TokenDocument) qu'une autre créature fait cesser par une action. */
export const endingsOn = target => actionEndingsOf(target?.actor, "other");

/**
 * Le porteur met fin à son effet — sauvegarde rejouée, ou fin sans jet. L'action est déjà payée (action de base « S'échapper »,
 * ou budget débité pour un PNJ : runtime/attack/grapple.mjs). Le test d'un `roll: "check"` passe par l'évasion d'une entrave.
 * @returns {Promise<boolean>}  Le geste a-t-il été fait (pas : l'effet est-il tombé — une sauvegarde reste à jouer) ?
 */
export async function endOwn(ending) {
  return (await askExecutor(ending.effect)) === true;
}

/** Paie l'action de `token` en combat ; false (et la raison dite) si elle n'est pas disponible. Le MJ n'est jamais retenu. */
export async function payAction(token) {
  const combatant = combatantFor(token.actor);
  if ( !combatant ) return true;
  const request = { cost: "action", weaponAttack: false, usesSpellSlot: false };
  const before = readBudget(combatant);
  const own = isOwnTurn(combatant);
  const issues = checkUse(before, request, { isOwnTurn: own });
  // §412 (issue #44, lot 5) : pas de refus sec — la fenêtre de légalité ; forcée, l'action est prise quand même (le MJ prévenu).
  if ( issues.length && !game.user.isGM
    && !(await askAnyway(loc("Force.TitreAction", { name: token.name }), issues.map(i => loc(`Souci.${i}`)), { actor: token.actor, token })) ) return false;
  await writeBudget(combatant, spendUse(before, request, { isOwnTurn: own, attacksPerAction: 1 }));
  return true;
}

/**
 * `token` met fin à un effet de `target` : il vient au contact, y laisse son action, fait le test s'il y en a un.
 * @returns {Promise<boolean>}  L'effet est-il tombé ?
 */
export async function endFor(token, target, ending) {
  const near = await joinToken(token, target);
  if ( !near.arrived ) { notice(token, loc("Fin.TropLoin", { name: shownName(target) })); return false; }
  if ( !(await payAction(token)) ) return false;
  if ( ending.check ) {
    const { ability, skill, dc } = ending.check;
    const rolls = skill
      ? await token.actor.rollSkill({ skill, ...(ability ? { ability } : {}), target: dc }, { configure: false })
      : await token.actor.rollAbilityCheck({ ability, target: dc }, { configure: false });
    const total = rolls?.[0]?.total;
    if ( !Number.isFinite(total) ) return false;
    log(`${token.name} ${total >= dc ? "frees" : "fails to free"} ${target.name} from ${ending.item.name} (${total} vs DC ${dc})`);
    if ( total < dc ) { ui.notifications.info(loc("Fin.Rate", { name: token.name, target: target.name, source: ending.item.name })); return false; }
  }
  const done = (await askExecutor(ending.effect)) === true;
  if ( done ) log(`${token.name} ends ${ending.item.name} on ${target.name}`);
  return done;
}

/**
 * §288 : au début de son tour, le porteur d'un effet `turnStart` (Dédale : banni, son token caché ne s'offre plus au clic) se voit
 * proposer l'action qui y met fin — chez son joueur, sinon chez le MJ. Oui : l'action payée, le test de l'item (`check`), réussi, l'effet
 * tombe (et le sort avec, `spell`). Carte et texte flottant pour tous. MJ actif.
 */
async function offerAtTurnStart(combatant) {
  const actor = combatant?.actor;
  const endings = ownEndingsOf(actor).filter(e => e.rule.turnStart && e.check);
  for ( const ending of endings ) {
    const { ability, skill, dc } = ending.check;
    const what = skill ? (CONFIG.DND5E.skills[skill]?.label ?? skill) : (CONFIG.DND5E.abilities[ability]?.label ?? ability);
    const answer = await askChoice(actor, { actor: actor.uuid, item: ending.item.name,
      prompt: loc("Fin.Etude.Question", { item: ending.item.name, check: what, dc }),
      options: [{ id: "yes", label: loc("Fin.Etude.Oui") }, { id: "no", label: loc("Fin.Etude.Non") }] });
    if ( answer?.id !== "yes" ) continue;
    const budget = readBudget(combatant);
    if ( budget ) await writeBudget(combatant, spendUse(budget, { cost: "action", weaponAttack: false, usesSpellSlot: false }, { isOwnTurn: true, attacksPerAction: 1 }));
    const rolls = await rolledAndShown(() => skill
      ? actor.rollSkill({ skill, ...(ability ? { ability } : {}), target: dc }, { configure: false })
      : actor.rollAbilityCheck({ ability, target: dc }, { configure: false }));
    const total = rolls?.[0]?.total;
    const success = Number.isFinite(total) && (total >= dc);
    log(`${ending.item.name}: ${actor.name} studies (${total} vs DC ${dc}) — ${success ? "escapes" : "stays"}`);
    await say({ actor }, locEsc(success ? "Fin.Etude.Reussie" : "Fin.Etude.Ratee", { name: actor.name, item: ending.item.name, total, dc }),
      { actionEnd: { item: ending.item.name, total, dc, success } });
    if ( success ) await handleActionEnd({ effect: ending.effect.uuid });
    return;
  }
}

export function registerActionEnd() {
  CONFIG.queries[ACTION_END_QUERY] = handleActionEnd;
  route("combatTurnChange", (combat, prior, current) => {
    const started = combat.combatants.get(current?.combatantId);
    if ( started?.actor ) return enqueue(`actionEnd:${started.actor.uuid}`, () => offerAtTurnStart(started));
  }, { executor: true, label: "study to escape: not offered" });
}
