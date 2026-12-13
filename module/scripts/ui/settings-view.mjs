/**
 * #386: the two switches of the DAS settings window, "Advanced" and "House rules" (study `tri-demandes/REGLAGES-386-ETUDE.md`,
 * validated 2026-12-13). Each is the viewing user's own setting (`scope: "user"`, it follows the person from one computer to
 * another), off by default, never in the window's list (`config: false`), so never exported. Hiding a setting never changes its
 * value. The classes themselves are pure: core/support/settings-view.mjs.
 */
import { loc, esc, log } from "../runtime/shared.mjs";

/** Setting keys of the two switches. */
export const VIEW_SETTINGS = Object.freeze({ advanced: "viewAdvanced", house: "viewHouseRules" });

/** #386 step 3: the user's memory of the one-time note on the simple view (same kind as the switches: user, never listed). */
export const VIEW_NOTE_SETTING = "viewNoteSeen";

/** Registers the two switches (at `init`, with the window). */
export function registerViewSettings(moduleId) {
  for ( const key of [...Object.values(VIEW_SETTINGS), VIEW_NOTE_SETTING] ) {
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
  // #386 step 3: a click lists those settings.
  const reminder = hidden
    ? `<button type="button" class="das-settings__hidden-changed" data-action="hidden-list" data-tooltip="${esc(loc("Reglages.Vue.MasquesAide"))}"><i class="fa-solid fa-eye-slash"></i> ${esc(hidden === 1
      ? loc("Reglages.Vue.MasqueModifie") : loc("Reglages.Vue.MasquesModifies", { n: hidden }))}</button>`
    : "";
  if ( !offer.advanced && !offer.house && !reminder ) return "";
  return `<span class="das-settings__view">${box("advanced", VIEW_SETTINGS.advanced, "Reglages.Vue.Avance", "Reglages.Vue.AvanceAide")}`
    + `${box("house", VIEW_SETTINGS.house, "Reglages.Vue.Maison", "Reglages.Vue.MaisonAide")}${reminder}</span>`;
}

/** #386 step 3: has the viewing user already closed the note on the simple view? */
export function noteSeen(moduleId) {
  try { return !!game.settings.get(moduleId, VIEW_NOTE_SETTING); }
  catch(err) { log(`settings view: ${VIEW_NOTE_SETTING} unreadable (${err.message})`); return true; }
}

/** #386 step 3: the viewing user closed the note: never shown to them again. */
export function markNoteSeen(moduleId) {
  return game.settings.set(moduleId, VIEW_NOTE_SETTING, true);
}

/**
 * #386 step 3: the one-time note at the top of the window: how many settings the simple view hides, the switches this viewer has
 * (`offer`, as in the view bar: a player has only « Advanced »), and that the search finds them.
 */
export function viewNote(hidden, offer) {
  const switches = [offer.advanced && loc("Reglages.Vue.Avance"), offer.house && loc("Reglages.Vue.Maison")].filter(Boolean).join(", ");
  return `<div class="das-settings__view-note"><i class="fa-solid fa-circle-info"></i><span>${esc(loc("Reglages.Vue.Note", { n: hidden, switches }))}</span>`
    + `<button type="button" class="das-button" data-action="view-note-ok">${esc(loc("Reglages.Vue.Compris"))}</button></div>`;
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
