/**
 * M8 (SPEC §18.13) : Régénération au début du tour de la créature, coupée pour son prochain tour par les dégâts que son texte
 * nomme (Acide ou Feu pour le Troll). Un troll à 0 PV ne meurt qu'au début d'un tour où il ne régénère pas
 * (adapter/health/death.mjs le garde Inconscient d'ici là).
 */

import { MODULE_ID } from "../../constants.mjs";
import { regenerationAtTurnStart, stopsRegeneration } from "../../core/monsters/regeneration.mjs";
import { setDeathStatus, dropAutoDead, ensureDowned } from "../../adapter/health/death.mjs";
import { regenerationOf, isStopped, markStopped, clearStopped, regenerate, heldBy, damageItemIdentifier } from "../../adapter/monsters/regeneration.mjs";
import { actorOfEffect } from "../../adapter/attack/grapple.mjs";
import { turnWentBack } from "../../core/turn/turn.mjs";
import { enqueue } from "../queue.mjs";
import { contentOf } from "../../adapter/content/content.mjs";
import { route } from "../router.mjs";
import { log } from "../shared.mjs";

/** Sur le client qui applique les dégâts : les types réellement subis, gardés pour après l'écriture. */
function onCalculateDamage(actor, damages, options) {
  const regeneration = regenerationOf(actor);
  if ( !regeneration?.stoppedBy.length && !regeneration?.silveredBy?.length && !regeneration?.critical && !regeneration?.stoppedByItems?.length ) return;
  const hurt = damages.filter(d => (d.value > 0) && d.type);
  const types = hurt.map(d => d.type);
  // §78 : une arme argentée (propriété « sil » du jet, dnd5e : DamageDescription.properties).
  const silvered = hurt.filter(d => d.properties?.has?.("sil")).map(d => d.type);
  // K2 (§323) : un coup critique — le jet de dégâts du message d'origine l'est.
  // #269 (§545): the engine's verdict for this target first (an attack on several targets is not critical for all of them).
  const own = options?.[MODULE_ID]?.criticalHit;
  const critical = (typeof own === "boolean") ? own
    : (options?.origin?.rolls ?? []).some(r => r?.isCritical === true || r?.options?.isCritical === true);
  // B04 : l'objet des dégâts (eau bénite), par son identifiant.
  const item = regeneration.stoppedByItems?.length ? damageItemIdentifier(options) : null;
  if ( types.length ) Object.assign((options[MODULE_ID] ??= {}), { damageTypes: types, silveredTypes: silvered, critical, damageItem: item });
}

async function onApplyDamage(actor, amount, options) {
  const regeneration = regenerationOf(actor);
  const types = options?.[MODULE_ID]?.damageTypes ?? [];
  const silvered = options?.[MODULE_ID]?.silveredTypes ?? [];
  const critical = options?.[MODULE_ID]?.critical === true;
  const item = options?.[MODULE_ID]?.damageItem ?? null;
  if ( !regeneration || !stopsRegeneration(regeneration.stoppedBy, types, regeneration.silveredBy ?? [], silvered,
    { byCritical: regeneration.critical === true, critical, byItems: regeneration.stoppedByItems ?? [], item }) ) return;
  await markStopped(actor, types);
  log(`${actor.name}: ${regeneration.item.name} stopped for their next turn (${types.join(", ")})`);
}

function onTurnChange(combat, prior, current) {
  // Previous turn: no turn starts, so nothing regenerates or dies for lack of regeneration (TRN-110).
  if ( turnWentBack(prior, current) ) return;
  const token = combat.combatants.get(current?.combatantId)?.token;
  const actor = token?.actor;
  const regeneration = regenerationOf(actor);
  if ( !regeneration ) return;
  return enqueue(`turn:${token.uuid}`, async () => {
    // La Mort d'office de dnd5e, si elle est encore là, n'est pas une mort (adapter/health/death.mjs, dropAutoDead).
    await dropAutoDead(actor);
    const hp = actor.system.attributes?.hp?.value ?? 0;
    const stopped = isStopped(actor);
    // B04 : au soleil, dans une eau courante (`stoppedWhile`) — le trait ne fonctionne pas ce tour-ci.
    const held = heldBy(token, regeneration);
    const what = regenerationAtTurnStart({ hp, stopped, held: held.length > 0, dead: actor.statuses.has("dead"), ...regeneration });
    if ( stopped ) await clearStopped(actor);
    if ( what === "dies" ) {
      await setDeathStatus(actor, "dead");
      log(`${actor.name}: starts their turn at 0 Hit Points without regenerating -> Dead`);
    } else if ( what === "heal" ) {
      const n = await regenerate(actor, regeneration);
      log(`${actor.name}: ${regeneration.item.name} +${n} Hit Points`);
    } else if ( stopped || held.length ) log(`${actor.name}: ${regeneration.item.name} doesn't function this turn${held.length ? ` (${held.join(", ")})` : ""}`);
  });
}

/** dnd5e vient de poser sa Mort d'office sur une créature qui régénère : Inconscient à la place. MJ actif. */
async function onCreateEffect(effect) {
  const actor = actorOfEffect(effect);   // un token non lié : l'effet est dans son ActorDelta
  if ( !actor || !effect.getFlag("dnd5e", "autoDowned") || !effect.statuses.has("dead") ) return;
  if ( await dropAutoDead(actor) ) {
    await ensureDowned(actor);
    log(`${actor.name}: 0 Hit Points, but regenerates - Unconscious, not Dead`);
  }
}

/**
 * K7 (§328) : absorption — « chaque fois qu'il subit des dégâts de foudre, il regagne autant de PV » (golems) : avant que dnd5e compte
 * résistances et immunités, ces dégâts deviennent un soin (`dnd5e.preCalculateDamage`, documents/actor/actor.mjs:870).
 */
function onPreCalculateDamage(actor, damages) {
  const types = new Set(Array.from(actor?.items ?? []).flatMap(i => contentOf(i).entry?.absorbsDamage ?? []));
  if ( !types.size ) return;
  for ( const d of damages ) {
    if ( !types.has(d.type) || !(d.value > 0) ) continue;
    log(`${actor.name}: absorbs ${d.value} ${d.type} damage as healing`);
    d.type = "healing";
  }
}

export function registerRegeneration() {
  route("dnd5e.preCalculateDamage", onPreCalculateDamage, { label: "damage absorption" });
  route("createActiveEffect", onCreateEffect, { executor: true, label: "regeneration: automatic Dead removed" });
  route("dnd5e.calculateDamage", onCalculateDamage, { label: "regeneration: damage types not read" });
  route("dnd5e.applyDamage", onApplyDamage, { label: "regeneration: stop not recorded" });
  route("combatTurnChange", onTurnChange, { executor: true, label: "regeneration at start of turn" });
}
