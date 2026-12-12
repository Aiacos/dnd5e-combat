/**
 * Arcana lot 9 (6b): `summonZone` read in Foundry — an activity whose area is an emanation from a summon of its user (Elemental
 * Familiar, Energy Pulse: "a 5-foot Emanation originating from your familiar"), and what may stand in the way: no such summon on the
 * scene, the summon too far (`within`), its Reaction already taken (`reaction`). The rule is in core/summons/summon-source.mjs.
 */

import { contentOf } from "../content/content.mjs";
import { summonInfoOf } from "../engine/triggers.mjs";
import { reactionState } from "../engine/reactions.mjs";
import { distanceBetween } from "../turn/turn.mjs";
import { lengthIn, readUnitFactors } from "../movement/units.mjs";
import { summonAnswers, withinLeash } from "../../core/summons/summon-source.mjs";

/** The `summonZone` rule of this activity, or null. */
export function summonZoneOf(activity) {
  return activity?.item ? (contentOf(activity.item).entry?.summonZone?.[activity.id] ?? null) : null;
}

/** The tokens, on this scene, of the creatures `actor` summoned that answer `kind` / `summonedBy`. */
export function summonTokensOf(actor, kind, summonedBy=null, scene=canvas?.scene) {
  if ( !actor || !scene ) return [];
  return scene.tokens.filter(t => {
    const info = summonInfoOf(t.actor);
    return !!info && (info.summoner === actor) && summonAnswers(kind, summonedBy, info);
  });
}

/** The summoner's tokens on the summon's scene. */
function summonerTokensOn(actor, scene) {
  return (actor?.token ? [actor.token] : (actor?.getActiveTokens?.(false, true) ?? [])).filter(t => t.parent === scene);
}

/**
 * The summon an activity's area comes from, and what is wrong with it (forceable issues: runtime/turn/turn.mjs `useIssues`).
 * @returns {{rule: object, token: TokenDocument|null, issues: Array<"summonAbsent"|"summonFar"|"summonNoReaction">}|null}  null: no rule.
 */
export function summonZoneCarrier(activity) {
  const rule = summonZoneOf(activity);
  if ( !rule ) return null;
  const tokens = summonTokensOf(activity.actor, rule.carrier, rule.summonedBy ?? null);
  const scene = canvas?.scene;
  const limit = rule.within ? lengthIn(rule.within.distance, rule.within.units, scene?.grid?.units ?? "ft", readUnitFactors()) : null;
  const near = tokens.filter(t => withinLeash(summonerTokensOn(activity.actor, t.parent).map(m => distanceBetween(t, m).value), limit));
  const token = near[0] ?? tokens[0] ?? null;
  const issues = [];
  if ( !token ) issues.push("summonAbsent");
  else {
    if ( !near.length ) issues.push("summonFar");
    const state = rule.reaction ? reactionState(token.actor) : null;
    if ( state && (state.incapacitated || !state.reactionAvailable) ) issues.push("summonNoReaction");
  }
  return { rule, token, issues };
}
