/**
 * Validation des autres clés d'une entrée (appelée par `validateEntry`). Fonctions pures, aucune dépendance à Foundry.
 */

import { CREATURE_TYPES } from "../engine/eligibility.mjs";
import { ACTION_END_BY, ACTION_END_ROLLS, ACTION_END_STATUSES, ACTION_END_VERBS, EFFECT_ENDS, METAMAGIC_KINDS, ROLL_BONUS_ON, SIZES, WEAPON_KINDS } from "./enums.mjs";
import { isId, isObject } from "./shared.mjs";
import { f8KeyErrors } from "./keys-f8.mjs";
import { monkKeyErrors } from "./keys-monk.mjs";
import { validatePlan } from "../monsters/multiattack.mjs";
import { validateHpCost } from "../health/hp-cost.mjs";
import { STATUS_REFERENCE } from "../effects/statuses.mjs";
import { useMarkErrors } from "../effects/use-mark.mjs";
import { helpRuleErrors, othersShapeOk } from "../rolls/roll-bonus-help.mjs";
import { freeCastErrors } from "../characters/free-cast.mjs";
import { castOptionErrors, onSpellSaveErrors } from "../spells/spell-save-rules.mjs";
import { validateAfterItem } from "../items/after-item.mjs";
import { validateFaerunF8A } from "./faerun-f8-a.mjs";
import { validateAtInitiative } from "../turn/at-initiative.mjs";
import { validateHelpReach } from "../turn/help-reach.mjs";
import { validateHelpSwap } from "../turn/help-swap.mjs";
/**
 * Les clés validées hors de `validateEntry` : d'abord celles du Roublard (§20 : parts de plus de l'Attaque sournoise, Frappes
 * rusées), puis toutes celles ajoutées depuis (murs, globes, paliers de PV, rappel de sort…).
 */
export function validateExtras(entry, at, errors) {
  validateFaerunF8A(entry, at, errors);
  // Heroes of Faerun F8 (lots B1 and C): the keys they add, validated apart (keys-f8.mjs).
  errors.push(...f8KeyErrors(entry, at));
  errors.push(...monkKeyErrors(entry, at));
  // Issue #276: using the item costs its user hit points.
  if ( "hpCost" in entry ) validateHpCost(entry.hpCost, at, errors);
  // Issue #409: using a listed activity puts the engine's own timed mark on the user.
  if ( "useMark" in entry ) errors.push(...useMarkErrors(entry.useMark).map(e => `${at}useMark${e}`));
  // B01 : le plan d'Attaques multiples déclaré, qui remplace la lecture du texte (core/monsters/multiattack.mjs).
  if ( "multiattackPlan" in entry ) errors.push(...validatePlan(entry.multiattackPlan, at));
  // §293 : « chaque créature de votre choix dans un rayon de… » — la liste des créatures à portée, cochées par le joueur, devient les cibles
  // de l'activité ; `upgrade` : une autre activité (d'un autre item du lanceur) qui peut la remplacer, proposée par une case.
  // §295 : le Déluge de coups ouvre plus de frappes (Credo accru) ; la durée d'un effet de l'item (la donnée se trompe) ; des
  // immunités d'état sans effet dans la donnée (Protégé de dame Nature).
  if ( ("flurryStrikes" in entry) && !(Number.isInteger(entry.flurryStrikes) && (entry.flurryStrikes > 0)) ) errors.push(`${at}flurryStrikes: positive integer`);
  if ( "effectDurations" in entry ) {
    const d = entry.effectDurations;
    // O9h : `{ formula, units }` — une durée tirée une fois par utilisation, la même pour toutes les cibles (Poussière de disparition : 2d4 minutes).
    const okDuration = v => isObject(v) && ((Number.isInteger(v.seconds) && (v.seconds > 0) && Object.keys(v).every(k => k === "seconds"))
      || ((typeof v.formula === "string") && v.formula.trim() && ["seconds", "minutes", "hours"].includes(v.units)
        && Object.keys(v).every(k => ["formula", "units"].includes(k))));
    if ( !isObject(d) || !Object.keys(d).length || !Object.entries(d).every(([id, v]) => isId(id) && okDuration(v)) ) {
      errors.push(`${at}effectDurations: { effect id: { seconds } | { formula, units: seconds|minutes|hours } }`);
    }
  }
  if ( ("grantsConditionImmunities" in entry) && !(Array.isArray(entry.grantsConditionImmunities) && entry.grantsConditionImmunities.length
    && entry.grantsConditionImmunities.every(s => (typeof s === "string") && /^[a-z]+$/.test(s))) ) {
    errors.push(`${at}grantsConditionImmunities: list of condition ids`);
  }
  // §299 : aptitudes tenues par la Rage.
  if ( "duringRage" in entry ) {
    const d = entry.duringRage;
    const ids = k => !(k in d) || (Array.isArray(d[k]) && d[k].length && d[k].every(isId));
    if ( !isObject(d) || !ids("enable") || !ids("post") || !ids("disable") || (("copiesEnd" in d) && (d.copiesEnd !== true)) || (("oneOption" in d) && (d.oneOption !== true))
      || (("cures" in d) && !(Array.isArray(d.cures) && d.cures.every(s => typeof s === "string"))) || (("onStart" in d) && !isId(d.onStart))
      || !Object.keys(d).every(k => ["enable", "post", "disable", "copiesEnd", "oneOption", "cures", "onStart"].includes(k)) ) {
      errors.push(`${at}duringRage: { enable?, post?, disable?, copiesEnd?: true, oneOption?: true, cures?, onStart? }`);
    }
  }
  // §298 : un sort lancé à la place d'attaques de l'action Attaquer (Magie de guerre).
  if ( "spellsInAttack" in entry ) {
    const s = entry.spellsInAttack;
    // §652: `minLevel` — Improved War Magic takes a level 1 or 2 spell, not a cantrip.
    if ( !isObject(s) || !Number.isInteger(s.maxLevel) || (s.maxLevel < 0) || (("attacks" in s) && !(Number.isInteger(s.attacks) && (s.attacks > 0)))
      || (("minLevel" in s) && !(Number.isInteger(s.minLevel) && (s.minLevel >= 0) && (s.minLevel <= s.maxLevel)))
      || (("class" in s) && (typeof s.class !== "string")) || !Object.keys(s).every(k => ["minLevel", "maxLevel", "class", "attacks"].includes(k)) ) {
      errors.push(`${at}spellsInAttack: { minLevel?, maxLevel, class?, attacks? }`);
    }
  }
  // §296 : plafond de créatures d'une zone ; réserve de soins ou de PV temporaires à répartir.
  if ( ("zoneMax" in entry) && !(Number.isInteger(entry.zoneMax) && (entry.zoneMax > 0)) ) errors.push(`${at}zoneMax: positive integer`);
  if ( "healPool" in entry ) {
    const h = entry.healPool;
    if ( !isObject(h) || !Array.isArray(h.activities) || !h.activities.length || !h.activities.every(isId)
      || (("cap" in h) && (h.cap !== "halfMax")) || (("temp" in h) && (h.temp !== true)) || (("formula" in h) && (typeof h.formula !== "string"))
      || (("choose" in h) && (h.choose !== true))
      || !Object.keys(h).every(k => ["activities", "cap", "temp", "formula", "choose"].includes(k)) ) {
      errors.push(`${at}healPool: { activities, cap?: "halfMax", temp?: true, formula?, choose?: true }`);
    }
  }
  // Heroes of Faerun F4: after the use of an item, the feature's activities offered (core/items/after-item.mjs).
  if ( "afterItem" in entry ) errors.push(...validateAfterItem(entry.afterItem, at));
  // Heroes of Faerun F6: at the combatant's first Initiative, the feature's activity offered (core/turn/at-initiative.mjs).
  if ( "atInitiative" in entry ) errors.push(...validateAtInitiative(entry.atInitiative, at));
  // Heroes of Faerun F6: the reach of the Help action on an attack (core/turn/help-reach.mjs).
  if ( "helpReach" in entry ) errors.push(...validateHelpReach(entry.helpReach, at));
  // Heroes of Faerun F6: the swap of places a Help action allows (core/turn/help-swap.mjs).
  if ( "helpSwap" in entry ) errors.push(...validateHelpSwap(entry.helpSwap, at));
  if ( "pickTargets" in entry ) {
    const p = entry.pickTargets;
    if ( !isObject(p) ) errors.push(`${at}pickTargets: { activities, radius, units, upgrade? }`);
    else {
      if ( !Array.isArray(p.activities) || !p.activities.length || !p.activities.every(isId) ) errors.push(`${at}pickTargets.activities: a list of activity ids`);
      // §300 : ou une formule de données de jet (Courroux des mers : « @scale.sea.wrath-range »).
      if ( !((Number.isFinite(p.radius) && (p.radius > 0)) || ((typeof p.radius === "string") && p.radius.trim())) ) errors.push(`${at}pickTargets.radius: positive number or formula`);
      if ( !["ft", "m"].includes(p.units) ) errors.push(`${at}pickTargets.units: ft, m`);
      // §431 : ou une liste, la première que le lanceur a l'emporte ; `requires` : un item que le lanceur doit avoir en plus.
      const upgradeOk = u => isObject(u) && (typeof u.item === "string") && u.item && isId(u.activity)
        && (!("requires" in u) || ((typeof u.requires === "string") && u.requires)) && Object.keys(u).every(k => ["item", "activity", "requires"].includes(k));
      if ( ("upgrade" in p) && !(Array.isArray(p.upgrade) ? (p.upgrade.length && p.upgrade.every(upgradeOk)) : upgradeOk(p.upgrade)) ) {
        errors.push(`${at}pickTargets.upgrade: { item: identifier, activity: activity id, requires?: identifier } or a list of them`);
      }
      // §296 : `max` (nombre de créatures), `self` (le lanceur aussi), `check` (qui est coché d'avance), `filter` (« bloodied »).
      if ( ("max" in p) && !((Number.isInteger(p.max) && (p.max > 0)) || ((typeof p.max === "string") && p.max.trim())) ) errors.push(`${at}pickTargets.max: positive integer or formula`);
      if ( ("self" in p) && (p.self !== true) ) errors.push(`${at}pickTargets.self: true or absent`);
      if ( ("check" in p) && !["enemies", "allies"].includes(p.check) ) errors.push(`${at}pickTargets.check: enemies, allies`);
      if ( ("filter" in p) && (p.filter !== "bloodied") ) errors.push(`${at}pickTargets.filter: bloodied`);
      // F6: `sees` — the list shows only the creatures the user sees (Rallying Cry: "creatures you can see").
      if ( ("sees" in p) && (p.sees !== true) ) errors.push(`${at}pickTargets.sees: true or absent`);
      // §438 : `after` — l'activité utilitaire qui manifeste, puis la liste pour l'activité qui suit, autour du lanceur ou des cibles ;
      // `bearers` — aussi autour des créatures qui portent un effet de l'item (l'émanation manifestée sur une autre créature).
      if ( "after" in p ) {
        const a = p.after;
        if ( !isObject(a) || !Object.keys(a).length ) errors.push(`${at}pickTargets.after: { <activity id>: { activity, around } }`);
        else for ( const [id, next] of Object.entries(a) ) {
          if ( !isId(id) || !isObject(next) || !isId(next.activity) || !p.activities?.includes?.(next.activity) || !["self", "targets"].includes(next.around)
            || Object.keys(next).some(k => !["activity", "around"].includes(k)) ) {
            errors.push(`${at}pickTargets.after.${id}: { activity: one of activities, around: self | targets }`);
          }
        }
      }
      if ( ("bearers" in p) && !(isObject(p.bearers) && Number.isFinite(p.bearers.radius) && (p.bearers.radius > 0) && ["ft", "m"].includes(p.bearers.units)
        && Object.keys(p.bearers).every(k => ["radius", "units"].includes(k))) ) errors.push(`${at}pickTargets.bearers: { radius, units }`);
      for ( const key of Object.keys(p) ) if ( !["activities", "radius", "units", "upgrade", "max", "self", "check", "filter", "after", "bearers", "sees"].includes(key) ) errors.push(`${at}pickTargets.${key}: unknown key`);
    }
  }
  // §188 : une activité qui remplace une attaque — tout l'item (`true`) ou certaines activités (l'Huile : le lancer, pas l'étalage).
  if ( ("replacesAttack" in entry) && (entry.replacesAttack !== true)
    && !(Array.isArray(entry.replacesAttack) && entry.replacesAttack.length && entry.replacesAttack.every(isId)) ) {
    errors.push(`${at}replacesAttack: true, or a list of activity ids`);
  }
  // §188 : une zone inflammable — elle s'embrase (feu, flamme) et brûle `rounds` rounds (`seconds` hors combat).
  if ( "flammable" in entry ) {
    const f = entry.flammable;
    const KEYS = ["ground", "damage", "type", "rounds", "seconds", "on", "frees"];
    if ( !isObject(f) ) errors.push(`${at}flammable: { damage, type, rounds, seconds, on, ground?, frees? }`);
    else {
      if ( ("ground" in f) && (f.ground !== true) ) errors.push(`${at}flammable.ground: true or absent`);
      if ( (typeof f.damage !== "string") || !/^(\d+|\d*d\d+)( ?\+ ?\d+)?$/.test(f.damage) ) errors.push(`${at}flammable.damage: a formula ("5", "2d4")`);
      if ( (typeof f.type !== "string") || !f.type ) errors.push(`${at}flammable.type: damage type`);
      if ( !(Number.isInteger(f.rounds) && (f.rounds > 0)) ) errors.push(`${at}flammable.rounds: positive integer`);
      if ( !(Number.isFinite(f.seconds) && (f.seconds > 0)) ) errors.push(`${at}flammable.seconds: positive number`);
      if ( !Array.isArray(f.on) || !f.on.length || !f.on.every(m => ["enter", "turnStart", "turnEnd"].includes(m)) ) errors.push(`${at}flammable.on: enter, turnStart, turnEnd`);
      if ( ("frees" in f) && ((typeof f.frees !== "string") || !f.frees) ) errors.push(`${at}flammable.frees: a condition id`);
      for ( const key of Object.keys(f) ) if ( !KEYS.includes(key) ) errors.push(`${at}flammable.${key}: unknown key`);
    }
  }
  if ( "sneakAttack" in entry ) {
    const s = entry.sneakAttack;
    if ( (s !== true) && !isObject(s) ) errors.push(`${at}sneakAttack: true, or { dice?, anyWeapon?, alwaysVs? }`);
    else if ( isObject(s) ) {
      if ( ("dice" in s) && !/^\d+d\d+$/.test(String(s.dice)) ) errors.push(`${at}sneakAttack.dice: dice ("5d6")`);
      if ( ("anyWeapon" in s) && (s.anyWeapon !== true) ) errors.push(`${at}sneakAttack.anyWeapon: true or absent`);
      if ( ("alwaysVs" in s) && (!Array.isArray(s.alwaysVs) || !s.alwaysVs.every(x => (typeof x === "string") && x)) ) errors.push(`${at}sneakAttack.alwaysVs: list of creature types`);
      for ( const key of Object.keys(s) ) if ( !["dice", "anyWeapon", "alwaysVs"].includes(key) ) errors.push(`${at}sneakAttack.${key}: unknown key`);
    }
  }
  if ( "sneakBonus" in entry ) {
    const b = entry.sneakBonus;
    if ( !isObject(b) || (typeof b.formula !== "string") || !b.formula.trim() ) errors.push(`${at}sneakBonus: { formula, firstRound? }`);
    else {
      if ( ("firstRound" in b) && (b.firstRound !== true) ) errors.push(`${at}sneakBonus.firstRound: true or absent`);
      for ( const key of Object.keys(b) ) if ( !["formula", "firstRound"].includes(key) ) errors.push(`${at}sneakBonus.${key}: unknown key`);
    }
  }
  if ( "cunningStrikes" in entry ) {
    const c = entry.cunningStrikes;
    if ( !isObject(c) || !Object.keys(c).length ) errors.push(`${at}cunningStrikes: { key: { cost, activity?, requires?, sizeAtMost?, withdraw? } }`);
    else for ( const [key, s] of Object.entries(c) ) {
      const here = `${at}cunningStrikes.${key}`;
      if ( !isObject(s) ) { errors.push(`${here}: an object`); continue; }
      if ( !(Number.isInteger(s.cost) && (s.cost > 0)) ) errors.push(`${here}.cost: positive integer (dice)`);
      if ( ("activity" in s) && !isId(s.activity) ) errors.push(`${here}.activity: activity id (16 characters)`);
      if ( ("requires" in s) && ((typeof s.requires !== "string") || !s.requires) ) errors.push(`${here}.requires: item identifier`);
      if ( ("sizeAtMost" in s) && !SIZES.includes(s.sizeAtMost) ) errors.push(`${here}.sizeAtMost: ${SIZES.join(", ")}`);
      if ( ("withdraw" in s) && (s.withdraw !== true) ) errors.push(`${here}.withdraw: true or absent`);
      if ( ("keepsHidden" in s) && (s.keepsHidden !== true) ) errors.push(`${here}.keepsHidden: true or absent`);
      if ( !("activity" in s) && !s.withdraw && !s.keepsHidden ) errors.push(`${here}: an activity, withdraw or keepsHidden`);
      for ( const k of Object.keys(s) ) if ( !["cost", "activity", "requires", "sizeAtMost", "withdraw", "keepsHidden"].includes(k) ) errors.push(`${here}.${k}: unknown key`);
    }
  }
  if ( "movesAfter" in entry ) {
    const m = entry.movesAfter;
    const ok = ((typeof m === "string") && m) || (isObject(m) && (typeof m.item === "string") && m.item
      && (!("disengage" in m) || (typeof m.disengage === "boolean")) && Object.keys(m).every(k => ["item", "disengage"].includes(k)));
    if ( !ok ) errors.push(`${at}movesAfter: item identifier, or { item, disengage? }`);
  }
  for ( const key of ["limitedAction", "noActions", "blink", "oneThingPerTurn", "spellSaveDisadvantage", "noDash"] ) if ( (key in entry) && !isId(entry[key]) ) errors.push(`${at}${key}: effect id (16 characters)`);
  if ( "hpTiers" in entry ) {
    const ok = Array.isArray(entry.hpTiers) && entry.hpTiers.length && entry.hpTiers.every(t => isObject(t)
      && (!("atMost" in t) || Number.isFinite(t.atMost)) && (!("damage" in t) || (t.damage === false))
      && (!("effects" in t) || (Array.isArray(t.effects) && t.effects.every(isId)))
      && (!("statuses" in t) || (Array.isArray(t.statuses) && t.statuses.every(s => typeof s === "string" && s)))
      && (!("zero" in t) || (t.zero === true))
      && (!("activities" in t) || (Array.isArray(t.activities) && t.activities.length && t.activities.every(isId)))
      && Object.keys(t).every(k => ["atMost", "damage", "effects", "statuses", "zero", "activities"].includes(k)));
    if ( !ok ) errors.push(`${at}hpTiers: [{ atMost?: number, damage?: false, effects?: [effect ids], statuses?: [conditions], zero?: true, activities?: [activity ids] }]`);
  }
  if ( ("endsCurses" in entry) && !(Array.isArray(entry.endsCurses) && entry.endsCurses.length && entry.endsCurses.every(s => typeof s === "string" && s)) ) errors.push(`${at}endsCurses: item identifiers`);
  if ( ("tempHpPool" in entry) && !(Number.isFinite(entry.tempHpPool) && (entry.tempHpPool > 0)) ) errors.push(`${at}tempHpPool: positive number`);
  if ( ("revivesFull" in entry) && (entry.revivesFull !== true) ) errors.push(`${at}revivesFull: true or absent`);
  if ( ("standsWithReaction" in entry) && ![true, "moving"].includes(entry.standsWithReaction) ) errors.push(`${at}standsWithReaction: true, "moving" (only a creature with a Speed) or absent`);
  if ( ("pointWall" in entry) && (entry.pointWall !== false) ) errors.push(`${at}pointWall: false or absent`);
  if ( ("cellWall" in entry) && (entry.cellWall !== true) ) errors.push(`${at}cellWall: true or absent`);
  if ( "coverThrough" in entry ) {
    const c = entry.coverThrough;
    const degree = isObject(c) ? c.degree : c;
    if ( !["half", "threeQuarters", "total"].includes(degree)
      || (isObject(c) && !(Object.keys(c).every(k => ["degree", "against"].includes(k)) && (!("against" in c) || (c.against === "rangedWeapon")))) ) {
      errors.push(`${at}coverThrough: "half", "threeQuarters", "total", or { degree, against: "rangedWeapon" }`);
    }
  }
  if ( ("thinWall" in entry) && (entry.thinWall !== true) ) errors.push(`${at}thinWall: true or absent`);
  if ( "wallAura" in entry ) {
    const a = entry.wallAura;
    if ( !(isObject(a) && (typeof a.distance === "number") && (a.distance > 0) && (typeof a.units === "string") && isId(a.activity)
      && Array.isArray(a.on) && a.on.length && a.on.every(m => ["enter", "turnStart", "turnEnd"].includes(m))
      && Object.keys(a).every(k => ["distance", "units", "activity", "on"].includes(k))) ) {
      errors.push(`${at}wallAura: { distance, units, activity, on: [enter|turnStart|turnEnd] }`);
    }
  }
  if ( ("wallSide" in entry) && !(isObject(entry.wallSide) && (typeof entry.wallSide.distance === "number") && (entry.wallSide.distance > 0)
    && (typeof entry.wallSide.units === "string") && Object.keys(entry.wallSide).every(k => ["distance", "units"].includes(k))) ) errors.push(`${at}wallSide: { distance: number > 0, units }`);
  if ( ("walls" in entry) && !(isObject(entry.walls) && (!("move" in entry.walls) || (entry.walls.move === false)) && (!("sight" in entry.walls) || (entry.walls.sight === true))
    && (!("activities" in entry.walls) || (Array.isArray(entry.walls.activities) && entry.walls.activities.every(isId)))
    && (!("ethereal" in entry.walls) || (entry.walls.ethereal === true))
    && Object.keys(entry.walls).every(k => ["move", "sight", "activities", "ethereal"].includes(k))) ) errors.push(`${at}walls: { move?: false, sight?: true, activities?: [activity ids], ethereal?: true }`);
  if ( ("globe" in entry) && !(isObject(entry.globe) && Number.isFinite(entry.globe.radius) && (entry.globe.radius > 0) && (typeof entry.globe.units === "string")
    && Number.isInteger(entry.globe.maxLevel) && (!("everywhere" in entry.globe) || (entry.globe.everywhere === true))
    && Object.keys(entry.globe).every(k => ["radius", "units", "maxLevel", "everywhere"].includes(k))) ) errors.push(`${at}globe: { radius > 0, units, maxLevel, everywhere? }`);
  if ( ("recastCost" in entry) && !["bonus", "action"].includes(entry.recastCost) ) errors.push(`${at}recastCost: bonus | action`);
  if ( ("levitate" in entry) && !(isObject(entry.levitate) && isId(entry.levitate.effect) && Number.isFinite(entry.levitate.height) && (typeof entry.levitate.units === "string")) ) errors.push(`${at}levitate: { effect, height, units }`);
  if ( ("prismatic" in entry) && !(isObject(entry.prismatic) && isId(entry.prismatic.indigo) && isId(entry.prismatic.violet)
    && (!("all" in entry.prismatic) || (entry.prismatic.all === true))
    && (!("activities" in entry.prismatic) || (Array.isArray(entry.prismatic.activities) && entry.prismatic.activities.every(isId)))
    && Object.keys(entry.prismatic).every(k => ["indigo", "violet", "all", "activities"].includes(k))) ) errors.push(`${at}prismatic: { indigo, violet, all?, activities? } (effect / activity ids)`);
  if ( ("barrier" in entry) && !(isObject(entry.barrier) && Number.isFinite(entry.barrier.radius) && (entry.barrier.radius > 0) && (typeof entry.barrier.units === "string")
    && ["exceptTypes", "onlyTypes"].every(k => !(k in entry.barrier) || (Array.isArray(entry.barrier[k]) && entry.barrier[k].every(t => CREATURE_TYPES.includes(t))))
    && (!("shields" in entry.barrier) || (entry.barrier.shields === true)) && (!("endsOnContact" in entry.barrier) || (entry.barrier.endsOnContact === true))
    && Object.keys(entry.barrier).every(k => ["radius", "units", "exceptTypes", "onlyTypes", "shields", "endsOnContact"].includes(k))) ) {
    errors.push(`${at}barrier: { radius > 0, units, exceptTypes?, onlyTypes?, shields?, endsOnContact? }`);
  }
  // §364 : alerte MJ — à l'utilisation, ce que le MJ doit gérer : une clé de traduction (`DND5ECOMBAT.AlerteMJ.<key>`) ou un texte.
  if ( "gmAlert" in entry ) {
    const ok = r => isObject(r) && ((("key" in r) && /^[A-Za-z0-9]+$/.test(r.key ?? "") && !("text" in r)) || ((typeof r.text === "string") && r.text.trim() && !("key" in r)))
      && (!("activities" in r) || (Array.isArray(r.activities) && r.activities.length && r.activities.every(isId)))
      && Object.keys(r).every(k => ["key", "text", "activities"].includes(k));
    const list = [entry.gmAlert].flat();
    if ( !list.length || !list.every(ok) ) errors.push(`${at}gmAlert: { key | text, activities? } or a list of them`);
  }
  // O9h : un enduit d'arme (Poison standard) — l'activité qui enduit, celle qui porte les dés, les types de dégâts qui le délivrent.
  if ( "coats" in entry ) {
    const c = entry.coats;
    const ok = isObject(c) && isId(c.activity) && isId(c.damage) && Array.isArray(c.damageTypes) && c.damageTypes.length
      && c.damageTypes.every(t => (typeof t === "string") && /^[a-z]+$/.test(t)) && Number.isInteger(c.seconds) && (c.seconds > 0)
      && (!("ammunition" in c) || (Number.isInteger(c.ammunition) && (c.ammunition > 0)))
      && Object.keys(c).every(k => ["activity", "damage", "damageTypes", "seconds", "ammunition"].includes(k));
    if ( !ok ) errors.push(`${at}coats: { activity, damage (activity ids), damageTypes, seconds, ammunition? }`);
  }
  // O9h : la durée des sorts que l'objet fait lancer (Huile d'insaisissabilité : 8 heures).
  if ( ("castDuration" in entry) && !(isObject(entry.castDuration) && Number.isInteger(entry.castDuration.seconds) && (entry.castDuration.seconds > 0)
    && (Object.keys(entry.castDuration).length === 1)) ) errors.push(`${at}castDuration: { seconds }`);
  // O9h : après certaines activités, une chance que l'objet se retourne contre son porteur (Cor de dévastation : 20 %).
  if ( "backfire" in entry ) {
    const b = entry.backfire;
    const ok = isObject(b) && Array.isArray(b.after) && b.after.length && b.after.every(isId) && Number.isInteger(b.chance) && (b.chance > 0) && (b.chance <= 100)
      && isId(b.activity) && (!("destroys" in b) || (b.destroys === true))
      && Object.keys(b).every(k => ["after", "chance", "activity", "destroys"].includes(k));
    if ( !ok ) errors.push(`${at}backfire: { after (activity ids), chance 1–100, activity, destroys? }`);
  }
  if ( ("saveDisadvantageFor" in entry) && !(Array.isArray(entry.saveDisadvantageFor) && entry.saveDisadvantageFor.length
    && entry.saveDisadvantageFor.every(t => CREATURE_TYPES.includes(t))) ) errors.push(`${at}saveDisadvantageFor: creature types (${CREATURE_TYPES.join(", ")})`);
  if ( "effectEnds" in entry ) {
    const e = entry.effectEnds;
    if ( !isObject(e) || !Object.keys(e).length ) errors.push(`${at}effectEnds: { effect id: ${EFFECT_ENDS.join(" | ")} }`);
    else for ( const [id, when] of Object.entries(e) ) {
      // §594: `mark:<name>` — the engine's mark of that name placed by the item (step `mark`).
      if ( !isId(id) && !STATUS_REFERENCE.test(id) && !/^mark:[a-z0-9-]+$/.test(id) ) errors.push(`${at}effectEnds.${id}: effect id (16 characters), status:<condition> or mark:<name>`);
      if ( !EFFECT_ENDS.includes(when) ) errors.push(`${at}effectEnds.${id}: ${EFFECT_ENDS.join(", ")}`);
    }
  }
  if ( "actionEnds" in entry ) {
    const e = entry.actionEnds;
    if ( !isObject(e) || !Object.keys(e).length ) errors.push(`${at}actionEnds: { effect id: { by, roll?, verb? } }`);
    else for ( const [id, rule] of Object.entries(e) ) {
      const ok = (isId(id) || STATUS_REFERENCE.test(id)) && isObject(rule) && ACTION_END_BY.includes(rule.by)
        && (!("roll" in rule) || ACTION_END_ROLLS.includes(rule.roll)) && !((rule.by === "other") && (rule.roll === "save"))
        && (!("verb" in rule) || ACTION_END_VERBS.includes(rule.verb))
        && (!("status" in rule) || ((rule.by === "bearer") && ACTION_END_STATUSES.includes(rule.status)))
        && (!("spell" in rule) || (rule.spell === true)) && (!("turnStart" in rule) || ((rule.turnStart === true) && (rule.by === "bearer")))
        && Object.keys(rule).every(k => ["by", "roll", "verb", "status", "spell", "turnStart"].includes(k));
      if ( !ok ) errors.push(`${at}actionEnds.${id}: { by: ${ACTION_END_BY.join(" | ")}, roll?: ${ACTION_END_ROLLS.join(" | ")} (not "save" for "other"), verb?: ${ACTION_END_VERBS.join(" | ")}, status?: ${ACTION_END_STATUSES.join(" | ")} (bearer) }`);
    }
  }
  if ( "effectThen" in entry ) {
    const e = entry.effectThen;
    if ( !isObject(e) || !Object.keys(e).length ) errors.push(`${at}effectThen: { effect id: effect id }`);
    else for ( const [id, next] of Object.entries(e) ) {
      if ( !isId(id) || !isId(next) || (id === next) ) errors.push(`${at}effectThen.${id}: two distinct effect ids (16 characters)`);
    }
  }
  // §164 : `ranged` (après un coup à distance), `burst` (la sauvegarde aussi autour de la cible), `damage` facultatif avec `save`.
  if ( ("smite" in entry) && !(isObject(entry.smite) && (isId(entry.smite.damage) || (!("damage" in entry.smite) && isId(entry.smite.save)))
    && ["fiends", "save", "effect"].every(k => !(k in entry.smite) || isId(entry.smite[k]))
    && (!("ranged" in entry.smite) || (entry.smite.ranged === true))
    && (!("saveAtMostHp" in entry.smite) || (Number.isInteger(entry.smite.saveAtMostHp) && (entry.smite.saveAtMostHp > 0)))
    && (!("burst" in entry.smite) || (isObject(entry.smite.burst) && Number.isFinite(entry.smite.burst.radius) && (typeof entry.smite.burst.units === "string")))
    && (!("replaces" in entry.smite) || (entry.smite.replaces === true))
    && (!("onMiss" in entry.smite) || (entry.smite.onMiss === "half"))
    && (!("blast" in entry.smite) || (isObject(entry.smite.blast) && isId(entry.smite.blast.activity) && Number.isFinite(entry.smite.blast.radius)
      && (entry.smite.blast.radius > 0) && (typeof entry.smite.blast.units === "string") && (typeof entry.smite.blast.ability === "string")
      && Object.keys(entry.smite.blast).every(k => ["activity", "radius", "units", "ability"].includes(k))))
    && Object.keys(entry.smite).every(k => ["damage", "fiends", "save", "effect", "ranged", "any", "burst", "saveAtMostHp", "replaces", "onMiss", "blast"].includes(k))) ) errors.push(`${at}smite: { damage, fiends?, save?, effect?, ranged?, any?, burst?, replaces?, onMiss?: "half", blast?: { activity, radius, units, ability } } (activity ids, effect id)`);
  // Sorcellerie incarnée, Apothéose arcanique : tant qu'un effet de l'item `whileEffect` est sur le lanceur, `limit` options par
  // sort au lieu d'une, ou une option sans dépense à chacun de ses tours (`freePerTurn`) — core/characters/metamagic-rules.mjs.
  if ( ("metamagicRules" in entry) && !(isObject(entry.metamagicRules) && (typeof entry.metamagicRules.whileEffect === "string")
    && !!entry.metamagicRules.whileEffect && (("limit" in entry.metamagicRules) || ("freePerTurn" in entry.metamagicRules))
    && (!("limit" in entry.metamagicRules) || (Number.isInteger(entry.metamagicRules.limit) && (entry.metamagicRules.limit >= 2)))
    && (!("freePerTurn" in entry.metamagicRules) || (entry.metamagicRules.freePerTurn === true))
    && Object.keys(entry.metamagicRules).every(k => ["whileEffect", "limit", "freePerTurn"].includes(k))) ) {
    errors.push(`${at}metamagicRules: { whileEffect: identifier, limit?: integer ≥ 2, freePerTurn?: true }`);
  }
  // Surcharge : les dégâts maximaux d'un sort lancé avec un emplacement de niveau `maxLevel` au plus (`class` : seulement un sort
  // de cette classe), et le contrecoup en d`die` (core/characters/overchannel.mjs).
  if ( ("overchannel" in entry) && !(isObject(entry.overchannel) && Number.isInteger(entry.overchannel.maxLevel)
    && (entry.overchannel.maxLevel >= 1) && Number.isInteger(entry.overchannel.die) && (entry.overchannel.die >= 2)
    && (!("class" in entry.overchannel) || ((typeof entry.overchannel.class === "string") && !!entry.overchannel.class))
    && Object.keys(entry.overchannel).every(k => ["maxLevel", "die", "class"].includes(k))) ) {
    errors.push(`${at}overchannel: { maxLevel: integer ≥ 1, die: faces, class?: identifier }`);
  }
  // Intervention divine : l'activité retient un lancement sans emplacement, « dans la même action », pour le sort suivant de
  // niveau `maxLevel` au plus (`class` : seulement un sort de cette classe) — core/characters/free-cast.mjs.
  if ( "freeCast" in entry ) errors.push(...freeCastErrors(entry.freeCast, at));
  // F5 brick 5: a failed save against one of my named spells, an option as such a spell is cast (core/spells/spell-save-rules.mjs).
  if ( "onSpellSave" in entry ) errors.push(...onSpellSaveErrors(entry.onSpellSave, at));
  if ( "castOption" in entry ) errors.push(...castOptionErrors(entry.castOption, at));
  if ( ("metamagic" in entry) && !(isObject(entry.metamagic) && isId(entry.metamagic.activity) && METAMAGIC_KINDS.includes(entry.metamagic.kind)
    && Object.keys(entry.metamagic).every(k => ["activity", "kind"].includes(k))) ) errors.push(`${at}metamagic: { activity, kind: ${METAMAGIC_KINDS.join(" | ")} }`);
  // Relevé des trous : `reroll` — sans activité, le d20 relancé avec ce bonus, le nouveau jet imposé, une fois par effet de `during`.
  // §280 : ou, avec une activité qui le paie, le d20 relancé (bonus facultatif), le nouveau jet imposé (Inébranlable) ; `failRefund` : le
  // test encore raté rend ce que l'activité a coûté, et l'item perd une utilisation (Fanfaronnade).
  // `spellAttack: true` — seulement le jet d'attaque d'un sort (Sort chercheur) ; ne vaut qu'avec `on: ["attack"]`.
  if ( isObject(entry.rollBonus) && ("spellAttack" in entry.rollBonus)
    && !((entry.rollBonus.spellAttack === true) && Array.isArray(entry.rollBonus.on) && entry.rollBonus.on.includes("attack")) ) {
    errors.push(`${at}rollBonus.spellAttack: true, with on: ["attack"]`);
  }
  const reroll = entry.rollBonus?.reroll;
  const paid = isId(entry.rollBonus?.activity);
  // `sets` : le d20 prend cette valeur au lieu d'être relancé (Coup de chance), payé par une activité, sans Avantage.
  const rerollKeys = ["bonus", "during", "advantage", "sets", "natural"];
  const rerollOk = (reroll === undefined) || (isObject(reroll) && Object.keys(reroll).every(k => rerollKeys.includes(k))
    && (!("advantage" in reroll) || ((reroll.advantage === true) && paid))
    && (!("sets" in reroll) || (Number.isInteger(reroll.sets) && (reroll.sets >= 1) && (reroll.sets <= 20) && paid
      && !("advantage" in reroll)))
    && (!("natural" in reroll) || (Number.isInteger(reroll.natural) && (reroll.natural >= 1) && (reroll.natural <= 20) && paid
      && !("sets" in reroll)))
    && (!("bonus" in reroll) || ((typeof reroll.bonus === "string") && !!reroll.bonus.trim()))
    && (paid ? !("during" in reroll) : ((typeof reroll.bonus === "string") && (typeof reroll.during === "string") && !!reroll.during)));
  // Arcana Unleashed lot 5 (F3): `magic` (a save against magic), `withItem` (an attack with this item), `others` (another creature's
  // roll, within range), `then` (an activity of the item once the roll succeeds).
  if ( isObject(entry.rollBonus) ) {
    const rb = entry.rollBonus;
    if ( ("magic" in rb) && !((rb.magic === true) && Array.isArray(rb.on) && rb.on.includes("save")) ) errors.push(`${at}rollBonus.magic: true, with on: ["save"]`);
    if ( ("withItem" in rb) && !((rb.withItem === true) && Array.isArray(rb.on) && rb.on.includes("attack")) ) errors.push(`${at}rollBonus.withItem: true, with on: ["attack"]`);
    // Heroes of Faerun F5 brick 4: `others.aura` — the reach of one of the bearer's auras instead of a range (core/rolls/roll-bonus-help.mjs).
    if ( ("others" in rb) && !(othersShapeOk(rb.others) && isId(rb.activity)
      && Array.isArray(rb.on) && rb.on.every(k => ["save", "check", "attack", "concentration"].includes(k))) ) {
      errors.push(`${at}rollBonus.others: { range, units, allies?: true } or { aura, allies?: true }, with an activity, on save / check / attack / concentration only`);
    }
    errors.push(...helpRuleErrors(rb, at));
    if ( ("then" in rb) && !(isId(rb.then) && isId(rb.activity)) ) errors.push(`${at}rollBonus.then: activity id (16 characters), with an activity`);
    // Arcana bench C3: `destroys` — the item is removed once the activity has spent its last use (Lucky Foot).
    if ( ("destroys" in rb) && !((rb.destroys === true) && isId(rb.activity)) ) errors.push(`${at}rollBonus.destroys: true, with an activity`);
    // #354: the dice the rule adds when its activity carries no roll — never with what replaces the die (`luck`, `succeed`, `reroll`).
    if ( ("formula" in rb) && !((typeof rb.formula === "string") && rb.formula.trim() && isId(rb.activity) && !rb.luck && !rb.succeed && !rb.reroll) ) {
      errors.push(`${at}rollBonus.formula: a roll formula ("2d4"), with an activity, without luck, succeed or reroll`);
    }
  }
  const refundOk = !isObject(entry.rollBonus) || !("failRefund" in entry.rollBonus) || ((entry.rollBonus.failRefund === true) && paid && !reroll && !entry.rollBonus.luck);
  if ( ("rollBonus" in entry) && !(isObject(entry.rollBonus) && (paid || (!!reroll && !("activity" in entry.rollBonus)))
    && rerollOk && refundOk && Array.isArray(entry.rollBonus.on)
    && entry.rollBonus.on.length && entry.rollBonus.on.every(k => ROLL_BONUS_ON.includes(k))
    && ["skills", "statuses"].every(key => !(key in entry.rollBonus) || (Array.isArray(entry.rollBonus[key]) && entry.rollBonus[key].length && entry.rollBonus[key].every(k => (typeof k === "string") && k)))
    && (!("luck" in entry.rollBonus) || (entry.rollBonus.luck === true))
    && (!("succeed" in entry.rollBonus) || (entry.rollBonus.succeed === true))
    && (!("abilities" in entry.rollBonus) || (Array.isArray(entry.rollBonus.abilities) && entry.rollBonus.abilities.length && entry.rollBonus.abilities.every(a => (typeof a === "string") && a)))
    && Object.keys(entry.rollBonus).every(k => ["activity", "on", "skills", "statuses", "luck", "succeed", "abilities", "reroll", "failRefund", "spellAttack", "magic", "withItem", "others", "then", "destroys", "formula", "reaction", "includeSelf", "whileEffect"].includes(k))) ) errors.push(`${at}rollBonus: { activity (or reroll: { bonus, during }), on: [${ROLL_BONUS_ON.join(" | ")}], skills?, statuses?, luck?: true, succeed?: true, abilities?, reroll?: { bonus?, advantage?: true, sets?: 1–20 }, failRefund?: true }`);
  // Utilisation d'objets magiques : un d`die` à chaque propriété d'objet magique qui dépense des charges ; à `on` ou plus, elles
  // ne sont pas dépensées (core/characters/charges.mjs).
  if ( ("savesCharges" in entry) && !(isObject(entry.savesCharges) && Number.isInteger(entry.savesCharges.die)
    && (entry.savesCharges.die >= 2) && Number.isInteger(entry.savesCharges.on) && (entry.savesCharges.on >= 1)
    && (entry.savesCharges.on <= entry.savesCharges.die)
    && Object.keys(entry.savesCharges).every(k => ["die", "on"].includes(k))) ) {
    errors.push(`${at}savesCharges: { die: faces, on: lowest roll that keeps the charges }`);
  }
  if ( ("transpose" in entry) && !(isObject(entry.transpose) && (typeof entry.transpose.summon === "string") && entry.transpose.summon
    && Object.keys(entry.transpose).every(k => k === "summon")) ) errors.push(`${at}transpose: { summon } (identifier of the summoning item)`);
  // Incantation puissante (Frappes bénies améliorées) : après un sort mineur de `class` qui a infligé des dégâts, `tempHp` points
  // de vie temporaires au lanceur ou à une créature de son camp à `range` ; `requires` : l'option choisie (core/characters/vitality.mjs).
  if ( "cantripVitality" in entry ) {
    const v = entry.cantripVitality;
    const ok = isObject(v) && (typeof v.class === "string") && !!v.class && (typeof v.tempHp === "string") && !!v.tempHp.trim()
      && isObject(v.range) && Number.isFinite(v.range.value) && (v.range.value > 0)
      && (typeof v.range.units === "string") && !!v.range.units
      && (!("requires" in v) || (Array.isArray(v.requires) && v.requires.length
        && v.requires.every(id => (typeof id === "string") && !!id)))
      && Object.keys(v).every(k => ["class", "tempHp", "range", "requires"].includes(k));
    if ( !ok ) errors.push(`${at}cantripVitality: { class, tempHp: formula, range: { value, units }, requires?: [identifiers] }`);
  }
  if ( ("portent" in entry) && !(isObject(entry.portent) && Number.isInteger(entry.portent.dice) && (entry.portent.dice > 0)
    && Object.keys(entry.portent).every(k => k === "dice")) ) errors.push(`${at}portent: { dice } (positive integer)`);
  // Proie supérieure du chasseur : après des dégâts à une créature portant un effet de l'item `mark` du porteur, une fois par tour,
  // `formula` de `damageType` à une autre créature vue à `range` de la première (core/characters/mark-splash.mjs).
  if ( "markSplash" in entry ) {
    const m = entry.markSplash;
    const ok = isObject(m) && (typeof m.mark === "string") && !!m.mark && (typeof m.formula === "string") && !!m.formula.trim()
      && (typeof m.damageType === "string") && !!m.damageType && isObject(m.range) && Number.isFinite(m.range.value)
      && (m.range.value > 0) && (typeof m.range.units === "string") && !!m.range.units
      && (!("upgrades" in m) || (Array.isArray(m.upgrades) && m.upgrades.length && m.upgrades.every(u => isObject(u)
        && (typeof u.feature === "string") && !!u.feature && (typeof u.formula === "string") && !!u.formula.trim())))
      && Object.keys(m).every(k => ["mark", "formula", "damageType", "range", "upgrades"].includes(k));
    if ( !ok ) {
      errors.push(`${at}markSplash: { mark: identifier, formula, damageType, range: { value, units },`
        + " upgrades?: [{ feature, formula }] }");
    }
  }
  // Paume vibratoire : un effet de l'item qu'une seule créature porte à la fois (`single`), et que l'activité `endedBy` fait cesser
  // une fois résolue (core/characters/held-effect.mjs).
  if ( ("heldEffect" in entry) && !(isObject(entry.heldEffect) && isId(entry.heldEffect.effect)
    && (!("single" in entry.heldEffect) || (entry.heldEffect.single === true))
    && (!("endedBy" in entry.heldEffect) || isId(entry.heldEffect.endedBy))
    && (("single" in entry.heldEffect) || ("endedBy" in entry.heldEffect))
    && Object.keys(entry.heldEffect).every(k => ["effect", "single", "endedBy"].includes(k))) ) {
    errors.push(`${at}heldEffect: { effect: id, single?: true, endedBy?: activity id }`);
  }
  if ( ("hitRider" in entry) && !(Array.isArray(entry.hitRider)
    ? (entry.hitRider.length > 1) && entry.hitRider.every(r => validRider(r) && isId(r.name))
    : validRider(entry.hitRider)) ) {
    errors.push(`${at}hitRider: { damage?, effect?, status?, sizeAtMost?, slot?: "pact", weapon?, oncePerTurn?: true | shared key, save?, item?, pays?, weaponDamage?: true, push?: { distance, units }, unarmed?: true, melee?: true, shield?: true, damageType?, sizeAbove?, formula?, weapons?: [weapon kinds], perTurn?: { count, while }, ammunition?: true }, or a list of at least two such options, each with name (activity id)`);
  }
  // §373 : après un coup, des activités d'un item (Agripper, Pousser de l'Attaque à mains nues) proposées gratuitement contre la cible.
  if ( "hitFollowUp" in entry ) {
    const f = entry.hitFollowUp;
    const ok = isObject(f) && Object.keys(f).every(k => ["use", "choose", "weapons"].includes(k))
      && Array.isArray(f.use) && f.use.length && f.use.every(u => isObject(u) && (typeof u.item === "string") && !!u.item && isId(u.activity)
        && (Object.keys(u).length === 2))
      && (!("choose" in f) || (Number.isInteger(f.choose) && (f.choose >= 1)))
      && (!("weapons" in f) || (Array.isArray(f.weapons) && f.weapons.length && f.weapons.every(k => WEAPON_KINDS.includes(k))));
    if ( !ok ) errors.push(`${at}hitFollowUp: { use: [{ item: identifier, activity: id }], choose?: integer ≥ 1, weapons?: [weapon kinds] }`);
  }
  // §438 : une activité, ou une liste (le Déluge « Heightened » du Manuel 3.0.0).
  if ( ("flurry" in entry) && !(isObject(entry.flurry) && (isId(entry.flurry.activity) || (Array.isArray(entry.flurry.activity) && entry.flurry.activity.length && entry.flurry.activity.every(isId))) && Number.isInteger(entry.flurry.strikes) && (entry.flurry.strikes > 0)
    && (!("weapons" in entry.flurry) || (typeof entry.flurry.weapons === "boolean"))
    && Object.keys(entry.flurry).every(k => ["activity", "strikes", "weapons"].includes(k))) ) {
    errors.push(`${at}flurry: { activity, strikes, weapons? }`);
  }
  if ( ("stunningStrike" in entry) && !(isObject(entry.stunningStrike) && isId(entry.stunningStrike.activity) && (typeof entry.stunningStrike.focus === "string")) ) {
    errors.push(`${at}stunningStrike: { activity, focus }`);
  }
  if ( ("openHand" in entry) && !(isObject(entry.openHand) && Object.keys(entry.openHand).length && Object.values(entry.openHand).every(isId)) ) {
    errors.push(`${at}openHand: { key: activity id }`);
  }
  if ( ("byWounds" in entry) && !(isObject(entry.byWounds) && isId(entry.byWounds.healthy) && isId(entry.byWounds.wounded)
    && (Object.keys(entry.byWounds).length === 2)) ) errors.push(`${at}byWounds: { healthy, wounded } (activity ids)`);
  if ( ("rage" in entry) && !(isObject(entry.rage) && isId(entry.rage.effect) && (Object.keys(entry.rage).length === 1)) ) errors.push(`${at}rage: { effect } (effect id)`);
  if ( ("relentless" in entry) && !(isObject(entry.relentless) && isId(entry.relentless.activity) && (Object.keys(entry.relentless).length === 1)) ) {
    errors.push(`${at}relentless: { activity } (activity id)`);
  }
  if ( ("thrownDamage" in entry) && !(Number.isInteger(entry.thrownDamage) && (entry.thrownDamage > 0)) ) errors.push(`${at}thrownDamage: positive integer`);
  if ( ("cunningStrikeMax" in entry) && !(Number.isInteger(entry.cunningStrikeMax) && (entry.cunningStrikeMax >= 1)) ) {
    errors.push(`${at}cunningStrikeMax: integer ≥ 1`);
  }
}

/** Une faveur au toucher (`hitRider`), seule ou dans une liste (§372). */
function validRider(r) {
  return isObject(r) && Object.keys(r).length
    && Object.keys(r).every(k => ["damage", "effect", "status", "sizeAtMost", "slot", "weapon", "oncePerTurn", "save", "item", "pays", "cost", "weaponDamage", "whileActive", "push", "unarmed", "melee", "shield", "damageType", "sizeAbove", "name", "formula", "weapons", "perTurn", "ammunition", "boosted"].includes(k))
    && ["melee", "shield"].every(k => !(k in r) || (r[k] === true))
    && (!("damageType" in r) || ((typeof r.damageType === "string") && !!r.damageType))
    && (!("sizeAbove" in r) || (Number.isInteger(r.sizeAbove) && (r.sizeAbove >= 0)))
    && (!("unarmed" in r) || (r.unarmed === true))
    && (!("push" in r) || (isObject(r.push) && Number.isFinite(r.push.distance) && (r.push.distance > 0)
      && (typeof r.push.units === "string") && !!r.push.units && Object.keys(r.push).every(k => ["distance", "units"].includes(k))))
    && (!("whileActive" in r) || (r.whileActive === true))
    && (!("pays" in r) || ((typeof r.pays === "string") && !!r.pays && !("slot" in r)))
    && (!("cost" in r) || (Number.isInteger(r.cost) && (r.cost >= 2) && ("pays" in r)))
    && (!("weaponDamage" in r) || (r.weaponDamage === true))
    && (!("slot" in r) || (r.slot === "pact"))
    && (!("weapon" in r) || (typeof r.weapon === "string"))
    // Arcana lot 6: `oncePerTurn` may name a mark shared by several items (Arcane Shot); `ammunition` — an attack that fires it.
    && (!("oncePerTurn" in r) || (r.oncePerTurn === true) || ((typeof r.oncePerTurn === "string") && !!r.oncePerTurn))
    && (!("ammunition" in r) || (r.ammunition === true))
    // Faerun F8 (Fairy Trickster): `boosted` — the option of the ability the item's own Ability Score Improvement raised.
    && (!("boosted" in r) || ["str", "dex", "con", "int", "wis", "cha"].includes(r.boosted))
    && ["damage", "effect", "save"].every(k => !(k in r) || isId(r[k]))
    && (!("item" in r) || (typeof r.item === "string"))
    && (!("status" in r) || (typeof r.status === "string"))
    && (!("sizeAtMost" in r) || SIZES.includes(r.sizeAtMost))
    // §372 : une option parmi plusieurs (liste) — son nom (une activité de l'item), ses dés propres, les genres d'arme, la limite par tour
    // relevée tant qu'un effet d'un autre item est porté.
    && (!("name" in r) || isId(r.name))
    && (!("formula" in r) || ((typeof r.formula === "string") && !!r.formula.trim()))
    && (!("weapons" in r) || (Array.isArray(r.weapons) && r.weapons.length && r.weapons.every(k => WEAPON_KINDS.includes(k))))
    && (!("perTurn" in r) || (isObject(r.perTurn) && Number.isInteger(r.perTurn.count) && (r.perTurn.count > 1) && (typeof r.perTurn.while === "string")
      && !!r.perTurn.while && Object.keys(r.perTurn).every(k => ["count", "while"].includes(k)) && !!r.oncePerTurn));
}
