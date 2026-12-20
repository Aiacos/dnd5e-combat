/**
 * Robustesse de la non-vie (Monster Manual 2024, §61) : Zombi, Zombi ogre, Zombi tyrannœil. Des dégâts qui font tomber la
 * créature à 0 PV — sauf radiants ou coup critique — lui font jeter une sauvegarde de Constitution de DD 5 + les dégâts subis ;
 * réussie, elle reste à 1 PV. La règle est dans core/monsters/fortitude.mjs ; la sauvegarde due est inscrite avec les PV
 * (adapter/health/death.mjs, `planDamageAtZero`), puis jouée ici par le MJ actif.
 */

import { MODULE_ID, hpByEngine } from "../../constants.mjs";
import { fortitudeOf, pendingFortitude, clearFortitude } from "../../adapter/monsters/fortitude.mjs";
import { ensureDowned, AFTER_ZERO_HP_MS } from "../../adapter/health/death.mjs";
import { tokenOf } from "../../adapter/engine/facts.mjs";
import { vanishIfAtZero } from "../summons/pilot.mjs";
import { enqueue } from "../queue.mjs";
import { route } from "../router.mjs";
import { log, loc, notice, sleep } from "../shared.mjs";

/** Sur le client qui applique les dégâts : les types réellement subis, pour exclure les dégâts radiants. */
function onCalculateDamage(actor, damages, options) {
  if ( !fortitudeOf(actor) ) return;
  const types = damages.filter(d => (d.value > 0) && d.type).map(d => d.type);
  (options[MODULE_ID] ??= {}).takenTypes = types;
}

/** La créature est tombée à 0 PV avec une sauvegarde en attente : le MJ actif la joue. */
function onZero(actor) {
  if ( !actor || !pendingFortitude(actor) ) return;
  return enqueue(`fortitude:${actor.uuid}`, async () => {
    await sleep(AFTER_ZERO_HP_MS);
    const pending = pendingFortitude(actor);
    if ( !pending ) return;
    if ( (actor.system.attributes?.hp?.value ?? 1) > 0 ) return clearFortitude(actor);
    const { dc, item } = pending;
    const rolls = await actor.rollSavingThrow({ ability: "con", target: dc }, { configure: false },
      { data: { flavor: loc("Robustesse.Carte", { item, dc }), flags: { [MODULE_ID]: { fortitude: { actor: actor.uuid, dc } } } } });
    const total = rolls?.[0]?.total;
    await clearFortitude(actor);
    if ( Number.isFinite(total) && (total >= dc) ) {
      // PV > 0 : `clearDeathMarks` (adapter/health/death.mjs) retire les marques du moteur et Stabilisé ; l'état que dnd5e pose d'office à
      // 0 PV (flag `autoDowned`) se retire ici.
      await actor.update({ "system.attributes.hp.value": 1 }, hpByEngine());
      await sleep(AFTER_ZERO_HP_MS);   // dnd5e removes that effect itself on the client that wrote the HP: let it, then take what is left
      const downed = actor.effects.filter(e => e.getFlag("dnd5e", "autoDowned")).map(e => e.id);
      if ( downed.length ) await actor.deleteEmbeddedDocuments("ActiveEffect", downed).catch(() => {});   // silent: may already be deleted (another client, a cascade)
      const token = tokenOf(actor);
      if ( token ) notice(token, loc("Robustesse.Reussite", { item }), "gain");
      log(`${item}: ${actor.name} succeeds (${total} vs DC ${dc}) and stays at 1 HP`);
      return;
    }
    log(`${item}: ${actor.name} fails (${total} vs DC ${dc})`);
    // A summoned creature that vanishes at 0 HP leaves without a death effect (writing one just before the token goes crossed with dnd5e's own).
    if ( await vanishIfAtZero(actor) ) return;
    await ensureDowned(actor);
  });
}

export function registerFortitude() {
  route("dnd5e.calculateDamage", onCalculateDamage, { label: "Undead Fortitude: damage types not read" });
  route("updateActor", (actor, changed) => {
    if ( foundry.utils.getProperty(changed, `flags.${MODULE_ID}.fortitude`) ) return onZero(actor);
  }, { executor: true, label: "Undead Fortitude: saving throw not rolled" });
  route("updateToken", (token, changed) => {
    if ( foundry.utils.getProperty(changed, `delta.flags.${MODULE_ID}.fortitude`) ) return onZero(token.actor);
  }, { executor: true, label: "Undead Fortitude: saving throw not rolled (unlinked token)" });
}
