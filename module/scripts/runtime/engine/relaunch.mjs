/**
 * §448: relaunch a use suspended by the engine (aiming, legality window, choice of a form, of a ritual…). A use
 * already forced in an antimagic field (`antimagicForced`, runtime/spells/antimagic.mjs) keeps the field lifted for its relaunch:
 * dnd5e checks `canUse` as soon as `use()` is entered and would refuse otherwise, without a card, after the GM has been warned of
 * the forcing (seen on the test bench on 2026-11-14: Wand of Magic Missiles, aiming of the three missiles, nothing leaves). Every
 * relaunch of a received configuration goes through here (rule "relance-forcee" of tests/das-tests.json).
 */

import { MODULE_ID } from "../../constants.mjs";
import { withAntimagicLifted } from "../spells/antimagic.mjs";
import { holdUsage } from "./lifecycle.mjs";

/** `activity.use(usage, dialog, message)`, the antimagic field lowered for the duration of the call if the use was forced. */
export function relaunchUse(activity, usage, dialog, message) {
  // §636: the use is held open while its relaunch runs (dnd5e's window, the area being placed, the card).
  if ( !usage?.[MODULE_ID]?.antimagicForced ) return holdUsage(activity, activity.use(usage, dialog, message));
  return holdUsage(activity, withAntimagicLifted(activity.actor, activity.item, () => activity.use(usage, dialog, message)));
}
