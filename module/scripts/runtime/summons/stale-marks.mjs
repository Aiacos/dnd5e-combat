/**
 * A token's marks do not go to another token through its actor's prototype (adapter/summons/stale-marks.mjs). The core's « Assign Token »
 * button writes with `noHook`: no `preUpdateActor` is called, so the prototype is cleaned once written, by the client that wrote it.
 */

import { cleanPrototype, freshSummon, overrideFormerCast } from "../../adapter/summons/stale-marks.mjs";
import { route } from "../router.mjs";

export function registerStaleMarks() {
  // `always`: a cast without DAS silences the engine's hooks, and its token must not carry these marks either.
  route("dnd5e.preSummonToken", (_activity, _profile, config) => overrideFormerCast(config), { always: true, label: "summon: a former cast's marks kept" });
  route("dnd5e.summonToken", (_activity, _profile, data) => freshSummon(data), { always: true, label: "summon: another token's marks kept" });
  route("updateActor", async (actor, changes, _options, userId) => {
    if ( ("prototypeToken" in changes) && (userId === game.user.id) && !actor.isToken ) await cleanPrototype(actor);
  }, { always: true, label: "prototype token: another token's marks kept" });
}
