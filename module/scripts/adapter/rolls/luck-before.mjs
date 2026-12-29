/**
 * #468: the Luck Point chosen in dnd5e's roll window, on the Foundry side — what the creature has to spend, and the spending, through the
 * feat's own activity as after the roll (adapter/characters/inspiration.mjs, `offerRollBonus`); and the point given back.
 */

import { MODULE_ID } from "../../constants.mjs";
import { luckOffered, spentAfterReturn } from "../../core/rolls/luck-before.mjs";
import { activityOffered, riderActivity, rollBonusAnswers } from "../../core/rolls/reroll.mjs";
import { usesLeftFor } from "../characters/inspiration.mjs";
import { contentOf } from "../content/content.mjs";
import { wornOrNotEquipment } from "../engine/triggers.mjs";
import { logQuiet } from "../../quiet.mjs";

/** World setting: the button in the roll window. Off by default — a table chooses to see it. */
export const LUCK_SETTING = "luckBeforeRoll";

/**
 * The item whose Luck Point this creature may spend on its own roll, or null.
 * @param {Actor} actor
 * @param {"attack"|"save"|"check"} kind
 * @returns {{item: Item, activity: Activity, left: number}|null}
 */
export function luckBeforeFor(actor, kind) {
  for ( const item of actor?.items ?? [] ) {
    const rule = contentOf(item).entry?.rollBonus;
    if ( !rule?.luck || !rollBonusAnswers(rule) || !wornOrNotEquipment(item) ) continue;
    const activity = riderActivity(item.system.activities?.get(rule.activity), item.system.activities);
    if ( !activity || !activityOffered(activity) ) continue;
    const left = usesLeftFor(activity);
    if ( luckOffered(rule, kind, left) ) return { item, activity, left };
  }
  return null;
}

/** Spends the point; false when dnd5e refused. */
export async function spendLuck({ activity }) {
  return !!await activity.use({ [MODULE_ID]: { confirmed: true } }, { configure: false }, { create: false }).catch(logQuiet);
}

/** Gives back the item uses the activity cost, as `refundFailed` does (adapter/characters/inspiration.mjs); false when none was spent. */
export async function giveLuckBack(activity) {
  let given = false;
  for ( const target of activity.consumption?.targets ?? [] ) {
    if ( target.type !== "itemUses" ) continue;
    const paid = target.target ? activity.actor?.items.get(target.target) : activity.item;
    const spent = spentAfterReturn(paid?.system?.uses?.spent, target.value);
    if ( spent === null ) continue;
    await paid.update({ "system.uses.spent": spent });
    given = true;
  }
  return given;
}
