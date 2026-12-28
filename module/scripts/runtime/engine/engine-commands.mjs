/**
 * Les commandes de la machine d'action (SPEC §5) : ce que le répartiteur (runtime/engine/dispatcher.mjs) fait exécuter pour une
 * résolution — demander les sauvegardes et les réactions, lancer les dégâts, appliquer, déplacer, poser les états. Extrait de
 * runtime/engine/engine.mjs.
 */

import { deathWardOf } from "../../adapter/health/ward.mjs";
import { banishToken } from "../spells/banish.mjs";
import { withinGrappleCap } from "../attack/grapple.mjs";
import { contentOf, identifierOf } from "../../adapter/content/content.mjs";
import { MODULE_ID, hpByEngine } from "../../constants.mjs";
import { STEPS, damageFor } from "../../core/engine/action.mjs";
import { retaliationsFor, retaliate, inflict, saveRetaliation, markRetaliation } from "../../adapter/damage/retaliation.mjs";
import { applyDamageToToken, maximizedHealing } from "../../adapter/engine/messages.mjs";
import { requestSaves, applyEffectsToToken, whyNotPlaced, applyStatusToToken, applyMarkToToken, splitPushes } from "../../adapter/rolls/saves.mjs";
import { holds } from "../../core/engine/triggers.mjs";
import { effectsBeforeDamage } from "../../core/effects/conditions.mjs";
import { creatureTypeOf, factsFor, originItemOf } from "../../adapter/engine/facts.mjs";
import { isSpellCast } from "../../adapter/items/scrolls.mjs";
import { removeTransientRegions, zoneCenter, closeCountedResave } from "../../adapter/areas/areas.mjs";
import { askChoice } from "../../adapter/engine/choices.mjs";
import { shareEndedCondition } from "../effects/share-end.mjs";
import { movePrevented } from "./stand-as-one.mjs";
import { windowFailsAgainst } from "../items/mythal-table.mjs";
import { takesStrongestWithoutAsking } from "../../core/engine/npc-choices.mjs";
import { lengthIn, readUnitFactors } from "../../adapter/movement/units.mjs";
import { askAllocation } from "../../adapter/spells/projectiles.mjs";
import { pushAway } from "../../adapter/movement/movement.mjs";
import { combatantFor, readBudget, writeBudget, distanceBetween, speedOf, tokenCenter } from "../../adapter/turn/turn.mjs";
import { usageCostOfResolution } from "../../adapter/turn/usage-cost.mjs";
import { summonTokenFor } from "../../adapter/summons/pilot.mjs";
import { randomDirection, randomDie } from "../../core/spells/control.mjs";
import { MOVE_DIRECTIONS } from "../../core/content/content.mjs";
import { rangeIssue } from "../../core/movement/range.mjs";
import { isObjectToken } from "../../adapter/movement/bodies.mjs";
import { dodge as takeDodge } from "../../core/turn/turn.mjs";
import { tallyAfter, stageAfter } from "../../core/rolls/tally.mjs";
import { exhaustionAfterFailure } from "../../core/health/hp-moments.mjs";
import { highestSlot } from "../../core/spells/slot-drain.mjs";
import { noteAttack } from "../../adapter/attack/attacked-this-turn.mjs";
import { windowAttackOutcome, windowDealsDamage, askHitReactions, windowIsDamaged, windowIsMissed, windowEnemyAttacked, windowSavesAgainst, askDamageGuardians, askAreaReactions, askOwnDamageReactions } from "./reactions.mjs";
import { markConcentrationBreaker, resistanceIgnoredBy, fortifiedExtra } from "../characters/feats.mjs";
import { liftToken } from "../spells/elevation-spells.mjs";
import { requestSave, budgetIssues, spendBudget } from "../turn/neighbours.mjs";
import { duplicateEffectsOf } from "../../adapter/spells/duplicates.mjs";
import { placeItemEffect } from "../../adapter/effects/effects.mjs";
import { log, loc, waitForDice, notice, logQuiet } from "../shared.mjs";
import { hitInsteadSiblingOf } from "../../adapter/engine/usage.mjs";
import { damageFlow } from "./flow.mjs";
import { savesAutoNpc } from "./auto-roll.mjs";
import { promptWait } from "../../adapter/table/dialogs.mjs";

/**
 * §419 : la fenêtre du MJ avant l'application — qui, quoi, combien (le jet, avant résistances et sauvegardes), sur qui. Sans délai : c'est
 * le MJ qui a demandé à valider. Fermée sans choix : rien n'est appliqué.
 */
/**
 * Arcana lot 9 (Erupting Spellpower): the damage card of a surging spell roll carries `surge` (runtime/characters/fighter.mjs); each creature it
 * damaged gains the rule's condition, with the spell as origin. Seen and heard by every client.
 */
async function surgeStatus(tokens, carrier, resolution) {
  const damageMessage = game.messages.get(resolution?.damageRoll?.messageId ?? "");
  const surge = damageMessage?.getFlag?.(MODULE_ID, "surge");
  if ( !surge?.status ) return;
  for ( const uuid of tokens ?? [] ) {
    const placed = await applyStatusToToken(carrier, uuid, surge.status);
    if ( !placed ) continue;
    const label = CONFIG.statusEffects.find(s => s.id === surge.status)?.name ?? surge.status;
    notice(uuid, { key: "Surge.Status", data: { item: surge.name, status: label } }, "refused",
      { all: true, action: "surge", outcome: "success" });
    log(`${surge.name}: ${fromUuidSync(uuid, { strict: false })?.name ?? uuid} gains ${surge.status}`);
  }
}

async function confirmApplication(command, resolution, activity, source) {
  const damages = deserializeDamages(resolution.damageRoll?.damages ?? []);
  const total = damages.reduce((sum, d) => sum + (Number(d.value) || 0), 0);
  const types = [...new Set(damages.map(d => d.type).filter(Boolean))]
    .map(t => CONFIG.DND5E.damageTypes[t]?.label ?? CONFIG.DND5E.healingTypes[t]?.label ?? t).join(", ");
  const part = m => ((m === 1) ? "" : (m === 0.5) ? " (½)" : (m === 0) ? " (0)" : ` (×${m})`);
  const targets = command.entries.map(e => {
    const t = resolution.targets.find(x => x.token === e.token);
    return `${t?.name ?? "?"}${part(e.multiplier)}`;
  }).join(", ");
  const heal = !!resolution.plan?.heal;
  // §421 : la table voit que le MJ décide (bandeau « Le MJ décide… », sans désigner de créature : pas d'acteur). §422 : suivie — le MJ
  // peut répondre depuis sa File.
  const choice = await promptWait({
    window: { title: loc("Degats.ValiderTitre", { item: activity?.item?.name ?? "" }) },
    classes: ["dnd5e-combat-damage-validate"],
    content: `<p>${loc(heal ? "Degats.ValiderSoins" : "Degats.ValiderTexte", { source: source?.name ?? activity?.actor?.name ?? "", total, types, targets })}</p>`,
    buttons: [{ action: "apply", label: loc("Degats.Appliquer"), icon: "fa-solid fa-check", default: true },
      { action: "refuse", label: loc("Degats.NePasAppliquer"), icon: "fa-solid fa-xmark" }]
  }, { awaiting: { actor: null, kind: "choice" } });
  return choice === "apply";
}
import { holdForAtCost } from "../rolls/success-at-cost.mjs";
import { offerFumbleTable } from "../attack/criticals.mjs";
import { waitForAnimations } from "./animations.mjs";
import { isRangedWeaponAttack } from "../../adapter/attack/cover.mjs";
import { TRANSIENT_LINGER_MS, deserializeDamages, dispatcher, healsDownedToMax, healsMax, hpTierFor, prismaticFor, slotHealBonus, speakerTokenUuid } from "./engine.mjs";
import { healingTotal, withMaxRaise } from "../../core/health/heal-raises-max.mjs";
import { braceCut } from "../../core/movement/forced-move.mjs";
import { applyPassiveReductions } from "../damage/passive-reductions.mjs";

/* -------------------------------------------- */
/*  Commandes de la machine d'action            */
/* -------------------------------------------- */

/**
 * §37 : la créature prend l'action Esquiver (Malédiction, « Cursed Actions » : « doit réussir un jet de sauvegarde de Sagesse au
 * début de chacun de ses tours, ou être forcée de prendre l'action Esquiver ») — son action du tour dépensée, l'état Esquive
 * posé (runtime/effects/conditions.mjs le montre sur le token). Hors combat, rien.
 */
async function forceDodge(tokenUuid) {
  const token = await fromUuid(tokenUuid);
  const combatant = token?.actor ? combatantFor(token.actor) : null;
  if ( !combatant ) return;
  const before = readBudget(combatant);
  const after = takeDodge(before);
  if ( after === before ) { log(`${token.name}: Dodge forced, but the turn's action is already used`); return; }
  await writeBudget(combatant, after);
  log(`${token.name}: saving throw failed, Dodge action forced`);
}

/** L'outil de scénario `autoReact` de l'utilisation (« none » : personne ne réagit ; « first » : la première, sans fenêtre). */
const autoReactOf = (carrier, resolution) =>
  game.messages.get(resolution?.origin ?? carrier.id)?.getFlag(MODULE_ID, "autoReact") ?? carrier.getFlag(MODULE_ID, "autoReact") ?? null;

/**
 * K2 (§323) : la règle `killsAtZero` vaut-elle ici ? `true` ; ou réservée à des types de créature (« un Humanoïde réduit à 0 PV… »),
 * à une taille au plus (« une créature de taille M ou inférieure »), à des activités de l'item (le rayon désintégrant).
 */
const SIZE_ORDER = ["tiny", "sm", "med", "lg", "huge", "grg"];
function killsHere(rule, activity, actor) {
  if ( !rule || !actor ) return false;
  if ( rule === true ) return true;
  if ( rule.activities && !(activity && rule.activities.includes(activity.id)) ) return false;
  if ( rule.types && !rule.types.includes(creatureTypeOf(actor)) ) return false;
  if ( rule.sizeAtMost && (SIZE_ORDER.indexOf(actor.system?.traits?.size ?? "med") > SIZE_ORDER.indexOf(rule.sizeAtMost)) ) return false;
  return true;
}

export const COMMANDS = {
  /**
   * Issue #32 : succès à un prix — l'attaque rate de 1 ou 2 une cible au moins (CA finale) : la pause du MJ. Accepté : ces cibles sont
   * touchées ; sinon l'échec reste. Rien n'a encore été appliqué.
   */
  async atCostPause(command, carrier, resolution) {
    const tokenDoc = await fromUuid(speakerTokenUuid(carrier) ?? "");
    const actor = tokenDoc?.actor ?? await fromUuid(resolution.source ?? "");
    const by = Math.min(...command.targets.map(t => t.by));
    const answer = await holdForAtCost({ actor, token: tokenDoc ?? null, what: loc("Inspiration.Attaque"), total: command.total, needed: command.total + by, kind: "attack" });
    return [{ type: "atCostDecided", accepted: !!answer?.accepted, cost: answer?.cost ?? null }];
  },

  askReactions: (command, carrier, resolution) => askHitReactions(resolution, command.tokens, id => dispatcher.drained(id), {
    auto: autoReactOf(carrier, resolution), carrier: carrier.id
  }),

  /**
   * Image miroir (§16.25) : un d6 par réplique, lancé par le moteur, visible de tous ; une réplique touchée est détruite
   * (son effet retiré — la dernière retirée met fin au sort).
   */
  async rollDuplicates(command, carrier, resolution) {
    const events = [];
    for ( const tokenUuid of command.tokens ) {
      const token = await fromUuid(tokenUuid);
      const effects = duplicateEffectsOf(token?.actor);
      if ( !effects.length ) { events.push({ type: "duplicatesRolled", token: tokenUuid, dice: [] }); continue; }
      const roll = await new Roll(`${effects.length}d6`).evaluate();
      const dice = roll.dice.flatMap(d => d.results.map(r => r.result));
      const taken = dice.some(d => d >= 3);
      const message = await roll.toMessage({
        speaker: ChatMessage.getSpeaker({ token }),
        flavor: loc(taken ? "Repliques.Touchee" : "Repliques.Ratee", { name: token.name, count: effects.length })
      });
      await waitForDice(message);
      if ( taken ) await effects.at(-1).delete();
      log(`${token.name}: duplicates ${dice.join(", ")} → ${taken ? `a duplicate takes the hit (${effects.length - 1} left)` : "the hit lands"}`);
      events.push({ type: "duplicatesRolled", token: tokenUuid, dice, messageId: message?.id ?? null });
    }
    return events;
  },

  /** §16.27 : l'auteur répartit ses projectiles (Projectile magique) ; sans réponse, le cœur répartit au mieux. */
  async askAllocation(command, carrier, resolution) {
    const actor = await fromUuid(resolution.source ?? "");
    const activity = carrier.getAssociatedActivity?.();
    log(`${activity?.item?.name ?? "projectiles"}: ${command.count} projectile(s) to split among ${command.targets.map(t => t.name).join(", ")}`);
    const answer = actor ? await askAllocation(actor, { item: activity?.item?.name ?? "", count: command.count, targets: command.targets }) : null;
    return [{ type: "allocated", counts: answer?.counts ?? {} }];
  },

  async requestSaves(command, carrier, resolution) {
    const { save } = resolution.plan;
    // `hitInstead`: the hit deals no damage and the sibling save is played — said on the target to every client, once the attack
    // dice have been shown.
    const usageCard = game.messages.get(resolution.origin ?? carrier.id) ?? carrier;
    if ( resolution.plan.attack && (usageCard.getFlag(MODULE_ID, "hitInstead") === "instead") ) {
      await waitForDice(game.messages.get(resolution.attack?.messageId ?? "") ?? carrier);
      const item = carrier.getAssociatedActivity?.()?.item;
      const name = hitInsteadSiblingOf(carrier.getAssociatedActivity?.())?.name ?? "";
      const feedback = { all: true, action: "hitInstead", outcome: "success" };
      for ( const t of command.targets ) notice(t.token, { key: "HitInstead.Notice", data: { activity: name } }, "gain", feedback);
      log(`${item?.name ?? "attack"}: ${name} instead of the damage against`, command.targets.map(t => t.name).join(", "));
    }
    log(`${(save.abilities ?? [save.ability]).join("/")} saving throw DC ${save.dc} requested from`, command.targets.map(t => t.name).join(", "));
    // Plusieurs caractéristiques au choix de la cible : le joueur choisit ; pour le MJ, selon le réglage.
    // Une intention peut l'imposer (`saveChoice: "best"` sur la carte : scénarios, sans clic).
    const forced = game.messages.get(resolution.origin ?? carrier.id)?.getFlag(MODULE_ID, "saveChoice") ?? carrier.getFlag(MODULE_ID, "saveChoice");
    const ask = forced !== "best";
    await requestSaves(carrier, save, command.targets,
      { askPlayers: ask, askGM: ask && (game.settings.get(MODULE_ID, "npcSaveChoice") === "ask"), askRolls: !savesAutoNpc(), auto: autoReactOf(carrier, resolution) });
  },

  async apply(command, carrier, resolution) {
    const damageMessage = game.messages.get(resolution.damageRoll?.messageId);
    const activity = carrier.getAssociatedActivity?.({ scaled: true }) ?? null;
    const source = await fromUuid(speakerTokenUuid(carrier) ?? "");
    // §419 : réglage « Dégâts », validés par le MJ — rien n'est appliqué (ni PV, ni effets) sans son accord ; refusé, la résolution se
    // clôt sans rien toucher. Seulement quand il y a un jet à appliquer : un effet seul part comme avant.
    if ( resolution.damageRoll && damageFlow().validate && !(await confirmApplication(command, resolution, activity, source)) ) {
      log(`${activity?.item?.name ?? "action"}: application refused by the GM`);
      return [{ type: "applied", entries: [], extra: [] }];
    }
    // §112 : les PV tombent quand l'animation (BLFX, par Sequencer) arrive, pas à son départ.
    await waitForAnimations([source?.uuid, ...command.entries.map(e => e.token)]);
    const resave = carrier.getFlag(MODULE_ID, "resave");
    const attackMode = game.messages.get(resolution.attack?.messageId ?? "")?.rolls?.[0]?.options?.attackMode ?? null;
    const entries = [];
    const extra = [];
    const slotHeal = resolution.plan.heal ? slotHealBonus(source?.actor ?? activity?.actor, activity) : null;
    let healedOther = false;
    for ( let entry of command.entries ) {
      // Riposte (§16.9) : jugée au moment du coup, avant ses dégâts (« tant que vous avez ces PV temporaires »).
      const struck = resolution.plan.attack ? await fromUuid(entry.token) : null;
      const retaliations = struck ? retaliationsFor({ bearerToken: struck, attackerToken: source, activity, attackMode }) : [];
      // §16.24 : une cible sous Lueur d'espoir (`healMax`) regagne le maximum du soin.
      const patient = (await fromUuid(entry.token))?.actor;
      // §160 : paliers de PV (`hpTiers`) — l'issue se choisit d'après les PV de la cible AVANT les dégâts (Mot de pouvoir mortel, Mot de
      // pouvoir étourdissant, Parole divine) : le premier palier qui tient ; aucun, aucun effet.
      const tier = hpTierFor(activity?.item, patient, entry, resolution.plan, activity,
        (resolution.targets ?? []).find(t => t.token === entry.token)?.save?.success === false);
      if ( tier ) entry = tier.entry;
      const prism = await prismaticFor(activity?.item, entry, activity, resolution.plan);
      if ( prism ) {
        entry = prism.entry;
        const names = prism.colors.map(c => loc(`Prisme.${c}`)).join(", ");
        log(`${activity.item.name}: ${(await fromUuid(entry.token))?.name} — ${prism.colors.join(" + ")} (${names})`);
        const struckToken = await fromUuid(entry.token);
        if ( struckToken ) notice(struckToken, loc("Prisme.Rayons", { colors: names }), "gain");
      }
      const healed = (resolution.plan.heal && (entry.multiplier > 0)
        && (healsMax(patient) || healsDownedToMax(source?.actor ?? activity?.actor, activity, patient)))
        ? await maximizedHealing(damageMessage) : null;
      if ( healed ) log(`maximum healing for ${entry.token} (${healed.map(d => d.value).join(" + ")})`);
      // Rien à lire sans jet (sauvegarde ou effet seuls : `multiplier` 0, pas de `damageRoll`).
      // #269 (§545): the critical dice rolled apart go to the Critical Hit targets only (`damageFor`).
      const struckCritical = !!(resolution.plan.attack && (resolution.targets ?? []).find(t => t.token === entry.token && t.hit && t.critical));
      let rolled = (entry.multiplier > 0) ? (healed ?? deserializeDamages(damageFor(resolution, entry.token))) : [];
      // §355 : Demonomicon d'Iggwilv — les dégâts d'un sort du porteur contre un Fiélon sont maximisés.
      if ( rolled.length && !resolution.plan.heal && spellDamageMaxed(source?.actor ?? activity?.actor, activity, patient) ) {
        rolled = (await maximizedHealing(damageMessage, { critical: struckCritical })) ?? rolled;
        log(`${activity.item.name}: maximum damage against ${patient?.name}`);
      }
      // §164 : le type de chaque rayon d'Embruns prismatiques ; deux rayons de dégâts, deux fois les dégâts.
      if ( prism?.types.length ) rolled = prism.types.flatMap(type => rolled.map(d => ({ ...d, type })));
      // §27 : Disciple de la Vie — des PV de plus au soin d'un sort lancé par un emplacement.
      if ( slotHeal?.disciple && (entry.multiplier > 0) && rolled.some(d => d.type === "healing") ) {
        rolled = [...rolled, { type: "healing", value: slotHeal.disciple, properties: new Set() }];
        log(`Disciple of Life: +${slotHeal.disciple} HP for ${entry.token}`);
      }
      // §135 : Faveur de vigueur — « quand vous regagnez des PV, vous pouvez en regagner autant que votre modificateur de Constitution en
      // plus », une fois par tour.
      if ( (entry.multiplier > 0) && rolled.some(d => d.type === "healing") ) {
        const extra = await fortifiedExtra(patient);
        if ( extra ) rolled = [...rolled, { type: "healing", value: extra, properties: new Set() }];
      }
      if ( resolution.plan.heal && (entry.multiplier > 0) && patient && (patient !== (source?.actor ?? activity?.actor)) ) healedOther = true;
      // §38 : Égide projetée — avant l'application, un allié peut faire absorber ces dégâts par sa réserve.
      const hurting = (entry.multiplier > 0) && !resolution.plan.heal && rolled.some(d => !["healing", "temphp"].includes(d.type) && (d.value > 0));
      // §493 (B13) : prise dans une zone, la créature peut réagir (Bouclier d'insectes) — épargnée, elle seule ne subit pas les dégâts.
      const shielded = hurting ? await askAreaReactions(entry.token, source?.uuid ?? null, activity, { auto: autoReactOf(carrier, resolution) }) : null;
      if ( shielded?.spared ) rolled = [];
      // Heroes of Faerun F5: reductions that need no window come off first (Spellfire Spark).
      const softened = (hurting && !shielded?.spared) ? await applyPassiveReductions(entry.token, source?.uuid ?? null, activity, rolled) : null;
      if ( softened ) rolled = softened;
      // Arcana lot 9 (6b): the creature itself may reduce damage of some types with a reaction, before it lands (Heat Tolerant).
      const lessened = (hurting && !shielded?.spared) ? await askOwnDamageReactions(entry.token, source?.uuid ?? null, activity, rolled, { auto: autoReactOf(carrier, resolution) }) : null;
      if ( lessened ) rolled = lessened.rolled;
      const ward = (hurting && !shielded?.spared) ? await askDamageGuardians(entry.token, source?.uuid ?? null, activity, { auto: autoReactOf(carrier, resolution) }) : null;
      if ( ward?.item ) log(`${ward.reactor}: Projected Ward, their Arcane Ward takes ${entry.token}'s damage`);
      // §78 : Interposition — les dégâts passent sur le réacteur ; les effets restent à la cible.
      if ( ward?.interpose ) log(`${ward.reactor} interposes: takes ${entry.token}'s damage`);
      // §303 (repasse C8) : Aide — l'effet (PV maximum relevés) passe avant le soin, sinon dnd5e plafonne le soin aux PV maximum d'avant
      // et une cible à pleins PV ne gagnait rien (`effectsFirst`). Les effets sans condition seulement.
      // Mind Sliver (Discord, 2026-12-06): an effect consumed by the next saving throw goes first too — the damage asks for a
      // Concentration save at once, and that save is the one the effect must reach (core/effects/conditions.mjs `effectsBeforeDamage`).
      const first = (entry.multiplier > 0) && effectsBeforeDamage(contentOf(activity?.item).entry) && (entry.effects ?? []).some(e => !e.if);
      const early = first ? await applyEffectsToToken(carrier, entry.token, entry.effects.filter(e => !e.if)) : [];
      // Festin des héros : « ses PV maximum augmentent de 2d10, et elle gagne autant de PV » (`healRaisesMax`) — le soin tiré
      // relève d'abord le maximum, dans l'effet qui vient d'être posé ; il tombe donc avec lui.
      const raise = (early.length && (contentOf(activity?.item).entry?.healRaisesMax === true)) ? healingTotal(rolled) : 0;
      if ( raise > 0 ) {
        for ( const uuid of early ) {
          const effect = await fromUuid(uuid);
          if ( effect ) await effect.update({ "system.changes": withMaxRaise(effect.toObject().system?.changes ?? [], raise) });
        }
        log(`${activity?.item?.name}: hit point maximum raised by ${raise}`);
      }
      // §133, §523 : Tueur de mages — la créature concentrée que l'auteur blesse a le Désavantage à son jet de concentration. La marque
      // se pose AVANT les dégâts : dnd5e demande la sauvegarde dès qu'ils sont appliqués, et le moteur la lance aussitôt
      // (runtime/spells/concentration.mjs) — posée après, elle tombait sur la sauvegarde suivante. Rien sur une cible épargnée ou interposée.
      const breaking = hurting && !shielded?.spared && !ward?.interpose
        && await markConcentrationBreaker(source?.actor ?? activity?.actor, patient, activity);
      const hp = ((entry.multiplier > 0) && !shielded?.spared)
        ? await applyDamageToToken(ward?.interpose ?? entry.token, rolled, damageMessage, { multiplier: entry.multiplier, reduction: entry.reduction ?? 0, absorbInto: ward?.item ?? null,
          ignoreResistance: resistanceIgnoredBy(source?.actor ?? activity?.actor, activity),   // §134
          rangedWeapon: !!resolution.plan.attack && isRangedWeaponAttack(activity, attackMode),   // O8d (§347)
          ...(resolution.plan.attack ? { critical: struckCritical } : {}) })   // #269: THIS target's critical (death saves, regeneration)
        : null;
      // §523 : aucun dégât appliqué au bout du compte — pas de sauvegarde, la marque ne doit pas attendre la suivante. (Pas d'après les PV
      // relus : l'acteur d'un token non lié est recréé par sa mise à jour, ses PV « après » restaient ceux d'avant — vu sur le banc.)
      if ( breaking && !hp ) await patient.unsetFlag(MODULE_ID, "concentrationBreaker").catch(logQuiet);
      // C12-f : Défenses envoûtantes — l'attaquant qui a raté la sauvegarde subit les dégâts que le porteur vient de subir.
      const retort = hp ? patient?.getFlag?.(MODULE_ID, "retort") : null;
      if ( retort && (retort.resolution === resolution.id) ) {
        await patient.unsetFlag(MODULE_ID, "retort");
        const dealt = (hp.before.value + (hp.before.temp ?? 0)) - (hp.after.value + (hp.after.temp ?? 0));
        if ( (dealt > 0) && retort.source ) {
          const logged = await inflict({ step: { formula: String(dealt), damageType: retort.type }, targetUuid: retort.source,
            speaker: ChatMessage.implementation.getSpeaker({ actor: patient }),
            flavor: loc("DegatsRenvoyes", { item: retort.item, name: patient.name }), flags: { retort: { item: retort.item } } });
          if ( logged ) { extra.push({ ...logged, name: retort.item }); log(`${retort.item}: ${dealt} ${retort.type} damage back to the attacker`); }
        }
      }
      // C12-f : Désintégration — « une créature réduite à 0 PV par ce sort est désintégrée » : morte, sans jets contre la mort (`killsAtZero`).
      if ( hp && hurting && (hp.after.value <= 0) && killsHere(contentOf(activity?.item).entry?.killsAtZero, activity, patient) && patient && !patient.statuses?.has("dead") ) {
        await applyStatusToToken(carrier, entry.token, "dead");
        log(`${activity.item.name}: ${patient.name} reduced to 0 HP — disintegrated`);
      }
      const target = await fromUuid(entry.token);
      // §16.46 : ce qu'une défense (Résistance) a retiré aux dégâts.
      for ( const s of hp?.shields ?? [] ) {
        log(`${target?.name ?? entry.token}: ${s.name} reduces the damage by ${s.reduced} (${s.formula ?? "1d4"} = ${s.rolled})`);
        if ( target ) notice(target, loc("Retour.Reduit", { item: s.name, n: s.reduced }), "gain");
      }
      // Un effet sous condition (M3, §18.4 : « si la cible est de taille G ou inférieure ») ne passe que si elle tient.
      // La résolution accompagne les faits : `hit.critical` s'y lit (Masse de châtiment : « sur un 20 […] après ces dégâts »).
      const facts = factsFor({ source: source?.actor ?? null, target: target?.actor ?? null, activity, sourceToken: source,
        targetToken: target, resolution });
      const allowed = (entry.effects ?? []).filter(e => {
        if ( !e.if ) return !first;
        const ok = holds((typeof e.if === "string") ? JSON.parse(e.if) : e.if, facts);
        if ( !ok ) log(`effect ${e.id}: condition not met for ${target?.name ?? entry.token}, not applied`);
        return ok;
      });
      // « Repoussé » (Bousculade) n'est pas un effet : c'est un déplacement subi, loin de l'auteur.
      const { effects: toApply, pushes } = await splitPushes(carrier, await withinGrappleCap(activity, target, allowed));   // #471
      for ( const push of pushes ) await forcedMove(source, target, { mode: "push", ...push });
      const effects = [...early, ...await applyEffectsToToken(carrier, entry.token, toApply)];
      if ( toApply.length > effects.length - early.length ) log(`${target?.name ?? entry.token}: ${toApply.length - effects.length} planned effect(s) not applied (${toApply.map(e => e.id).join(", ")})`);
      else if ( (entry.effects ?? []).length && !toApply.length && !pushes.length && !early.length ) log(`${target?.name ?? entry.token}: no effect to apply (${(entry.effects ?? []).length} planned)`);
      // Étapes d'issue du contenu (SPEC §16) : poussée, traction, état — si leur condition tient pour cette cible.
      for ( const step of entry.steps ?? [] ) {
        const condition = (typeof step.if === "string") ? JSON.parse(step.if) : step.if;   // JSON dans le plan (adapter/engine/usage.mjs)
        if ( !holds(condition, facts) ) {
          log(`${step.name ?? step.type}: condition not met for ${target?.name ?? entry.token}, step "${step.type}" skipped`);
          continue;
        }
        if ( step.type === "move" ) await forcedMove(source, target, { ...step, activity });
        else if ( step.type === "disarm" ) {
          // §19.6 : « l'ennemi lâche l'objet » — son arme de corps à corps équipée (la première), dés-équipée.
          // §304 : Lien occulte — « on ne peut vous désarmer de l'arme liée tant que vous n'êtes pas Neutralisé ».
          const incapacitated = target?.actor?.statuses?.has("incapacitated");
          const bonded = i => !incapacitated && i.effects.some(e => !e.disabled && (identifierOf(originItemOf(e) ?? {}).id === "war-bond"));
          const weapon = target?.actor?.items.find(i => (i.type === "weapon") && i.system.equipped && !bonded(i)
            && Array.from(i.system.activities ?? []).some(a => (a.type === "attack") && (a.attack?.type?.value === "melee")));
          if ( weapon ) {
            await weapon.update({ "system.equipped": false });
            notice(target, loc("Retour.Desarme", { item: weapon.name }), "ended");
            log(`${step.name ?? "disarm"}: ${target.name} drops ${weapon.name}`);
          } else if ( step.elseEffect && target?.actor && activity?.item ) {
            // C12-b : rien à lâcher (Métal brûlant sur une armure portée) — l'effet de l'item à la place (Désavantage).
            await placeItemEffect(activity.item, step.elseEffect, target.actor);
            log(`${step.name ?? "disarm"}: ${target.name} has nothing to drop, "${step.elseEffect}" placed`);
          }
        }
        else if ( step.type === "damage" ) {
          // §19 : dégâts d'issue (« si elle échoue au jet de sauvegarde, ou la moitié en cas de réussite »).
          const part = step.saved ? ((step.onSave === "half") ? 0.5 : 0) : 1;
          const logged = await inflict({
            step, item: activity?.item ?? null, multiplier: part, targetUuid: entry.token,
            speaker: ChatMessage.implementation.getSpeaker({ token: source ?? undefined }),
            flavor: loc("DegatsIssue", { item: step.name ?? activity?.item?.name ?? "", name: target?.name ?? "" }),
            flags: { outcomeDamage: { item: step.name ?? null, target: entry.token } }
          });
          if ( logged ) { extra.push({ ...logged, name: step.name }); log(`${step.name}: ${target?.name} takes ${step.formula} ${step.damageType}${part < 1 ? " (half)" : ""}`); }
        }
        else if ( step.type === "mark" ) {
          const uuid = await applyMarkToToken(carrier, entry.token, step, loc(step.label));
          if ( uuid ) { effects.push(uuid); log(`${step.name ?? "mark"}: ${target?.name} receives "${step.mark}"`); }
        }
        else if ( step.type === "revertForm" ) {
          // §402 : « une créature métamorphosée qui rate la sauvegarde reprend sa forme véritable » (Rayon de lune) — la transformation
          // de dnd5e (Forme sauvage, Métamorphose) défaite par son API.
          if ( target?.actor?.isPolymorphed ) {
            await target.actor.revertOriginalForm({ renderSheet: false });
            log(`${step.name ?? "revert"}: ${target.name} reverts to its true form`);
          }
        }
        else if ( step.type === "banish" ) {
          // §402 : renvoyée sur son plan d'origine (Parole divine) — retirée de la scène et du combat (runtime/spells/banish.mjs).
          if ( target && await banishToken(target) ) log(`${step.name ?? "banish"}: ${target.name} sent back to its plane`);
        }
        else if ( step.type === "breakConcentration" ) {
          // §91 : « sa Concentration est rompue » (Tremblement de terre).
          if ( target?.actor?.concentration?.effects?.size ) {
            await target.actor.endConcentration();
            log(`${step.name ?? "concentration"}: ${target.name}'s is broken`);
          }
        }
        else if ( step.type === "drainSlot" ) {
          // Arcana lot 9 (Taisus, Brain Drain): "its highest-level unexpended spell slot is expended" (core/spells/slot-drain.mjs).
          const slot = highestSlot(target?.actor?.system?.spells);
          if ( slot ) {
            const value = Number(target.actor.system.spells[slot.key]?.value) || 0;
            await target.actor.update({ [`system.spells.${slot.key}.value`]: Math.max(0, value - 1) });
            notice(target, { key: "Retour.EmplacementDraine", data: { item: step.name ?? activity?.item?.name ?? "", level: slot.level } }, "refused",
              { all: true, action: "spellFails", outcome: "failure" });
            log(`${step.name ?? "drain"}: ${target.name} loses a level ${slot.level} slot (${slot.key})`);
          } else log(`${step.name ?? "drain"}: ${target?.name} has no unexpended spell slot`);
        }
        else if ( step.type === "lift" ) {
          // §164 : Inversion de la gravité — la zone de cette utilisation (la plus récente de l'activité) chute avec elle.
          const region = target?.parent?.regions?.filter(r => r.getFlag("dnd5e", "activity") === activity?.uuid).at(-1) ?? null;
          await liftToken(target, step, region);
        }
        else if ( step.type === "status" ) {
          // §352 : `around` — la cible et chaque créature à cette distance d'elle, l'auteur excepté (Marteau de tonnerre : « la cible et
          // chaque créature à 9 m d'elle autre que vous »), chacune sa sauvegarde.
          const struck = target ? [target, ...(step.around ? creaturesAround(target, step.around, source) : [])] : [];
          for ( const victim of struck ) {
            // §345 : l'état seulement sur une sauvegarde ratée (Tueuse de géants), lancée ici, sans fenêtre.
            if ( step.save && victim.actor ) {
              const saved = await requestSave(victim.actor, { ability: step.save.ability, dc: step.save.dc, flavor: step.name ?? null });
              log(`${step.name ?? "condition"}: ${victim.name} ${step.save.ability} saving throw ${saved?.total ?? "?"} vs DC ${step.save.dc}: ${saved?.success ? "succeeded" : "failed"}`);
              if ( saved?.success !== false ) continue;
            }
            const uuid = await applyStatusToToken(carrier, victim.uuid, step.status, { escapeDc: step.escapeDc ?? null });
            if ( uuid ) { effects.push(uuid); log(`${step.name ?? "condition"}: ${victim.name} receives "${step.status}"`); }
            // O9a (§354) : « détruite », « tuée sur le coup » — Morte, et ses PV à 0 (comme les paliers de PV, plus bas).
            if ( uuid && (step.status === "dead") ) await victim.actor?.update({ "system.attributes.hp.value": 0 }, hpByEngine());
          }
        }
      }
      for ( const status of tier?.statuses ?? [] ) {
        // §303 (repasse C8) : Protection contre la mort — « un effet qui la tuerait sur le coup sans infliger de dégâts est annulé » : la
        // garde tombe à la place de la mort (Mot de pouvoir mortel, Parole divine).
        const ward = (status === "dead") ? deathWardOf(target?.actor) : null;
        if ( ward ) { await ward.delete(); log(`${activity?.item?.name}: ${target?.name} is not killed, ${ward.name} ends instead`); continue; }
        // L'état d'abord, les PV ensuite : à 0 PV, dnd5e et le moteur posent eux-mêmes Mort (même id, `dnd5edead0000000`) — deux
        // créations croisées faisaient échouer la résolution (vu le 2026-10-12, Parole divine).
        const uuid = await applyStatusToToken(carrier, entry.token, status);
        if ( uuid ) { effects.push(uuid); log(`${activity?.item?.name}: ${target?.name} at ${tier.hp} HP receives "${status}"`); }
        if ( status === "dead" ) await target?.actor?.update({ "system.attributes.hp.value": 0 }, hpByEngine());
      }
      // K2 (§323) : « elle tombe à 0 PV » (Regard mortel, Plainte funeste) — des dégâts égaux à ses PV, par dnd5e : la Protection contre la
      // mort et la règle des 0 PV du moteur (Mort pour un PNJ, Inconscient pour un personnage) décident comme pour tout coup.
      if ( tier?.zero && target?.actor ) {
        const hpNow = target.actor.system?.attributes?.hp ?? {};
        const total = Number(hpNow.value ?? 0) + Number(hpNow.temp ?? 0);
        if ( total > 0 ) { await target.actor.applyDamage(total); log(`${activity?.item?.name}: ${target.name} at ${tier.hp} HP drops to 0 HP`); }
      }
      entries.push({ token: entry.token, actor: entry.actor, before: hp?.before ?? null, after: hp?.after ?? null, effects });
      for ( const r of retaliations ) {
        await markRetaliation(r, struck);
        // §86 : une riposte par une sauvegarde de l'attaquant (Aura sacrée) — sa propre résolution, à part.
        if ( r.step.type === "save" ) {
          const asked = await saveRetaliation(r, { bearerToken: struck, attackerToken: source });
          if ( asked ) log(`${r.declaration.name}: ${source?.name} makes its saving throw for hitting ${struck.name}`);
          continue;
        }
        const logged = await retaliate(r, { bearerToken: struck, attackerToken: source });
        if ( logged ) { extra.push(logged); log(`${r.declaration.name}: ${source?.name} takes ${(logged.before.value + logged.before.temp) - (logged.after.value + logged.after.temp)} damage for hitting ${struck.name}`); }
      }
    }
    // §27 : Guérisseur béni — « aussitôt après avoir lancé par un emplacement un sort qui restitue des PV à une autre créature ».
    if ( slotHeal?.healer && healedOther && source?.uuid ) {
      const logged = await applyDamageToToken(source.uuid, [{ type: "healing", value: slotHeal.healer, properties: new Set() }], damageMessage);
      if ( logged ) { extra.push({ ...logged, name: "blessed-healer" }); log(`Blessed Healer: ${source.name} regains ${slotHeal.healer} HP`); }
    }
    // Sauvegarde répétée (brique « resave ») : réussie, l'effet tombe ; ratée, rien ne change — sauf les dégâts qu'elle
    // porte (§19.6, `onFail` : le saignement d'Épine).
    if ( resave?.effect ) {
      /** §19.6 : les dégâts du porteur qui ne valent que si la sauvegarde est ratée (saignement d'Épine, Fumées d'othur). */
      const failDamage = async t => {
        if ( !resave.onFail || !t.save || (t.save.success === true) ) return;
        const item = await fromUuid(resave.onFail.item ?? "");
        for ( const step of resave.onFail.steps ?? [] ) {
          const logged = await inflict({ step, item, scaling: resave.onFail.scaling ?? 0, targetUuid: t.token,
            speaker: ChatMessage.implementation.getSpeaker({ token: (await fromUuid(t.token)) ?? undefined }),
            flavor: loc("DegatsPorteur", { item: resave.onFail.name ?? item?.name ?? "", name: t.name }),
            flags: { bearerDamage: { item: resave.onFail.identifier ?? null, effect: resave.effect, moment: resave.moment } } });
          if ( logged ) { extra.push({ ...logged, name: resave.onFail.name }); log(`${resave.onFail.name}: saving throw failed, ${t.name} takes its damage`); }
        }
      };
      /** Arcana family 3 (`resave.exhaustion`): a failed repeated save adds levels of Exhaustion (Vision of Elapsing Eons). */
      const failExhaustion = async t => {
        if ( !(resave.exhaustion > 0) || !t.save || (t.save.success === true) ) return;
        const actor = (await fromUuid(t.token ?? ""))?.actor;
        if ( !actor?.system?.attributes || !("exhaustion" in actor.system.attributes) ) return;
        const current = Number(actor.system.attributes.exhaustion) || 0;
        const next = exhaustionAfterFailure(current, resave.exhaustion, CONFIG.DND5E?.conditionTypes?.exhaustion?.levels ?? 6);
        if ( next === current ) return;
        await actor.update({ "system.attributes.exhaustion": next });
        log(`repeated saving throw failed: ${t.name} gains Exhaustion (${current} -> ${next})`);
        notice(t.token, { key: "Retour.EpuisementGagne", data: { level: next } }, "refused", { all: true, action: "stage", outcome: "failure" });
      };
      const onFailure = async t => { await failDamage(t); await failExhaustion(t); };
      for ( const t of resolution.targets ) {
        // §495 (brique B15) : échelle d'états — un échec monte d'un palier, une réussite en redescend ; au palier 0, l'effet tombe.
        if ( resave.stages && t.save ) {
          const effect = await fromUuid(resave.effect);
          if ( !effect ) continue;
          const rule = resave.stages;
          const prior = effect.getFlag(MODULE_ID, "stage") ?? {};
          const natural20 = isNatural20(t.save);
          const after = stageAfter(prior.level, t.save.success === true, { count: rule.stages.length, onSuccess: rule.onSuccess, natural20, critEnds: rule.critEnds });
          if ( after.outcome === "ended" ) {
            // Les effets de palier dépendent de l'effet (`dependentOn`) : dnd5e les retire avec lui.
            log(`stages: ${t.name} ${(natural20 && rule.critEnds) ? "rolls a natural 20" : "succeeds"}, "${effect.name}" removed`);
            notice(t.token, effect.name, "effectOff", { all: true, action: "stage", outcome: "success" });
            await effect.delete();
            continue;
          }
          if ( after.outcome !== "same" ) await moveStage(effect, prior, after.level, rule);
          const label = await stageLabel(effect, after.level, rule);
          const key = (after.outcome === "down") ? "Palier.Recule" : ((after.outcome === "up") ? "Palier.Monte" : "Palier.Reste");
          log(`stages: ${t.name} — "${effect.name}" ${after.outcome} to stage ${after.level}/${rule.stages.length} (${label})`);
          notice(t.token, { key: `DND5ECOMBAT.${key}`, data: { item: effect.name, stage: label } }, (after.outcome === "down") ? "prompt" : "refused",
            { all: true, action: "stage", outcome: (after.outcome === "down") ? "success" : "failure" });
          await onFailure(t);
          continue;
        }
        // §43.1 : compteur — l'effet ne tombe qu'au seuil de réussites ; au seuil d'échecs, il reste et plus rien n'est rejoué.
        if ( resave.tally && t.save ) {
          // A counted first stage asks one save, answered once (adapter/areas/areas.mjs, openCountedResave): the card is closed here, so
          // a card answered again, or a late answer once the effect is gone (removed by hand), places nothing more.
          if ( resave.tally.effect ) {
            if ( carrier.getFlag(MODULE_ID, "resave")?.answered ) { log(`tally: the repeated save of ${t.name} was already answered`); continue; }
            await closeCountedResave(carrier);
          }
          const effect = await fromUuid(resave.effect);
          if ( !effect ) continue;
          const after = tallyAfter(effect.getFlag(MODULE_ID, "tally"), t.save.success === true, resave.tally);
          const said = loc("Compteur.Etat", { successes: after.successes, successesMax: resave.tally.successes, failures: after.failures, failuresMax: resave.tally.failures });
          if ( after.outcome === "ended" ) {
            log(`tally: ${t.name} reaches ${after.successes} success(es), "${effect.name}" removed`);
            notice(t.token, effect.name, "effectOff");
            await effect.delete();
            continue;
          }
          // The second stage is an effect of the item itself (`tally.effect`): placed through the ordinary application path (its own length,
          // condition immunities, origin), and the counted first-stage effect ends. A target immune to the condition gets nothing placed.
          // When the effect cannot be placed for another reason than immunity (no activity of the item cites it, no sheet has it), the
          // condition goes onto the first-stage effect instead, as for a breath with no effect of its own: the creature is not freed.
          let asEffect = (after.outcome === "settled") && !!resave.tally.effect;
          if ( asEffect ) {
            const owner = activity?.item?.system?.activities?.find?.(a => Array.from(a.effects ?? []).some(e => (e._id ?? e.id) === resave.tally.effect));
            const ref = owner ? { id: resave.tally.effect, activity: owner.uuid } : null;
            const why = ref ? await whyNotPlaced(carrier, t.token, ref) : "missing";
            const placed = (why === null) ? (await applyEffectsToToken(carrier, t.token, [ref]))[0] : null;
            if ( (why === "missing") || ((why === null) && !placed) ) {
              asEffect = false;
              log(`tally: ${t.name} — the second-stage effect ${resave.tally.effect} cannot be placed (${why === "missing" ? "the item's activities do not cite it, or no sheet has it" : "nothing was created"}): ${resave.tally.status} goes onto "${effect.name}"`);
            }
            else {
              if ( placed ) entries.find(e => e.token === t.token)?.effects?.push(placed);
              const next = placed ? (await fromUuid(placed))?.name : null;
              log(`tally: ${t.name} — ${said}; "${effect.name}" ends${next ? `, "${next}" placed` : ` (nothing placed: ${resave.tally.status} not applicable)`}`);
              notice(t.token, next ? loc("Compteur.Etape", { item: effect.name, next }) : loc("Compteur.Clos", { item: effect.name }), "refused");
              await effect.delete();
              await onFailure(t);
              continue;
            }
          }
          const update = { [`flags.${MODULE_ID}.tally`]: { successes: after.successes, failures: after.failures, settled: after.settled } };
          // #349 (§658): `replaces` — the settled condition takes the place of the first one ("Petrified instead of Restrained").
          if ( (after.outcome === "settled") && resave.tally.status ) update.statuses = [...new Set([...(effect.statuses ?? []), resave.tally.status])]
            .filter(s => (s === resave.tally.status) || (s !== resave.tally.replaces));
          await effect.update(update);
          log(`tally: ${t.name} — ${said}${after.settled ? `; settled, "${effect.name}" remains${resave.tally.status ? ` (${resave.tally.status})` : ""}` : ""}`);
          notice(t.token, after.settled ? loc("Compteur.Clos", { item: effect.name }) : said, after.settled ? "refused" : "prompt");
          // O9h (§363) : un compteur avec des dégâts d'échec (Fumées d'othur : « à chaque nouvel échec, 1d6 dégâts de poison »).
          await onFailure(t);
          continue;
        }
        if ( t.save?.success !== true ) {
          // §37 : Malédiction, « Cursed Actions » — ratée, la créature prend l'action Esquiver ce tour.
          if ( resave.dodge && t.save ) await forceDodge(t.token);
          await onFailure(t);
          continue;
        }
        if ( resave.keep ) { log(`repeated saving throw succeeded: ${t.name} keeps the effect (it does not end on a success)`); continue; }
        const effect = await fromUuid(resave.effect);
        if ( effect ) {
          const ended = new Set(effect.statuses);
          await effect.delete(); log(`repeated saving throw succeeded: "${effect.name}" removed from ${t.name}`);
          await shareEndedCondition(await fromUuid(t.token), ended, effect.name);   // F8 (B1): Inspiring Willpower
        }
      }
    }
    return [{ type: "applied", entries, extra }];
  },

  /** Effets exclusifs : l'auteur choisit (adapter/engine/choices.mjs). Sans réponse, la résolution reste en attente et la question est reposée à `ready`. */
  async askChoice(command, carrier, resolution) {
    const actor = await fromUuid(resolution.source ?? "");
    const activity = await fromUuid(resolution.activity ?? "");
    const item = activity?.item?.name ?? "";
    if ( !actor ) return [];
    // K3 (§324) : un effet tiré au dé (Lame du chaos : 1d4) — un jet visible de tous, une face par option, sans question.
    if ( command.roll ) {
      const roll = await new Roll(`1d${command.options.length}`).evaluate();
      await roll.toMessage({ speaker: ChatMessage.implementation.getSpeaker({ actor }), flavor: loc("EffetTire", { item }) });
      const picked = command.options[roll.total - 1];
      log(`${item}: d${command.options.length} = ${roll.total} → ${picked?.label ?? "?"}`);
      return picked ? [{ type: "choiceMade", id: picked.id }] : [];
    }
    // §401 : un choix par cible — une question par créature, nommée.
    if ( command.perTarget?.length ) {
      const choices = {};
      for ( const t of command.perTarget ) {
        const prompt = loc("ChoixParCible", { name: t.name });
        const answer = await askChoice(actor, { actor: actor.uuid, item, prompt, options: command.options });
        if ( answer ) choices[t.token] = answer.id;
        log(`${item}: ${actor.name} chooses ${command.options.find(o => o.id === answer?.id)?.label ?? "(first option)"} for ${t.name}`);
      }
      return [{ type: "choiceMade", choices }];
    }
    log(`${item}: ${actor.name} must choose an effect (${command.options.map(o => o.label).join(", ")})`);
    const answer = await askChoice(actor, { actor: actor.uuid, item, prompt: command.prompt, options: command.options });
    if ( !answer ) { log(`${item}: no effect chosen, waiting`); return []; }
    log(`${item}: ${actor.name} chooses ${command.options.find(o => o.id === answer.id)?.label ?? answer.id}`);
    return [{ type: "choiceMade", id: answer.id }];
  },

  /** L'essentiel redit là où on le lit : le verdict sous le jet d'attaque, les PV sous le jet de dégâts. */
  async echo(command, carrier, resolution) {
    if ( command.on === "attack" ) {
      log(`attack ${resolution.attack.roll.total} →`, resolution.targets.map(t =>
        `${t.name}: ${t.hit ? (t.critical ? "critical" : "hit") : "miss"}${t.reaction ? ` (${t.reaction})` : ""}`).join(", "));
      const attackMessage = game.messages.get(resolution.attack.messageId);
      if ( attackMessage && (attackMessage.id !== carrier.id) ) await attackMessage.setFlag(MODULE_ID, "verdict", { carrier: carrier.id });
      // §19.6 : fenêtre « raté » (Riposte, Désarmement) — pour chaque cible que l'attaque n'a pas touchée.
      const missed = resolution.targets.filter(t => (t.hit === false) && !t.unaffected).map(t => t.token);
      if ( missed.length ) windowIsMissed(missed, speakerTokenUuid(carrier), carrier.speaker?.alias ?? "",
        { activity: resolution.activity, auto: autoReactOf(carrier, resolution), resolution });
      // Arcana lot 8 (F12): the attacker's own windows — its attack hit (Spell Duelist's Trophy) or missed (Curving Shot).
      const struck = resolution.targets.filter(t => !t.unaffected);
      windowAttackOutcome(speakerTokenUuid(carrier), { hit: struck.find(t => t.hit === true)?.token ?? null, missed: struck.find(t => t.hit === false)?.token ?? null },
        { activity: resolution.activity, auto: autoReactOf(carrier, resolution), resolution });
      // Core#26: a natural 1 may draw the fumble table (house rule, off by default) — without waiting, the miss unchanged.
      offerFumbleTable(resolution, carrier);
      // §236 : « une créature hostile vient d'attaquer » (Âme de la vengeance), touché ou raté.
      windowEnemyAttacked(speakerTokenUuid(carrier), carrier.speaker?.alias ?? "", { activity: resolution.activity, auto: autoReactOf(carrier, resolution) });
      // §492 : qui a attaqué qui ce tour (fait `source.attackedSelfThisTurn`), touché ou raté.
      const attacker = fromUuidSync(resolution.source ?? "", { strict: false });
      const attacked = resolution.targets.filter(t => !t.unaffected).map(t => fromUuidSync(t.token, { strict: false })?.actor).filter(Boolean);
      const activity = fromUuidSync(resolution.activity ?? "", { strict: false });
      await noteAttack(attacker, attacked, activity, { attackMode: attackMessage?.rolls?.[0]?.options?.attackMode ?? null });
      return;
    }
    const damageMessage = game.messages.get(resolution.damageRoll?.messageId);
    if ( !damageMessage || (damageMessage.id === carrier.id) ) return;
    await damageMessage.setFlag(MODULE_ID, "applied", {
      carrier: carrier.id,
      lines: resolution.targets.filter(t => t.damage).map(t => ({ name: t.name, token: t.token, applied: t.damage.applied })),
      undone: resolution.step === STEPS.UNDONE
    });
  },

  /** Fenêtre « blessé » : sans incidence sur cette résolution, donc sans attente. */
  window(command, carrier, resolution) {
    // §19 : ce qui a blessé — l'activité (Défenses : « une attaque de mêlée ») et les types de dégâts (Absorption des éléments).
    const damageTypes = [...new Set((resolution?.damageRoll?.damages ?? []).map(d => d.type).filter(Boolean))];
    if ( command.window === "isDamaged" ) windowIsDamaged(command.tokens, speakerTokenUuid(carrier), carrier.speaker?.alias ?? "",
      { activity: resolution?.activity ?? null, damageTypes, auto: autoReactOf(carrier, resolution) });
    // Arcana lot 8 (F12): the author dealt that damage (Blood Amulet).
    if ( command.window === "isDamaged" ) windowDealsDamage(speakerTokenUuid(carrier), command.tokens,
      { activity: resolution?.activity ?? null, auto: autoReactOf(carrier, resolution), damageTypes, usageCost: usageCostOfResolution(resolution) });
    // Arcana lot 9 (Erupting Spellpower): each creature damaged by a surging spell roll gains the rule's condition (Prone).
    if ( command.window === "isDamaged" ) surgeStatus(command.tokens, carrier, resolution)
      .catch(err => console.warn(`${MODULE_ID} | surge: condition not given`, err));
    // §487 : « réussit une sauvegarde contre » (Représailles du mage).
    if ( command.window === "savesAgainst" ) windowSavesAgainst(command.tokens, speakerTokenUuid(carrier), carrier.speaker?.alias ?? "",
      { activity: resolution?.activity ?? null, auto: autoReactOf(carrier, resolution) });
    // F8 (Mythal Touched): « fails a saving throw against » (Mythal Ward), the carrier with it.
    if ( command.window === "failsAgainst" ) windowFailsAgainst(command.tokens, speakerTokenUuid(carrier), carrier.speaker?.alias ?? "",
      { activity: resolution?.activity ?? null, auto: autoReactOf(carrier, resolution), carrier: carrier.id });
  },

  /**
   * Zone instantanée retirée un peu après la résolution, pas tout de suite : un module d'animation
   * (BLFX, `boss-loot-assets-premium`) joue son effet sur la région, y écrit, puis la supprime
   * lui-même (`BlfxMacroExecutor.deleteTemplate`, 1 s après l'animation). La retirer en même temps
   * faisait écrire ce module sur une région disparue (« id … does not exist », vu le 2026-09-23).
   * S'il l'a déjà fait, il n'y a plus rien à retirer.
   */
  cleanup(command, carrier) {
    setTimeout(() => removeTransientRegions(carrier.id)
      .then(removed => { if ( removed ) log(`${removed} instantaneous area(s) removed`); })
      .catch(err => log("instantaneous area: removal failed", err?.message)), TRANSIENT_LINGER_MS);
  }
};

/** Déplacement forcé d'une cible par rapport à l'auteur (étape `move`, et « repoussé » de la Bousculade). */
async function forcedMove(source, target, { mode, distance, units, follow=false, upTo=false, toward=null, activity=null, directions=null, ifBlocked="stop", minSpeed=null }) {
  if ( !source || !target ) return;
  if ( mode === "random" ) return randomMove(source, target, { distance, units, directions, ifBlocked, minSpeed, activity });
  if ( mode === "choose" ) {
    const picked = await askMove(source, target, { distance, units, item: activity?.item?.name });
    if ( !picked ) return log(`move: ${target.name} not moved (the author's choice)`);
    ({ mode, distance } = picked);
  }
  if ( await movePrevented(target, mode) ) return;   // F8 (B1): Stand as One
  // §466 : vers le centre de la zone de l'activité (Implosion) — la dernière région posée par elle sur la scène de la cible.
  let point = null;
  if ( toward === "area" ) {
    const regions = (target.parent?.regions ?? []).filter(r => activity && (r.getFlag("dnd5e", "activity") === activity.uuid));
    point = regions.length ? zoneCenter(regions.at(-1)) : null;
    if ( !point ) return log(`pull: no area of ${activity?.item?.name ?? "the activity"} on the scene, ${target.name} not moved`);
  }
  // §502 (B22) : vers l'invocation de l'auteur (la liane de Liane avide), pas vers l'auteur.
  if ( toward === "summon" ) {
    const anchor = summonTokenFor(source.actor, activity?.item ?? null, target.parent, target);
    if ( !anchor ) return log(`pull: no creature summoned by ${source.name} on the scene, ${target.name} not moved`);
    point = tokenCenter(anchor);
    log(`pull: toward ${anchor.name} (summoned by ${source.name})`);
  }
  const towards = mode === "pull";
  // Une distance en formule se lit sur la source (Main puissante : « 5 + 5 * @flags.dnd5e.summon.mod », §16.15) — avant la
  // question « jusqu'à », pour que le choix le plus long soit cette valeur (§714).
  let value = distance;
  if ( typeof distance === "string" ) {
    try { value = new Roll(distance, source.actor?.getRollData() ?? {}).evaluateSync({ strict: false }).total; }
    catch(err) { return log(`push: distance "${distance}" unreadable (${err.message})`); }
    if ( !(value > 0) ) return log(`push: distance "${distance}" = ${value}, nothing`);
  }
  // §401 : « jusqu'à » — l'auteur choisit, par cases, de 0 à la distance permise.
  if ( upTo && Number.isFinite(value) ) {
    const chosen = await askDistance(source, target, { mode, distance: value, units });
    if ( chosen === null ) return;
    value = chosen;
    if ( !(value > 0) ) return log(`${mode}: ${target.name} not moved (the author's choice)`);
  }
  // Harnois nain : « si un effet vous déplace contre votre gré sur le sol, vous pouvez utiliser votre Réaction pour réduire la
  // distance de 3 m au plus » (`reducesForcedMove`) — demandé au porteur, qui garde sa Réaction s'il ne répond pas.
  value = await bracedDistance(target, value, units, towards ? "pull" : "push");
  if ( !(value > 0) ) return log(`${towards ? "pull" : "push"}: ${target.name} not moved (braced)`);
  const { cells, wanted } = await pushAway(source, target, { distance: value, units }, readUnitFactors(), { towards, follow, point });
  log(`${towards ? "pull" : "push"}: ${target.name} ${towards ? "pulled" : "pushed"} ${cells} square(s) out of ${wanted}${cells < wanted ? " (stopped)" : ""}`);
}

/** `reducesForcedMove` : ce qu'il reste d'un déplacement subi, une fois la Réaction du porteur prise — ou la distance inchangée. */
async function bracedDistance(target, value, units, mode) {
  const actor = target?.actor;
  if ( !actor || !Number.isFinite(value) ) return value;
  const item = Array.from(actor.items ?? []).find(i => (i.system?.equipped !== false) && contentOf(i).entry?.reducesForcedMove);
  const cut = item ? braceCut(contentOf(item).entry.reducesForcedMove, value, units) : 0;
  if ( !(cut > 0) || budgetIssues(actor, "reaction").length ) return value;
  const answer = await askChoice(actor, { actor: actor.uuid, item: item.name, prompt: loc("Ancrage.Question", { n: cut, units }),
    options: [{ id: "keep", label: loc("Ancrage.Non") }, { id: "brace", label: loc("Ancrage.Oui", { n: cut, units }) }] });
  if ( answer?.id !== "brace" ) return value;
  await spendBudget(actor, "reaction");
  log(`${item.name}: ${actor.name} takes a Reaction, the ${mode} is reduced by ${cut} ${units}`);
  return value - cut;
}

/**
 * §497 : déplacement aléatoire (étape `move`, mode `random` : Infestation, « la cible se déplace de 1,50 m dans une direction
 * aléatoire »). Rien si la Vitesse de marche de la cible est sous `minSpeed` ; sinon un 1dN visible (N = nombre de `directions`),
 * attendu jusqu'à la fin des dés 3D, choisit la direction ; le déplacement est subi (`pushAway`, un pas `displace` : ni attaque
 * d'opportunité ni coût) ; `ifBlocked: "stay"` : tout ou rien. Le résultat est noté sur le message du jet
 * (`flags.dnd5e-combat.randomMove` : token, face, direction, cases, bloqué) et dit à toute la table (texte et son).
 */
async function randomMove(source, target, { distance, units, directions, ifBlocked, minSpeed, activity }) {
  const actor = target.actor;
  if ( !actor ) return;
  const factors = readUnitFactors();
  const itemName = activity?.item?.name ?? "";
  if ( Number.isFinite(minSpeed) ) {
    const speed = speedOf(actor, factors, null, target.parent);
    const needed = speed ? lengthIn(minSpeed, units, speed.units, factors) : Infinity;
    if ( !speed || ((speed.speed + 1e-6) < needed) ) {
      notice(target, { key: "Retour.AleatoireLent" }, "refused", { all: true, action: "control", outcome: "failure" });
      return log(`random: ${target.name} not moved — speed ${speed?.speed ?? 0} ${speed?.units ?? ""} under ${minSpeed} ${units} (${itemName})`);
    }
  }
  let value = distance;
  if ( typeof distance === "string" ) {
    try { value = new Roll(distance, source.actor?.getRollData() ?? {}).evaluateSync({ strict: false }).total; }
    catch(err) { return log(`random: distance "${distance}" unreadable (${err.message})`); }
    if ( !(value > 0) ) return log(`random: distance "${distance}" = ${value}, nothing`);
  }
  const faces = randomDie(directions);
  const keys = (Array.isArray(directions) && directions.length) ? directions : MOVE_DIRECTIONS;
  const legend = keys.map((k, i) => `${i + 1} ${loc(`Deplacement.Direction.${k}`)}`).join(", ");
  const roll = await new Roll(`1d${faces}`).evaluate();
  const message = await roll.toMessage({ speaker: ChatMessage.getSpeaker({ token: target }),
    flavor: loc("Deplacement.AleatoireJet", { name: target.name, item: itemName, legend }) });
  await waitForDice(message);
  const direction = randomDirection(directions, roll.total);
  if ( !direction ) return log(`random: face ${roll.total} has no direction (${keys.join(", ")})`);
  const { cells, wanted, blocked = false } = await pushAway(source, target, { distance: value, units }, factors, { direction, whole: ifBlocked === "stay" });
  const label = loc(`Deplacement.Direction.${direction.key}`);
  if ( cells ) notice(target, { key: "Retour.Aleatoire", data: { direction: label } }, "gain", { all: true, action: "control", outcome: "success" });
  else notice(target, { key: "Retour.AleatoireBloque" }, "refused", { all: true, action: "control", outcome: "failure" });
  await message?.setFlag?.(MODULE_ID, "randomMove", { token: target.uuid, face: roll.total, direction: direction.key, cells, wanted, blocked: !cells });
  log(`random: ${target.name} rolls ${roll.total} (${direction.key}) — ${cells} square(s) out of ${wanted}${blocked || !cells ? " (blocked, stays)" : (cells < wanted ? " (stopped)" : "")}`);
}

/**
 * §401 : la distance d'un déplacement forcé « jusqu'à » — demandée à l'auteur (son joueur, sinon le MJ), par cases de la scène. Rend la
 * distance en `units`, ou null si l'auteur n'a pas d'acteur. §715 (#358, étape 3b): a creature no player owns takes the full distance
 * without a window, unless the world setting `npcChoices` asks the GM.
 */
export async function askDistance(source, target, { mode, distance, units }) {
  const actor = source.actor;
  if ( !actor ) return null;
  if ( takesStrongestWithoutAsking({ playerOwned: actor.hasPlayerOwner === true, setting: game.settings.get(MODULE_ID, "npcChoices") }) ) {
    log(`${mode}: ${source.name} is played by the GM, full distance without asking (npcChoices)`);
    return distance;
  }
  const scene = source.parent;
  const sceneUnits = scene?.grid?.units || units;
  const step = Number(scene?.grid?.distance) || 5;
  const max = lengthIn(distance, units, sceneUnits);
  const options = [];
  for ( let n = 0; (n * step) <= max + 1e-6; n++ ) {
    const value = Math.round(n * step * 100) / 100;
    options.push({ id: String(n), label: n ? `${value} ${sceneUnits}` : loc("DistanceAucune"), value: n ? lengthIn(value, sceneUnits, units) : 0 });
  }
  options.reverse();   // le plus loin d'abord : la règle par défaut
  const answer = await askChoice(actor, { actor: actor.uuid, item: loc(mode === "pull" ? "Tirer" : "Repousser"),
    prompt: loc("DistanceQuestion", { name: target.name }), options: options.map(({ id, label }) => ({ id, label })) });
  const picked = options.find(o => o.id === answer?.id) ?? options[0];
  return picked.value;
}

/**
 * #172, mode `choose`: push or pull, and how far, asked in one window (squares of the scene, the longest first; not moving it comes
 * last). A creature no player owns pushes the full distance, like `askDistance`.
 * @returns {Promise<{mode: "push"|"pull", distance: number}|null>}  null: the creature is not moved.
 */
async function askMove(source, target, { distance, units, item }) {
  const actor = source.actor;
  if ( !actor ) return null;
  if ( takesStrongestWithoutAsking({ playerOwned: actor.hasPlayerOwner === true, setting: game.settings.get(MODULE_ID, "npcChoices") }) ) {
    log(`push: ${source.name} is played by the GM, full distance without asking (npcChoices)`);
    return { mode: "push", distance };
  }
  const scene = source.parent;
  const sceneUnits = scene?.grid?.units || units;
  const step = Number(scene?.grid?.distance) || 5;
  const squares = Math.floor((lengthIn(distance, units, sceneUnits) / step) + 1e-6);
  const options = ["push", "pull"].flatMap(mode => Array.from({ length: squares }, (_, i) => {
    const value = Math.round((squares - i) * step * 100) / 100;
    return { id: `${mode}${squares - i}`, label: `${loc(mode === "pull" ? "Tirer" : "Repousser")} (${value} ${sceneUnits})`, mode, distance: lengthIn(value, sceneUnits, units) };
  }));
  const answer = await askChoice(actor, { actor: actor.uuid, item: item ?? loc("Repousser"), prompt: loc("DistanceQuestion", { name: target.name }),
    options: [...options.map(({ id, label }) => ({ id, label })), { id: "none", label: loc("DistanceAucune") }] });
  if ( answer?.id === "none" ) return null;
  const picked = options.find(o => o.id === answer?.id) ?? options[0];
  return picked ? { mode: picked.mode, distance: picked.distance } : null;
}

/**
 * §352 : les créatures vivantes à `around.radius` (en `around.units`) d'un token, sur la même scène, lui et l'auteur exceptés (ni
 * objet, ni token caché).
 */
function creaturesAround(center, around, source) {
  const factors = readUnitFactors();
  return (center.parent?.tokens ?? []).filter(t => (t !== center) && (t !== source) && t.actor && !t.hidden && !isObjectToken(t)
    && !t.actor.statuses?.has?.("dead") && (rangeIssue(distanceBetween(center, t), { value: around.radius, units: around.units }, factors) === null));
}

/** §355 : l'auteur porte-t-il un objet qui maximise les dégâts de ses sorts contre le type de cette créature (`maxSpellDamageVs`) ? */
function spellDamageMaxed(actor, activity, target) {
  if ( !actor || !target || !isSpellCast(activity?.item) ) return false;
  const type = creatureTypeOf(target);
  return !!type && Array.from(actor.items ?? []).some(i => (contentOf(i).entry?.maxSpellDamageVs ?? []).includes(type));
}

/** §495 : la sauvegarde est-elle un 20 naturel ? Lu sur son message de jet (`D20Roll#isCritical`, au seuil de critique du jet). */
function isNatural20(save) {
  const roll = game.messages.get(save?.messageId ?? "")?.rolls?.[0];
  return roll?.isCritical === true;
}

/**
 * §495 : l'effet passe d'un palier à l'autre. Le palier quitté est défait — son effet (posé à part) retiré, son état retiré de l'effet
 * s'il l'y avait ajouté —, puis le nouveau est posé : son effet de l'item, dépendant de l'effet (dnd5e le retire avec lui), et son état
 * ajouté aux états de l'effet. Le palier atteint est noté sur l'effet (`flags.dnd5e-combat.stage`).
 */
async function moveStage(effect, prior, level, rule) {
  const statuses = new Set(effect.statuses ?? []);
  if ( prior.effect ) {
    const old = await fromUuid(prior.effect);
    if ( old && old.parent?.effects?.has(old.id) ) await old.delete();
  }
  if ( prior.status ) statuses.delete(prior.status);
  const stage = rule.stages[level - 1] ?? null;
  let placed = null;
  let added = null;
  if ( stage?.effect ) {
    const item = await fromUuid(rule.item ?? "");
    placed = item ? await placeItemEffect(item, stage.effect, effect.parent, { dependentOn: effect.uuid }) : null;
    if ( !placed ) log(`stages: effect ${stage.effect} not found on ${item?.name ?? rule.item}, stage ${level} without its effect`);
  }
  if ( stage?.status && !statuses.has(stage.status) ) { statuses.add(stage.status); added = stage.status; }
  await effect.update({ statuses: Array.from(statuses),
    [`flags.${MODULE_ID}.stage`]: { level, effect: placed?.uuid ?? null, status: added } });
}

/** §495 : le nom d'un palier, pour l'avis — l'effet seul au palier 0, sinon l'effet de palier posé ou le nom de l'état. */
async function stageLabel(effect, level, rule) {
  if ( !level ) return effect.name;
  const stage = rule.stages[level - 1] ?? {};
  const placed = await fromUuid(effect.getFlag(MODULE_ID, "stage")?.effect ?? "");
  if ( placed?.name ) return placed.name;
  const status = CONFIG.statusEffects.find(s => s.id === stage.status);
  return status ? game.i18n.localize(status.name) : (stage.status ?? String(level));
}
