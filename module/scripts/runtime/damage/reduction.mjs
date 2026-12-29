/**
 * Damage reduction and absorption (SPEC §16.11, B14): the pool (Arcane Ward) on `dnd5e.preApplyDamage`,
 * BEFORE the 0 HP (runtime/health/death.mjs: what is absorbed does not reach the creature) — the order of the `register…()` of
 * dnd5e-combat.mjs holds it. Uncanny Dodge (half the damage of an attack) is a reaction (core/engine/action.mjs,
 * `halved`); Warding Bond, a sharing on `isDamaged` (runtime/engine/triggers.mjs).
 */

import { MODULE_ID } from "../../constants.mjs";
import { absorbDamage, spendPools, rechargePools, poolsToCreateOnCast } from "../../adapter/damage/absorb.mjs";
import { timedWait } from "../../adapter/table/dialogs.mjs";
import { disarmForeignEnhancers } from "../../adapter/support/interop.mjs";
import { route } from "../router.mjs";
import { log, loc, locEsc } from "../shared.mjs";

export function registerReduction() {
  route("dnd5e.preApplyDamage", absorbDamage, { label: "pool: damage not absorbed" });
  route("dnd5e.applyDamage", async (actor, amount, options) => {
    const pools = await spendPools(actor, options);
    for ( const p of pools ) log(`${p.name}: absorbs ${p.take} damage for ${actor.name}`);
  }, { label: "pool: spending not written" });
  route("createChatMessage", async message => {
    if ( (message.type !== "usage") || message.getFlag(MODULE_ID, "areaTick") || message.getFlag(MODULE_ID, "resave") ) return;
    for ( const r of await rechargePools(message) ) log(`${r.name}: +${r.gained}`);
  }, { executor: true, label: "pool: recharge not written" });
  // §607: an Abjuration spell cast with a slot while the ward is not created offers to create it, on the caster's client.
  route("dnd5e.postUseActivity", (activity, usageConfig, results) => {
    offerPoolCreation(activity, results).catch(err => console.error(`${MODULE_ID} | ward creation`, err));
  }, { label: "pool: creation not offered" });
  // §474: DDB Importer's aegis absorbed a second time what got past the engine's — its automations cut off, the GM warned.
  route("ready", async () => {
    const keys = await disarmForeignEnhancers();
    if ( !keys.length ) return;
    log(`DDB Importer: ${keys.join(", ")} turned off (the engine automates Arcane Ward and Warding Bond)`);
    ui.notifications.warn(loc("Interop.DdbEgide"), { permanent: true });
  }, { executor: true, label: "DDB Importer: Arcane Ward automation not turned off" });
}

/**
 * §607: "when you cast an Abjuration spell with a spell slot, you can simultaneously create the ward" — after a Long Rest the ward is
 * gone and its creating activity is back; the player is asked here (default: create, the ward costs nothing else).
 */
async function offerPoolCreation(activity, results) {
  const message = results?.message;
  const actor = activity?.actor;
  if ( !message || !actor?.isOwner || message.getFlag?.(MODULE_ID, "areaTick") || message.getFlag?.(MODULE_ID, "resave") ) return;
  const level = Number(message.system?.level) || 0;
  for ( const { item, creator } of poolsToCreateOnCast(actor, activity.item, level) ) {
    const choice = await timedWait({
      window: { title: loc("Egide.Creer.Titre", { item: item.name, name: actor.name }) },
      content: `<p>${locEsc("Egide.Creer.Question", { item: item.name, spell: activity.item.name })}</p>`,
      buttons: [
        { action: "yes", label: loc("Egide.Creer.Oui"), icon: "fa-solid fa-shield-halved", default: true },
        { action: "no", label: loc("Egide.Creer.Non") }
      ]
    }, { fallback: "yes", awaiting: { actor, kind: "choice" } });
    if ( choice !== "yes" ) continue;
    await creator.use({}, { configure: false });
    log(`${actor.name}: ${item.name} created with ${activity.item.name}`);
  }
}
