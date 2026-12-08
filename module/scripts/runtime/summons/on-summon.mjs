/**
 * When a summoned creature arrives (content key `onSummon`, core/summons/on-summon.mjs; Arcana Unleashed lot 4, family F2). dnd5e calls
 * `dnd5e.postSummon(activity, profile, tokens)` on the summoning client (documents/activity/summon.mjs), which owns the caster: each
 * item of the caster whose rule matches the summoning spell uses its activity on every creature placed, without a question (Durable
 * Summons: Temporary Hit Points and Resistances). What it gives may end with `endsWhen.tempHpGone` (runtime/effects/endings.mjs).
 */

import { MODULE_ID } from "../../constants.mjs";
import { onSummonRules, summonMatches } from "../../core/summons/on-summon.mjs";
import { summonCastOf } from "../../adapter/spells/after-cast.mjs";
import { contentOf } from "../../adapter/content/content.mjs";
import { useOn } from "../spells/after-cast.mjs";
import { enqueue } from "../queue.mjs";
import { route } from "../router.mjs";
import { log } from "../shared.mjs";

async function onPostSummon(activity, tokens) {
  const caster = activity?.item?.actor;
  const placed = (tokens ?? []).map(t => t.document ?? t).filter(t => t?.actor);
  if ( !caster || !placed.length ) return;
  const level = Number(placed[0].actor.flags?.dnd5e?.summon?.level) || null;
  const summon = summonCastOf(activity, level);
  if ( !summon ) return;
  const casterToken = caster.isToken ? caster.token : (caster.getActiveTokens?.(false, true)?.[0] ?? null);
  for ( const item of Array.from(caster.items) ) {
    for ( const rule of onSummonRules(contentOf(item).entry?.onSummon) ) {
      if ( !summonMatches(rule, summon) ) continue;
      const feature = item.system.activities?.get(rule.activity);
      if ( !feature ) continue;
      for ( const token of placed ) {
        log(`${item.name}: ${feature.name || feature.id} on ${token.name}, summoned by ${summon.spell.name}`);
        await useOn(feature, token, {}, { actor: caster, token: casterToken })
          .catch(err => console.error(`${MODULE_ID} | ${item.name}`, err));
      }
    }
  }
}

export function registerOnSummon() {
  route("dnd5e.postSummon", (activity, profile, tokens) => enqueue(`on-summon:${activity?.uuid}`, () => onPostSummon(activity, tokens)),
    { label: "summoned creature: feature not applied on arrival" });
}
