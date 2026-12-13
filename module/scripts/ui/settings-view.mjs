/**
 * #386: the two switches of the DAS settings window, "Advanced" and "House rules" (study `tri-demandes/REGLAGES-386-ETUDE.md`,
 * validated 2026-12-13). Each is the viewing user's own setting (`scope: "user"`, it follows the person from one computer to
 * another), off by default, never in the window's list (`config: false`), so never exported. Hiding a setting never changes its
 * value. The classes themselves are pure: core/support/settings-view.mjs.
 */
import { loc, esc, log } from "../runtime/shared.mjs";

/** Setting keys of the two switches. */
export const VIEW_SETTINGS = Object.freeze({ advanced: "viewAdvanced", house: "viewHouseRules" });

/** Registers the two switches (at `init`, with the window). */
export function registerViewSettings(moduleId) {
  for ( const key of Object.values(VIEW_SETTINGS) ) {
    game.settings.register(moduleId, key, { scope: "user", config: false, type: Boolean, default: false });
  }
}

/** The viewing user's switches: `{ advanced, house }`. */
export function readView(moduleId) {
  const read = key => {
    try { return !!game.settings.get(moduleId, key); }
    catch(err) { log(`settings view: ${key} unreadable (${err.message})`); return false; }
  };
  return { advanced: read(VIEW_SETTINGS.advanced), house: read(VIEW_SETTINGS.house) };
}

/** Turns one switch on or off for the viewing user (`which`: "advanced" or "house"). */
export function setView(moduleId, which, on) {
  return game.settings.set(moduleId, VIEW_SETTINGS[which], !!on);
}

/**
 * The switches and the reminder, in the window's bar. `offer`: which switches this viewer gets (a switch with nothing behind it
 * for them is left out — a player never sees "House rules"); `hidden`: how many hidden settings differ from their default.
 */
export function viewBar({ view, offer, hidden }) {
  const box = (which, name, label, tip) => offer[which]
    ? `<label class="das-settings__switch" data-tooltip="${esc(loc(tip))}"><input type="checkbox" name="${name}" ${view[which] ? "checked" : ""}> ${esc(loc(label))}</label>`
    : "";
  const reminder = hidden
    ? `<span class="das-settings__hidden-changed" data-tooltip="${esc(loc("Reglages.Vue.MasquesAide"))}"><i class="fa-solid fa-eye-slash"></i> ${esc(hidden === 1
      ? loc("Reglages.Vue.MasqueModifie") : loc("Reglages.Vue.MasquesModifies", { n: hidden }))}</span>`
    : "";
  if ( !offer.advanced && !offer.house && !reminder ) return "";
  return `<span class="das-settings__view">${box("advanced", VIEW_SETTINGS.advanced, "Reglages.Vue.Avance", "Reglages.Vue.AvanceAide")}`
    + `${box("house", VIEW_SETTINGS.house, "Reglages.Vue.Maison", "Reglages.Vue.MaisonAide")}${reminder}</span>`;
}

/** The tag of a row the switches hide (shown where the search finds it): "Advanced" or "House rule". */
export function classTag(cls) {
  return `<span class="das-settings__badge class-${esc(cls)}">${esc(loc(`Reglages.Vue.Etiquette.${cls}`))}</span>`;
}

/** The line shown in place of a module whose settings are all hidden: how many, and which switches reveal them. */
export function hiddenLine(classes) {
  const switches = [...new Set(classes)].map(cls => loc(cls === "house" ? "Reglages.Vue.Maison" : "Reglages.Vue.Avance"));
  return `<p class="das-settings__empty das-settings__all-hidden"><i class="fa-solid fa-eye-slash"></i> `
    + `${esc(loc("Reglages.Vue.Vide", { n: classes.length, switches: switches.join(loc("Reglages.Vue.Ou")) }))}</p>`;
}
