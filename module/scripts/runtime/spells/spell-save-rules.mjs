/**
 * Heroes of Faerun F5, brick 5 (core/spells/spell-save-rules.mjs).
 *  - `castOption` (Blessing of Moonlight): on the caster's client, as one of the named spells is cast and the feature has its uses left,
 *    the use is suspended and the caster asked "Modify it?" ("No" first; no answer: No), then relaunched with the answer, as the Ritual
 *    question (runtime/characters/grimoire.mjs). "Yes" is carried by the usage card (flag `castOption`, the feature's id); on the active
 *    GM, the card spends the feature's uses, puts its `casterEffects` on the caster dependent on the spell's concentration, and marks
 *    that concentration with the feature's id (the saves of later turns are against "this" casting).
 *  - `onSpellSave` (Absorb Spells, Blessing of Moonlight): on the active GM, at the end of a resolution of one of the bearer's named
 *    spells, each creature that failed its save has the feature's activity used — on the bearer, or on another creature the bearer sees
 *    within the activity's range, chosen by the bearer's player (else the GM; no answer: the first, the bearer). dnd5e's own use: its
 *    consumption (Sorcery Points back), card and healing roll are shown to everyone.
 */

import { MODULE_ID } from "../../constants.mjs";
import { STEPS } from "../../core/engine/action.mjs";
import { castOptionOffered, spellSaveApplies } from "../../core/spells/spell-save-rules.mjs";
import { contentOf, identifierOf } from "../../adapter/content/content.mjs";
import { askChoice } from "../../adapter/engine/choices.mjs";
import { placeItemEffect } from "../../adapter/effects/effects.mjs";
import { concentrationOn } from "../../adapter/summons/summons.mjs";
import { afterCastCandidates } from "../../adapter/spells/after-cast.mjs";
import { useOn } from "./after-cast.mjs";
import { concentrationOf } from "./caster-effects.mjs";
import { relaunchUse } from "../engine/relaunch.mjs";
import { enqueue } from "../queue.mjs";
import { route } from "../router.mjs";
import { log, loc, notice } from "../shared.mjs";

const spellIdOf = item => identifierOf(item)?.id ?? item?.system?.identifier ?? null;
const usesLeft = item => Math.max(0, (Number(item.system.uses?.max) || 0) - (Number(item.system.uses?.spent) || 0));
const tokenOf = actor => actor?.getActiveTokens?.(false, true)?.[0] ?? null;
/** Resolutions already answered (one pass per resolution, whatever replays its last step). */
const answered = new Set();

/** The feature of the caster whose `castOption` offers to modify this spell now, or null. */
function optionFeature(actor, spell) {
  const id = spellIdOf(spell);
  return Array.from(actor.items).find(i => castOptionOffered(contentOf(i).entry?.castOption, { spell: id, usesLeft: usesLeft(i) })) ?? null;
}

function onPreUse(activity, usageConfig, dialogConfig, messageConfig) {
  const actor = activity?.actor;
  if ( (activity?.item?.type !== "spell") || !actor ) return true;
  const ours = usageConfig?.[MODULE_ID] ?? {};
  if ( "castOption" in ours ) {
    if ( ours.castOption && messageConfig ) foundry.utils.setProperty(messageConfig, `data.flags.${MODULE_ID}.castOption`, ours.castOption);
    return true;
  }
  const feature = optionFeature(actor, activity.item);
  if ( !feature ) return true;
  (async () => {
    const answer = await askChoice(actor, {
      actor: actor.uuid, item: feature.name, prompt: loc("CastOption.Question", { item: feature.name, spell: activity.item.name }),
      options: [{ id: "no", label: loc("AfterCast.No") }, { id: "yes", label: loc("AfterCast.Yes") }]
    });
    const chosen = (answer?.id === "yes") ? feature.id : null;
    log(`${actor.name}: ${activity.item.name} ${chosen ? "modified" : "not modified"} by ${feature.name}`);
    const { subsequentActions, ...rest } = usageConfig;
    await relaunchUse(activity, { ...rest, [MODULE_ID]: { ...ours, castOption: chosen } }, dialogConfig, messageConfig);
  })().catch(err => console.error(`${MODULE_ID} | cast option`, err));
  return false;
}

/** The usage card of a modified casting: the uses, the caster's effects, the concentration marked. */
async function onUsage(message) {
  const id = message.getFlag(MODULE_ID, "castOption");
  if ( !id || (message.type !== "usage") ) return;
  const spell = message.getAssociatedActivity?.()?.item;
  const caster = spell?.actor;
  const feature = caster?.items.get(id);
  const option = feature ? contentOf(feature).entry?.castOption : null;
  if ( !option ) return;
  await feature.update({ "system.uses.spent": (Number(feature.system.uses?.spent) || 0) + option.uses });
  const concentration = await concentrationOf(spell);
  if ( concentration ) await concentration.setFlag(MODULE_ID, "castOption", feature.id);
  for ( const effectId of option.casterEffects ?? [] ) {
    const placed = await placeItemEffect(feature, effectId, caster, { dependentOn: concentration?.uuid ?? null });
    if ( placed ) log(`${feature.name}: "${placed.name}" on ${caster.name}`);
  }
  notice(tokenOf(caster), loc("CastOption.Modifie", { item: feature.name, spell: spell.name }), "gain");
}

/** Which feature modified this casting: its usage card, else the concentration it marked. */
function modifiedBy(resolution, spell) {
  return game.messages.get(resolution.origin ?? "")?.getFlag(MODULE_ID, "castOption")
    ?? concentrationOn(spell)?.getFlag(MODULE_ID, "castOption") ?? null;
}

async function onResolution(resolution) {
  if ( (resolution.step !== STEPS.DONE) || answered.has(resolution.id) ) return;
  answered.add(resolution.id);
  if ( answered.size > 500 ) answered.delete(answered.values().next().value);
  const spell = fromUuidSync(resolution.activity ?? "", { strict: false })?.item ?? null;
  const caster = spell?.actor;
  if ( (spell?.type !== "spell") || !caster ) return;
  const id = spellIdOf(spell);
  const by = modifiedBy(resolution, spell);
  for ( const feature of Array.from(caster.items) ) {
    const rule = contentOf(feature).entry?.onSpellSave;
    const activity = rule ? feature.system.activities?.get(rule.use) : null;
    if ( !activity ) continue;
    for ( const t of resolution.targets ) {
      if ( t.unaffected || !spellSaveApplies(rule, { spell: id, modifiedBy: by, feature: feature.id, failed: t.save?.success === false }) ) continue;
      await answerFailedSave(feature, activity, rule, caster, fromUuidSync(t.token, { strict: false }));
    }
  }
}

async function answerFailedSave(feature, activity, rule, caster, failer) {
  const cast = { actor: caster, token: tokenOf(caster) };
  if ( !cast.token ) return;
  let chosen = cast.token;
  if ( rule.target === "creature" ) {
    const candidates = afterCastCandidates({ target: "creature" }, cast, activity, null).filter(t => t !== failer);
    if ( !candidates.length ) return;
    candidates.sort((a, b) => (b === cast.token) - (a === cast.token));
    const answer = await askChoice(caster, {
      actor: caster.uuid, item: feature.name, prompt: loc("SpellSave.Qui", { item: feature.name, name: failer?.name ?? "?" }),
      options: candidates.map(t => ({ id: t.uuid, label: t.name }))
    });
    chosen = candidates.find(t => t.uuid === answer?.id) ?? candidates[0];
  }
  log(`${feature.name}: ${failer?.name ?? "a creature"} failed its save — ${activity.name || activity.id} on ${chosen.name}`);
  await useOn(activity, chosen, {}, cast);
}

export function registerCastOption() {
  route("dnd5e.preUseActivity", onPreUse, { cancellable: true, label: "cast option: spell not modified" });
}

export function registerSpellSaveRules() {
  route("createChatMessage", message => ((message.type === "usage") ? enqueue(`cast-option:${message.id}`, () => onUsage(message)) : null),
    { executor: true, label: "cast option: uses, effects or mark not applied" });
  route(`${MODULE_ID}.resolution`, resolution => enqueue(`spell-save:${resolution.id}`, () => onResolution(resolution)),
    { executor: true, label: "failed save against my spell: feature not used" });
}
