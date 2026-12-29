/**
 * Undead Fortitude (Monster Manual 2024, §61): Zombie, Ogre Zombie, Beholder Zombie. Damage that drops the
 * creature to 0 HP — except Radiant or a Critical Hit — makes it roll a Constitution saving throw of DC 5 + the damage taken;
 * on a success, it stays at 1 HP. The rule is in core/monsters/fortitude.mjs; the saving throw due is recorded with the HP
 * (adapter/health/death.mjs, `planDamageAtZero`), then played here by the active GM.
 */

import { MODULE_ID, hpByEngine } from "../../constants.mjs";
import { fortitudeOf, pendingFortitude, clearFortitude } from "../../adapter/monsters/fortitude.mjs";
import { ensureDowned, AFTER_ZERO_HP_MS } from "../../adapter/health/death.mjs";
import { tokenOf } from "../../adapter/engine/facts.mjs";
import { vanishIfAtZero } from "../summons/pilot.mjs";
import { enqueue } from "../queue.mjs";
import { route } from "../router.mjs";
import { log, loc, notice, sleep } from "../shared.mjs";

/** On the client that applies the damage: the types actually taken, to exclude radiant damage. */
function onCalculateDamage(actor, damages, options) {
  if ( !fortitudeOf(actor) ) return;
  const types = damages.filter(d => (d.value > 0) && d.type).map(d => d.type);
  (options[MODULE_ID] ??= {}).takenTypes = types;
}

/** The creature dropped to 0 HP with a pending save: the active GM plays it. */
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
      // HP > 0: `clearDeathMarks` (adapter/health/death.mjs) removes the engine's marks and Stable; the condition that dnd5e
      // places automatically at 0 HP (flag `autoDowned`) is removed here.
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
