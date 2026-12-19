/**
 * Les messages du système devenus évènements d'une résolution : carte d'utilisation, jet d'attaque, jet de dégâts, sauvegarde,
 * Résistance légendaire. Extrait de runtime/engine/engine.mjs.
 */

import { MODULE_ID } from "../../constants.mjs";
import { STEPS } from "../../core/engine/action.mjs";
import { readAttackMessage, readDamageMessage, isCriticalExtra } from "../../adapter/engine/messages.mjs";
import { readSaveMessage, repairSaveAbility } from "../../adapter/rolls/saves.mjs";
import { resolveAttack, hitsRegardless } from "../../core/attack/attack.mjs";
import { offerInspiration, offerRollBonus, offerOthersRollBonus, othersMayHelp, offerSaveLowering, d20Context } from "../../adapter/characters/inspiration.mjs";
import { itemFacts } from "../../adapter/spells/antimagic.mjs";
import { isMagicalUse } from "../../core/spells/antimagic.mjs";
import { isSpellCast } from "../../adapter/items/scrolls.mjs";
import { readUsage } from "../../adapter/engine/usage.mjs";
import { canResistSave, askLegendary, resistSave, legendaryLeft } from "../../adapter/monsters/legendary.mjs";
import { watchedBy, usesSnapshot, spentSince } from "../../adapter/items/spends.mjs";
import { afterSpendInSpell } from "../items/after-item.mjs";
import { offerInterpose, offerPeerlessAim, offerSpellDamageRerolls, offerOverchannel } from "../characters/feats.mjs";
import { offerHeroicD20, offerHeroicDamage } from "../rolls/heroic.mjs";
import { hasHeroic } from "../../adapter/rolls/heroic.mjs";
import { rerolledDamage } from "../../core/rolls/heroic.mjs";
import { contentOf } from "../../adapter/content/content.mjs";
import { critMargin } from "../../adapter/attack/criticals.mjs";
import { log, loc, waitForDice } from "../shared.mjs";
import { atCostMarginOf, holdForAtCost } from "../rolls/success-at-cost.mjs";
import { LOOKBACK, castLevelOfMessage, dispatcher, enrich, forcedThrough, openingFor, resolutionOn, serializeDamages, speakerTokenUuid } from "./engine.mjs";
import { saveResistApplies, saveReflectApplies } from "../../core/rolls/save-resist.mjs";
import { combatantFor, readBudget, writeBudget } from "../../adapter/turn/turn.mjs";
import { strikeAgainst } from "../../adapter/areas/areas.mjs";
import { askChoice } from "../../adapter/engine/choices.mjs";

/* -------------------------------------------- */
/*  Messages du système → évènements            */
/* -------------------------------------------- */

export function onUsageMessage(message) {
  // L'ouverture entre dans la file du porteur AVANT toute attente : un jet que le système enchaîne
  // aussitôt (dégâts d'une activité `damage`, soin) arrive après elle, dans l'ordre.
  return dispatcher.open(message.id, async () => {
    await repairSaveAbility(message);
    const usage = readUsage(message);
    if ( !usage ) return null;
    if ( usage.plan.variant ) log(`attack variant: ${usage.plan.variant.name || usage.plan.variant.kind} (${usage.plan.variant.kind})`);
    // §104 : un module qui fournit lui-même les cibles d'une activité à zone (Darsh Loot : la zone d'effet d'un piège) le dit
    // par `flags.dnd5e-combat.givenTargets` sur le message d'utilisation : pas de gabarit à attendre, les cibles du message.
    if ( usage.area && !message.getFlag(MODULE_ID, "areaTick") && !message.getFlag(MODULE_ID, "givenTargets") ) {
      log("area of effect: waiting for the template to be placed");
      return null;
    }
    return openingFor(message, usage);
  });
}

/**
 * §33 : Inspiration bardique — un jet d'attaque qui rate une cible (ni 1 naturel, ni abri total) : l'attaquant inspiré peut ajouter
 * son dé au total, avant le verdict. Rend le jet, éventuellement augmenté.
 */
async function inspiredAttack(message, roll, targets) {
  const actor = (await fromUuid(speakerTokenUuid(message) ?? ""))?.actor ?? message.getAssociatedActor?.() ?? null;
  // §282 : l'Inspiration héroïque d'abord, sur tout jet (un 1 naturel aussi) — le nouveau d20 refait le critique et l'échec automatique.
  roll = await heroicAttack(message, roll, targets, actor);
  // §304 (repasse C9) : Visée sans pareille vaut aussi sur un 1 naturel — un raté comme un autre ; le coup touche, sans critique.
  if ( roll.isFumble && actor ) {
    const acs = targets.filter(t => !t.unaffected).map(t => t.ac).filter(Number.isFinite);
    const needed = acs.length ? Math.min(...acs) : null;
    if ( (needed !== null) && await offerPeerlessAim(actor, { total: roll.total, needed }) ) {
      return { ...roll, isFumble: false, total: Math.max(roll.total, needed), inspired: Math.max(0, needed - roll.total) };
    }
  }
  // Un 19 au seuil de critique abaissé qui rate reste rattrapable : seul le jet qui touche d'office (20 naturel) passe.
  if ( roll.isFumble || hitsRegardless(roll) ) return roll;
  const missed = resolveAttack(roll, targets.filter(t => !t.unaffected)).filter(t => t.reason === "miss");
  if ( !missed.length ) return roll;
  if ( !actor ) return roll;
  const needed = Math.min(...missed.map(t => t.ac));
  const bonus = await offerInspiration(actor, { what: loc("Inspiration.Attaque"), total: roll.total, needed });
  if ( bonus ) log(`${actor.name}: Bardic Inspiration, attack ${roll.total} + ${bonus} = ${roll.total + bonus}`);
  // §90 : Attaque précise — encore ratée, l'attaquant peut ajouter son propre dé (`rollBonus` sur "attack").
  const total = roll.total + bonus;
  const rules = actor.items.some(i => contentOf(i).entry?.rollBonus?.on?.includes("attack"));
  const attackItem = message.getAssociatedActivity?.()?.item ?? null;
  const attackContext = { kind: "attack", what: loc("Inspiration.Attaque"), total, needed,
    ...d20Context(message.rolls?.[0], roll.heroic), spell: attackItem?.type === "spell", weapon: attackItem };
  let precise = (rules && (total < needed)) ? await offerRollBonus(actor, attackContext) : 0;
  // Arcana lot 5 (F3): still missed — a creature nearby may help (`rollBonus.others`: Reweave Fate).
  if ( !precise && (total < needed) && othersMayHelp(actor, "attack") ) precise = await offerOthersRollBonus(actor, attackContext);
  if ( precise ) log(`${actor.name}: die added to their attack, ${total} + ${precise} = ${total + precise}`);
  // §135 : Faveur de prouesse martiale, Visée sans pareille — encore ratée : « vous pouvez toucher à la place ».
  const peerless = ((total + precise) < needed) && await offerPeerlessAim(actor, { total: total + precise, needed }) ? needed - (total + precise) : 0;
  if ( !bonus && !precise && !peerless ) return roll;
  return { ...roll, total: total + precise + peerless, inspired: bonus + precise + peerless };
}

/**
 * §282 : Inspiration héroïque sur un jet d'attaque — « raté » quand une cible au moins n'est pas touchée (ou un 1 naturel), le seuil
 * dit étant la CA la plus basse des cibles ratées (sinon des cibles). Rend le jet, relancé ou non.
 */
async function heroicAttack(message, roll, targets, actor) {
  if ( !hasHeroic(actor) ) return roll;
  const live = targets.filter(t => !t.unaffected);
  const missed = resolveAttack(roll, live).filter(t => (t.reason === "miss") || (t.reason === "fumble"));
  const acs = (missed.length ? missed : live).map(t => t.ac).filter(Number.isFinite);
  const after = await offerHeroicD20(actor, { roll: message.rolls?.[0], what: loc("Inspiration.Attaque"), total: roll.total,
    needed: acs.length ? Math.min(...acs) : null, failed: missed.length > 0 });
  if ( !after ) return roll;
  log(`${actor.name}: Heroic Inspiration, attack ${roll.total} → ${after.total}`);
  // Le d20 gardé a changé : sans lui (`natural` retiré), un critique vaut un 20 naturel, comme avant.
  const { natural: _old, ...rest } = roll;
  return { ...rest, total: after.total, isCritical: after.critical, isFumble: after.fumble,
    ...(Number.isFinite(after.kept) ? { natural: after.kept } : {}), heroic: { old: after.old, kept: after.kept, values: after.values } };
}

export async function onAttackMessage(message) {
  const attack = readAttackMessage(message);
  if ( !attack?.targets.length ) {   // sans cible désignée, le jet reste un jet simple
    log("attack without a designated target: plain roll, nothing to resolve");
    return;
  }
  await waitForDice(message);
  const rolled = async plan => {
    const targets = await enrich(attack.targets, plan, speakerTokenUuid(message), attack.activity, message.rolls?.[0]?.options?.attackMode ?? message.system?.mode ?? null,
      // §406 : l'id de la carte d'origine (`_source`) — `system.origin` est un ForeignDocumentField, sa lecture rend le message lui-même.
      castLevelOfMessage(game.messages.get(message._source?.system?.origin ?? "") ?? message),
      // §518 : une attaque passée outre un refus (hors de vue, portée…) — un abri total ne la rend plus nulle.
      { forced: forcedThrough(message) || forcedThrough(game.messages.get(attack.origin ?? "")) });
    // Issue #32 : l'écart du succès à un prix pour ce jet (0 : éteint, ou pas un personnage joueur) — jugé par le cœur après les réactions.
    const attacker = (await fromUuid(speakerTokenUuid(message) ?? ""))?.actor ?? message.getAssociatedActor?.() ?? null;
    return { type: "attackRolled", roll: await inspiredAttack(message, attack.roll, targets), messageId: message.id, targets, critMargin: critMargin(),
      atCost: atCostMarginOf(attacker) };
  };
  // Le message d'utilisation attend ce jet : c'est lui le porteur.
  const awaited = attack.origin && await dispatcher.send(attack.origin, resolution =>
    ((resolution.step === STEPS.AWAITING_ATTACK) && (resolution.activity === attack.activity)) ? rolled(resolution.plan) : null);
  if ( awaited ) return;
  // Jet lancé hors carte, ou relancé depuis une carte déjà résolue : il se porte lui-même.
  await dispatcher.open(message.id, async () => {
    const usage = readUsage(message);
    if ( !usage?.plan.attack ) return null;
    return openingFor(message, { ...usage, origin: attack.origin, targets: [] }, { attack: await rolled(usage.plan) });
  });
}

/** Ces dégâts sont-ils ceux de la résolution : son activité, ou une variante que son plan admet (M5, §18.8) ? */
const damageFits = (resolution, damage) => (resolution.activity === damage.activity)
  || (resolution.plan?.damageFrom ?? []).includes(damage.activity);

/** Le porteur le plus récent qui attend encore les dégâts de cette activité. */
function findAwaitingDamage(damage) {
  const messages = game.messages.contents;
  for ( let i = messages.length - 1; i >= Math.max(0, messages.length - LOOKBACK); i-- ) {
    const resolution = resolutionOn(messages[i]);
    if ( (resolution?.step !== STEPS.AWAITING_ROLLS) || !resolution.plan.damage || resolution.damageRoll ) continue;
    if ( !damageFits(resolution, damage) ) continue;
    if ( resolution.origin && damage.origin && (resolution.origin !== damage.origin) ) continue;
    return messages[i];
  }
  return null;
}

/** Jet de dégâts ou de soin (même forme). */
export async function onDamageMessage(message) {
  const damage = readDamageMessage(message);
  if ( !damage ) return;
  await waitForDice(message);
  // §282 : Inspiration héroïque — un dé de dégâts ou de soin relancé au choix ; sa part de l'agrégat bouge de la différence.
  const actor = (await fromUuid(speakerTokenUuid(message) ?? ""))?.actor ?? message.getAssociatedActor?.() ?? null;
  const heroic = hasHeroic(actor) ? await offerHeroicDamage(actor, message.rolls?.filter(r => (r instanceof CONFIG.Dice.DamageRoll) && !isCriticalExtra(r)) ?? []) : null;
  if ( heroic ) {
    const sameProps = d => (d.properties.size === heroic.properties.length) && heroic.properties.every(p => d.properties.has(p));
    const part = damage.damages.find(d => (d.type === heroic.type) && sameProps(d)) ?? damage.damages.find(d => d.type === heroic.type);
    if ( part ) part.value = rerolledDamage(part.value, heroic.old, heroic.now);
  }
  // Sort renforcé (Métamagie) : des dés de dégâts d'un sort relancés contre 1 point de sorcellerie ; mêmes parts de l'agrégat.
  // Surcharge (Évocateur 14) d'abord : des dés au maximum n'ont plus rien à relancer.
  const maxed = actor ? await offerOverchannel(actor, message, game.messages.get(damage.origin ?? "") ?? null) : [];
  const watched = actor ? watchedBy(actor) : new Set();
  const before = watched.size ? usesSnapshot(actor, watched) : null;
  const rerolled = (actor && !maxed.length) ? await offerSpellDamageRerolls(actor, message) : [];
  // Lot F7: the sorcery points a reroll spent count for this spell (afterItem.spends).
  if ( before && rerolled.length ) afterSpendInSpell(actor, game.messages.get(damage.origin ?? "") ?? null, spentSince(actor, before));
  for ( const delta of [...maxed, ...rerolled] ) {
    const sameProps = d => (d.properties.size === delta.properties.length) && delta.properties.every(p => d.properties.has(p));
    const part = damage.damages.find(d => (d.type === delta.type) && sameProps(d))
      ?? damage.damages.find(d => d.type === delta.type);
    if ( part ) part.value = rerolledDamage(part.value, delta.old, delta.now);
  }
  // #269 (§545): the extra critical dice rolled apart, for the Critical Hit targets only.
  const event = { type: "damageRolled", messageId: message.id, damages: serializeDamages(damage.damages),
    ...(damage.critical ? { critical: serializeDamages(damage.critical) } : {}),
    ...(damage.oneTarget ? { oneTarget: damage.oneTarget.map(p => ({ token: p.token, damages: serializeDamages(p.damages) })) } : {}) };
  const accepts = resolution => damageFits(resolution, damage) ? event : null;
  if ( damage.origin && await dispatcher.send(damage.origin, accepts) ) return;
  const carrier = findAwaitingDamage(damage);
  if ( carrier && await dispatcher.send(carrier.id, accepts) ) return;
  log("damage with no pending resolution: left to the system's tray");
}

/** Le porteur auquel se rapporte un jet de sauvegarde. */
/** Issue #32 : cette sauvegarde est-elle attendue par une résolution du moteur (qui a sa propre pause) ? */
export function saveInResolution(message) {
  const save = readSaveMessage(message);
  const carrierId = save?.actor ? carrierOfSave(save) : null;
  return !!(carrierId && resolutionOn(game.messages.get(carrierId)));
}

function carrierOfSave(save) {
  if ( save.request ) return game.messages.get(save.request)?.getFlag(MODULE_ID, "requestFor") ?? null;
  return save.origin;
}

/** Arcana family 3: the casts (usage message ids) whose save was already lowered by `lowersSave` — once per cast. */
const loweredCasts = new Set();

export async function onSaveMessage(message) {
  const save = readSaveMessage(message);
  const carrierId = save?.actor ? carrierOfSave(save) : null;
  const carrier = game.messages.get(carrierId);
  const resolution = resolutionOn(carrier);
  if ( !resolution ) return;   // sauvegarde libre, hors de toute résolution
  await waitForDice(message);
  const dc = resolution.plan?.save?.dc;
  // §282 : l'Inspiration héroïque d'abord (un personnage joueur : pas de Résistance légendaire à départager).
  const saver = await fromUuid(save.actor);
  const heroic = hasHeroic(saver) ? await offerHeroicD20(saver, { roll: message.rolls?.[0], what: loc("Inspiration.Sauvegarde"), needed: dc }) : null;
  if ( heroic ) save.total = heroic.total;
  // Arcana family 3 (`lowersSave`, Tenacious Spell): a success against a spell — its caster may subtract a die from it, once per cast,
  // before anything else decides on the save (Legendary Resistance and the helps below then see the lowered total).
  if ( Number.isFinite(dc) && (save.total >= dc) ) {
    const spell = carrier.getAssociatedActivity?.()?.item ?? null;
    const repeated = !!(carrier.getFlag(MODULE_ID, "resave") || carrier.getFlag(MODULE_ID, "areaTick"));
    const lowered = (spell?.actor && saver) ? await offerSaveLowering(spell.actor, { saver, spell, total: save.total, needed: dc, repeated,
      done: loweredCasts.has(carrier.id) }) : 0;
    if ( lowered ) {
      loweredCasts.add(carrier.id);
      log(`${spell.name}: ${spell.actor.name} lowers ${saver.name}'s saving throw, ${save.total} - ${lowered} = ${save.total - lowered} vs DC ${dc}`);
      save.total -= lowered;
    }
  }
  const failed = Number.isFinite(dc) && (save.total < dc);
  // Une intention peut imposer le choix (`legendary: "always" | "never"` sur l'utilisation : scénarios, macros), comme `saveChoice`.
  const forced = game.messages.get(resolution.origin ?? carrierId)?.getFlag(MODULE_ID, "legendary") ?? carrier.getFlag(MODULE_ID, "legendary");
  let resisted = failed ? await legendaryResistance(message, { dc, item: carrier.getAssociatedActivity?.()?.item?.name, forced }) : false;
  // Bâton d'envoûtement : « si vous ratez un jet de sauvegarde contre un sort d'enchantement qui ne cible que vous, vous pouvez
  // changer cet échec en réussite » (`saveResist`) — proposé au porteur, sur les utilisations de l'activité de l'objet.
  if ( failed && !resisted ) resisted = await declaredSaveResist(saver, carrier, resolution, { total: save.total, dc });
  // §33 : Inspiration bardique — une sauvegarde ratée : la créature inspirée peut ajouter son dé.
  let total = save.total;
  if ( failed && !resisted ) {
    const actor = await fromUuid(save.actor);
    const bonus = actor ? await offerInspiration(actor, { what: loc("Inspiration.Sauvegarde"), total, needed: dc }) : 0;
    if ( bonus ) { log(`${actor.name}: Bardic Inspiration, saving throw ${total} + ${bonus} = ${total + bonus}`); total += bonus; }
    // §38 : Chance du ténébreux — encore ratée, la créature peut ajouter son propre dé (`rollBonus`).
    // Arcana lot 5 (F3): `magical` — the save is against a spell or a magical effect (Spell Resistant's `rollBonus.magic`).
    const saveContext = { kind: "save", what: loc("Inspiration.Sauvegarde"), total, needed: dc, statuses: saveStatuses(carrier, resolution),
      ...d20Context(message.rolls?.[0], heroic), ability: resolution.plan?.save?.ability ?? null, magical: magicalSave(carrier) };
    const luck = (actor && (total < dc)) ? await offerRollBonus(actor, saveContext) : 0;
    if ( luck ) { log(`${actor.name}: die added to their saving throw, ${total} + ${luck} = ${total + luck}`); total += luck; }
    // Arcana lot 5 (F3): still failed — a creature nearby may help (`rollBonus.others`: Arcane Omens, Reweave Fate).
    if ( actor && (total < dc) && othersMayHelp(actor, "save") ) {
      const helped = await offerOthersRollBonus(actor, { ...saveContext, total });
      if ( helped ) { log(`${actor.name}: helped on their saving throw, ${total} + ${helped} = ${total + helped}`); total += helped; }
    }
  }
  // Issue #32 : succès à un prix — encore ratée de 1 ou 2 après les aides : la pause du MJ, avant que rien ne soit appliqué.
  let atCost = null;
  if ( Number.isFinite(dc) && (total < dc) && !resisted ) {
    const saverDoc = saver ?? await fromUuid(save.actor);
    const answer = await holdForAtCost({ actor: saverDoc, token: saverDoc?.token ?? null, what: loc("Inspiration.Sauvegarde"), total, needed: dc, kind: "save" });
    if ( answer?.accepted ) atCost = { cost: answer.cost ?? null };
  }
  // §133 : Maître des boucliers, Interposer le bouclier — une sauvegarde de Dextérité réussie contre des dégâts réduits de moitié : la
  // Réaction pour n'en subir aucun.
  const plan = resolution.plan ?? {};
  const halfDex = !!plan.damage && !!plan.save && !plan.save.chained && (plan.save.ability === "dex") && ((plan.save.onSave ?? "half") === "half");
  const interposed = (halfDex && Number.isFinite(dc) && ((total >= dc) || atCost)) ? await offerInterpose(await fromUuid(save.actor)) : false;
  // Bâton d'envoûtement, Renvoyer l'enchantement : une sauvegarde réussie contre un sort d'enchantement qui ne cible que le
  // porteur — sa Réaction et 1 charge pour retourner le sort contre son lanceur (`saveReflect`).
  const succeeded = Number.isFinite(dc) && !atCost && ((total >= dc) || !!resisted);
  const reflect = succeeded ? await declaredSaveReflect(saver, carrier, resolution) : null;
  await dispatcher.send(carrierId, { type: "saveRolled", actor: save.actor, total, messageId: message.id, ...(save.mode ? { mode: save.mode } : {}), ...(resisted ? { resisted: true } : {}),
    ...(interposed ? { interposed: true } : {}), ...(atCost ? { atCost } : {}) });
  if ( reflect ) await reflectSpell(reflect, saver, carrier);
}

/** `saveReflect` : proposé au porteur qui a une charge et sa Réaction ; accepté, la charge et la Réaction sont dépensées. */
async function declaredSaveReflect(saver, carrier, resolution) {
  const spell = carrier?.getAssociatedActivity?.()?.item;
  if ( !saver || !spell?.actor || (spell.actor === saver) ) return null;
  const against = { isSpell: spell.type === "spell", school: spell.system?.school ?? null,
    targets: (resolution.targets ?? []).length };
  const combatant = combatantFor(saver);
  const budget = combatant ? readBudget(combatant) : null;
  const reaction = budget ? ((budget.reaction ?? 1) >= 1) : null;
  for ( const item of saver.items ?? [] ) {
    const rule = contentOf(item).entry?.saveReflect;
    const charges = item.system?.uses?.value ?? 0;
    if ( (item.system?.equipped === false) || !saveReflectApplies(rule, against, { charges, reaction }) ) continue;
    const activity = item.system.activities?.get(rule.activity);
    if ( !activity ) continue;
    const answer = await askChoice(saver, { actor: saver.uuid, item: item.name,
      prompt: loc("RenvoyerSort.Question", { spell: spell.name, caster: spell.actor.name }),
      options: [{ id: "no", label: loc("RenvoyerSort.Non") },
        { id: "reflect", label: loc("RenvoyerSort.Oui", { item: activity.name }) }] });
    if ( answer?.id !== "reflect" ) continue;
    await item.update({ "system.uses.spent": (item.system.uses.spent ?? 0) + 1 });
    if ( budget ) await writeBudget(combatant, { ...budget, reaction: Math.max(0, (budget.reaction ?? 1) - 1) });
    log(`${item.name}: ${saver.name} turns ${spell.name} back on ${spell.actor.name} (Reaction, 1 charge)`);
    return { item };
  }
  return null;
}

/**
 * Le sort retourné « comme si vous l'aviez lancé » : une copie du sort sur le porteur (son DD, sa caractéristique), marquée et
 * remplacée au renvoi suivant, dont l'activité joue contre le lanceur d'origine — rien d'autre n'est dépensé.
 */
async function reflectSpell(reflect, saver, carrier) {
  const original = carrier.getAssociatedActivity();
  const spell = original.item;
  const scene = carrier.speaker?.scene ? game.scenes.get(carrier.speaker.scene) : canvas.scene;
  const tokenOf = actor => actor?.getActiveTokens?.(false, true)?.find(t => t.parent === scene) ?? null;
  const source = tokenOf(saver);
  const target = tokenOf(spell.actor);
  if ( !source || !target ) return;
  const stale = saver.items.filter(i => i.getFlag(MODULE_ID, "reflected")).map(i => i.id);
  if ( stale.length ) await saver.deleteEmbeddedDocuments("Item", stale);
  const data = spell.toObject();
  delete data._id;
  data.name = loc("RenvoyerSort.Copie", { spell: spell.name });
  data.flags = { ...(data.flags ?? {}), [MODULE_ID]: { ...(data.flags?.[MODULE_ID] ?? {}), reflected: true } };
  if ( data.flags.dnd5e ) delete data.flags.dnd5e.cachedFor;
  data.system.method = "innate";
  data.system.sourceClass = "";
  const [copy] = await saver.createEmbeddedDocuments("Item", [data]);
  const activity = copy?.system.activities?.get(original.id);
  if ( activity ) await strikeAgainst(activity, source, target, { flavor: "DND5ECOMBAT.RenvoyerSort.Carte" });
}

/**
 * §94 : les états qu'une sauvegarde évite (ceux des effets de l'activité) ou fait finir (l'effet d'une sauvegarde répétée) — Survivant,
 * « pour éviter ou mettre fin à l'état Charmé ou Effrayé ».
 */
function saveStatuses(carrier, resolution) {
  const out = new Set();
  const item = carrier?.getAssociatedActivity?.()?.item;
  for ( const e of resolution?.plan?.effects ?? [] ) for ( const s of item?.effects?.get(e?.id ?? e)?.statuses ?? [] ) out.add(s);
  const resave = carrier?.getFlag?.(MODULE_ID, "resave")?.effect;
  for ( const s of (resave ? fromUuidSync(resave, { strict: false })?.statuses : null) ?? [] ) out.add(s);
  return Array.from(out);
}

/** `saveResist` : un objet porté change la sauvegarde ratée en réussite, sur les utilisations de son activité ; demandé, jamais forcé. */
async function declaredSaveResist(saver, carrier, resolution, { total, dc }) {
  const spell = carrier?.getAssociatedActivity?.()?.item;
  if ( !saver || !spell ) return false;
  const against = { isSpell: spell.type === "spell", school: spell.system?.school ?? null,
    targets: (resolution.targets ?? []).length };
  for ( const item of saver.items ?? [] ) {
    const rule = contentOf(item).entry?.saveResist;
    if ( !saveResistApplies(rule, against) || (item.system?.equipped === false) ) continue;
    const activity = item.system.activities?.get(rule.activity);
    if ( !activity || !((activity.uses?.value ?? 0) > 0) ) continue;
    const answer = await askChoice(saver, { actor: saver.uuid, item: item.name,
      prompt: loc("ResisterSort.Question", { spell: spell.name, total, dc }),
      options: [{ id: "keep", label: loc("ResisterSort.Non") },
        { id: "resist", label: loc("ResisterSort.Oui", { item: activity.name }) }] });
    if ( answer?.id !== "resist" ) continue;
    await activity.update({ "uses.spent": (activity.uses.spent ?? 0) + 1 });
    log(`${item.name}: ${saver.name} turns the failed saving throw against ${spell.name} (${total} vs DC ${dc}) into a success`);
    return true;
  }
  return false;
}

/**
 * §18.9 : un PNJ qui rate une sauvegarde peut dépenser une Résistance légendaire (réglage : demander, toujours, jamais).
 * La dépense passe par le système (`resistSave`) ; la résolution compte la sauvegarde réussie.
 */
async function legendaryResistance(message, { dc, item, forced=null }) {
  const mode = forced ?? game.settings.get(MODULE_ID, "legendaryResistance");
  if ( (mode === "never") || !canResistSave(message) ) return false;
  const actor = message.getAssociatedActor();
  const total = message.rolls?.[0]?.total;
  if ( (mode !== "always") && !(await askLegendary(actor, { total, dc, item })) ) {
    log(`${actor.name}: Legendary Resistance not used (${total} vs DC ${dc})`);
    return false;
  }
  await resistSave(message);
  log(`${actor.name}: Legendary Resistance — failed saving throw (${total} vs DC ${dc}) turned into a success, ${legendaryLeft(actor)} left`);
  return true;
}

/** Arcana lot 5 (F3): is the saving throw against a spell or a magical effect? The usage the resolution carries (core/spells/antimagic.mjs). */
function magicalSave(carrier) {
  const activity = carrier?.getAssociatedActivity?.() ?? null;
  if ( !activity?.item ) return false;
  return isMagicalUse({ spellCast: isSpellCast(activity.item), item: itemFacts(activity.item), activityType: activity.type,
    magical: contentOf(activity.item).entry?.magical === true });
}
