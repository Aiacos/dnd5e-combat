/**
 * Why an effect the creature carries refuses it a spell or a magic use (the issues of runtime/turn/turn.mjs, `useIssues`).
 */
import { contentOf } from "../../adapter/content/content.mjs";
import { borneItemOf } from "../../adapter/engine/facts.mjs";
import { isSpellCast } from "../../adapter/items/scrolls.mjs";
import { noVerbalBoonOf } from "../../adapter/spells/no-verbal.mjs";
import { loc } from "../shared.mjs";

/**
 * The reasons a spell or a magic use is refused to the creature by an effect it carries (the issues of runtime/turn/turn.mjs, `useIssues`):
 *  - §284, Alienation (`noSpells`): « can't cast spells or take the Magic action » (spells, scrolls, magic items);
 *  - F8 C, Make Them Sing: charmed by the boon bearer's Irresistible Dance, no spell with a Verbal component.
 * @param {Activity} activity
 * @returns {string[]} The localized refusals.
 */
export function spellRefusalsOf(activity) {
  const magicUse = isSpellCast(activity.item) || (activity.item?.system?.properties?.has?.("mgc") && (activity.activation?.type === "action"));
  const befuddled = magicUse
    ? (activity.actor?.effects ?? []).map(e => (!e.disabled && !e.isSuppressed) ? borneItemOf(e) : null)
      .find(item => item && (item !== activity.item) && (contentOf(item).entry?.noSpells === true)) ?? null
    : null;
  const singing = noVerbalBoonOf(activity);
  return [...(befuddled ? [loc("Souci.noSpells", { item: befuddled.name })] : []), ...(singing ? [loc("Souci.noVerbalSong", { item: singing.name })] : [])];
}
