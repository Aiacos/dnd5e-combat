/**
 * Arcana lot 6 (F7, N1): the rule carried by the ammunition an attack fired (content key `ammunitionHit`, core/attack/ammunition-hit.mjs). On
 * the active GM, once the attack is resolved: the attack card names its ammunition (dnd5e `AttackMessageData.ammunition`); when that item
 * declares `ammunitionHit`, its activity is played on each creature hit — a save activity through the engine's save card (as a hit
 * rider's save, adapter/areas/areas.mjs `strikeAgainst`), another activity used on the creature (runtime/spells/after-cast.mjs `useOn`), so the
 * ammunition's own keys apply (Dispelling Ammunition: `dispel`; Goading Ammunition: `noReactions` on the effect it places).
 * The last piece of a stack, destroyed by the shot, is no longer on the sheet: nothing is played (logged).
 */

import { MODULE_ID } from "../../constants.mjs";
import { STEPS } from "../../core/engine/action.mjs";
import { ammunitionHitTargets } from "../../core/attack/ammunition-hit.mjs";
import { contentOf } from "../../adapter/content/content.mjs";
import { strikeAgainst } from "../../adapter/areas/areas.mjs";
import { useOn } from "../spells/after-cast.mjs";
import { enqueue } from "../queue.mjs";
import { route } from "../router.mjs";
import { log } from "../shared.mjs";

const seen = new Set();

async function onResolution(resolution) {
  if ( (resolution?.step !== STEPS.DONE) || !resolution.plan?.attack || seen.has(resolution.id) ) return;
  const card = game.messages.get(resolution.attack?.messageId ?? "");
  const ammoId = card?.system?.ammunition;
  if ( !ammoId ) return;
  seen.add(resolution.id);
  const actor = card.getAssociatedActor?.();
  const ammo = actor?.items?.get(ammoId) ?? null;
  const rule = ammo ? contentOf(ammo).entry?.ammunitionHit : contentOf(card.system.ammunitionItem ?? null).entry?.ammunitionHit;
  if ( !rule ) return;
  if ( !ammo ) { log(`${actor?.name}: the ammunition fired is no longer on the sheet, its rule is not played`); return; }
  const activity = ammo.system.activities?.get(rule.activity);
  const source = actor.getActiveTokens(false, true)[0] ?? null;
  if ( !activity || !source ) return;
  for ( const uuid of ammunitionHitTargets(rule, resolution.targets) ) {
    const target = fromUuidSync(uuid, { strict: false });
    if ( !target?.actor ) continue;
    log(`${ammo.name}: ${activity.name || activity.id} on ${target.name}`);
    if ( activity.type === "save" ) {
      if ( (target.actor.system.attributes?.hp?.value ?? 0) <= 0 ) continue;
      await strikeAgainst(activity, source, target, { flavor: "DND5ECOMBAT.Chatiment.Carte" });
    } else await useOn(activity, target, {}, { actor, token: source }).catch(err => console.error(err));
  }
}

export function registerAmmunitionHit() {
  route(`${MODULE_ID}.resolution`, resolution => enqueue(`ammunition-hit:${resolution?.id}`, () => onResolution(resolution)),
    { executor: true, label: "ammunition rule not played" });
}
