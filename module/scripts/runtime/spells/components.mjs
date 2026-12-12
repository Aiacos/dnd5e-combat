/**
 * Arcana lot 6 (F10): a spell an item granted, cast at will (`spellComponents` with `granted` and `atWill`: the eight mastered schools,
 * Rote Casting). The use goes out without a slot (`consume.spellSlot: false`, documents/activity/mixin.mjs), as a free cast does.
 * Registered before registerTurn, which counts the slot. What the caster does without (components) is read where each component is
 * checked (adapter/spells/components.mjs: Silence, free hand, hiding, Counterspell).
 */

import { atWillCast } from "../../adapter/spells/components.mjs";
import { route } from "../router.mjs";
import { log } from "../shared.mjs";

function onPreUse(activity, usageConfig) {
  if ( !atWillCast(activity) ) return true;
  usageConfig.consume = { ...((typeof usageConfig.consume === "object") ? usageConfig.consume : {}), spellSlot: false };
  log(`${activity.actor.name}: ${activity.item.name} cast at will, no slot`);
  return true;
}

export function registerAtWillSpells() {
  route("dnd5e.preUseActivity", onPreUse, { cancellable: true, label: "at-will spell: slot not lifted" });
}
