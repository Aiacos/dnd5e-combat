/**
 * Lecture des messages de jet de dnd5e 6.0 et écriture des conséquences. Seul endroit, avec
 * units.mjs, qui connaît la forme des documents du système (SPEC §5.1).
 *
 * Vérifié dans dnd5e 6.0.3 :
 *  - un jet d'attaque crée un message `type: "attack"` avec `system.targets` (token, ca),
 *    `system.activity.uuid` et `system.origin` = message d'utilisation (activity/attack.mjs:158-166)
 *  - un jet de dégâts crée un message `type: "damage"` de même forme (activity/mixin.mjs:879-885)
 *  - le critique du dernier jet d'attaque est reporté sur le jet de dégâts par le système
 *    lui-même (activity/attack.mjs:306-310) : le moteur n'a pas à s'en mêler.
 */

import { poleStrikeTypesOf } from "../attack/pole-strike.mjs";
import { MODULE_ID, hpByEngine } from "../../constants.mjs";
import { timedWait } from "../table/dialogs.mjs";
import { damageDialogConfig } from "../damage/damage-dialog.mjs";
import { applyDamageShields, resistRangedWeapon } from "../damage/defenses.mjs";
import { damageVariant } from "../monsters/variants.mjs";
import { sneakAttackFor, askHitOptions } from "../characters/sneak.mjs";
import { savageToAsk } from "../characters/savage.mjs";
import { optionalBonusesFor, bonusTypeChoicesFor } from "./triggers.mjs";
import { pickedType } from "../../core/damage/damage-type.mjs";
import { askSpellSurge } from "../damage/surge.mjs";
import { askHitDiceDamage } from "../damage/hit-dice-damage.mjs";
import { maximizeDialogConfig } from "../damage/maximize.mjs";
import { speakerTokenOf } from "../turn/turn.mjs";
import { chooseSmite } from "../characters/smite.mjs";
import { criticalChoice, drawCriticalTable } from "../attack/criticals.mjs";
import { current, critBlocked, STEPS } from "../../core/engine/action.mjs";
import { atCastLevel } from "../../core/engine/usage.mjs";
import { criticalExtraFormula } from "../../core/attack/critical-dice.mjs";
import { contentOf } from "../content/content.mjs";
import { spellClassOf } from "../spells/spell-class.mjs";
import { castOfUsage } from "../spells/once-per-cast.mjs";
import { weaponKind } from "./facts.mjs";
import { asEngine } from "./show-targets.mjs";
import { attunementOf } from "../characters/attunement.mjs";
import { retypeOffers } from "../../core/spells/retype.mjs";
import { asHealing } from "../../core/health/healing-types.mjs";

// §279 : déplacé dans facts.mjs (fait `activity.weaponKind`) ; réexporté pour les appelants existants.
export { weaponKind };
import { offerCombatInspirationDamage, usesLeftFor } from "../characters/inspiration.mjs";
import { usesHolderOf } from "../turn/uses.mjs";
import { logQuiet } from "../../quiet.mjs";

const SETTLED_STEPS = new Set([STEPS.DONE, STEPS.MISSED, STEPS.UNDONE]);

/**
 * Attend que la résolution d'un message soit tranchée (faite, ratée ou défaite), depuis n'importe quel client : le flag est relu
 * toutes les `every` ms. Rend la résolution (au schéma courant, `current`), ou null au-delà de `timeout`.
 */
export async function settledResolution(messageId, { timeout=60000, every=400 }={}) {
  for ( const until = Date.now() + timeout; Date.now() < until; ) {
    const resolution = current(game.messages.get(messageId)?.getFlag(MODULE_ID, "resolution"));
    if ( resolution && SETTLED_STEPS.has(resolution.step) ) return resolution;
    await new Promise(resolve => setTimeout(resolve, every));
  }
  return null;
}

/** Id du message d'utilisation à l'origine d'un jet, ou null. */
function originOf(message) {
  return message._source.system?.origin ?? null;
}

/** §231 : « advantage », « disadvantage » ou null — le mode du d20 (dnd5e dice/d20-roll.mjs:137-147). */
export function d20Mode(roll) {
  if ( roll?.hasAdvantage === true ) return "advantage";
  if ( roll?.hasDisadvantage === true ) return "disadvantage";
  return null;
}

/**
 * @param {ChatMessage} message  Message de type "attack".
 * @returns {object|null}        Entrées du cœur, ou null si le message n'est pas exploitable.
 */
export function readAttackMessage(message) {
  const roll = message.rolls?.[0];
  const activity = message.system?.activity?.uuid;
  if ( !roll || !activity ) return null;
  return {
    origin: originOf(message),
    activity,
    source: message.getAssociatedActor?.()?.uuid ?? null,
    // `natural` : le d20 gardé — un seuil de critique abaissé ne fait pas toucher, seul le 20 naturel (core/attack/attack.mjs).
    roll: { total: roll.total, isCritical: roll.isCritical === true, isFumble: roll.isFumble === true,
      ...(Number.isFinite(roll.d20?.total) ? { natural: roll.d20.total } : {}), ...(d20Mode(roll) ? { mode: d20Mode(roll) } : {}) },
    targets: (message.system.targets ?? []).map(t => ({ token: t.token, actor: t.actor, name: t.name, ac: t.ac ?? null }))
  };
}

/**
 * @param {ChatMessage} message  Message de type "damage" ou "healing" (même forme, heal.mjs:69-73).
 * @returns {{origin: string|null, activity: string, damages: object[]}|null}
 */
export function readDamageMessage(message) {
  const activity = message.system?.activity?.uuid;
  const all = message.rolls?.filter(r => r instanceof CONFIG.Dice.DamageRoll) ?? [];
  // #269 (§545): the extra critical dice rolled apart for some targets only, read on their own. Core#358 (DAM-11): so are the bonus parts
  // for one target only.
  const rolls = all.filter(r => !isCriticalExtra(r) && !oneTargetOf(r));
  if ( !activity || !rolls.length ) return null;
  // Même agrégation que le plateau de dégâts du système (applications/components/damage-application.mjs:271).
  const aggregate = list => dnd5e.dice.aggregateDamageRolls(list, { respectProperties: true }).map(roll => ({
    properties: new Set(roll.options.properties ?? []),
    type: roll.options.type,
    value: Math.max(0, roll.total)
  }));
  const extra = all.filter(isCriticalExtra);
  // Core#353 (§660): a heal's roll (message type "healing", activity/heal.mjs `rollDamage`) is healing whatever type its data carries.
  const healing = (message.type === "healing") ? asHealingParts(aggregate(rolls), message) : null;
  const tokens = [...new Set(all.map(oneTargetOf).filter(Boolean))];
  const oneTarget = tokens.map(token => ({ token, damages: aggregate(all.filter(r => oneTargetOf(r) === token)) }));
  return { origin: originOf(message), activity, damages: healing ?? aggregate(rolls), ...(extra.length ? { critical: aggregate(extra) } : {}),
    ...(oneTarget.length ? { oneTarget } : {}) };
}

/**
 * Core#353 (§660): the parts of a heal with healing types (core/health/healing-types.mjs) — D&D Beyond Importer writes `tempHP`, which
 * dnd5e's `applyDamage` would subtract as damage. Logged once per message when a type is corrected.
 */
function asHealingParts(parts, message=null) {
  const { parts: out, corrected } = asHealing(parts, Object.keys(CONFIG.DND5E.healingTypes ?? {}));
  if ( corrected.length ) console.warn(`${MODULE_ID} | ${message?.system?.activity?.name ?? "heal"}: healing type ${corrected.map(c =>
    `"${c.from ?? ""}" read as "${c.to}"`).join(", ")} (not a dnd5e healing type)`);
  return out;
}

/** #269 (§545): a roll of extra critical dice, added to the damage message for the Critical Hit targets only. */
export const isCriticalExtra = roll => roll?.options?.[MODULE_ID]?.criticalExtra === true;

/** Core#358 (DAMAGE.md DAM-11): the token a bonus part for one target only goes to (runtime/engine/triggers.mjs), or null. */
export const oneTargetOf = roll => roll?.options?.[MODULE_ID]?.oneTarget ?? null;

/**
 * #269 (§545): the terms of a configured, not yet evaluated, damage roll, as `core/attack/critical-dice.mjs` reads them.
 * @param {DamageRoll} roll
 */
function termsOf(roll) {
  const { OperatorTerm, NumericTerm, DiceTerm } = foundry.dice.terms;
  return roll.terms.map(term => {
    const flavor = term.options?.flavor || undefined;
    if ( term instanceof OperatorTerm ) return { operator: term.operator };
    if ( term instanceof NumericTerm ) return { number: term.number, flavor };
    if ( (term instanceof DiceTerm) && Number.isFinite(term._number ?? term.number) && !(term._number instanceof Roll) ) {
      return { number: term.number, faces: term.faces, modifiers: [...(term.modifiers ?? [])], flavor };
    }
    let max = null;
    try { max = Roll.create(term.formula).evaluateSync({ maximize: true }).total; } catch { max = null; }
    return { formula: term.formula, deterministic: term.isDeterministic === true, max };
  });
}

/**
 * #269 (§545): the rolls of extra critical dice for these damage rolls (configured, not evaluated, not critical), in the same
 * damage type and properties — dnd5e's critical settings of each roll (`options.critical`: multiplier, bonus dice, modifiers,
 * maximized dice, bonus damage). Each is marked `criticalExtra`, and named for the targets it is for.
 * @param {DamageRoll[]} rolls
 * @param {string} flavor  The roll's label on the card.
 * @returns {DamageRoll[]}
 */
export function criticalExtraRolls(rolls, flavor) {
  const out = [];
  for ( const roll of rolls ) {
    if ( isCriticalExtra(roll) || oneTargetOf(roll) ) continue;
    const formula = criticalExtraFormula(termsOf(roll), roll.options?.critical ?? {});
    if ( !formula ) continue;
    const { type, types, properties } = roll.options;
    out.push(new CONFIG.Dice.DamageRoll(formula, roll.data, {
      type, types, properties, isCritical: false, flavor,
      [MODULE_ID]: { criticalExtra: true, ...(roll.options?.[MODULE_ID]?.scope === "roll" ? { maximized: roll.options[MODULE_ID].maximized } : {}) }
    }));
  }
  return out;
}

/**
 * L'auteur d'une action lance ses dégâts au signal de la résolution : ceux de son attaque si elle
 * en a une, sinon ceux de l'activité, comme le bouton « Dégâts » de la carte (save.mjs:104-106).
 * À appeler sur le client de l'auteur : ce sont ses dés.
 * @param {ChatMessage} carrier   Le message qui porte la résolution.
 * @param {object} resolution
 * @param {boolean} critical      Verdict du moteur (core/engine/action.mjs, isCriticalHit).
 * @param {string[]} [criticalFor]  #269 (§545): only these hit targets are Critical Hits (core/engine/action.mjs, `mixedCriticalTokens`) —
 *                                 the damage is rolled normally, the critical dice apart for them.
 * @param {{dialog?: string|null}} [options]  #173 (§556): dnd5e's damage dialog — "required", "offered" (core/engine/flow.mjs, `damageDialog`)
 *                                 or null (no dialog: a roll made for someone else).
 */
export async function rollDamageFor(carrier, resolution, critical, criticalFor=[], { dialog=null }={}) {
  if ( resolution.attack ) {
    const attackMessage = game.messages.get(resolution.attack.messageId);
    // §556: a hit target that cannot be critically hit (`uncritted` or `noCrit`, core/engine/action.mjs `critBlocked`) — the dialog offers no
    // Critical Hit button, and no hit option makes the hit critical.
    const noCritical = critBlocked(resolution.targets);
    return attackMessage ? rollDamageForAttack(attackMessage, { critical, criticalFor, variant: resolution.plan.variant?.activity ?? null,
      names: resolution.targets.filter(t => criticalFor.includes(t.token)).map(t => t.name), dialog, noCritical }) : null;
  }
  const activity = carrier.getAssociatedActivity?.({ scaled: true });
  if ( !activity?.rollDamage ) return null;
  // Zone parcourue case par case (§16.20) : les dés sont multipliés au hook `preRollDamageV2` (runtime/areas/areas.mjs).
  const times = carrier.getFlag?.(MODULE_ID, "areaTick")?.times ?? 1;
  const damageType = await chosenDamageType(carrier, activity);
  // Arcana lot 9 (Erupting Spellpower): asked before the damage of a spell cast with a slot.
  const surge = await askSpellSurge(carrier);
  // Arcana lot 9 (Evocation Adept): Hit Point Dice added to the spell's damage.
  const hitDice = await askHitDiceDamage(carrier);
  const targetTokens = resolution.targets.map(t => fromUuidSync(t.token ?? "", { strict: false })).filter(Boolean);
  // Core#358 (DAMAGE.md DAM-03): the optional bonus damage of a save or area spell, asked once for the cast, before the roll.
  // A spell only: a weapon's save or area activity (a thrown bolt) is not a weapon hit, and asks nothing.
  const optional = (activity.item?.type !== "spell") ? [] : optionalBonusesFor({ actor: activity.actor, activity, sourceToken: speakerTokenOf(carrier),
    targetTokens, pickedType: damageType, cast: castOfUsage(carrier) }).filter(b => !b.crit);
  const answer = optional.length ? await askHitOptions(activity.actor, null, null, optional, { spell: activity.item?.name ?? "" }) : null;
  const accepted = answer?.bonuses ?? [];
  // Core#358 (DAM-11): the target picked for each one-target part (runtime/engine/triggers.mjs; none: the first that justifies it).
  const bonusTargets = answer?.targets ?? {};
  // Core#321: the type of a bonus part that leaves it to the author.
  const bonusTypes = await chosenBonusTypes({ actor: activity.actor, activity, sourceToken: speakerTokenOf(carrier), pickedType: damageType,
    targetTokens, accepted });
  const ours = { ...(times > 1 ? { times } : {}), ...(damageType ? { damageType } : {}), ...(Object.keys(bonusTypes).length ? { bonusTypes } : {}),
    ...(accepted.length ? { acceptedBonuses: accepted } : {}), ...(Object.keys(bonusTargets).length ? { bonusTargets } : {}),
    ...(dialog ? { dialog } : {}),
    ...(surge ? { surge } : {}), ...(hitDice ? { hitDice } : {}) };
  // Les modules d'animation (BLFX, `_afterAttackOrDamageRoll`) prennent les cibles de l'utilisateur au hook du jet, à défaut les
  // tokens qu'il contrôle : pour une zone ou une aura (Esprits gardiens à l'entrée, en début de tour), ce ne sont pas les créatures
  // touchées. Le temps du jet, les cibles de l'auteur sont celles de la résolution, puis on remet les siennes (§55).
  const restore = targetResolution(resolution.targets.map(t => t.token));
  try {
    return await activity.rollDamage(Object.keys(ours).length ? { [MODULE_ID]: ours } : {}, maximizeDialogConfig(dialog, activity.actor) ?? damageDialogConfig(dialog), {
      // Les cibles de la résolution, pas celles du message : pour une zone, seules les premières sont justes.
      data: { system: { origin: carrier.id, targets: resolution.targets.map(({ token, actor, name }) => ({ token, actor, name })) } }
    });
  } finally {
    restore();
  }
}

/**
 * Désigne ces tokens (uuids) comme les cibles de l'utilisateur de ce client, les autres relâchées. Rend la fonction qui remet
 * les cibles d'avant. Sans effet si les cibles sont déjà celles-là, ou si aucun de ces tokens n'est sur la scène affichée.
 * @param {string[]} uuids
 * @returns {() => void}
 */
export function targetResolution(uuids) {
  // Les tokens de la scène affichée (TokenLayer#setTargets, client/canvas/layers/tokens.mjs:341 : diffusé aux autres clients).
  const ids = uuids.map(uuid => fromUuidSync(uuid, { strict: false })?.object).filter(t => t?.scene === canvas.scene).map(t => t.id);
  const before = Array.from(game.user.targets).map(t => t.id);
  if ( !ids.length || ((before.length === ids.length) && ids.every(id => before.includes(id))) ) return () => {};
  asEngine(() => canvas.tokens.setTargets(ids));
  return () => asEngine(() => canvas.tokens.setTargets(before));
}

/**
 * Rolls the damage of an attack that hit, like the card's "Damage" button (activity/attack.mjs:303-311): same ability, ammunition,
 * attack mode and critical as the attack roll. Without dnd5e's dialog, unless `dialog` asks for it (#173, §556). To be called on the
 * attack author's client: these are their dice.
 * @param {ChatMessage} attackMessage
 */
export async function rollDamageForAttack(attackMessage, { critical, variant=null, criticalFor=[], names=[], dialog=null, noCritical=false }={}) {
  const used = await fromUuid(attackMessage.system.activity.uuid);
  // M5 (§18.8) : les dégâts de la variante choisie au plan (charge, En sang), sinon ceux de la variante « Attack with
  // Advantage » si le jet avait l'avantage (« plus 1d4 if the attack roll had Advantage »).
  const origin = originOf(attackMessage);
  // §404 : au niveau de lancement — l'activité relue par son uuid est celle de la fiche, au niveau de base ; la montée
  // d'emplacement est sur le message d'utilisation (`system.scaling`), comme la lit le bouton « Dégâts » de dnd5e.
  const activity = atCastLevel((variant ? await fromUuid(variant) : null) ?? damageVariant(used, attackMessage.rolls[0]) ?? used,
    game.messages.get(origin ?? "")?.system?.scaling);
  if ( !activity?.rollDamage ) return null;
  const { ability, ammunitionItem: ammunition, mode: attackMode } = attackMessage.system;
  // Le verdict du moteur prime : un coup qui touche une cible paralysée à 5 ft est critique sans 20 naturel.
  let isCritical = critical ?? (attackMessage.rolls[0]?.isCritical === true);
  const damageType = await chosenDamageType(game.messages.get(origin ?? "") ?? attackMessage, activity);
  // §20 : Frappes rusées — choisies avant le jet, elles retirent des dés à l'Attaque sournoise (runtime/characters/sneak.mjs). §223 : dans la même
  // fenêtre, l'Attaque sournoise elle-même (réglage « demander ») et les dégâts bonus au choix (Frappe effroyable, runtime/engine/triggers.mjs).
  const sneak = sneakAttackFor(used, attackMessage);
  const target = sneak?.target ?? fromUuidSync(attackMessage.system?.targets?.[0]?.token ?? "", { strict: false });
  // Arcana family 5: a choice that makes the hit a Critical Hit (`crit`, Namer's Needle) is offered only on a hit that isn't one yet, on a
  // target that can be critically hit.
  const optional = ((attackMessage.system?.targets ?? []).length === 1)
    ? optionalBonusesFor({ actor: used.actor, activity, sourceToken: sneak?.source ?? speakerTokenOf(attackMessage), targetToken: target,
      pickedType: damageType, cast: castOfUsage(game.messages.get(origin ?? "")) })
      .filter(b => !b.crit || (!isCritical && !noCritical)) : [];
  // §516 : la Sauvagerie martiale au choix (réglage « ask »), dans la même fenêtre.
  const hitOptions = await askHitOptions(used.actor, target, sneak, optional, { savage: savageToAsk(used) });
  const forced = optional.filter(b => b.crit && hitOptions.bonuses.includes(b.key));
  if ( forced.length ) {
    isCritical = true;
    for ( const b of forced ) {
      const holder = b.uses ? usesHolderOf(b.uses) : null;
      if ( holder ) await holder.spend().catch(err => console.warn(`${MODULE_ID} | ${b.name}: use not spent`, err));
      console.log(`${MODULE_ID} | ${b.name}: the hit becomes a Critical Hit`);
    }
  }
  // §207 : critique standard, table de critiques (dégâts normaux) ou un voisin qui s'en charge — avant les châtiments, dont les dés
  // ne sont doublés que sur un critique standard. Le coup reste un critique (jets de mort : `criticalHit` sur les dégâts).
  let criticalTable = null;
  // #269 (§545): only some hit targets are Critical Hits — the roll is normal, the critical dice are added apart for them.
  let criticalExtra = null;
  // #278: "maximum dice + normal roll" — dnd5e's `powerfulCritical`, for this attack only.
  let maxDice = false;
  if ( isCritical ) {
    const target = fromUuidSync(criticalFor[0] ?? attackMessage.system?.targets?.[0]?.token ?? "", { strict: false });
    const choice = await criticalChoice(used, target);
    maxDice = (choice === "maxDice");
    if ( (choice !== "standard") && !maxDice ) {
      isCritical = false;
      criticalTable = choice;
      if ( choice === "table" ) await drawCriticalTable({ speaker: ChatMessage.implementation.getSpeaker({ actor: used.actor }) });
    }
    else if ( criticalFor.length ) {
      isCritical = false;
      criticalExtra = { tokens: criticalFor, names };
    }
  }
  const strikes = hitOptions.strikes;
  // Relevé des trous : Inspiration de combat, Attaque — le dé du barde de la vaillance, ajouté aux dégâts (runtime/characters/feats.mjs).
  const inspired = await offerCombatInspirationDamage(used.actor);
  // §25 : un châtiment — lancé « immédiatement après avoir touché », ses dés s'ajoutent à ce jet (runtime/characters/smite.mjs).
  const smite = await chooseSmite(used, attackMessage);
  // Arcana lot 9 (Erupting Spellpower): a spell attack cast with a slot.
  const surge = await askSpellSurge(game.messages.get(origin ?? "") ?? null);
  const hitDice = await askHitDiceDamage(game.messages.get(origin ?? "") ?? null);
  // Core#321: the type of a bonus part that leaves it to the author (Conjure Minor Elementals).
  const bonusTypes = await chosenBonusTypes({ actor: used.actor, activity, sourceToken: sneak?.source ?? speakerTokenOf(attackMessage),
    pickedType: damageType, targetTokens: (attackMessage.system?.targets ?? []).map(t => fromUuidSync(t.token ?? "", { strict: false })).filter(Boolean),
    accepted: hitOptions.bonuses });
  const ours = { ...(damageType ? { damageType } : {}), ...(Object.keys(bonusTypes).length ? { bonusTypes } : {}),
    ...(strikes.length ? { strikes } : {}), ...(smite ? { smite } : {}),
    ...(typeof hitOptions.sneak === "boolean" ? { sneak: hitOptions.sneak } : {}), ...(hitOptions.bonuses.length ? { acceptedBonuses: hitOptions.bonuses } : {}),
    ...(Object.keys(hitOptions.targets ?? {}).length ? { bonusTargets: hitOptions.targets } : {}),
    ...(criticalTable ? { criticalHit: criticalTable } : {}), ...(inspired ? { combatInspiration: inspired } : {}),
    ...(typeof hitOptions.savage === "boolean" ? { savageAttacker: hitOptions.savage } : {}),
    // Faerun F8 (Zhentarim Ruffian, Exploit Opening): the attack is an Opportunity Attack (its usage card carries the mark).
    ...(game.messages.get(origin ?? "")?.getFlag(MODULE_ID, "opportunity") ? { opportunity: true } : {}),
    ...(criticalExtra ? { criticalExtra } : {}), ...(surge ? { surge } : {}), ...(hitDice ? { hitDice } : {}), ...(dialog ? { dialog } : {}), ...((dialog && noCritical) ? { noCritical } : {}) };
  // §373 : les cibles de l'attaque sur la carte de dégâts — dnd5e les lirait dans la sélection de l'utilisateur au moment du jet
  // (`TargetsField.getDescriptors()`), qu'une autre résolution (une prise après le coup) a pu relâcher entre-temps.
  const targets = attackMessage?.system?.targets?.length ? attackMessage.system.targets : null;
  const system = { ...(origin ? { origin } : {}), ...(targets ? { targets } : {}) };
  return activity.rollDamage(
    { ability, ammunition, attackMode, isCritical, ...(maxDice ? { critical: { powerfulCritical: true } } : {}), ...(Object.keys(ours).length ? { [MODULE_ID]: ours } : {}) },
    maximizeDialogConfig(dialog, activity.actor) ?? damageDialogConfig(dialog),
    Object.keys(system).length ? { data: { system } } : {}
  );
}

/**
 * Les types au choix d'une activité (Orbe chromatique : acide, froid, feu… ; Étincelle divine : nécrotique ou radiant) :
 * ceux de la première part de dégâts qui en propose plusieurs (`DamageData#types`, un Set). dnd5e ne les fait choisir que
 * dans la fenêtre du jet — que le moteur ne montre pas : sans choix, il garderait le premier.
 */
export function damageTypeChoices(activity, usage=null) {
  const size = types => types?.size ?? types?.length ?? 0;
  // Relevé des trous : Sorts psychiques — les types que le lanceur peut donner aux dégâts d'un sort de sa classe, après ceux du sort.
  // §279 : de même pour une attaque d'arme ou à mains nues (`weaponDamageTypes`) — les types de l'arme d'abord.
  const pole = poleStrikeTypesOf(activity, usage);   // Polearm Master: a type added to the held weapon
  if ( pole.length ) return pole;
  const extra = spellRetypes(activity);
  if ( extra.length ) {
    const parts = activity.damage?.parts ?? [];
    const base = (activity.item?.type === "weapon") ? activity.item.system.damage?.base?.types : null;
    const own = [...((parts.find(p => size(p.types) > 1) ?? parts[0])?.types ?? base ?? [])];
    return [...new Set([...own, ...extra])];
  }
  const part = (activity?.damage?.parts ?? []).find(p => size(p.types) > 1);
  if ( part ) return [...part.types];
  // §16.45 : les dégâts de base d'une arme (l'arme de pacte : son type normal, nécrotique, psychique ou radiant, au choix à
  // chaque attaque) — le type normal en premier, choisi par défaut.
  const base = (activity?.damage?.includeBase && (activity.item?.type === "weapon")) ? activity.item.system.damage?.base?.types : null;
  return size(base) > 1 ? [...base] : [];
}

/**
 * Relevé des trous (2026-10-22) : les types qu'un item du lanceur permet de donner aux dégâts de ce sort (clé `spellDamageTypes`) —
 * Sorts psychiques : « quand vous lancez un sort d'Occultiste qui inflige des dégâts, vous pouvez changer leur type en psychique ». Un
 * sort de la classe : rangé sous elle (`spellClassOf`), ou sans classe chez un acteur qui l'a (comme `activity.cantripOf`).
 * @returns {string[]}
 */
export function spellRetypes(activity) {
  const item = activity?.item;
  const actor = activity?.actor;
  if ( (item?.type === "weapon") && (activity.type === "attack") && actor ) return weaponRetypes(activity);
  return spellRetypeOffers(activity).map(o => o.type);
}

/**
 * Les types offerts à ce sort et, pour chacun, l'activité qui le paie s'il coûte (Sort transmuté : 1 point de sorcellerie), ou
 * null.
 * Un changement payant n'est offert que s'il reste de quoi le payer.
 * @returns {Array<{type: string, cost: Activity|null}>}
 */
export function spellRetypeOffers(activity) {
  const item = activity?.item;
  const actor = activity?.actor;
  if ( (item?.type !== "spell") || !actor || !(activity.damage?.parts ?? []).length ) return [];
  const rules = [];
  const payers = new Map();
  for ( const i of actor.items ) {
    const rule = contentOf(i).entry?.spellDamageTypes;
    if ( !rule ) continue;
    // §447 : sans classe, tout sort (Marqué par la tombe).
    const cls = rule.class ? (spellClassOf(item) || (actor.classes?.[rule.class] ? rule.class : null)) : null;
    if ( rule.class && (cls !== rule.class) ) continue;
    const payer = rule.cost ? i.system.activities?.get(rule.cost) ?? null : null;
    if ( rule.cost ) payers.set(rule.cost, payer);
    rules.push({ types: rule.types, from: rule.from, cost: rule.cost ?? null,
      payable: !rule.cost || (!!payer && (usesLeftFor(payer) > 0)) });
  }
  const own = (activity.damage?.parts ?? []).flatMap(p => [...(p.types ?? [])]);
  return retypeOffers(rules, own).map(o => ({ type: o.type, cost: o.cost ? payers.get(o.cost) : null }));
}


/** §279 : `weaponDamageTypes` — les types qu'un item de l'auteur permet de donner aux dégâts d'une attaque de ces genres d'arme. */
function weaponRetypes(activity) {
  const kind = weaponKind(activity);
  const out = new Set();
  for ( const i of activity.actor.items ) {
    const rule = contentOf(i).entry?.weaponDamageTypes;
    if ( rule && kind && rule.weapons.includes(kind) ) for ( const t of rule.types ) out.add(t);
  }
  // #172: Elemental Attunement — while it is on, its types on the Unarmed Strikes.
  if ( kind === "unarmed" ) for ( const t of attunementOf(activity.actor)?.rule.types ?? [] ) out.add(t);
  return Array.from(out);
}

/**
 * Le type choisi par l'auteur, sur son client, avant le jet (SPEC §16.27) ; retenu sur la carte d'utilisation (`damageType`)
 * pour qu'un rebond ou une relance reprenne le même. Sans réponse : le premier. null si l'activité n'offre pas de choix.
 */
async function chosenDamageType(carrier, activity) {
  const types = damageTypeChoices(activity, carrier);
  if ( types.length < 2 ) return null;
  const known = carrier?.getFlag?.(MODULE_ID, "damageType");
  if ( types.includes(known) ) return known;
  let type = await askDamageType(activity.item?.name ?? "", types, activity.actor);
  // Un type qui se paie (Sort transmuté) : l'activité de l'item le règle, une fois, au moment du choix ; sans quoi le type du sort.
  const payer = spellRetypeOffers(activity).find(o => o.type === type)?.cost ?? null;
  if ( payer ) {
    const paid = await payer.use({ [MODULE_ID]: { confirmed: true } }, { configure: false }, { create: false }).catch(logQuiet);
    if ( !paid ) type = types[0];
    else console.log(`${MODULE_ID} | ${activity.actor?.name}: ${payer.item.name}, ${activity.item?.name} deals ${type} damage`);
  }
  if ( carrier?.isOwner ) await carrier.setFlag(MODULE_ID, "damageType", type).catch(logQuiet);
  return type;
}

/**
 * The damage type window (§16.27), on the author's client: one button per type, the first by default and taken without an answer.
 * @param {string} name  What deals the damage (the item, or the bonus part).
 * @param {string[]} types
 * @param {Actor|null} actor  Who is asked (the hourglass over their token).
 * @returns {Promise<string>}
 */
async function askDamageType(name, types, actor) {
  const label = t => game.i18n.localize(CONFIG.DND5E.damageTypes[t]?.label ?? t);
  const choice = await timedWait({
    window: { title: game.i18n.format("DND5ECOMBAT.TypeDegats.Titre", { item: name }) },
    content: `<p>${game.i18n.localize("DND5ECOMBAT.TypeDegats.Texte")}</p>`,
    buttons: types.map((t, i) => ({ action: t, label: label(t), default: i === 0 }))
  }, { fallback: types[0], awaiting: { actor: actor ?? null, kind: "choice" } });
  return pickedType(types, choice);
}

/**
 * Core#321: the type of each bonus damage part that leaves it to the author (Conjure Minor Elementals: acid, cold, fire or lightning),
 * asked before the roll, one window per part — runtime/engine/triggers.mjs gives that part this type. Without an answer, the first.
 * @returns {Promise<Record<string, string>>}  Bonus key (`bonusKeyOf`) → chosen type; empty when no part offers a choice.
 */
async function chosenBonusTypes({ actor, activity, sourceToken, targetTokens, accepted=[], pickedType=null }) {
  const out = {};
  for ( const choice of bonusTypeChoicesFor({ actor, activity, sourceToken, targetTokens, pickedType }) ) {
    if ( choice.ask && !accepted.includes(choice.key) ) continue;   // §223: a part left out of this hit has no type to choose
    out[choice.key] = await askDamageType(choice.name, choice.types, actor);
    console.log(`${MODULE_ID} | ${actor?.name}: ${choice.name} deals ${out[choice.key]} damage`);
  }
  return out;
}

function readHp(actor) {
  const hp = actor.system.attributes.hp;
  // #389: the death saving throw failures, so that an undo takes back those this damage added (`undoPlan`).
  const failures = actor.system.attributes.death?.failure;
  return { value: hp.value, temp: hp.temp ?? 0, ...(Number.isFinite(failures) ? { failures } : {}) };
}

/**
 * Applique des dégâts à un token par la méthode publique du système, qui gère résistances,
 * immunités, vulnérabilités et PV temporaires. À n'appeler que sur le client du MJ actif.
 * @returns {Promise<object|null>}  Entrée de journal pour recordDamage(), ou null si la cible a disparu.
 */
export async function applyDamageToToken(tokenUuid, raw, originMessage, { multiplier=1, reduction=0, absorbInto=null, ignoreResistance=[], rangedWeapon=false, critical=null }={}) {
  const actor = (await fromUuid(tokenUuid))?.actor;
  if ( !actor ) return null;
  const before = readHp(actor);
  // §16.46 : Résistance — les dégâts du type protégé réduits, avant leur application.
  // O8d (§347) : Résistance aux dégâts d'une attaque avec une arme à distance (Bouclier d'attraction), avant le reste.
  const ranged = rangedWeapon ? resistRangedWeapon(actor, raw) : { damages: raw, reduced: 0 };
  if ( ranged.reduced ) console.log(`${MODULE_ID} | ${actor.name}: Resistance to ranged weapon damage, -${ranged.reduced}`);
  const shielded = await applyDamageShields(actor, ranged.damages);
  const shields = shielded.done;
  // §24 : Parade — « réduit les dégâts totaux de l'attaque » : retiré part après part (avant résistances et multiplicateur).
  let left = Math.max(0, Number(reduction) || 0);
  const damages = shielded.damages.map(d => {
    const cut = Math.min(left, d.value);
    left -= cut;
    return cut ? { ...d, value: d.value - cut } : d;
  });
  // `multiplier` : part des dégâts subie après une sauvegarde réussie (actor.mjs:872).
  // §38 : `absorbInto` — la réserve d'un autre (Égide projetée) absorbe d'abord (adapter/damage/absorb.mjs, `absorbDamage`).
  // §134 : `ignoreResistance` — les types dont la résistance est ignorée (Expert élémentaire, Empoisonneur) : l'option `ignore` de dnd5e
  // (documents/actor/actor.mjs, `#changeIsIgnored`).
  const ignore = ignoreResistance.length ? { ignore: { resistance: new Set(ignoreResistance) } } : {};
  // #269 (§545): `critical` is the engine's verdict for THIS target (an attack on several targets is not critical for all of them);
  // death saves (adapter/health/death.mjs) and regeneration read it before the message's roll.
  const ours = { ...(absorbInto ? { absorbInto } : {}), ...((typeof critical === "boolean") ? { criticalHit: critical } : {}) };
  await actor.applyDamage(damages, { isDelta: true, origin: originMessage, multiplier, ...ignore, ...(Object.keys(ours).length ? { [MODULE_ID]: ours } : {}) });
  return {
    token: tokenUuid,
    actor: actor.uuid,
    rolled: damages.map(d => ({ type: d.type, value: d.value })),
    before,
    after: readHp(actor),
    shields
  };
}

/**
 * Le maximum d'un jet de soin (Lueur d'espoir, §16.24) : chaque jet du message relancé au maximum (`maximize` du cœur),
 * rendu dans la forme des dégâts sérialisés (un par type). null si le message manque.
 */
export async function maximizedHealing(damageMessage, { critical=false }={}) {
  // #269 (§545): the critical dice rolled apart count only for a Critical Hit target. Core#358 (DAM-11): a part for one target only is
  // left out of the maximum, so it never reaches the other targets (limit: the chosen target, maximised, loses it too).
  const rolls = (damageMessage?.rolls ?? []).filter(r => (critical || !isCriticalExtra(r)) && !oneTargetOf(r));
  if ( !rolls.length ) return null;
  const out = [];
  for ( const roll of rolls ) {
    const max = await roll.clone().evaluate({ maximize: true });
    const type = roll.options?.type ?? "healing";
    out.push({ type, value: max.total, properties: new Set(roll.options?.properties ?? []) });
  }
  return (damageMessage?.type === "healing") ? asHealingParts(out, damageMessage) : out;
}

/**
 * Restaure des PV consignés dans le journal d'une résolution. #389: `failures` — the death saving throw failures that damage added,
 * taken back from today's count (those from a roll or other damage since then stay).
 */
export async function restoreHp(actorUuid, hp, { failures=0 }={}) {
  const actor = await fromUuid(actorUuid);
  if ( !actor ) return;
  const update = { "system.attributes.hp.value": hp.value, "system.attributes.hp.temp": hp.temp };
  const now = actor.system.attributes.death?.failure;
  if ( (failures > 0) && Number.isFinite(now) ) update["system.attributes.death.failure"] = Math.max(0, now - failures);
  await actor.update(update, hpByEngine());
}
