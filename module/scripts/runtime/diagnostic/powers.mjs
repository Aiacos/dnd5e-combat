/** §884: what the preview of a repair says of the powers it would give at once: such a line is never ticked, the GM reads this first. */
import { esc, loc } from "../shared.mjs";
import { changesText } from "../../adapter/effects/change-text.mjs";

/** A name may be a translation key of the Core (an effect its corrections create). */
const nameOf = effect => (/^DND5ECOMBAT\./.test(effect.name ?? "") ? game.i18n.localize(effect.name) : effect.name ?? "");

/** @param {object[]} effects  Effects (source data) at work as soon as they are on the sheet. */
export function powerText(effects) {
  const what = effects.map(e => { const changes = changesText(e); return changes ? `${nameOf(e)} (${changes})` : nameOf(e); }).join(" ; ");
  return loc("Diagnostic.GivesPower", { what: esc(what) });
}
