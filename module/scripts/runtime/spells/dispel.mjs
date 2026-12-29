/**
 * §37.2: Dispel Magic. At the use message of a spell whose content declares `dispel` (active GM): for each target
 * of the message, the ongoing spells (adapter/spells/dispel.mjs) end automatically up to level 3 or that of the spell slot, the
 * others on a check of the caster's spellcasting ability against DC 10 + level (core/spells/dispel.mjs, rolled by the engine). A
 * card says what ended and what resisted (flag `dispel`, read by the scenarios).
 * §403: "one creature, object, or magical effect within range" — without a designated creature, the caster chooses a spell area
 * within range (Web, Moonbeam, Darkness…; adapter/spells/dispel.mjs, `spellZonesNear`), which ends like a spell on a creature:
 * its concentration removed, otherwise the area. The objects (enchantment of a weapon): up to the GM.
 * SPL-148: cast by hand, the area is chosen before the use (ui/dispel-choice.mjs) and comes with the message (flag `dispelZone`); the question
 * below is for a use that left with neither a creature nor an area (targeting mode off, a use launched by the engine or a macro).
 * §496 (brick B16): `dispel: { upTo, beyond, keepBySlot }` — fixed cap; beyond it nothing (`none`) or the check; `keepBySlot`:
 * before a Concentration spell ends, the creature that concentrates on it can, with its Reaction (Incapacitated or without a
 * Reaction: no), spend a spell slot of level 1 or higher to keep it (question to its player, otherwise to the GM; "let it end"
 * is the first option).
 */

import { MODULE_ID } from "../../constants.mjs";
import { dispelPlan, dispelRule } from "../../core/spells/dispel.mjs";
import { spellsOn, endSpell, castingAbilityOf, castingCheck, dispellableZones } from "../../adapter/spells/dispel.mjs";
import { askChoice } from "../../adapter/engine/choices.mjs";
import { speakerTokenOf } from "../../adapter/turn/turn.mjs";
import { contentOf, identifierOf } from "../../adapter/content/content.mjs";
import { route } from "../router.mjs";
import { relaunchUse } from "../engine/relaunch.mjs";
import { log, loc, notice } from "../shared.mjs";
import { reactionState } from "../../adapter/engine/reactions.mjs";
import { slotsFor, spendSlot } from "../../adapter/turn/ready.mjs";
import { spendBudget } from "../turn/neighbours.mjs";

async function onUsage(message) {
  if ( (message.type !== "usage") || message.getFlag(MODULE_ID, "areaTick") || message.getFlag(MODULE_ID, "resave") ) return;
  const item = message.getAssociatedItem?.();
  const rule = dispelRule(contentOf(item).entry?.dispel);
  if ( !rule ) return;
  const caster = message.getAssociatedActor?.() ?? item.actor;
  const slot = Number(message.system?.level) || Number(item.system?.level) || 3;
  const targets = message.system?.targets ?? [];
  if ( !targets.length ) return dispelZone(message, item, caster, slot, rule);
  for ( const t of targets ) {
    const token = await fromUuid(t.token ?? "");
    const actor = token?.actor ?? (await fromUuid(t.actor ?? ""));
    if ( !actor ) continue;
    const spells = spellsOn(actor, { except: item });
    const byKey = new Map(spells.map(s => [s.key, s]));
    const ended = [];
    const resisted = [];
    const kept = [];
    for ( const step of dispelPlan(spells, slot, rule) ) {
      const spell = byKey.get(step.key);
      const r = await resolveStep(item, caster, spell, step, rule);
      if ( r.kept ) kept.push({ name: spell.name, level: spell.level, by: r.kept.by, slot: r.kept.slot });
      else if ( r.ends ) ended.push({ name: spell.name, level: spell.level, total: r.total });
      else resisted.push({ name: spell.name, level: spell.level, total: r.total, dc: step.dc, ...(step.none ? { beyond: true } : {}) });
      log(`${item.name} on ${actor.name}: ${spell.name} (level ${spell.level}) ${r.kept ? `kept by ${r.kept.by} (slot ${r.kept.slot})` : (r.ends ? "ends" : "resists")}`
        + `${step.none ? " — beyond the ceiling, no check" : (step.auto ? "" : ` — check ${r.total} vs DC ${step.dc}`)}`);
    }
    const lines = [
      ...ended.map(s => loc("Dissipation.Cesse", { spell: s.name, level: s.level })),
      ...resisted.map(s => s.beyond ? loc("Dissipation.HorsPortee", { spell: s.name, level: s.level })
        : loc("Dissipation.Resiste", { spell: s.name, level: s.level, total: s.total ?? "—", dc: s.dc })),
      ...kept.map(s => loc("Dissipation.Garde", { spell: s.name, level: s.level, name: s.by, slot: s.slot }))
    ];
    await ChatMessage.implementation.create({
      speaker: ChatMessage.implementation.getSpeaker({ actor: caster }),
      content: `<p><strong>${loc("Dissipation.Titre", { item: item.name, name: actor.name })}</strong></p>`
        + (lines.length ? lines.map(l => `<p>${l}</p>`).join("") : `<p>${loc("Dissipation.Rien")}</p>`),
      flags: { [MODULE_ID]: { dispel: { target: t.token ?? actor.uuid, slot, ended, resisted, kept } } }
    });
  }
}

/**
 * A spell facing Dispel Magic: it ends automatically, on a check, or stays (beyond the ceiling with `none`, failed check);
 * §496: before ending, the concentrating creature can keep it (`keepBySlot`).
 * Returns `{ ends, total, kept }` (`kept`: `{ by, slot }`).
 */
async function resolveStep(item, caster, spell, step, rule) {
  if ( step.none ) return { ends: false, total: null, kept: null };
  let ends = step.auto;
  let total = null;
  if ( !ends ) {
    // §306 (C11 pass): Spell Breaker (Abjurer 10) — "you add your Proficiency Bonus to the check" of Dispel Magic.
    const breaker = (identifierOf(item).id === "dispel-magic") && caster.items.some(i => identifierOf(i).id === "spell-breaker");
    total = await castingCheck(caster, castingAbilityOf(item, caster), step.dc, { bonus: breaker ? (Number(caster.system.attributes?.prof) || 0) : 0 });
    if ( breaker ) log(`${caster.name}: Spell Breaker, proficiency bonus added to the check (${total})`);
    ends = (total !== null) && (total >= step.dc);
  }
  if ( !ends ) return { ends, total, kept: null };
  const kept = rule.keepBySlot ? await keepWithSlot(item, spell) : null;
  if ( !kept ) await endSpell(spell);
  return { ends: !kept, total, kept };
}

/**
 * §496: does the creature concentrating on this spell keep it, with its Reaction and a slot of level 1+? On the active GM; the
 * question goes to its player (otherwise the GM). Returns `{ by, slot }` (name, level of the slot spent), or null.
 */
async function keepWithSlot(item, spell) {
  const concentration = spell.concentration ? await fromUuid(spell.concentration) : null;
  const holder = concentration?.parent;
  if ( !(holder instanceof Actor) ) return null;
  const state = reactionState(holder);
  if ( state.incapacitated || !state.reactionAvailable ) { log(`${item.name}: ${holder.name} cannot react to keep ${spell.name}`); return null; }
  const slots = slotsFor(holder, 1);
  if ( !slots.length ) { log(`${item.name}: ${holder.name} has no spell slot left to keep ${spell.name}`); return null; }
  const answer = await askChoice(holder, { actor: holder.uuid, item: item.name,
    prompt: loc("Dissipation.GarderQuestion", { spell: spell.name, level: spell.level }),
    options: [{ id: "end", label: loc("Dissipation.Laisser"), icon: "fa-solid fa-xmark" },
      ...slots.map(s => ({ id: s.key, label: loc("Dissipation.GarderEmplacement", { level: s.level, value: s.value }), icon: "fa-solid fa-shield-halved" }))] });
  const chosen = slots.find(s => s.key === answer?.id);
  if ( !chosen ) { log(`${item.name}: ${holder.name} lets ${spell.name} end`); return null; }
  if ( !(await spendSlot(holder, chosen.key)) ) return null;
  await spendBudget(holder, "reaction");
  const token = holder.token ?? holder.getActiveTokens?.(false, true)?.[0] ?? null;
  notice(token, { key: "Dissipation.Avis", data: { spell: spell.name } }, "reaction", { all: true, action: "dispelKept", outcome: "success" });
  log(`${item.name}: ${holder.name} keeps ${spell.name} with their Reaction and a level ${chosen.level} slot`);
  return { by: holder.name, slot: chosen.level };
}

/**
 * SPL-148: the suspended use leaves on the area its caster chose (its uuid, checked again by the active GM), with no creature targeted.
 * @param {Activity} activity
 * @param {[object, object, object]} usage  Its usage, dialog and message configurations.
 * @param {string} zone
 */
export function castOnZone(activity, [config, dialog, message]=[], zone) {
  log(`${activity.item?.name}: aimed at a spell area`);
  return relaunchUse(activity, { ...(config ?? {}), [MODULE_ID]: { ...(config?.[MODULE_ID] ?? {}), dispelZone: zone } }, dialog ?? {},
    foundry.utils.mergeObject(message ?? {}, { data: { flags: { [MODULE_ID]: { dispelZone: zone } } } }, { inplace: false }));
}

/** SPL-148: the use found nothing to dispel; the chat says so. */
async function sayNothing(item, caster) {
  await ChatMessage.implementation.create({
    speaker: ChatMessage.implementation.getSpeaker({ actor: caster }),
    content: `<p><strong>${foundry.utils.escapeHTML(item.name)}</strong></p><p>${loc("Dissipation.RienAPortee")}</p>`
  });
}

/** §403: with no designated creature, a spell area within range, at the caster's choice (none: nothing). */
async function dispelZone(message, item, caster, slot, rule) {
  const casterToken = speakerTokenOf(message) ?? caster?.getActiveTokens?.(false, true)?.[0] ?? null;
  const zones = dispellableZones(message.getAssociatedActivity?.() ?? null, casterToken, { item });
  const chosen = message.getFlag(MODULE_ID, "dispelZone") ?? null;
  if ( !zones.length || (chosen && !zones.some(z => z.key === chosen)) ) {
    log(`${item.name}: ${chosen ? "the chosen area is gone or out of range" : "no target designated and no spell area in range"}, nothing to dispel`);
    return sayNothing(item, caster);
  }
  const answer = chosen ? { id: chosen } : await askChoice(caster, { actor: caster.uuid, item: item.name, prompt: loc("Dissipation.Zone"),
    options: [{ id: "none", label: loc("Dissipation.AucuneZone") }, ...zones.map(z => ({ id: z.key, label: loc("Dissipation.ZoneNom", { spell: z.name, level: z.level, caster: z.caster }) }))] });
  const zone = zones.find(z => z.key === answer?.id);
  if ( !zone ) { log(`${item.name}: no area chosen`); return; }
  const [step] = dispelPlan([zone], slot, rule);
  const { ends, total, kept } = await resolveStep(item, caster, zone, step, rule);
  log(`${item.name} on the area ${zone.name} (level ${zone.level}): ${kept ? `kept by ${kept.by}` : (ends ? "ends" : "resists")}`
    + `${step.none ? " — beyond the ceiling, no check" : (step.auto ? "" : ` — check ${total} vs DC ${step.dc}`)}`);
  const line = kept ? loc("Dissipation.Garde", { spell: zone.name, level: zone.level, name: kept.by, slot: kept.slot })
    : ends ? loc("Dissipation.Cesse", { spell: zone.name, level: zone.level })
    : step.none ? loc("Dissipation.HorsPortee", { spell: zone.name, level: zone.level })
    : loc("Dissipation.Resiste", { spell: zone.name, level: zone.level, total: total ?? "—", dc: step.dc });
  await ChatMessage.implementation.create({
    speaker: ChatMessage.implementation.getSpeaker({ actor: caster }),
    content: `<p><strong>${loc("Dissipation.TitreZone", { item: item.name, spell: zone.name })}</strong></p><p>${line}</p>`,
    flags: { [MODULE_ID]: { dispel: { zone: zone.key, slot, ended: ends ? [{ name: zone.name, level: zone.level, total }] : [],
      resisted: (ends || kept) ? [] : [{ name: zone.name, level: zone.level, total, dc: step.dc, ...(step.none ? { beyond: true } : {}) }],
      kept: kept ? [{ name: zone.name, level: zone.level, ...kept }] : [] } } }
  });
}

export function registerDispel() {
  route("createChatMessage", onUsage, { executor: true, label: "Dispel Magic: nothing dispelled" });
}
