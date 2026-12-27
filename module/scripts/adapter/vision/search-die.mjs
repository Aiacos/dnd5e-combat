/**
 * What a character has to spend on a search (VIS-178), read from its sheet, its effects and its allies in reach; and what the choice does
 * to an evaluated roll (VIS-179). Nothing here looks at what is hidden around.
 */

import { SEARCH_SKILL, SEARCH_SKILLS, searchKindOf, changedD20 } from "../../core/vision/search-die.mjs";
import { formulaShown } from "../../core/rolls/formula-text.mjs";
import { activityOffered, riderActivity, rollBonusFormula } from "../../core/rolls/reroll.mjs";
import { d20Keep } from "../../core/rolls/d20.mjs";
import { inspirationOf, usesLeftFor, rollFormulaOf, reactionLeft, wearsEffect } from "../characters/inspiration.mjs";
import { aidsFor, guidanceSpellOf, isGuided } from "../rolls/skill-aid.mjs";
import { hasHeroic } from "../rolls/heroic.mjs";
import { contentOf } from "../content/content.mjs";
import { wornOrNotEquipment } from "../engine/triggers.mjs";

const t = (key, data) => game.i18n.format(`DND5ECOMBAT.FouilleDe.${key}`, data ?? {});

/** The added die, reroll or fixed d20 of one item, or null. */
function itemOption(actor, item) {
  const rule = contentOf(item).entry?.rollBonus;
  const kind = searchKindOf(rule, { ability: actor.system?.skills?.[SEARCH_SKILL]?.ability ?? null });
  if ( !kind || !wornOrNotEquipment(item) || (rule.whileEffect && !wearsEffect(actor, rule.whileEffect)) ) return null;
  const activity = riderActivity(item.system.activities?.get(rule.activity), item.system.activities);
  if ( !activity || !activityOffered(activity) || !(usesLeftFor(activity) > 0) ) return null;
  const reaction = rule.reaction || (activity.activation?.type === "reaction");
  if ( reaction && !reactionLeft(actor) ) return null;
  const raw = (kind === "die") ? rollBonusFormula(rule, rollFormulaOf(activity)) : null;
  if ( (kind === "die") && !raw ) return null;
  return { id: `item.${item.id}`, kind, label: item.name, item, rule, activity, reaction, value: rule.reroll?.sets ?? null,
    formula: raw ? formulaShown(raw, activity.getRollData?.() ?? actor.getRollData()) : "" };
}

/**
 * Everything this character may spend on a search.
 * @param {Actor} actor
 * @returns {Array<{id: string, kind: "die"|"reroll"|"set", label: string, formula: string, value?: number|null}>}  with what is needed to spend it
 */
export function searchDiceOf(actor) {
  if ( !actor ) return [];
  const out = [];
  const inspiration = inspirationOf(actor);
  if ( inspiration ) out.push({ id: "inspiration", kind: "die", label: game.i18n.localize("DND5ECOMBAT.Inspiration.Nom"), formula: inspiration.formula, inspiration });
  if ( !SEARCH_SKILLS.some(skill => isGuided(actor, skill)) ) {
    for ( const aid of aidsFor(actor, { skill: SEARCH_SKILL }).filter(a => a.kind === "guidance") ) {
      const spell = guidanceSpellOf(aid.helper).name;
      out.push({ id: `guidance.${aid.token.id}`, kind: "die", formula: "1d4", aid,
        label: aid.self ? spell : t("AssistanceDe", { spell, name: aid.token.name }) });
    }
  }
  if ( hasHeroic(actor) ) out.push({ id: "heroic", kind: "reroll", label: game.i18n.localize("DND5ECOMBAT.Heroique.Nom"), formula: "" });
  for ( const item of actor.items ?? [] ) {
    const option = itemOption(actor, item);
    if ( option ) out.push(option);
  }
  return out;
}

/** A die the roll itself bounds (Reliable Talent: `min10`). */
function bounded(value, modifiers=[]) {
  for ( const m of modifiers ) {
    const [, side, limit] = /^(min|max)(\d+)$/.exec(m) ?? [];
    if ( side ) value = Math[(side === "min") ? "max" : "min"](value, Number(limit));
  }
  return value;
}

/**
 * Changes the d20 of an evaluated roll: the old die stays in its results, struck out as Foundry strikes a rerolled one, in the same place.
 * @param {D20Roll} roll
 * @param {"reroll"|"set"} kind
 * @param {number} value
 * @returns {number}  what the total gained
 */
export function changeRoll(roll, kind, value) {
  const die = roll.dice?.find(d => d.faces === 20);
  // In play: kept, or dropped by Advantage / Disadvantage. A die already replaced (Halfling Luck) is neither.
  const live = (die?.results ?? []).filter(r => r.active || r.discarded);
  if ( !live.length ) return 0;
  const face = r => r.count ?? r.result;
  const mode = (live.length < 2) ? null : (d20Keep(die.modifiers, die.options?.advantageMode) === "kl") ? "disadvantage" : "advantage";
  const before = live.map(face);
  const { values, kept, delta } = changedD20({ values: before, mode }, kind, (kind === "set") ? value : bounded(value, die.modifiers));
  if ( !delta ) return 0;
  const keptIndex = values.indexOf(kept);
  live.forEach((old, i) => {
    const state = (i === keptIndex) ? { active: true, discarded: false } : { active: false, discarded: true };
    if ( values[i] === before[i] ) { Object.assign(old, state); return; }
    die.results.splice(die.results.indexOf(old), 1, { result: values[i], ...state }, { ...old, active: false, discarded: false, rerolled: true });
  });
  roll._total += delta;
  return delta;
}
