/**
 * §16.35: the choice of a light spell that summons an object (Light, Continual Flame) — "on the ground" (the object is placed)
 * or "on me" (the caster holds it and shines), and the colour. The interface asks; runtime/vision/lights.mjs (`castLight`)
 * casts.
 */

import { summonedLightOf, lightsOfItem } from "../adapter/vision/lights.mjs";
import { itemLightOf } from "../adapter/vision/carried-lights.mjs";
import { lightFromChanges } from "../core/vision/light.mjs";
import { loc, logQuiet } from "../runtime/shared.mjs";

const HEX = /^#[0-9a-f]{6}$/i;

/**
 * The window: "On the ground", "On me", and "Extinguish" when a light from the spell already shines; a color picker (the
 * object's color by default).
 * @param {Activity} activity
 * @returns {Promise<{where: "ground"|"self"|"off", color: string|null}|null>}  null: the user gives up.
 */
export async function askLightChoice(activity) {
  const own = itemLightOf(activity.item);
  const light = own ? lightFromChanges(own.system.changes) : await summonedLightOf(activity);
  const initial = HEX.test(light.color ?? "") ? light.color : "#ffffff";
  const content = `<div class="form-group"><label>${loc("Lumiere.Couleur")}</label>
    <input type="color" name="color" value="${initial}"></div>`;
  const pick = where => (event, button) => {
    const color = button.form?.elements?.color?.value;
    // The light effect saved on the spell keeps its own colour, unless another one is picked.
    const kept = own && (color?.toLowerCase() === initial.toLowerCase());
    return { where, color: (HEX.test(color ?? "") && !kept) ? color : null };
  };
  const answer = await foundry.applications.api.DialogV2.wait({
    classes: ["das-themed"],
    window: { title: activity.item.name, icon: "fa-solid fa-lightbulb" },
    content,
    buttons: [
      { action: "ground", label: loc("Lumiere.AuSol"), icon: "fa-solid fa-location-dot", default: true, callback: pick("ground") },
      { action: "self", label: loc("Lumiere.SurMoi"), icon: "fa-solid fa-hand-holding", callback: pick("self") },
      ...(lightsOfItem(activity.item) ? [{ action: "off", label: loc("Lumiere.Eteindre"), icon: "fa-solid fa-power-off", callback: pick("off") }] : [])
    ],
    rejectClose: false
  }).catch(logQuiet);
  return (answer && (typeof answer === "object")) ? answer : null;
}
