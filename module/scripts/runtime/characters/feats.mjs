/**
 * §129 : dons d'origine du Manuel des joueurs, au jet de dégâts (sur le client de l'auteur, `dnd5e.preRollDamageV2`).
 *
 *  - Sauvagerie martiale (`savageAttacker`) : une fois par tour, au jet de dégâts d'une arme (pas une attaque à mains nues), ses dés
 *    sont lancés deux fois et le meilleur gardé (core/characters/feats.mjs, `twiceKeepHighest`). Le choix « l'un ou l'autre » est toujours le
 *    meilleur. §516 : le coup se choisit (case de la fenêtre « au toucher », réglage `savageAttackerMode`). Hors combat, chaque coup.
 *  - Guérisseur (`healingRerolls`) : aux dés de soins d'un sort, un 1 relancé une fois (`rerollOnesOnce`). Les Soins de combat du don
 *    portent déjà la relance dans leurs données.
 * Ailleurs : Bagarreur de tavernes (faveur `hitRider`, adapter/characters/smite.mjs), Chanceux (`rollBonus.luck`, adapter/characters/inspiration.mjs ; sa
 * fenêtre avant une attaque, content/feats.mjs), Vigilant (`initiativeSwap`, runtime/rolls/roll-bonus.mjs).
 */

import { MODULE_ID } from "../../constants.mjs";
import { twiceKeepHighest, rerollOnesOnce, oneMoreKeepBest, resistanceRuleCovers, savageVerdict } from "../../core/characters/feats.mjs";
import { ownConditionsRule, pickOwnCondition, turnStartHealDue, deathSaveCriticalOf } from "../../core/effects/self-care.mjs";
import { spendsCharges, chargesKept } from "../../core/characters/charges.mjs";
import { STEPS } from "../../core/engine/action.mjs";
import { onVitalityResolution } from "./vitality.mjs";
import { attackDamageTypes } from "../../adapter/characters/smite.mjs";
import { inflict } from "../../adapter/damage/retaliation.mjs";
import { onMarkSplashResolution } from "./mark-splash.mjs";
import { victimsOf, grappleEffectsOf, grapplerOf } from "../../adapter/attack/grapple.mjs";
import { onHeldEffectCreated, onHeldEffectEnded } from "./held-effect.mjs";
import { enqueue } from "../queue.mjs";
import { contentOf, identifierOf } from "../../adapter/content/content.mjs";
import { factsFor } from "../../adapter/engine/facts.mjs";
import { holds } from "../../core/engine/triggers.mjs";
import { combatantFor, readBudget, writeBudget, movementOf, turnKeyOf } from "../../adapter/turn/turn.mjs";
import { readUnitFactors } from "../../adapter/movement/units.mjs";
import { askChoice } from "../../adapter/engine/choices.mjs";
import { savageApplies, savageSpent, savageTurnOf, savageMode, SAVAGE_MODE_SETTING, SAVAGE_MODES } from "../../adapter/characters/savage.mjs";
import { breaksConcentration } from "../../core/spells/concentration-breaker.mjs";
import { route } from "../router.mjs";
import { log, loc, say, locEsc, waitForDice, logQuiet } from "../shared.mjs";
import { empoweredPicks, empoweredDeltas } from "../../core/characters/empowered.mjs";
import { overchannelApplies, maximizedDeltas, backlashDice } from "../../core/characters/overchannel.mjs";
import { currentTurnKey } from "../../adapter/turn/turn.mjs";
import { damageDice } from "../../adapter/rolls/heroic.mjs";
import { usesLeftFor } from "../../adapter/characters/inspiration.mjs";
import { healingDiceMinOf } from "../../adapter/areas/auras.mjs";
import { minDice } from "../../core/summons/summon-source.mjs";
import { rollDamageType, adeptModifiers } from "../../core/damage/damage-type.mjs";

const hasRule = (actor, key) => Array.from(actor?.items ?? []).some(i => contentOf(i).entry?.[key] === true);

/** Le tour de combat où se bat l'acteur (« combat.round.tour »), ou null hors combat. */
function turnOf(actor) {
  const combat = combatantFor(actor)?.parent ?? null;
  return combat?.started ? turnKeyOf(combat) : null;
}

function onPreRollDamage(config, dialog, message) {
  const activity = config.subject;
  const actor = activity?.actor;
  if ( !actor || !config.rolls?.length ) return true;
  // §283 : des dégâts que la donnée laisse sans type (Sphère glacée d'Otiluke) prennent celui que le contenu de l'item déclare.
  const untyped = activity.item ? contentOf(activity.item).entry?.untypedDamage : null;
  if ( untyped ) {
    for ( const roll of config.rolls ) {
      roll.options ??= {};
      if ( roll.options.type || roll.options.types?.length ) continue;
      roll.options.type = untyped;
      roll.options.types = [untyped];
      log(`${activity.item.name}: untyped damage rolled as ${untyped}`);
    }
  }
  // Relevé des trous : Inspiration de combat, Attaque — le dé déjà lancé (adapter/engine/messages.mjs), en part fixe du type de l'attaque.
  const inspired = Number(config[MODULE_ID]?.combatInspiration) || 0;
  if ( inspired ) {
    const base = config.rolls.find(r => r.base) ?? config.rolls[0];
    config.rolls.push({ data: base.data ?? {}, parts: [String(inspired)], options: { type: base.options?.type, types: base.options?.types ?? [], properties: [] } });
    log(`Combat Inspiration: +${inspired} damage`);
  }
  // Arcana lot 9 (6b): Soothing Familiar, Healing Beacon — a healer in a `healingDiceMin` aura treats its healing dice under N as N.
  const healingMin = (activity.type === "heal") ? healingDiceMinOf(actor) : 0;
  if ( healingMin ) {
    for ( const roll of config.rolls ) roll.parts = (roll.parts ?? []).map(p => minDice(p, healingMin));
    log(`${actor.name}: healing dice under ${healingMin} count as ${healingMin} (aura)`);
  }
  // Guérisseur : les dés de soins d'un sort.
  if ( (activity.type === "heal") && (activity.item?.type === "spell") && hasRule(actor, "healingRerolls") ) {
    for ( const roll of config.rolls ) roll.parts = (roll.parts ?? []).map(rerollOnesOnce);
    log(`Healer: 1s rerolled once on ${activity.item.name}'s healing dice`);
  }
  // Savage Attacker: the weapon part of a weapon hit, once per turn (core/characters/feats.mjs, `savageVerdict`). §516: declined in the On hit
  // window (`savageAttacker: false`, adapter/characters/savage.mjs), it stays for another hit of the turn. A roll without an answer (dnd5e's Damage
  // button on the card, a re-roll) takes it in "auto" mode only: in "ask" mode the window decides.
  const savage = savageApplies(activity)
    ? savageVerdict({ answer: config[MODULE_ID]?.savageAttacker ?? null, mode: savageMode(), spent: savageSpent(actor) }) : null;
  if ( savage === "declined" ) log(`Savage Attacker: kept for another hit (${actor.name})`);
  else if ( savage === "unasked" ) log(`Savage Attacker: not asked on this roll ("ask" mode), not used (${actor.name})`);
  else if ( savage === "apply" ) {
    const turn = savageTurnOf(actor);
    const base = config.rolls.find(r => r.base) ?? config.rolls[0];
    base.parts = (base.parts ?? []).map((p, i) => (i === 0 ? twiceKeepHighest(p) : p));
    foundry.utils.setProperty(message, `data.flags.${MODULE_ID}.savageAttacker`, true);
    if ( turn ) actor.setFlag(MODULE_ID, "savageAttacker", turn).catch(logQuiet);
    log(`Savage Attacker: ${base.parts[0]}`);
  }
  // Faerun F8 (Zhentarim Ruffian, Exploit Opening): the damage dice of an Opportunity Attack are rolled twice, the better kept — with no
  // question (exception to "you can" asked in the sheet's reading B, to confirm); not on top of Savage Attacker, which did the same to this roll.
  if ( (activity.type === "attack") && (config[MODULE_ID]?.opportunity === true) && (savage !== "apply") && hasRule(actor, "exploitOpening") ) {
    const base = config.rolls.find(r => r.base) ?? config.rolls[0];
    base.parts = (base.parts ?? []).map((p, i) => (i === 0 ? twiceKeepHighest(p) : p));
    log(`Exploit Opening: ${base.parts[0]}`);
  }
  // §134: Elemental Adept — applied once the rolls are built (`onPostDamageConfiguration`), when their type is final.
  // §135 : Faveur d'attaque irrésistible, Frappe écrasante — « quand vous obtenez un 20 au d20 d'un jet d'attaque, des dégâts en plus
  // égaux à la valeur de la caractéristique augmentée par la faveur, du type de l'attaque ». Le moteur lit le critique (un seuil abaissé
  // compte aussi).
  const strike = (activity.type === "attack") ? ruleItem(actor, "overwhelmingStrike") : null;
  if ( strike && (config.isCritical || config.rolls.some(r => r.options?.isCritical)) ) {
    const ability = boostedAbility(strike);
    const score = ability ? Number(actor.system.abilities?.[ability]?.value) : 0;
    const base = config.rolls.find(r => r.base) ?? config.rolls[0];
    const type = base.options?.type ?? base.options?.types?.[0] ?? null;
    if ( score > 0 ) {
      config.rolls.push({ parts: [String(score)], options: { type, types: type ? [type] : [], properties: [] } });
      log(`${strike.name}: +${score} ${type ?? ""} (critical hit)`);
    }
  }
  // §132 : Perforeur — une attaque qui inflige des dégâts perforants.
  if ( (activity.type === "attack") && attackDamageTypes(activity).includes("piercing") && hasRule(actor, "piercer") ) {
    for ( const roll of config.rolls ) {
      roll.options ??= {};
      roll.options.critical = { ...(roll.options.critical ?? {}), bonusDice: (Number(roll.options.critical?.bonusDice) || 0) + 1 };
    }
    const turn = turnOf(actor);
    if ( !turn || (actor.getFlag(MODULE_ID, "piercer") !== turn) ) {
      const base = config.rolls.find(r => r.base) ?? config.rolls[0];
      const before = base.parts?.[0];
      base.parts = (base.parts ?? []).map((p, i) => (i === 0 ? oneMoreKeepBest(p) : p));
      if ( (base.parts[0] !== before) && turn ) actor.setFlag(MODULE_ID, "piercer", turn).catch(logQuiet);
      log(`Piercer: ${base.parts[0]} (one more die on a critical hit)`);
    }
  }
  return true;
}

/**
 * §134: Elemental Adept — "when you roll damage for a spell of that type, you can treat any 1 on a damage die as a 2". Read on the built
 * rolls (`dnd5e.postDamageRollConfiguration`), after dnd5e's damage dialog: a part that offers several types (Chromatic Orb, Sorcerous
 * Burst, Conjure Minor Elementals' bonus) deals only the one chosen there or in the engine's window (`options.type`, core/damage/damage-type.mjs),
 * and only that type counts — not every type the part could have dealt.
 */
function onPostDamageConfiguration(rolls, config) {
  const activity = config?.subject;
  const actor = activity?.actor;
  if ( !Array.isArray(rolls) || !rolls.length || (activity?.item?.type !== "spell") ) return true;
  const adept = elementalTypes(actor);
  if ( !adept.length ) return true;
  for ( const roll of rolls ) {
    const type = rollDamageType(roll.options);
    if ( !adept.includes(type) ) continue;
    for ( const die of roll.dice ?? [] ) die.modifiers = adeptModifiers(die.modifiers);
    roll.resetFormula();
    log(`Elemental Adept (${type}): ${roll.formula}`);
  }
  return true;
}

/* -------------------------------------------- */
/*  §132 : marques de coup critique              */
/* -------------------------------------------- */

const seen = new Set();

/** Après une attaque tranchée (MJ actif) : chaque cible touchée d'un coup critique du bon type reçoit la marque des dons de l'auteur. */
/**
 * Relevé des trous (2026-10-22) : Athlète remarquable — « immédiatement après avoir porté un coup critique, vous pouvez vous déplacer de
 * la moitié de votre Vitesse sans provoquer d'attaque d'opportunité ». Au budget du tour, comme le Décalage tactique (§21) : la moitié de
 * la Vitesse en plus, et plus d'attaque d'opportunité ce tour-là (simplification : le reste du tour, pas ce seul déplacement). À son
 * propre tour seulement (un critique d'attaque d'opportunité ne déplace personne).
 */
async function critMove(resolution, source) {
  if ( !(resolution.targets ?? []).some(t => t.hit && t.critical) ) return;
  const item = source.items.find(i => contentOf(i).entry?.critMove === true);
  const combatant = item ? combatantFor(source) : null;
  if ( !combatant || (combatant.combat?.combatant?.id !== combatant.id) ) return;
  const movement = movementOf(combatant, readUnitFactors());
  if ( !movement ) return;
  const budget = readBudget(combatant);
  await writeBudget(combatant, { ...budget, bonusMove: (Number(budget.bonusMove) || 0) + (movement.speed / 2), disengaged: true });
  log(`${item.name}: critical hit, ${source.name} may move +${movement.speed / 2} ${movement.units} without provoking Opportunity Attacks`);
}

async function onResolution(resolution) {
  if ( (resolution?.step !== STEPS.DONE) || !resolution.plan?.attack || seen.has(resolution.id) ) return;
  seen.add(resolution.id);
  // `resolution.source` : l'uuid de l'ACTEUR auteur (runtime/characters/felled.mjs le compare à `token.actor.uuid`).
  const from = fromUuidSync(resolution.source ?? "", { strict: false });
  const source = (from?.documentName === "Actor") ? from : (from?.actor ?? null);
  const activity = fromUuidSync(resolution.activity ?? "", { strict: false });
  if ( !source || !activity ) return;
  await halt(resolution, source);   // §133
  await critMove(resolution, source);
  await hitDefense(resolution, source);   // C12-e
  await eldritchStrike(resolution, source, activity);   // C12-e
  const rules = source.items.map(i => ({ item: i, rule: contentOf(i).entry?.critMark })).filter(r => r.rule);
  if ( !rules.length ) return;
  const types = attackDamageTypes(activity);
  for ( const t of resolution.targets ?? [] ) {
    if ( !t.hit || !t.critical ) continue;
    const target = fromUuidSync(t.token, { strict: false })?.actor;
    if ( !target || ((target.system.attributes?.hp?.value ?? 0) <= 0) ) continue;
    for ( const { item, rule } of rules ) {
      if ( !types.includes(rule.damageType) ) continue;
      const name = loc(`CoupCritique.${rule.side}`, { item: item.name });
      await target.createEmbeddedDocuments("ActiveEffect", [{ name, img: item.img, origin: item.uuid, transfer: false, disabled: false,
        changes: [], showIcon: CONST.ACTIVE_EFFECT_SHOW_ICON.ALWAYS,
        flags: { [MODULE_ID]: { critMark: { side: rule.side, source: source.uuid, item: item.uuid } } } }]);
      log(`${item.name}: critical hit, "${name}" placed on ${target.name}`);
    }
  }
}

/* -------------------------------------------- */
/*  §135 : faveurs épiques                         */
/* -------------------------------------------- */

const ruleItem = (actor, key) => Array.from(actor?.items ?? []).find(i => contentOf(i).entry?.[key] === true) ?? null;

/**
 * Faveur de prouesse martiale, Visée sans pareille — « quand vous ratez un jet d'attaque, vous pouvez toucher à la place ; vous ne
 * pouvez plus le faire avant le début de votre prochain tour ». Au joueur ; en combat, une fois jusqu'à son prochain tour (drapeau
 * retiré au début de son tour). true : l'attaque touche.
 */
export async function offerPeerlessAim(actor, { total, needed }) {
  const item = ruleItem(actor, "peerlessAim");
  if ( !item ) return false;
  const combat = combatantFor(actor)?.parent;
  if ( combat?.started && actor.getFlag(MODULE_ID, "peerlessAim") ) return false;
  const answer = await askChoice(actor, { actor: actor.uuid, item: item.name, prompt: loc("Prouesse.Question", { item: item.name, total, needed }),
    options: [{ id: "no", label: loc("BonusJet.Non") }, { id: "yes", label: loc("Prouesse.Oui") }] });
  if ( answer?.id !== "yes" ) return false;
  if ( combat?.started ) await actor.setFlag(MODULE_ID, "peerlessAim", true);
  await say({ actor }, locEsc("Prouesse.Carte", { item: item.name, name: actor.name }));
  log(`${item.name}: ${actor.name}'s missed attack hits instead`);
  return true;
}

/** Faveur de vigueur — le modificateur de Constitution en plus d'un soin, une fois par tour (en combat). 0 sinon. MJ actif. */
export async function fortifiedExtra(actor) {
  const item = ruleItem(actor, "fortifiedHealing");
  const con = Number(actor?.system?.abilities?.con?.mod) || 0;
  if ( !item || !(con > 0) ) return 0;
  // §289 : « vous ne pouvez plus y recourir jusqu'au début de votre tour suivant » — en combat, le drapeau tombe au début du tour du
  // porteur (comme Visée sans pareille), pas à chaque tour d'un autre combattant. Hors combat : pas de tours, pas de limite.
  const inCombat = !!combatantFor(actor)?.parent?.started;
  if ( inCombat && actor.getFlag(MODULE_ID, "fortifiedHealing") ) return 0;
  if ( inCombat ) await actor.setFlag(MODULE_ID, "fortifiedHealing", true);
  log(`${item.name}: +${con} HP for ${actor.name}`);
  return con;
}

/** Faveur d'attaque irrésistible, Frappe écrasante : la caractéristique que la faveur a augmentée (son étape « Augmentation »). */
function boostedAbility(item) {
  for ( const adv of item.system.advancement ?? [] ) {
    const assigned = Object.entries(adv.value?.assignments ?? {}).find(([, n]) => n > 0);
    if ( (adv.type === "AbilityScoreImprovement") && assigned ) return assigned[0];
  }
  return null;
}

/**
 * Faveur du rappel des sorts, Incantation gratuite — « quand vous lancez un sort avec un emplacement de niveau 1 à 4, lancez 1d4 ; si
 * le résultat égale le niveau de l'emplacement, il n'est pas dépensé ». Sur le client du lanceur, après l'utilisation.
 */
async function spellRecall(activity, usageConfig) {
  const actor = activity?.actor;
  const item = ruleItem(actor, "spellRecall");
  const slot = usageConfig?.spell?.slot;
  if ( !item || !slot || !activity.requiresSpellSlot || !activity.consumption?.spellSlot ) return;
  const level = Number(actor.system.spells?.[slot]?.level) || Number(String(slot).replace("spell", "")) || 0;
  if ( !(level >= 1) || (level > 4) ) return;
  const roll = await new Roll("1d4").evaluate();
  const kept = roll.total === level;
  await roll.toMessage({ speaker: ChatMessage.implementation.getSpeaker({ actor }),
    flavor: loc(kept ? "RappelSorts.Garde" : "RappelSorts.Depense", { item: item.name, level }) });
  if ( kept ) await actor.update({ [`system.spells.${slot}.value`]: (Number(actor.system.spells[slot].value) || 0) + 1 });
  log(`${item.name}: 1d4 = ${roll.total} for a level ${level} slot — ${kept ? "slot kept" : "slot spent"}`);
}

/* -------------------------------------------- */
/*  §134 : résistances ignorées, Expert élémentaire */
/* -------------------------------------------- */

/** Les types que l'Expert élémentaire peut choisir. */
export const ELEMENTAL_TYPES = Object.freeze(["acid", "cold", "fire", "lightning", "thunder"]);

/** Les types choisis par les Experts élémentaires de l'acteur (le don se reprend, un type à chaque fois). */
function elementalTypes(actor) {
  return Array.from(actor?.items ?? []).filter(i => contentOf(i).entry?.elementalAdept === true)
    .map(i => i.getFlag(MODULE_ID, "elementalType")).filter(t => ELEMENTAL_TYPES.includes(t));
}

/**
 * À l'application des dégâts (MJ actif) : les types dont la résistance est ignorée pour cette activité — Empoisonneur (`ignoresResistance`,
 * « un jet de dégâts qui inflige des dégâts de poison ignore la résistance au poison »), Expert élémentaire (le type choisi, pour un sort).
 */
export function resistanceIgnoredBy(actor, activity) {
  if ( !actor ) return [];
  const out = new Set();
  for ( const i of actor.items ) {
    const rule = contentOf(i).entry?.ignoresResistance;
    if ( !rule || !ignoresFor(rule, i, actor, activity) ) continue;
    for ( const t of rule.types ?? [] ) out.add(t);
  }
  if ( activity?.item?.type === "spell" ) for ( const t of elementalTypes(actor) ) out.add(t);
  return Array.from(out);
}

/**
 * §447 : la règle `ignoresResistance` de cet item vaut-elle pour cette activité ? `from` : une de ses activités, ou une copie de sort
 * qu'une d'elles a fait lancer (`flags.dnd5e.cachedFor` = « …Item.<item>.Activity.<activité> », activity/cast.mjs) — Toucher de la mort,
 * « ce sort seulement » ; `if` : la condition, l'auteur en `source`.
 */
function ignoresFor(rule, item, actor, activity) {
  if ( rule.from && !resistanceRuleCovers(rule.from, { itemId: item.id, activityItemId: activity?.item?.id, activityId: activity?.id,
    cachedFor: activity?.item?.flags?.dnd5e?.cachedFor }) ) return false;
  return !rule.if || holds(rule.if, factsFor({ source: actor, activity }));
}

/**
 * Expert élémentaire : la question du type, au joueur (sinon au MJ), notée sur l'item. MJ actif, à l'arrivée du don et au chargement.
 * §137 : sans délai — un choix fait une fois ; fermée sans réponse, rien n'est noté et la question revient au prochain chargement
 * (d'ici là, le don ne s'applique à aucun type).
 */
async function askElementalType(item) {
  if ( !item?.actor || (contentOf(item).entry?.elementalAdept !== true) || ELEMENTAL_TYPES.includes(item.getFlag(MODULE_ID, "elementalType")) ) return;
  const taken = new Set(elementalTypes(item.actor));
  const options = ELEMENTAL_TYPES.filter(t => !taken.has(t)).map(t => ({ id: t, label: game.i18n.localize(CONFIG.DND5E.damageTypes[t]?.label ?? t) }));
  if ( !options.length ) return;
  const answer = await askChoice(item.actor, { actor: item.actor.uuid, item: item.name, prompt: loc("ExpertElementaire.Question", { item: item.name }), options, untimed: true });
  const type = answer?.id;
  if ( !ELEMENTAL_TYPES.includes(type) ) return;
  await item.setFlag(MODULE_ID, "elementalType", type);
  log(`${item.actor.name}: ${item.name}, damage type ${type}`);
}

/* -------------------------------------------- */
/*  §133 : réactions de don                       */
/* -------------------------------------------- */

const shieldOf = actor => (actor?.items ?? []).find(i => (i.type === "equipment") && (i.system.type?.value === "shield") && i.system.equipped) ?? null;

/**
 * Maître des boucliers, Interposer le bouclier — « soumis à un effet qui permet une sauvegarde de Dextérité pour ne subir que la moitié
 * des dégâts, vous pouvez prendre une Réaction pour n'en subir aucun si vous réussissez, en tenant un bouclier ». Proposé après la
 * réussite (MJ actif, au joueur de la créature) ; la Réaction est dépensée. true : aucun dégât.
 */
export async function offerInterpose(actor) {
  const item = (actor?.items ?? []).find(i => contentOf(i).entry?.interposeShield === true);
  if ( !item || !shieldOf(actor) ) return false;
  if ( (actor.system.attributes?.hp?.value ?? 0) <= 0 ) return false;
  const combatant = combatantFor(actor);
  const budget = combatant ? readBudget(combatant) : null;
  if ( budget && !((budget.reaction ?? 1) >= 1) ) return false;
  const answer = await askChoice(actor, { actor: actor.uuid, item: item.name, prompt: loc("Interposer.Question", { item: item.name }),
    options: [{ id: "no", label: loc("Interposer.Non") }, { id: "yes", label: loc("Interposer.Oui") }] });
  if ( answer?.id !== "yes" ) return false;
  if ( budget ) await writeBudget(combatant, { ...budget, reaction: Math.max(0, (budget.reaction ?? 1) - 1) });
  log(`${actor.name}: ${item.name}, no damage on a successful Dexterity saving throw (Reaction)`);
  return true;
}

/**
 * §523 : les marques que ce client vient de poser, lues sans attendre leur écriture. La sauvegarde de concentration du PNJ est lancée par
 * le MJ actif — celui qui pose la marque — pendant que le drapeau s'écrit encore (vu sur le banc : la sauvegarde partait avant la fin de
 * `setFlag`, sans le Désavantage). Le drapeau reste pour la sauvegarde lancée par un autre client (le joueur d'un personnage concentré).
 * @type {Map<string, {source: string, at: number}>}
 */
const freshBreakers = new Map();

/**
 * Tueur de mages, Briseur de concentration — l'auteur blesse une créature concentrée : son prochain jet de concentration a le Désavantage.
 * @returns {Promise<boolean>}  La marque est-elle posée ?
 */
export async function markConcentrationBreaker(source, target, activity=null) {
  if ( !source || !target || (source === target) ) return false;
  // `"item"` : l'objet dont l'activité a blessé, s'il est à ce porteur, équipé et harmonisé au besoin
  // (core/spells/concentration-breaker.mjs).
  // L'objet est relu sur la fiche du porteur par son id : l'activité d'une résolution peut venir d'un clone de l'item.
  const item = activity?.item?.id ? (source.items?.get?.(activity.item.id) ?? null) : null;
  const itemReady = !!item && (item.system?.equipped !== false)
    && ((item.system?.attunement !== "required") || (item.system?.attuned === true));
  const applies = breaksConcentration({ owned: (source.items ?? []).map(i => contentOf(i).entry?.concentrationBreaker),
    item: item ? contentOf(item).entry?.concentrationBreaker : undefined, itemReady });
  if ( !applies ) return false;
  if ( !(target.concentration?.effects?.size > 0) ) return false;
  const mark = { source: source.name, at: Date.now() };
  freshBreakers.set(target.uuid, mark);
  await target.setFlag(MODULE_ID, "concentrationBreaker", mark);
  log(`Concentration breaker: ${target.name}'s next Concentration saving throw has Disadvantage (${source.name})`);
  return true;
}

/** Le jet de concentration, sur le client qui le lance : le Désavantage s'il y a une marque récente (moins d'une minute), qui tombe. */
function onPreRollConcentration(config) {
  const actor = config?.subject;
  // Sort étendu : « si le sort demande la Concentration, vous avez l'Avantage aux jets de sauvegarde pour la maintenir ».
  if ( actor?.effects?.some(e => e.statuses?.has?.("concentrating") && e.getFlag(MODULE_ID, "extendedSpell")) ) {
    config.advantage = true;
    log(`Extended Spell: Advantage on ${actor.name}'s Concentration saving throw`);
  }
  const fresh = actor?.uuid ? freshBreakers.get(actor.uuid) : null;
  if ( fresh ) freshBreakers.delete(actor.uuid);
  const mark = fresh ?? actor?.getFlag?.(MODULE_ID, "concentrationBreaker");
  if ( !mark ) return true;
  if ( (Date.now() - (mark.at ?? 0)) <= 60000 ) {
    config.disadvantage = true;
    log(`Concentration breaker: Disadvantage on ${actor.name}'s Concentration saving throw (${mark.source})`);
  }
  if ( actor.isOwner ) {
    actor.unsetFlag(MODULE_ID, "concentrationBreaker").catch(logQuiet);
    // Lue en mémoire : le drapeau s'écrit peut-être encore — retiré aussi une fois écrit, pour ne pas valoir à la sauvegarde suivante.
    if ( fresh ) setTimeout(() => actor.unsetFlag(MODULE_ID, "concentrationBreaker").catch(logQuiet), 3000);
  }
  return true;
}

/** Sentinelle, Halte — « quand vous touchez une créature d'une attaque d'opportunité, sa Vitesse tombe à 0 pour le reste du tour ». */
async function halt(resolution, source) {
  const items = source.items.filter(i => contentOf(i).entry?.haltOnReaction);
  if ( !items.length ) return;
  const usage = game.messages.get(resolution.origin ?? "");
  if ( !usage?.getFlag(MODULE_ID, "reaction") ) return;
  for ( const t of resolution.targets ?? [] ) {
    if ( !t.hit ) continue;
    const target = fromUuidSync(t.token, { strict: false })?.actor;
    if ( !target || ((target.system.attributes?.hp?.value ?? 0) <= 0) ) continue;
    for ( const item of items ) {
      const effect = item.effects.get(contentOf(item).entry.haltOnReaction.effect);
      if ( !effect ) continue;
      const data = foundry.utils.mergeObject(effect.toObject(), { origin: item.uuid, transfer: false, disabled: false }, { inplace: false });
      delete data._id;
      await target.createEmbeddedDocuments("ActiveEffect", [data]);
      log(`${item.name}: ${target.name} hit by an opportunity attack, Speed 0 for the rest of the turn`);
    }
  }
}

/**
 * C12-e : Tactiques défensives, Défense multiattaque — « quand une créature vous touche avec un jet d'attaque, elle a le Désavantage à
 * ses autres jets d'attaque contre vous pendant ce tour » (`hitDefense`). Une marque sur l'attaquant, retirée au changement de tour.
 */
async function hitDefense(resolution, source) {
  for ( const t of resolution.targets ?? [] ) {
    if ( !t.hit ) continue;
    const target = fromUuidSync(t.token, { strict: false })?.actor;
    if ( !target || (target === source) ) continue;
    const item = Array.from(target.items).find(i => contentOf(i).entry?.hitDefense === true);
    if ( !item ) continue;
    if ( source.effects.some(e => e.getFlag(MODULE_ID, "hitDefense")?.against === target.uuid) ) continue;
    await source.createEmbeddedDocuments("ActiveEffect", [{ name: loc("DefenseMultiattaque", { item: item.name, name: target.name }), img: item.img,
      origin: item.uuid, transfer: false, disabled: false, changes: [], showIcon: CONST.ACTIVE_EFFECT_SHOW_ICON.ALWAYS,
      flags: { [MODULE_ID]: { hitDefense: { against: target.uuid, item: item.uuid } } } }]);
    log(`${item.name}: ${source.name} hit ${target.name}, Disadvantage on its other attacks against it this turn`);
  }
}

/**
 * C12-e : Fragilisation occulte — un coup d'arme du Chevalier occulte marque la cible ; sa prochaine sauvegarde contre un sort de
 * l'auteur, avant la fin de son prochain tour, a le Désavantage (adapter/rolls/saves.mjs). Une marque par auteur, renouvelée.
 */
async function eldritchStrike(resolution, source, activity) {
  const item = Array.from(source.items).find(i => identifierOf(i).id === "eldritch-strike");
  if ( !item || (activity.type !== "attack") || (activity.item?.type !== "weapon") ) return;
  for ( const t of resolution.targets ?? [] ) {
    if ( !t.hit ) continue;
    const target = fromUuidSync(t.token, { strict: false })?.actor;
    if ( !target || (target === source) ) continue;
    const old = target.effects.filter(e => e.getFlag(MODULE_ID, "eldritchStrike")?.source === source.uuid).map(e => e.id);
    if ( old.length ) await target.deleteEmbeddedDocuments("ActiveEffect", old);
    await target.createEmbeddedDocuments("ActiveEffect", [{ name: loc("Fragilisation", { item: item.name }), img: item.img, origin: item.uuid,
      transfer: false, disabled: false, changes: [], showIcon: CONST.ACTIVE_EFFECT_SHOW_ICON.ALWAYS,
      flags: { [MODULE_ID]: { eldritchStrike: { source: source.uuid, round: game.combat?.round ?? null } } } }]);
    log(`${item.name}: ${target.name} has Disadvantage on its next saving throw against ${source.name}'s spells`);
  }
}

/**
 * C12-e : les marques de Défense multiattaque tombent au changement de tour ; de même ce qu'une réaction a donné « jusqu'à la fin
 * du tour en cours » (`untilTurnChange` : la Résistance de la Défense supérieure du chasseur, runtime/engine/reactions.mjs).
 */
async function dropHitDefense() {
  for ( const token of canvas?.scene?.tokens ?? [] ) {
    const actor = token.actor;
    const ids = (actor?.effects ?? []).filter(e => e.getFlag(MODULE_ID, "hitDefense") || e.getFlag(MODULE_ID, "untilTurnChange"))
      .map(e => e.id);
    if ( ids.length ) await actor.deleteEmbeddedDocuments("ActiveEffect", ids);
  }
}

/** Retire les marques qu'un auteur a posées (au début de son tour, à la fin du combat). */
async function dropMarks(sourceUuid) {
  for ( const token of canvas?.scene?.tokens ?? [] ) {
    const actor = token.actor;
    const ids = (actor?.effects ?? []).filter(e => e.getFlag(MODULE_ID, "critMark")?.source === sourceUuid).map(e => e.id);
    if ( ids.length ) await actor.deleteEmbeddedDocuments("ActiveEffect", ids);
  }
}

/** §132 : Combat à mains nues — « au début de chacun de vos tours, 1d4 dégâts contondants à une créature que vous agrippez ». */
async function grappleDamage(actor, token) {
  const item = actor.items.find(i => contentOf(i).entry?.grappleDamage);
  if ( !item || !token ) return;
  const rule = contentOf(item).entry.grappleDamage;
  // `grapplers: true` : celles qui l'agrippent aussi (l'acteur lu à l'origine de chaque état Agrippé qu'il porte), une fois
  // chacune.
  const struck = new Map(victimsOf(token).map(t => [t.uuid, t]));
  if ( rule.grapplers === true ) {
    for ( const effect of grappleEffectsOf(actor) ) {
      const holder = grapplerOf(effect);
      const holderToken = holder?.token ?? holder?.getActiveTokens?.(false, true)?.find(t => t.parent === token.parent) ?? null;
      if ( holderToken && (holderToken.uuid !== token.uuid) ) struck.set(holderToken.uuid, holderToken);
    }
  }
  for ( const victim of struck.values() ) {
    const logged = await inflict({ step: { formula: rule.formula, damageType: rule.damageType }, item, targetUuid: victim.uuid, properties: [],
      speaker: ChatMessage.implementation.getSpeaker({ token }), flavor: loc("CoupCritique.Empoignade", { item: item.name, name: victim.name }),
      flags: { grappleDamage: { item: item.uuid, target: victim.uuid } } });
    log(`${item.name}: ${victim.name} takes ${rule.formula} ${rule.damageType}${logged ? ` (HP ${logged.before?.value} -> ${logged.after?.value})` : ""}`);
  }
}

/**
 * §236 : Auto-restauration — « à la fin de chacun de vos tours, vous pouvez mettre fin à l'un de ces états sur vous : Charmé, Effrayé,
 * Empoisonné ». Le premier que la créature porte, dans l'ordre de la règle ; les effets qui le portent sont retirés. MJ actif.
 * §278 : la règle dit aussi le moment (`at`), un niveau d'Épuisement à défaut d'un état, et le coût d'une utilisation de l'item.
 */
async function endOwnCondition(actor, at) {
  if ( (actor.system.attributes?.hp?.value ?? 0) <= 0 ) return;
  for ( const item of actor.items.filter(i => contentOf(i).entry?.endsOwnConditions) ) {
    const rule = ownConditionsRule(contentOf(item).entry.endsOwnConditions);
    if ( rule.at !== at ) continue;
    const uses = item.system?.uses;
    const usesLeft = Number(uses?.max) ? (Number(uses.max) - (Number(uses.spent) || 0)) : null;
    const pick = pickOwnCondition(rule, { statuses: actor.statuses, exhaustion: Number(actor.system.attributes?.exhaustion) || 0, usesLeft });
    if ( !pick ) continue;
    if ( pick.status ) {
      const effects = actor.effects.filter(e => e.statuses?.has?.(pick.status));
      if ( effects.length ) await actor.deleteEmbeddedDocuments("ActiveEffect", effects.map(e => e.id));
    }
    else await actor.update({ "system.attributes.exhaustion": Math.max(0, (Number(actor.system.attributes.exhaustion) || 0) - 1) });
    if ( rule.uses ) await item.update({ "system.uses.spent": (Number(uses.spent) || 0) + 1 });
    log(`${item.name}: ${actor.name} ends ${pick.status ?? "one Exhaustion level"} on themself (${at === "turnStart" ? "start" : "end"} of turn)`);
    return;
  }
}

/** Les utilisations de l'objet avant l'utilisation d'une de ses propriétés à charges : l'activité → ce qui était dépensé. */
const chargesBefore = new Map();

/**
 * L'objet de la fiche : après l'utilisation, dnd5e passe aux hooks une activité clonée (mise à l'échelle), dont l'item ne reçoit
 * pas la mise à jour des utilisations.
 */
const ownedItemOf = activity => activity?.actor?.items?.get(activity?.item?.id) ?? activity?.item ?? null;

/** La règle `savesCharges` du porteur, quand cette activité dépense des charges d'un objet magique (core/characters/charges.mjs), ou null. */
function chargeRuleFor(activity) {
  const item = ownedItemOf(activity);
  const actor = activity?.actor;
  const rule = actor?.items ? actor.items.map(i => contentOf(i).entry?.savesCharges).find(Boolean) : null;
  if ( !rule || !item ) return null;
  const uses = item.system?.uses ?? {};
  return spendsCharges({ magical: item.system?.properties?.has?.("mgc") === true, consumable: item.type === "consumable",
    usesMax: Number(uses.max) || 0, recovers: (uses.recovery ?? []).length > 0, targets: activity.consumption?.targets ?? [],
    itemId: item.id }) ? rule : null;
}

function onPreUseCharges(activity) {
  if ( activity?.actor?.isOwner && chargeRuleFor(activity) ) {
    chargesBefore.set(activity.uuid, Number(ownedItemOf(activity).system.uses?.spent) || 0);
  }
  return true;
}

/**
 * Utilisation d'objets magiques (Voleur 13) : après une propriété qui a dépensé des charges, le dé — à 6, les charges reviennent.
 * Sur le client qui a utilisé l'objet.
 */
async function keepCharges(activity) {
  if ( !chargesBefore.has(activity?.uuid) ) return;
  const before = chargesBefore.get(activity.uuid);
  chargesBefore.delete(activity.uuid);
  const rule = chargeRuleFor(activity);
  const item = ownedItemOf(activity);
  const spent = (Number(item.system.uses?.spent) || 0) - before;
  if ( !rule || !(spent > 0) ) return;
  const actor = activity.actor;
  const owner = actor.items.find(i => contentOf(i).entry?.savesCharges);
  const roll = await new Roll(`1d${rule.die}`).evaluate();
  const kept = chargesKept(roll.total, rule);
  const card = await roll.toMessage({ speaker: ChatMessage.implementation.getSpeaker({ actor }),
    flavor: game.i18n.format(`DND5ECOMBAT.Charges.${kept ? "Gardees" : "Depensees"}`,
      { feature: owner?.name ?? "", item: item.name, n: spent }),
    flags: { [MODULE_ID]: { savesCharges: { item: identifierOf(item).id, spent, kept } } } });
  if ( card ) await waitForDice(card);   // règle de la suite : l'état change après les dés 3D
  if ( kept ) await item.update({ "system.uses.spent": before });
  log(`${actor.name}: ${owner?.name ?? "charges"} on ${item.name}, d${rule.die} = ${roll.total}`
    + `${kept ? `, ${spent} charge(s) kept` : ""}`);
}

/**
 * Sort renforcé (Métamagie, `spellDamageRerolls`) : après le jet de dégâts d'un sort du porteur, la question — relancer les dés
 * bas (au plus `count`) contre ce que coûte l'activité de l'item. Les nouveaux jets comptent. Rend ce qui change à l'agrégat,
 * part par part (runtime/engine/engine-messages.mjs). Simplification : le moteur désigne les dés (la moitié de leur maximum ou moins,
 * les plus bas) ; le joueur ne les choisit pas un par un.
 */
export async function offerSpellDamageRerolls(actor, message) {
  if ( message.getAssociatedActivity?.()?.item?.type !== "spell" ) return [];
  const rolls = message.rolls?.filter(r => r instanceof CONFIG.Dice.DamageRoll) ?? [];
  if ( !rolls.length ) return [];
  for ( const item of actor.items ) {
    const rule = contentOf(item).entry?.spellDamageRerolls;
    const activity = rule ? item.system.activities?.get(rule.activity) : null;
    if ( !activity || !(usesLeftFor(activity) > 0) ) continue;
    let count = 1;
    try { count = Number(Roll.safeEval(Roll.replaceFormulaData(rule.count, actor.getRollData()))) || 1; }
    catch(err) { logQuiet(err); /* formule illisible : un dé */ }
    const dice = damageDice(rolls);
    const picked = empoweredPicks(dice, count).map(i => dice[i]);
    if ( !picked.length ) continue;
    const listed = picked.map(d => `d${d.faces}: ${d.value}`).join(", ");
    const answer = await askChoice(actor, { actor: actor.uuid, item: item.name,
      prompt: game.i18n.format("DND5ECOMBAT.SortRenforce.Question", { item: item.name, dice: listed, n: picked.length }),
      // « Garder » d'abord : sans réponse dans le délai, askChoice retient la première option — rien n'est dépensé sans accord.
      options: [{ id: "no", label: game.i18n.localize("DND5ECOMBAT.SortRenforce.Non") },
        { id: "yes", label: game.i18n.format("DND5ECOMBAT.SortRenforce.Oui", { n: picked.length }) }] });
    if ( answer?.id !== "yes" ) continue;
    const used = await activity.use({ [MODULE_ID]: { confirmed: true } }, { configure: false }, { create: false })
      .catch(logQuiet);
    if ( !used ) return [];
    // Les modificateurs qui bornent le dé (« min2 ») valent aussi pour la relance.
    const reroll = await new Roll(picked.map(d => `1d${d.faces}${d.modifiers.join("")}`).join(" + ")).evaluate();
    const values = reroll.dice.map(d => d.total);
    const deltas = empoweredDeltas(picked, values);
    const change = deltas.reduce((sum, d) => sum + d.now - d.old, 0);
    const card = await reroll.toMessage({ speaker: ChatMessage.implementation.getSpeaker({ actor }),
      flavor: game.i18n.format("DND5ECOMBAT.SortRenforce.Carte", { item: item.name, name: actor.name, old: listed,
        change: (change >= 0 ? "+" : "") + change }),
      flags: { [MODULE_ID]: { spellDamageRerolls: { item: identifierOf(item).id, old: picked.map(d => d.value),
        now: values } } } });
    if ( card ) await waitForDice(card);
    log(`${actor.name}: ${item.name}, ${picked.length} damage dice rerolled (${listed} → ${values.join(", ")})`);
    return deltas;
  }
  return [];
}

/**
 * Surcharge (Évocateur 14, `overchannel`) : après le jet de dégâts d'un sort de magicien lancé avec un emplacement de niveau 1 à 5,
 * la question — les dégâts maximaux, avec le contrecoup annoncé. Acceptée, elle vaut pour tous les jets de dégâts de ce sort à ce
 * tour (les rayons d'un même lancement) ; le contrecoup, une fois, ignore la Résistance et l'Immunité. Rend ce qui change à
 * l'agrégat.
 * @param {Actor} actor
 * @param {ChatMessage} message  la carte du jet de dégâts
 * @param {ChatMessage|null} usage  la carte d'utilisation du sort (son niveau de lancement)
 */
export async function offerOverchannel(actor, message, usage) {
  const spell = message.getAssociatedActivity?.()?.item;
  const rolls = message.rolls?.filter(r => r instanceof CONFIG.Dice.DamageRoll) ?? [];
  if ( !spell || !rolls.length ) return [];
  const item = actor.items.find(i => contentOf(i).entry?.overchannel);
  const rule = item ? contentOf(item).entry.overchannel : null;
  const castLevel = (Number(spell.system?.level) || 0) + (Number((usage ?? message).system?.scaling) || 0);
  if ( !overchannelApplies(rule, { isSpell: spell.type === "spell", baseLevel: Number(spell.system?.level) || 0, castLevel,
    sourceClass: spell.system?.sourceClass || null }) ) return [];
  const dice = damageDice(rolls);
  const deltas = maximizedDeltas(dice);
  const turn = currentTurnKey();
  const held = actor.getFlag(MODULE_ID, "overchannel");
  // Déjà accepté pour ce sort à ce tour : les autres jets du même lancement, sans nouvelle question ni nouveau contrecoup.
  if ( held && (held.spell === spell.uuid) && (held.turn === turn) && turn ) return deltas;
  if ( !deltas.length ) return [];
  const uses = item.system.uses ?? {};
  const use = (Number(uses.max) || 0) - (Number(uses.spent) || 0) + 1;
  const backlash = backlashDice(use, castLevel);
  const answer = await askChoice(actor, { actor: actor.uuid, item: item.name,
    prompt: game.i18n.format(`DND5ECOMBAT.Surcharge.${backlash ? "QuestionContrecoup" : "Question"}`,
      { item: item.name, spell: spell.name, level: castLevel, dice: backlash, die: rule.die }),
    // « Garder » d'abord : sans réponse dans le délai, askChoice retient la première option.
    options: [{ id: "no", label: game.i18n.localize("DND5ECOMBAT.Surcharge.Non") },
      { id: "yes", label: game.i18n.localize("DND5ECOMBAT.Surcharge.Oui") }] });
  if ( answer?.id !== "yes" ) return [];
  await item.update({ "system.uses.spent": Math.max(0, (Number(uses.spent) || 0) - 1) });
  await actor.setFlag(MODULE_ID, "overchannel", { spell: spell.uuid, turn });
  log(`${actor.name}: ${item.name}, maximum damage with ${spell.name} (use ${use}, level ${castLevel})`);
  if ( backlash ) {
    const roll = await new Roll(`${backlash}d${rule.die}`).evaluate();
    const card = await roll.toMessage({ speaker: ChatMessage.implementation.getSpeaker({ actor }),
      flavor: game.i18n.format("DND5ECOMBAT.Surcharge.Carte", { item: item.name, name: actor.name, total: roll.total }),
      flags: { [MODULE_ID]: { overchannel: { use, level: castLevel, backlash: roll.total } } } });
    if ( card ) await waitForDice(card);
    // « Ces dégâts ignorent la Résistance et l'Immunité. »
    await actor.applyDamage([{ value: roll.total, type: "necrotic" }],
      { ignore: { resistance: new Set(["necrotic"]), immunity: new Set(["necrotic"]) } });
  }
  return deltas;
}

/**
 * Survivant (Champion 18), Sursaut héroïque : l'activité de soins de l'item, au début du tour du porteur Ensanglanté qui a au
 * moins 1 point de vie. Le texte ne laisse pas le choix (« vous regagnez ») : sans question. MJ actif.
 */
async function healAtTurnStart(actor) {
  const hp = actor.system.attributes?.hp;
  for ( const item of actor.items ) {
    const rule = contentOf(item).entry?.turnStartHeal;
    if ( !turnStartHealDue(rule, { hp: Number(hp?.value) || 0, max: Number(hp?.effectiveMax ?? hp?.max) || 0, threshold: hp?.bloodied }) ) continue;
    const activity = item.system.activities?.get(rule.activity);
    if ( !activity ) continue;
    await activity.use({ [MODULE_ID]: { confirmed: true } }, { configure: false }, {}).catch(logQuiet);
    log(`${item.name}: ${actor.name} heals at the start of their turn`);
    return;
  }
}

/** Survivant, Défier la mort : le d20 d'une sauvegarde contre la mort vaut un 20 à partir du seuil déclaré (`criticalSuccess`). */
function onPreRollDeathSave(config) {
  const actor = config?.subject;
  const roll = config?.rolls?.[0];
  if ( !actor?.items || !roll ) return true;
  const threshold = deathSaveCriticalOf(actor.items.map(i => contentOf(i).entry?.deathSaveCritical));
  if ( threshold === null ) return true;
  roll.options = { ...(roll.options ?? {}), criticalSuccess: Math.min(roll.options?.criticalSuccess ?? 20, threshold) };
  return true;
}

/**
 * §236 : Puissance indomptable — « si votre total pour un test de Force ou un jet de sauvegarde de Force est inférieur à votre valeur de
 * Force, vous pouvez utiliser cette valeur à la place ». Au jet, le d20 reçoit un minimum (`options.minimum`, comme le Présage) : total
 * ≥ valeur ⇔ d20 ≥ valeur − bonus. Un bonus en dés (Bénédiction) est compté au plus bas : le total peut alors dépasser la valeur.
 */
function onPreRollD20(config) {
  const actor = config?.subject;
  const ability = config?.ability;
  if ( !actor?.items || !ability ) return true;
  const rule = actor.items.map(i => contentOf(i).entry?.scoreFloor).find(r => r?.includes(ability));
  const score = Number(actor.system?.abilities?.[ability]?.value);
  const roll = config.rolls?.[0];
  if ( !rule || !Number.isFinite(score) || !roll ) return true;
  let bonus;
  try { bonus = new Roll((roll.parts ?? []).join(" + ") || "0", roll.data ?? actor.getRollData()).evaluateSync({ minimize: true, strict: false }).total; }
  catch { return true; }
  const minimum = Math.max(roll.options?.minimum ?? 1, Math.min(20, score - bonus));
  if ( minimum <= 1 ) return true;
  roll.options = { ...(roll.options ?? {}), minimum };
  log(`${actor.name}: Indomitable Might, d20 at least ${minimum} (total at least ${score})`);
  return true;
}

function onTurnChange(combat, prior, current) {
  enqueue("hitDefense", dropHitDefense);
  const ended = combat.combatants.get(prior?.combatantId)?.actor;
  if ( ended ) enqueue(`feats-turn:${ended.uuid}`, () => endOwnCondition(ended, "turnEnd"));
  const combatant = combat.combatants.get(current?.combatantId);
  const actor = combatant?.actor;
  if ( !actor ) return;
  return enqueue(`feats-turn:${actor.uuid}`, async () => {
    await dropMarks(actor.uuid);
    if ( actor.getFlag(MODULE_ID, "peerlessAim") ) await actor.unsetFlag(MODULE_ID, "peerlessAim");   // §135 : Visée sans pareille
    if ( actor.getFlag(MODULE_ID, "fortifiedHealing") ) await actor.unsetFlag(MODULE_ID, "fortifiedHealing");   // §289 : Santé fortifiée
    if ( (actor.system.attributes?.hp?.value ?? 0) > 0 ) await grappleDamage(actor, combatant.token);
    await endOwnCondition(actor, "turnStart");   // §278
    await healAtTurnStart(actor);
  });
}

export function registerFeats() {
  // §516 : Sauvagerie martiale demandée au coup (défaut) ou d'office au premier coup d'arme du tour.
  game.settings.register(MODULE_ID, SAVAGE_MODE_SETTING, {
    name: `DND5ECOMBAT.Reglage.${SAVAGE_MODE_SETTING}.Nom`, hint: `DND5ECOMBAT.Reglage.${SAVAGE_MODE_SETTING}.Aide`, scope: "world", config: true,
    type: String, choices: Object.fromEntries(SAVAGE_MODES.map(m => [m, `DND5ECOMBAT.Reglage.${SAVAGE_MODE_SETTING}.${m}`])), default: "ask"
  });
  route(`${MODULE_ID}.resolution`, resolution => enqueue(`markSplash:${resolution?.id}`, () => onMarkSplashResolution(resolution)),
    { executor: true, label: "Superior Hunter's Prey: extra damage not offered" });
  route("dnd5e.preRollDamageV2", onPreRollDamage, { cancellable: true, label: "origin feats (damage)" });
  route("dnd5e.postDamageRollConfiguration", onPostDamageConfiguration, { cancellable: true, label: "Elemental Adept: 1s not counted as 2s" });
  route(`${MODULE_ID}.resolution`, resolution => enqueue(`critMark:${resolution?.id}`, () => onResolution(resolution)), { executor: true, label: "critical mark not placed" });
  route("combatTurnChange", onTurnChange, { executor: true, label: "feat turn start" });
  route(`${MODULE_ID}.resolution`, resolution => enqueue(`vitality:${resolution?.id}`, () => onVitalityResolution(resolution)),
    { executor: true, label: "Potent Spellcasting: Temporary Hit Points not offered" });
  for ( const hook of ["dnd5e.preRollAbilityCheckV2", "dnd5e.preRollSavingThrowV2"] ) route(hook, onPreRollD20, { cancellable: true, label: "Indomitable Might" });
  route("dnd5e.preRollDeathSaveV2", onPreRollDeathSave, { cancellable: true, label: "Survivor: death saves" });
  route("dnd5e.preRollConcentrationV2", onPreRollConcentration, { cancellable: true, label: "Mage Slayer: concentration" });
  route("dnd5e.postUseActivity", (activity, usageConfig) => (activity?.actor?.isOwner ? spellRecall(activity, usageConfig) : null), { label: "Boon of Spell Recall" });
  route("dnd5e.preUseActivity", onPreUseCharges, { cancellable: true, label: "Use Magic Device: charges not noted" });
  route("dnd5e.postUseActivity", activity => (activity?.actor?.isOwner ? keepCharges(activity) : null),
    { label: "Use Magic Device: charges" });
  // §134 : Expert élémentaire — le type, demandé à l'arrivée du don, et au chargement pour un don déjà là.
  route("createItem", item => (item.parent?.documentName === "Actor" ? enqueue(`elemental:${item.uuid}`, () => askElementalType(item)) : null),
    { executor: true, label: "Elemental Adept: type not asked" });
  route("ready", () => { for ( const actor of game.actors ) for ( const item of actor.items ) enqueue(`elemental:${item.uuid}`, () => askElementalType(item)); },
    { executor: true, label: "Elemental Adept: type not asked" });
  route(`${MODULE_ID}.resolution`, resolution => enqueue(`heldEffect:${resolution?.id}`, () => onHeldEffectEnded(resolution)),
    { executor: true, label: "Quivering Palm: vibrations not ended" });
  route("createActiveEffect", effect => enqueue(`heldEffect:${effect.uuid}`, () => onHeldEffectCreated(effect)),
    { executor: true, label: "Quivering Palm: one creature at a time" });
  route("deleteCombat", combat => Promise.all(combat.combatants.map(c => (c.actor ? dropMarks(c.actor.uuid) : null))), { executor: true, label: "critical marks not removed" });
}
