/**
 * Le Moine (SPEC §24) : ce qui suit un coup. Sur le MJ actif, une fois l'attaque résolue et ses dégâts appliqués
 * (`dnd5e-combat.resolution`) :
 *  - Frappe étourdissante : une fois par tour, après un coup d'une arme de moine ou d'une frappe à mains nues, s'il reste un point
 *    de concentration, la question au moine (`askChoice` : le joueur, sinon le MJ) ; oui : le point dépensé, la sauvegarde de
 *    Constitution de l'item jouée sur la cible (Étourdi sur un échec ; ralentie et l'attaque suivante contre elle avec l'Avantage
 *    sur une réussite — contenu `savedEffects`, `effectEnds`) ;
 *  - Technique de la main ouverte : après un coup d'une frappe du Déluge de coups (carte marquée `flurry`), la question :
 *    Déstabiliser, Repousser ou Renverser — l'activité de l'item jouée sur la cible.
 *  - Elemental Attunement (#172): after a hit of an Unarmed Strike that dealt one of its types, the question; yes: the Strength save of
 *    the feature, whose failure pushes or pulls the target (content, step `move`, mode `choose`).
 * Arts martiaux et Déluge de coups (coût des frappes) : runtime/turn/turn.mjs ; la visée des frappes du Déluge : ui/pointer.mjs.
 * §145 : Arts martiaux, la Dextérité aux jets d'attaque et de dégâts des armes de moine (`dnd5e.preRollAttackV2` / `preRollDamageV2`, sur le
 * client qui lance).
 */

import { MODULE_ID } from "../../constants.mjs";
import { STEPS } from "../../core/engine/action.mjs";
import { contentOf, identifierOf } from "../../adapter/content/content.mjs";
import { askChoice } from "../../adapter/engine/choices.mjs";
import { attunementOf } from "../../adapter/characters/attunement.mjs";
import { weaponKind } from "../../adapter/engine/facts.mjs";
import { strikeAgainst } from "../../adapter/areas/areas.mjs";
import { currentTurnKey, speakerTokenOf } from "../../adapter/turn/turn.mjs";
import { route } from "../router.mjs";
import { enqueue } from "../queue.mjs";
import { log, loc } from "../shared.mjs";
import { spendItemUses } from "../../adapter/turn/uses.mjs";

/** La règle d'un item de l'acteur (et l'item), ou null. */
function ruleOf(actor, key) {
  for ( const item of actor?.items ?? [] ) {
    const rule = contentOf(item).entry?.[key];
    if ( rule ) return { item, rule };
  }
  return null;
}

/** Une frappe à mains nues, ou une arme de moine (arme courante de corps à corps, arme de guerre de corps à corps Légère). */
function monkWeapon(activity) {
  const item = activity?.item;
  if ( (activity?.type !== "attack") || !item ) return false;
  if ( (identifierOf(item).id === "unarmed-strike") || (activity.attack?.type?.classification === "unarmed") ) return true;
  const type = item.system?.type?.value;
  return (item.type === "weapon") && ((type === "simpleM") || ((type === "martialM") && item.system.properties?.has?.("lgt")));
}

/**
 * §145 : Arts martiaux — « vous pouvez utiliser votre modificateur de Dextérité au lieu de votre modificateur de Force pour les jets
 * d'attaque et de dégâts de vos frappes à mains nues et armes de moine », sans armure ni bouclier. dnd5e le fait déjà pour la frappe à
 * mains nues (arme naturelle : Force ou Dextérité) et les armes Finesse ; pas pour une arme courante de corps à corps (lance, bâton).
 * Attaque : `config.ability` = « dex » (dnd5e construit le jet depuis elle) ; dégâts : `@mod` (déjà dans les données du jet) remplacé par
 * la Dextérité quand il vaut la Force et que la Dextérité est meilleure.
 */
export function dexterityFor(config) {
  const activity = config?.subject;
  const actor = activity?.actor;
  if ( !actor || !ruleOf(actor, "martialArts") || !monkWeapon(activity) ) return null;
  const worn = actor.items.some(i => (i.type === "equipment") && i.system.equipped
    && ["light", "medium", "heavy", "shield"].includes(i.system.type?.value));
  if ( worn ) return null;
  const str = actor.system.abilities?.str?.mod ?? 0;
  const dex = actor.system.abilities?.dex?.mod ?? 0;
  return (dex > str) ? { actor, activity, str, dex } : null;
}

/** Jet d'attaque : dnd5e construit ses parties plus tard, depuis `config.ability` (activity/attack.mjs, `_buildAttackConfig` :
 * `formData.ability ?? process.ability`) — la caractéristique choisie dans sa fenêtre, s'il y en a une, reste prioritaire. */
function dexterousAttack(config) {
  const found = dexterityFor(config);
  // Another ability in use (Shillelagh, a pact weapon) stays only when it is at least as good.
  const inUse = found?.actor.system.abilities?.[config.ability]?.mod ?? -Infinity;
  if ( !found || ((config.ability !== "str") && (inUse >= found.dex)) ) return true;
  config.ability = "dex";
  log(`${found.actor.name}: Martial Arts, Dexterity instead of Strength for the attack with ${found.activity.item.name}`);
  return true;
}

/** Jet de dégâts : ses parties portent déjà `@mod` (la formule de l'arme) — la Force remplacée par la Dextérité. */
function dexterousDamage(config) {
  const found = dexterityFor(config);
  if ( !found ) return true;
  let changed = false;
  for ( const roll of config.rolls ?? [] ) {
    if ( roll?.data && (roll.data.mod === found.str) ) { roll.data.mod = found.dex; changed = true; }
  }
  if ( changed ) log(`${found.actor.name}: Martial Arts, Dexterity instead of Strength for the damage of ${found.activity.item.name}`);
  return true;
}

/** Les utilisations restantes de l'item de cet identifiant, et l'item. */
function focusOf(actor, identifier) {
  const item = actor?.items?.find(i => identifierOf(i).id === identifier);
  const left = Number(item?.system?.uses?.value);
  return { item, left: Number.isFinite(left) ? left : 0 };
}

async function stunningStrike(source, target, activity) {
  const found = ruleOf(source.actor, "stunningStrike");
  if ( !found || !monkWeapon(activity) ) return;
  const key = currentTurnKey();
  if ( key && (source.actor.getFlag(MODULE_ID, "stunTurn") === key) ) return;   // « une fois par tour »
  const focus = focusOf(source.actor, found.rule.focus);
  if ( !focus.item || (focus.left < 1) ) return;
  const save = found.item.system.activities?.get(found.rule.activity);
  if ( !save ) return;
  const answer = await askChoice(source.actor, {
    actor: source.actor.uuid, item: found.item.name,
    prompt: loc("Moine.Etourdissante.Question", { name: target.name, n: focus.left }),
    options: [{ id: "no", label: loc("Moine.Non") }, { id: "yes", label: loc("Moine.Etourdissante.Oui") }]
  });
  if ( answer?.id !== "yes" ) return log(`${found.item.name}: ${source.name} does not attempt to stun ${target.name}`);
  if ( key ) await source.actor.setFlag(MODULE_ID, "stunTurn", key);
  await spendItemUses(focus.item);
  log(`${found.item.name}: ${source.name} spends a point, ${target.name} makes a Constitution saving throw`);
  await strikeAgainst(save, source, target, { flavor: "DND5ECOMBAT.Moine.Carte" });
}

async function openHand(source, target) {
  const found = ruleOf(source.actor, "openHand");
  if ( !found ) return;
  const choices = Object.entries(found.rule).map(([key, id]) => ({ key, activity: found.item.system.activities?.get(id) })).filter(c => c.activity);
  if ( !choices.length ) return;
  const answer = await askChoice(source.actor, {
    actor: source.actor.uuid, item: found.item.name,
    prompt: loc("Moine.MainOuverte.Question", { name: target.name }),
    options: [...choices.map(c => ({ id: c.key, label: loc(`Moine.MainOuverte.${c.key}`) })), { id: "none", label: loc("Moine.Non") }]
  });
  const chosen = choices.find(c => c.key === answer?.id);
  if ( !chosen ) return log(`${found.item.name}: nothing against ${target.name}`);
  log(`${found.item.name}: ${chosen.key} against ${target.name}`);
  await strikeAgainst(chosen.activity, source, target, { flavor: "DND5ECOMBAT.Moine.Carte" });
}

/** #172: "when you deal one of these types with it": nothing after a hit whose damage was all prevented (`applied: 0`). */
async function elementalSave(source, target, activity, { type, applied }) {
  const found = (weaponKind(activity) === "unarmed") ? attunementOf(source.actor) : null;
  if ( !found?.rule.types.includes(type) || (applied === 0) ) return;
  const save = found.item.system.activities?.get(found.rule.save);
  if ( !save ) return;
  const answer = await askChoice(source.actor, {
    actor: source.actor.uuid, item: found.item.name, prompt: loc("Moine.Elementaire.Question", { name: target.name }),
    options: [{ id: "no", label: loc("Moine.Non") }, { id: "yes", label: loc("Moine.Elementaire.Oui") }]
  });
  if ( answer?.id !== "yes" ) return log(`${found.item.name}: no save for ${target.name}`);
  log(`${found.item.name}: ${target.name} makes a Strength saving throw`);
  await strikeAgainst(save, source, target, { flavor: "DND5ECOMBAT.Moine.Carte" });
}

async function onResolution(resolution) {
  if ( (resolution?.step !== STEPS.DONE) || !resolution.plan?.attack ) return;
  const usage = game.messages.get(resolution.origin ?? "");
  const attackMessage = game.messages.get(resolution.attack?.messageId ?? "");
  const source = speakerTokenOf(attackMessage) ?? speakerTokenOf(usage);
  const activity = fromUuidSync(resolution.activity, { strict: false });
  if ( !source?.actor || !activity ) return;
  for ( const t of resolution.targets ?? [] ) {
    if ( t.hit !== true ) continue;
    const target = fromUuidSync(t.token, { strict: false });
    if ( !target?.actor || ((target.actor.system.attributes?.hp?.value ?? 0) <= 0) ) continue;
    if ( usage?.getFlag(MODULE_ID, "flurry") ) await openHand(source, target);
    await stunningStrike(source, target, activity);
    await elementalSave(source, target, activity, { type: usage?.getFlag(MODULE_ID, "damageType") ?? attackMessage?.getFlag(MODULE_ID, "damageType"), applied: t.damage?.applied });
  }
}

export function registerMonk() {
  route("dnd5e.preRollAttackV2", dexterousAttack, { cancellable: true, label: "Martial Arts: Dexterity with a Monk weapon (attack)" });
  route("dnd5e.preRollDamageV2", dexterousDamage, { cancellable: true, label: "Martial Arts: Dexterity with a Monk weapon (damage)" });
  route(`${MODULE_ID}.resolution`, resolution => enqueue(`monk:${resolution?.id}`, () => onResolution(resolution)),
    { executor: true, label: "Monk: Stunning Strike or Open Hand Technique not offered" });
}
