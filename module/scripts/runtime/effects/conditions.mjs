import { MODULE_ID } from "../../constants.mjs";
import { attackModifiers, attackerConditionReasons, combineTargets, manualModeOverride } from "../../core/effects/conditions.mjs";
import { alertGM } from "../table/gm-alert.mjs";
import { attackContext, attackConditionsOf, registerTurnStatuses, setStatus, TURN_STATUSES, frightenedSourceSeen } from "../../adapter/effects/conditions.mjs";
import { tokenOnViewedScene } from "../../adapter/vision/vision.mjs";
import { offeredAbilityOf } from "../../adapter/attack/offered-ability.mjs";
import { declaredAttackBonuses } from "../../adapter/engine/triggers.mjs";
import { readBudget, usageTokenOf as usageToken } from "../../adapter/turn/turn.mjs";
import { readUnitFactors } from "../../adapter/movement/units.mjs";
import { route } from "../router.mjs";
import { takeAttackMods } from "../engine/reactions.mjs";
import { flankingAttackBonus } from "../../core/attack/flanking.mjs";
import { foretoldRange } from "../../core/characters/portent.mjs";
import { log, loc } from "../shared.mjs";
import { enqueue } from "../queue.mjs";
import { normalizeTargetModes, attackModeAgainst } from "../../core/attack/target-modes.mjs";

/**
 * The tokens the attack's own message names, on the attacker's scene: a reaction's attack is aimed that way, with nothing targeted on the
 * client that rolls.
 */
function namedTargets(origin, messageConfig) {
  const uuids = (messageConfig?.data?.system?.targets ?? []).map(t => t.token).filter(Boolean);
  return uuids.map(uuid => fromUuidSync(uuid, { strict: false })).filter(t => t?.actor && (t !== origin) && (t.parent === origin.parent));
}

/**
 * #491: an attack rolled at no known creature, or without a token (a plain roll from the sheet). Nothing about a target can be judged;
 * the attacker's own conditions (Poisoned) still hold.
 */
function onUntargetedAttack(conditions, roll, messageConfig) {
  if ( !conditions.length ) return true;
  const disadvantage = attackerConditionReasons(conditions);
  roll.options ??= {};
  roll.options.disadvantage = true;
  foundry.utils.setProperty(messageConfig, `data.flags.${MODULE_ID}.modifiers`, { agreed: true, advantage: [], disadvantage });
  log("attack: disadvantage", disadvantage.map(r => `${r.who}.${r.key}`).join(", "));
  return true;
}

/**
 * Avant le dialogue du jet d'attaque, sur le client de l'attaquant : les états des deux créatures
 * et la situation (portée longue, tir au corps à corps) posent l'avantage ou le désavantage par
 * défaut. Le joueur voit ce choix dans le dialogue et peut le changer ; les raisons partent avec
 * le message pour être affichées sous le jet.
 */
function onPreRollAttack(config, dialogConfig, messageConfig) {
  const activity = config.subject;
  const roll = config.rolls?.[0];
  if ( !activity?.item || !roll ) return true;
  const ability = offeredAbilityOf(activity, config.ability);
  const origin = canvas.ready ? usageToken(activity) : null;
  let targets = Array.from(game.user.targets).map(t => t.document).filter(t => t !== origin);
  if ( !origin || !targets.length ) {
    const conditions = attackConditionsOf(activity, ability);
    // Judged against the creature the message names, so that an Advantage (it is Restrained) cancels the condition's Disadvantage.
    if ( origin && conditions.length ) targets = namedTargets(origin, messageConfig);
    if ( !origin || !targets.length ) return onUntargetedAttack(conditions, roll, messageConfig);
  }

  const factors = readUnitFactors();
  const attackMode = config.attackMode ?? roll.options?.attackMode ?? null;
  const contexts = targets.map(t => attackContext(origin, t, activity, attackMode, factors, { ability }));
  for ( const [i, c] of contexts.entries() ) {
    if ( c.vision ) log(`vision: ${origin.name} ${c.vision.attackerSees ? "sees" : "does not see"} ${targets[i].name}, who ${c.vision.targetSees ? "sees them" : "does not see them"}`);
  }
  const perTarget = contexts.map(attackModifiers);
  // C12-e : Coup brutal — « vous renoncez à tout Avantage sur ce jet », qui « ne doit pas avoir le Désavantage » : avec un Désavantage,
  // le Coup brutal ne vaut pas (la marque tombe, l'Avantage reste).
  const brutal = (activity.actor?.effects ?? []).find(e => e.getFlag(MODULE_ID, "brutalStrike")?.activity === activity.uuid);
  if ( brutal ) {
    if ( perTarget.some(p => p.disadvantage.length) || roll.options?.disadvantage ) {
      log("attack: Brutal Strike not possible (Disadvantage on the roll)");
      brutal.delete().catch(err => console.warn(`${MODULE_ID} | Brutal Strike mark`, err));
    } else {
      for ( const p of perTarget ) p.advantage = [];
      roll.options ??= {};
      roll.options.advantage = false;
      log("attack: Brutal Strike, Advantage forgone");
    }
  }
  // §34 : ce que les réactions d'avant le jet ont décidé (Esquive des ombres, Éclat protecteur : Désavantage ; dé retiré).
  const reacted = takeAttackMods(activity.uuid);
  if ( reacted?.disadvantage ) for ( const p of perTarget ) p.disadvantage = [...p.disadvantage, { who: "reaction", key: reacted.names.join(", ") }];
  // Arcana lot 9: Advantage given before the roll (Prescient Intervention on an ally, Trip on one's own attack).
  if ( reacted?.advantage ) for ( const p of perTarget ) p.advantage = [...p.advantage, { who: "reaction", key: reacted.names.join(", ") }];
  if ( reacted?.penalty ) {
    roll.parts ??= [];
    roll.parts.push(`-${reacted.penalty}`);
    log(`attack: -${reacted.penalty} (${reacted.names.join(", ")})`);
  }
  // §36 : Présage — le d20 vaut le jet noté (bornes du dé : core/characters/portent.mjs, adapter/characters/portent.mjs).
  if ( Number.isInteger(reacted?.foretold) ) {
    roll.options ??= {};
    Object.assign(roll.options, foretoldRange(reacted.foretold));
    log(`attack: Portent, d20 = ${reacted.foretold}`);
    foundry.utils.setProperty(messageConfig, `data.flags.${MODULE_ID}.foretold`, reacted.foretold);
  }
  // §36 : dé ajouté par un allié (Présage cosmique, Fortune).
  if ( reacted?.bonus ) {
    roll.parts ??= [];
    roll.parts.push(`${reacted.bonus}`);
    log(`attack: +${reacted.bonus} (${reacted.names.join(", ")})`);
  }
  const { mode, agreed } = combineTargets(perTarget);
  const reasons = {
    agreed,
    advantage: agreed ? perTarget[0].advantage : [],
    disadvantage: agreed ? perTarget[0].disadvantage : []
  };
  if ( !agreed ) ui.notifications.warn("DND5ECOMBAT.CiblesDivergentes", { localize: true });
  else if ( reasons.advantage.length || reasons.disadvantage.length ) {
    roll.options ??= {};
    // On ajoute nos sources à celles du système ; il les combine lui-même (les deux = jet normal).
    if ( reasons.advantage.length ) roll.options.advantage = true;
    if ( reasons.disadvantage.length ) roll.options.disadvantage = true;
    log(`attack: ${mode === 1 ? "advantage" : mode === -1 ? "disadvantage" : "advantage and disadvantage cancel out"}`,
      [...reasons.advantage, ...reasons.disadvantage].map(r => `${r.who}.${r.key}`).join(", "));
  }
  if ( !agreed || reasons.advantage.length || reasons.disadvantage.length ) {
    foundry.utils.setProperty(messageConfig, `data.flags.${MODULE_ID}.modifiers`, reasons);
  }
  // §16.46 : ce que les déclarations ajoutent au jet (Voile défensif : « -1d4 »), pour la première cible.
  const bonuses = declaredAttackBonuses(origin, targets[0], activity, attackMode);
  // #279: flanking in `bonus` mode adds a flat +2 (only when every target of this roll is flanked), shown on the card by name.
  const flankBonus = flankingAttackBonus(...contexts);
  if ( flankBonus ) bonuses.push({ name: loc("Reglages.Groupe.flanking"), formula: String(flankBonus) });
  if ( bonuses.length ) {
    roll.parts ??= [];
    for ( const b of bonuses ) roll.parts.push(b.formula);
    log(`attack: ${bonuses.map(b => `${b.formula} (${b.name})`).join(", ")}`);
    foundry.utils.setProperty(messageConfig, `data.flags.${MODULE_ID}.bonuses`, bonuses);
  }
  return true;
}

/**
 * §17.3 : Effrayé (2024) — désavantage aux tests de caractéristique (compétences, outils, initiative : le crochet
 * `abilityCheck` de dnd5e, documents/actor/actor.mjs:1403 et :1913) tant que la source de la peur est en vue.
 * dnd5e ne le fait pas (`CONFIG.DND5E.conditionEffects` : rien pour `frightened`). Source inconnue : l'état s'applique.
 */
function onPreRollAbilityCheck(config) {
  const actor = config.subject;
  const roll = config.rolls?.[0];
  if ( !roll || !hamperedByFear(actor) ) return true;
  roll.options ??= {};
  roll.options.disadvantage = true;
  log(`${actor.name}: Frightened → disadvantage on ability check`);
  return true;
}

/** Frightened, and the source of the fear in sight, or unknown. */
const hamperedByFear = actor => !!actor?.statuses?.has("frightened") && (frightenedSourceSeen(tokenOnViewedScene(actor)) !== false);

/**
 * §821: the same on Initiative, a Dexterity check. Every Initiative roll is built from this configuration (dnd5e.mjs:45286, 45359);
 * those of `Combat#rollInitiative` (roll all, NPCs, combat launch) never reach the hook of ability checks. The others go through both
 * hooks, which set the same flag.
 */
function onConfigureInitiative(actor, rollConfig) {
  if ( !rollConfig?.options || !hamperedByFear(actor) ) return;
  rollConfig.options.disadvantage = true;
  log(`${actor.name}: Frightened → disadvantage on Initiative`);
}

/* -------------------------------------------- */
/*  États de tour visibles sur le token         */
/* -------------------------------------------- */

/** Ce que le budget d'un combattant doit montrer sur son token. `dodging` est l'état natif du système. */
function wantedStatuses(budget) {
  return {
    [TURN_STATUSES.reactionUsed.id]: !!budget && (budget.reaction < 1),
    [TURN_STATUSES.dashing.id]: !!budget?.dashed,
    [TURN_STATUSES.disengaged.id]: !!budget?.disengaged,
    [TURN_STATUSES.readied.id]: !!budget?.readied,
    dodging: !!budget?.dodging
  };
}

/**
 * En file par acteur, le budget relu au moment d'agir : deux mises à jour du combattant presque ensemble (Pas du vent : Foncer puis le
 * budget du Déluge) lançaient deux synchronisations, qui voyaient toutes deux l'état manquer et le créaient deux fois (« _id
 * dnd5edashing0000 already exists », scénario `moine`, 2026-10-20). `budgetOf` : le budget à montrer, ou null (plus rien).
 */
function syncTurnStatuses(combatant, budgetOf) {
  const actor = combatant.actor;
  if ( !actor ) return Promise.resolve();
  return enqueue(`turn-statuses:${actor.uuid}`, async () => {
    for ( const [id, active] of Object.entries(wantedStatuses(budgetOf())) ) await setStatus(actor, id, active);
  });
}

/**
 * §249 : l'Avantage ou le Désavantage donné par cible dans le message d'utilisation (`flags.dnd5e-combat.targetModes`, core/attack/target-modes.mjs),
 * inversé sur le jet d'attaque contre elle. Lu sur le message d'origine du jet (`system.origin`, activity/attack.mjs:69), que l'attaquant ait
 * un token ou non (un piège). Le système combine nos sources aux siennes (les deux : jet normal). Des cibles qui ne s'accordent pas : rien
 * n'est posé, et l'avertissement des cibles divergentes.
 */
function onGivenTargetModes(config, dialogConfig, messageConfig) {
  const roll = config.rolls?.[0];
  const originId = foundry.utils.getProperty(messageConfig ?? {}, "data.system.origin");
  const modes = normalizeTargetModes(originId ? game.messages.get(originId)?.getFlag(MODULE_ID, "targetModes") : null);
  if ( !roll || !modes ) return true;
  const targets = Array.from(game.user.targets).map(t => t.document);
  const { advantage, disadvantage, agreed } = attackModeAgainst(targets.map(t => modes[t.uuid] ?? null));
  if ( !agreed ) { ui.notifications.warn("DND5ECOMBAT.CiblesDivergentes", { localize: true }); return true; }
  if ( !advantage && !disadvantage ) return true;
  roll.options ??= {};
  if ( advantage ) roll.options.advantage = true;
  if ( disadvantage ) roll.options.disadvantage = true;
  log(`attack: ${advantage ? "advantage" : "disadvantage"} given by the user against ${targets.map(t => t.name).join(", ")}`);
  return true;
}

/**
 * §480 : chez le MJ actif, à la création d'un jet d'attaque — un Désavantage décidé par le moteur, écarté à la main (touche d'Avantage ou
 * bouton de la fenêtre de jet de dnd5e) : la règle permet au MJ de trancher, rien n'est refusé, mais le MJ le sait (alerte MJ, réglage
 * `gmAlerts`). La carte le dit aussi à tous (ui/chat.mjs, `modifierLines`).
 */
function onAttackMessage(message) {
  if ( message.type !== "attack" ) return;
  const manual = manualModeOverride(message.getFlag(MODULE_ID, "modifiers"), message.rolls?.[0]?.options);
  if ( !manual ) return;
  const actor = message.getAssociatedActor?.() ?? null;
  const item = message.getAssociatedItem?.() ?? null;
  log(`attack: Disadvantage set aside by hand (${manual}) — ${actor?.name ?? "?"}, ${item?.name ?? "?"}`);
  alertGM({ text: loc(`ModeManuel.Alerte.${manual}`, { actor: actor?.name ?? message.alias ?? "", item: item?.name ?? "" }), item, actor })
    .catch(err => console.error(`${MODULE_ID} | manual roll mode: GM notice`, err));
}

/* -------------------------------------------- */

export function registerConditions() {
  route("createChatMessage", onAttackMessage, { executor: true, label: "manual roll mode: GM not told" });
  registerTurnStatuses();
  route("dnd5e.preRollAttackV2", onPreRollAttack, { cancellable: true, label: "condition advantage and disadvantage" });
  route("dnd5e.preRollAttackV2", onGivenTargetModes, { cancellable: true, label: "advantage and disadvantage given per target" });
  route("dnd5e.preRollAbilityCheckV2", onPreRollAbilityCheck, { label: "Frightened: disadvantage on checks" });
  route("dnd5e.preConfigureInitiative", onConfigureInitiative, { label: "Frightened: disadvantage on Initiative" });

  const statuses = { executor: true, label: "turn statuses not synchronized" };
  route("updateCombatant", (combatant, changes) => {
    if ( !changes.flags?.[MODULE_ID] ) return;
    return syncTurnStatuses(combatant, () => (combatant.combat?.started ? readBudget(combatant) : null));
  }, statuses);
  // Fin du combat, ou combattant retiré : plus rien à montrer.
  route("deleteCombat", combat => Promise.all(combat.combatants.map(c => syncTurnStatuses(c, () => null))), statuses);
  route("deleteCombatant", combatant => syncTurnStatuses(combatant, () => null), statuses);
}

