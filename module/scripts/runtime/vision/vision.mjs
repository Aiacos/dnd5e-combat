/**
 * The simulated vision and the cover in play (SPEC §14.1, P1): the world settings that
 * enable them, the self-check of the core API at `ready`, and the discarding of the memoized vision
 * sources when the environment changes. The computations are in adapter/vision/vision.mjs (consumed by
 * adapter/effects/conditions.mjs, on the client of the one who attacks) and adapter/attack/cover.mjs (consumed by
 * runtime/engine/engine.mjs, on the active GM, at the verdict).
 */

import { MODULE_ID } from "../../constants.mjs";
import { checkVisionApi, invalidateVision, disposeVision, setVisionAvailable } from "../../adapter/vision/vision.mjs";
import { forgetSenses } from "../../adapter/vision/senses.mjs";
import { checkCoverApi, setCoverAvailable, setProneCoverRule, setCreatureCover } from "../../adapter/attack/cover.mjs";
import { CONES_SETTING, ANGLES_SETTING, DEFAULT_ANGLES_TEXT } from "../../adapter/vision/cone.mjs";
import { route } from "../router.mjs";
import { log } from "../shared.mjs";

export const VISION_SETTING = "vision";
export const COVER_SETTING = "cover";
/** §626: house rule — a Prone creature gives no cover unless it is larger than both the attacker and the target. Off by default. */
export const COVER_PRONE_SETTING = "coverProne";
/** ATK-198: sub-option of `cover`, on by default (2024 rules); off = no creature gives attack cover. */
export const COVER_CREATURES_SETTING = "coverCreatures";

function refresh() {
  setVisionAvailable(game.settings.get(MODULE_ID, VISION_SETTING) && !checkVisionApi().length);
  setCoverAvailable(game.settings.get(MODULE_ID, COVER_SETTING) && !checkCoverApi().length);
  setProneCoverRule(game.settings.get(MODULE_ID, COVER_PRONE_SETTING));
  setCreatureCover(game.settings.get(MODULE_ID, COVER_CREATURES_SETTING));
}

export function registerVision() {
  const world = (key, data) => game.settings.register(MODULE_ID, key, {
    name: `DND5ECOMBAT.Reglage.${key}.Nom`, hint: `DND5ECOMBAT.Reglage.${key}.Aide`,
    scope: "world", config: true, type: Boolean, default: true, onChange: refresh, ...data
  });
  world(VISION_SETTING);
  world(COVER_SETTING);
  world(COVER_CREATURES_SETTING);
  world(COVER_PRONE_SETTING, { default: false });
  // §182: on every client, when the setting for vision cones out of combat (GM creatures) or the one for their angles by
  // creature type changes: `dnd5e-combat.conesChanged`, no argument — the displayed cones are redrawn.
  world(CONES_SETTING, { onChange: () => Hooks.callAll(`${MODULE_ID}.conesChanged`) });
  world(ANGLES_SETTING, { type: String, default: DEFAULT_ANGLES_TEXT, onChange: () => Hooks.callAll(`${MODULE_ID}.conesChanged`) });

  // Walls, lights, scene (darkness, levels), actors (senses, effects): the sources must be rebuilt.
  const stale = { label: "vision: sources to rebuild" };
  for ( const hook of ["createWall", "updateWall", "deleteWall", "createAmbientLight", "updateAmbientLight",
    "deleteAmbientLight", "updateScene", "updateActor", "createActiveEffect", "updateActiveEffect", "deleteActiveEffect"] ) {
    route(hook, () => invalidateVision(), stale);
  }
  // The declared senses read on an actor (adapter/vision/senses.mjs): to be reread when one of its items or effects changes —
  // the effect of an item (an enchantment) counts for the actor that carries the item. The turn and the world time can suspend an
  // effect without modifying it: everything is then to be reread.
  const owner = doc => ((doc?.parent?.documentName === "Item") ? doc.parent.parent : doc?.parent) ?? null;
  const senses = { label: "vision: declared senses to read again" };
  const changed = ["createItem", "updateItem", "deleteItem", "createActiveEffect", "updateActiveEffect", "deleteActiveEffect"];
  for ( const hook of changed ) {
    route(hook, doc => { const actor = owner(doc); if ( actor?.documentName === "Actor" ) forgetSenses(actor); }, senses);
  }
  for ( const hook of ["updateCombat", "deleteCombat", "updateWorldTime"] ) route(hook, () => forgetSenses(), senses);
  route("canvasTearDown", () => disposeVision(), { label: "vision: sources destroyed" });
  route("canvasReady", () => disposeVision(), { label: "vision: sources destroyed" });

  route("ready", () => {
    const missing = [...checkVisionApi(), ...checkCoverApi()];
    if ( missing.length ) {
      console.warn(`${MODULE_ID} | simulated vision or cover out of service: core API missing (${missing.join(", ")})`);
      if ( game.user.isGM ) ui.notifications.warn(game.i18n.format("DND5ECOMBAT.VisionHorsService", { missing: missing.join(", ") }));
    }
    refresh();
    const state = (key, check) => game.settings.get(MODULE_ID, key) ? (check.length ? "out of service" : "in service") : "disabled (setting)";
    log(`simulated vision: ${state(VISION_SETTING, checkVisionApi())}; cover: ${state(COVER_SETTING, checkCoverApi())}`);
  }, { label: "vision: API check" });
}
