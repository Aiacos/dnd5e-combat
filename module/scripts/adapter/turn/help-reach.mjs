/**
 * The reach of the Help action on an attack, read on the actor (content key `helpReach`, core/turn/help-reach.mjs): the widest the actor's
 * features give, and the range it makes for an activity that counts as Help. What the distracted creature perceives is read in
 * adapter/vision/help-perceived.mjs (sight and hearing import the turn adapter: this file must not import them).
 */

import { contentOf } from "../content/content.mjs";
import { takesBasicAction } from "./basics.mjs";
import { lengthIn } from "../movement/units.mjs";
import { widestHelpReach } from "../../core/turn/help-reach.mjs";

/** The widest `helpReach` of an actor's features, or null. */
export function helpReachOf(actor) {
  const reaches = Array.from(actor?.items ?? []).map(item => contentOf(item).entry?.helpReach).filter(Boolean);
  return widestHelpReach(reaches, r => lengthIn(r.value, r.units, "ft"));
}

/** The reach this activity has through `helpReach` (the Help action counts, an ability check's aid does not), or null. */
export function helpReachFor(activity) {
  return (activity?.actor && takesBasicAction(activity, "help")) ? helpReachOf(activity.actor) : null;
}

/** The range such an activity gets in place of its own (touch), marked with the reach that made it; null without `helpReach`. */
export function helpRangeOf(activity) {
  const reach = helpReachFor(activity);
  return reach ? { value: reach.value, long: null, units: reach.units, helpReach: reach } : null;
}
