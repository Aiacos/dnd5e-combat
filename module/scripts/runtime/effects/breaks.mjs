/**
 * §16.47 : effets qui cessent quand leur porteur agit (`breaksOn` : Invisibilité, PHB 2024 — « le sort prend fin
 * aussitôt après que la cible a effectué un jet d'attaque, infligé des dégâts ou lancé un sort »). Sur le client de
 * l'auteur, qui possède ses effets :
 *  - jet d'attaque : après le jet (`dnd5e.rollAttackV2`), qui a profité de l'invisibilité ;
 *  - sort ou utilisation à dégâts qui n'est pas une attaque : après l'utilisation (`dnd5e.postUseActivity`). Les effets
 *    de l'item utilisé lui-même ne tombent pas (se lancer Invisibilité ne la rompt pas) ;
 *  - §23 : jet de sauvegarde (`save`) : après le jet (`dnd5e.rollSavingThrow`, actor.mjs:1657), qui a subi l'effet (Éclat mental :
 *    « soustrait 1d4 au prochain jet de sauvegarde »). A Concentration save is one (dnd5e's `rollConcentration` calls
 *    `rollSavingThrow`); only the effects present when the roll began end (`dnd5e.preRollSavingThrowV2`).
 * On the active GM, #487: damage really dealt to another creature (`dealsDamage`: Psychic Veil), once the engine has applied it.
 */

import { MODULE_ID } from "../../constants.mjs";
import { breakMoments, effectBreakMoments, presentAtSaveStart } from "../../core/effects/conditions.mjs";
import { contentOf } from "../../adapter/content/content.mjs";
import { originActivityIdOf, originActorOf, originItemOf } from "../../adapter/engine/facts.mjs";
import { hurtByOther, originBreaks } from "../../core/effects/endings.mjs";
import { STEPS } from "../../core/engine/action.mjs";
import { isObjectToken } from "../../adapter/movement/bodies.mjs";
import { speakerTokenOf, usageTokenOf } from "../../adapter/turn/turn.mjs";
import { tokenOnViewedScene } from "../../adapter/vision/vision.mjs";
import { route } from "../router.mjs";
import { log, notice } from "../shared.mjs";
import { isSpellCast } from "../../adapter/items/scrolls.mjs";

/**
 * Full pass 2026-12-05: removes the effects still on the actor and returns those it removed. Two endings can take the same effect at
 * once (Friends: the caster's attack card and the end of its concentration): the one that comes second finds it gone, without an error.
 */
async function endEffects(actor, broken) {
  const live = broken.filter(e => actor.effects.has(e.id));
  if ( !live.length ) return [];
  try {
    await actor.deleteEmbeddedDocuments("ActiveEffect", live.map(e => e.id));
  } catch ( err ) {
    if ( !/does not exist/i.test(err?.message ?? "") ) throw err;
    const rest = live.filter(e => actor.effects.has(e.id));
    if ( rest.length ) await actor.deleteEmbeddedDocuments("ActiveEffect", rest.map(e => e.id)).catch(() => {});   // silent: may already be deleted (another client, a cascade)
  }
  return live;
}

async function breakEffects(actor, moments, exceptItem=null, { present=null }={}) {
  if ( !actor?.isOwner || !moments.length ) return;
  const broken = actor.effects.filter(e => {
    // Only the effects already there when the save began: the save that PLACES the effect (Mind Sliver) does not consume it.
    if ( !presentAtSaveStart(e.id, present) ) return false;
    const item = originItemOf(e);
    if ( !item || (exceptItem && (item.uuid === exceptItem.uuid)) ) return false;
    // The effect of an ally Reaction window (runtime/items/ally-reaction.mjs) is not broken by what its bearer does: the sheet says so for the caster only.
    if ( e.getFlag?.(MODULE_ID, "allyEffect") ) return false;
    // §438 : `breaksOnActivity` — seulement les effets posés par cette activité (Foulée évanescente, pas Nargué du même item).
    const entry = contentOf(item).entry;
    const on = entry?.breaksOnActivity ? effectBreakMoments(entry, originActivityIdOf(e, item)) : (entry?.breaksOn ?? []);
    return moments.some(m => on.includes(m));
  });
  if ( !broken.length ) return;
  const ended = await endEffects(actor, broken);
  const token = tokenOnViewedScene(actor);
  for ( const e of ended ) {
    log(`${actor.name}: ${e.name} ends (${moments.join(", ")})`);
    if ( token ) notice(token, e.name, "effectOff");
  }
}

/**
 * §366 : `breaksOnOrigin` — sur le MJ actif, à chaque carte d'attaque, de dégâts (pas de soins) ou d'utilisation à sauvegarde : les
 * effets que l'auteur de la carte a posés (par un autre item) et dont l'item déclare ce moment tombent, sur toute créature de la scène.
 * `against: "bearer"`: only on the creature the card aims at; the author is the effect's chosen origin when there is one
 * (`chosenOrigin`, adapter/engine/facts.mjs `originActorOf`).
 */
async function breakOnOrigin(message) {
  let moment = null;
  // dnd5e 6 : quand l'item de la carte n'existe plus, `getAssociatedItem` passe par `getOriginatingMessage()`, qui peut rendre
  // `system.origin` (des données, pas un message) — « Receiver must be an instance of class ChatMessage5e ». Lecture sans risque.
  const read = fn => { try { return fn() ?? null; } catch { return null; } };
  const activity = read(() => message.getAssociatedActivity?.());
  if ( message.type === "attack" ) moment = "attack";
  else if ( (message.type === "damage") && (activity?.type !== "heal") ) moment = "damage";
  else if ( (message.type === "usage") && (activity?.type === "save") ) moment = "forcesSave";
  if ( !moment ) return;
  const item = activity?.item ?? read(() => message.getAssociatedItem?.());
  const caster = read(() => message.getAssociatedActor?.()) ?? item?.actor ?? null;
  if ( !caster ) return;
  // Who the gesture aims at (`system.targets` of attack, damage and usage cards): for `against: "bearer"` (Beguiling Shot).
  const aimed = (message.system?.targets ?? []).flatMap(t => [t.token, t.actor]).filter(Boolean);
  for ( const token of canvas.scene?.tokens ?? [] ) {
    const actor = token.actor;
    if ( !actor ) continue;
    const aimsAtBearer = aimed.includes(token.uuid) || aimed.includes(actor.uuid);
    const broken = actor.effects.filter(e => {
      const source = originItemOf(e);
      if ( !source || (item && (source.uuid === item.uuid)) ) return false;
      // The origin is the creature `chosenOrigin` named (an ally of the archer), else the item's owner.
      if ( originActorOf(e)?.uuid !== caster.uuid ) return false;
      return originBreaks(contentOf(source).entry?.breaksOnOrigin, moment, { aimsAtBearer });
    });
    if ( !broken.length ) continue;
    const ended = await endEffects(actor, broken);
    for ( const e of ended ) {
      log(`${actor.name}: ${e.name} ends (${caster.name}: ${moment})`);
      if ( token.object ) notice(token.object, e.name, "effectOff");
    }
  }
}

/**
 * Core#487: the author's effects that end once it dealt damage to another creature (an object is not one). `entries`: what was applied,
 * `{ token, before, after }`. Active GM: after a resolution (below), and Graze, which damages outside of one (runtime/attack/mastery.mjs).
 */
export async function endOnDamageDealt(author, entries) {
  if ( !author?.actor ) return;
  const hurt = hurtByOther(entries, author.uuid).map(uuid => fromUuidSync(uuid, { strict: false }))
    .filter(t => t?.actor && (t.actor !== author.actor) && !isObjectToken(t));
  if ( hurt.length ) await breakEffects(author.actor, ["dealsDamage"]);
}

const dealt = new Set();

/** The author of a settled resolution: who speaks on its attack card, else on its usage card, else the activity's own token. */
async function onResolution(resolution) {
  if ( (resolution?.step !== STEPS.DONE) || dealt.has(resolution.id) ) return;
  // A riposte (Fire Shield) is journaled with the attack, but it hurts the attacker: `hurtByOther` leaves the author out.
  const entries = (resolution.log ?? []).filter(l => l.at === "applyDamage");
  if ( !entries.length ) return;
  dealt.add(resolution.id);
  const card = game.messages.get(resolution.attack?.messageId ?? "") ?? game.messages.get(resolution.origin ?? "");
  const activity = fromUuidSync(resolution.activity ?? "", { strict: false });
  await endOnDamageDealt(speakerTokenOf(card) ?? (activity ? usageTokenOf(activity) : null), entries);
}

/**
 * The ids of each actor's effects when its saving throw began, read on the rolling client (`dnd5e.preRollSavingThrowV2`, which a
 * Concentration save fires too: `rollConcentration` goes through `rollSavingThrow`) and taken back by `dnd5e.rollSavingThrow`.
 */
const atSaveStart = new Map();

export function registerBreaks() {
  route(`${MODULE_ID}.resolution`, onResolution, { executor: true, label: "effect ending on damage dealt not removed" });
  route("createChatMessage", message => {
    breakOnOrigin(message).catch(err => console.error(`${MODULE_ID} | effect end`, err));
  }, { executor: true, label: "effect ending on the caster's action not removed" });
  route("dnd5e.rollAttackV2", (rolls, { subject }={}) => {
    breakEffects(subject?.actor, breakMoments({ attack: true, damage: false, spell: false })).catch(err => console.error(`${MODULE_ID} | effect end`, err));
  }, { label: "effect ending on attack roll not removed" });
  route("dnd5e.preRollSavingThrowV2", config => {
    const actor = config?.subject;
    if ( actor?.uuid && actor.effects ) atSaveStart.set(actor.uuid, new Set(actor.effects.map(e => e.id)));
  }, { label: "effects present at the start of a saving throw not read" });
  route("dnd5e.rollSavingThrow", (rolls, { subject }={}) => {
    const present = atSaveStart.get(subject?.uuid) ?? null;
    atSaveStart.delete(subject?.uuid);
    breakEffects(subject, ["save"], null, { present }).catch(err => console.error(`${MODULE_ID} | effect end`, err));
  }, { label: "effect ending on saving throw not removed" });
  route("dnd5e.postUseActivity", activity => {
    if ( !activity?.actor || (activity.type === "attack") ) return;
    const moments = breakMoments({ attack: false, damage: (activity.damage?.parts?.length ?? 0) > 0, spell: isSpellCast(activity.item) });
    // §299 : « forcesSave » — l'utilisation impose un jet de sauvegarde (Voile psychique : « ou forcez une créature à faire un jet de
    // sauvegarde »).
    if ( activity.type === "save" ) moments.push("forcesSave");
    breakEffects(activity.actor, moments, activity.item).catch(err => console.error(`${MODULE_ID} | effect end`, err));
  }, { label: "effect ending on spell or damage not removed" });
}
