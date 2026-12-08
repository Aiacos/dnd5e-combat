/**
 * #291 (§569): a dnd5e rule bonus limited to one damage roll per cast (`oncePerCastRules`).
 *
 * The Player's Handbook 3.0.0 gives Elemental Affinity as an effect whose `dnd5e.bonus` change adds the Charisma modifier to every
 * damage roll of that type; dnd5e takes it once per roll (`consumed`, `_buildDamageConfig`), so every ray of Scorching Ray got it.
 * Without patching dnd5e: before the roll, the roll is tied to its cast (`dnd5e.preRollDamageV2`); after dnd5e built each roll's
 * rule bonus (`dnd5e.postBuildDamageRollConfig`, also on each rebuild of its dialog), a limited rule the cast already used leaves
 * that roll's formula; once the rolls are final (`dnd5e.postDamageRollConfiguration`), what this roll took is marked on the cast.
 * The engine's own once-per-cast triggers (`oncePerCast`) are handled with the bonus damage (runtime/engine/triggers.mjs).
 */
import { MODULE_ID } from "../../constants.mjs";
import { splitRuleBonus } from "../../core/spells/once-per-cast.mjs";
import { castOfDamageRoll, onceRuleKey, spendInCast, spentInCast } from "../../adapter/spells/once-per-cast.mjs";
import { route } from "../router.mjs";
import { log } from "../shared.mjs";

/** dnd5e's set of rules taken in one build of the rolls → the rules already seen in it (to find what each roll took). */
const seen = new WeakMap();

function onPreRollDamage(config, dialog, message) {
  const cast = castOfDamageRoll(message);
  if ( cast ) config[MODULE_ID] = { ...(config[MODULE_ID] ?? {}), cast };
  return true;
}

function onPostBuild(process, config, index) {
  const ours = process?.[MODULE_ID];
  const consumed = process?.rules?.consumed;
  if ( !ours?.cast || !(consumed instanceof Set) ) return;
  // A new build starts at the first roll, with a new set (`_buildDamageConfig`): what this roll took is what the set gained.
  if ( (index === 0) || !seen.has(consumed) ) {
    seen.set(consumed, new Set());
    ours.takes = [];
  }
  const before = seen.get(consumed);
  const fresh = Array.from(consumed).filter(r => !before.has(r));
  fresh.forEach(r => before.add(r));
  const { formula, taken, dropped } = splitRuleBonus(fresh, { keyOf: onceRuleKey, isSpent: key => spentInCast(ours.cast, key) });
  ours.takes = [...new Set([...(ours.takes ?? []), ...taken])];
  if ( !dropped.length ) return;
  if ( formula ) config.data.ruleBonus = formula;
  else {
    delete config.data.ruleBonus;
    config.parts = (config.parts ?? []).filter(p => p !== "@ruleBonus");
  }
  log(`once per cast: ${dropped.map(r => onceRuleKey(r)).join(", ")} already used by this cast, left out of this roll`);
}

function onPostConfiguration(rolls, process) {
  const ours = process?.[MODULE_ID];
  if ( !ours?.cast || !rolls?.length ) return true;
  for ( const key of ours.takes ?? [] ) {
    spendInCast(ours.cast, key);
    log(`once per cast: ${key} used by this cast`);
  }
  return true;
}

export function registerOncePerCast() {
  route("dnd5e.preRollDamageV2", onPreRollDamage, { cancellable: true, label: "once per cast: damage roll not tied to its cast" });
  route("dnd5e.postBuildDamageRollConfig", onPostBuild, { label: "once per cast: rule bonus not limited" });
  route("dnd5e.postDamageRollConfiguration", onPostConfiguration, { cancellable: true, label: "once per cast: bonus not marked" });
}
