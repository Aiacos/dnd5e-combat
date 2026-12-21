/**
 * La vision simulée et l'abri en marche (SPEC §14.1, P1) : les réglages de monde qui les
 * activent, l'auto-contrôle de l'API du cœur à `ready`, et la mise au rebut des sources de vision
 * mémoïsées quand l'environnement change. Les calculs sont dans adapter/vision/vision.mjs (consommé par
 * adapter/effects/conditions.mjs, sur le client de celui qui attaque) et adapter/attack/cover.mjs (consommé par
 * runtime/engine/engine.mjs, sur le MJ actif, au verdict).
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
  // §182 : sur chaque client, quand le réglage des cônes de vision hors combat (créatures du MJ) ou celui de leurs angles par type de
  // créature change : `dnd5e-combat.conesChanged`, sans argument — les cônes affichés se redessinent.
  world(CONES_SETTING, { onChange: () => Hooks.callAll(`${MODULE_ID}.conesChanged`) });
  world(ANGLES_SETTING, { type: String, default: DEFAULT_ANGLES_TEXT, onChange: () => Hooks.callAll(`${MODULE_ID}.conesChanged`) });

  // Murs, lumières, scène (obscurité, niveaux), acteurs (sens, effets) : les sources sont à refaire.
  const stale = { label: "vision: sources to rebuild" };
  for ( const hook of ["createWall", "updateWall", "deleteWall", "createAmbientLight", "updateAmbientLight",
    "deleteAmbientLight", "updateScene", "updateActor", "createActiveEffect", "updateActiveEffect", "deleteActiveEffect"] ) {
    route(hook, () => invalidateVision(), stale);
  }
  // Les sens déclarés lus sur un acteur (adapter/vision/senses.mjs) : à relire quand un de ses items ou de ses effets change — l'effet
  // d'un item (un enchantement) compte pour l'acteur qui porte l'item. Le tour et l'heure du monde peuvent suspendre un effet sans
  // le modifier : tout est alors à relire.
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
