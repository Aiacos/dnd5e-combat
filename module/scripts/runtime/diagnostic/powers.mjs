/** §885: the effects a repair of the world diagnostic puts on an item: what the preview says of them, how they are finished. */
import { esc, loc } from "../shared.mjs";
import { fresh } from "./fresh.mjs";
import { changesText } from "../../adapter/effects/change-text.mjs";
import { markEffects, unmarkedItemEffects } from "../../adapter/spells/antimagic.mjs";

/** A name may be a translation key of the Core (an effect its corrections create). */
const nameOf = effect => (/^DND5ECOMBAT\./.test(effect.name ?? "") ? game.i18n.localize(effect.name) : effect.name ?? "");

/**
 * What the preview says of the powers a repair would give at once: such a line is never ticked, the GM reads this first.
 * @param {object[]} effects  Effects (source data) at work as soon as they are on the sheet.
 */
export function powerText(effects) {
  const what = effects.map(e => { const changes = changesText(e); return changes ? `${nameOf(e)} (${changes})` : nameOf(e); }).join(" ; ");
  return loc("Diagnostic.GivesPower", { what: esc(what) });
}

/** The effects just put on a magic item get their magical mark at once (§436): otherwise the "magical-effects" check lists them next time. */
export async function markGiven(item, ids) {
  const now = fresh(item);
  await markEffects(now, unmarkedItemEffects(now).filter(id => ids.includes(id)));
}
