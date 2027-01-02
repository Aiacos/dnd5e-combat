/**
 * Validators of the objects of an entry that have their own shape: summon, absorption, teleportation, targets, choice,
 * light, carried source, Emanation. Pure functions, no dependency on Foundry.
 */

import { CREATURE_TYPES } from "../engine/eligibility.mjs";
import { EMANATION_AFFECTS, EMANATION_MOMENTS } from "../monsters/emanation.mjs";
import { LIGHT_ON } from "../vision/light.mjs";
import { unknownFacts } from "../engine/triggers.mjs";
import { CHOICE_EFFECTS, PILOT_COSTS, PILOT_ON_CAST, PULSE_MOMENTS } from "./enums.mjs";
import { isId, isObject } from "./shared.mjs";
export function validateSummon(summon, at, errors) {
  if ( !isObject(summon) || !["after", "own", "none"].includes(summon.initiative) ) return errors.push(`${at}.initiative: "after", "own" or "none"`);
  if ( ("endsSpell" in summon) && (summon.endsSpell !== true) ) errors.push(`${at}.endsSpell: true or absent`);
  // `untargeted`: accepted for the tables already written, read nowhere (§394: a summon is only targeted on `targetedSummon`).
  for ( const flag of ["endsAtZero", "vanishesAtZero", "mimic", "endsIfIncapacitated", "castFrom", "familiar", "replaces", "vanishesWithCaster", "endsOnLongRest", "hostile", "untargeted", "wakes"] ) {
    if ( (flag in summon) && (summon[flag] !== true) ) errors.push(`${at}.${flag}: true or absent`);
  }
  // §385 / §387: `chooseCount` — true (the profile's `count`) or a formula ("@item.level * 2 - 5": Animate Dead).
  if ( ("chooseCount" in summon) && (summon.chooseCount !== true) && !((typeof summon.chooseCount === "string") && summon.chooseCount.trim()) ) {
    errors.push(`${at}.chooseCount: true or a count formula`);
  }
  if ( ("vanishesWhenHurt" in summon) && (summon.vanishesWhenHurt !== true) ) errors.push(`${at}.vanishesWhenHurt: true or absent`);
  if ( ("vanishesAfterDamage" in summon) && !(Number.isInteger(summon.vanishesAfterDamage) && (summon.vanishesAfterDamage > 0)) ) {
    errors.push(`${at}.vanishesAfterDamage: a positive whole number`);
  }
  if ( "lasts" in summon ) {
    const l = summon.lasts;
    if ( !isObject(l) || !["string", "number"].includes(typeof l.value) || (String(l.value).trim() === "")
      || (typeof l.units !== "string") || !l.units ) errors.push(`${at}.lasts: { value, units }`);
  }
  if ( "pulse" in summon ) {
    const u = summon.pulse;
    if ( !isObject(u) ) errors.push(`${at}.pulse: an object`);
    else {
      const named = s => (typeof s === "string") && !!s;
      if ( !(named(u.item) || (Array.isArray(u.item) && u.item.length && u.item.every(named))) ) errors.push(`${at}.pulse.item: item identifier required`);
      if ( !(Number.isFinite(u.radius) && (u.radius > 0)) ) errors.push(`${at}.pulse.radius: positive number`);
      if ( (typeof u.units !== "string") || !u.units ) errors.push(`${at}.pulse.units: unit required`);
      if ( ("on" in u) && (!Array.isArray(u.on) || !u.on.length || !u.on.every(m => PULSE_MOMENTS.includes(m))) ) errors.push(`${at}.pulse.on: ${PULSE_MOMENTS.join(", ")}`);
      if ( ("affects" in u) && !["any", "enemy"].includes(u.affects) ) errors.push(`${at}.pulse.affects: any, enemy`);
      if ( ("seenBy" in u) && (u.seenBy !== "caster") ) errors.push(`${at}.pulse.seenBy: caster`);
      if ( ("stopsOnContact" in u) && (u.stopsOnContact !== true) ) errors.push(`${at}.pulse.stopsOnContact: true or absent`);
      for ( const key of Object.keys(u) ) if ( !["item", "radius", "units", "on", "affects", "seenBy", "stopsOnContact"].includes(key) ) errors.push(`${at}.pulse.${key}: unknown key`);
    }
  }
  if ( "pilot" in summon ) {
    const p = summon.pilot;
    if ( !isObject(p) ) errors.push(`${at}.pilot: an object`);
    else {
      if ( !PILOT_COSTS.includes(p.cost) ) errors.push(`${at}.pilot.cost: ${PILOT_COSTS.join(", ")}`);
      if ( !(Number.isFinite(p.distance) && (p.distance >= 0)) ) errors.push(`${at}.pilot.distance: non-negative number`);
      if ( (typeof p.units !== "string") || !p.units ) errors.push(`${at}.pilot.units: unit required`);
      if ( ("onCast" in p) && !PILOT_ON_CAST.includes(p.onCast) ) errors.push(`${at}.pilot.onCast: ${PILOT_ON_CAST.join(", ")}`);
      if ( ("occupies" in p) && (p.occupies !== false) ) errors.push(`${at}.pilot.occupies: false or absent`);
      for ( const flag of ["shared", "leash"] ) if ( (flag in p) && (p[flag] !== true) ) errors.push(`${at}.pilot.${flag}: true or absent`);
      if ( ("uses" in p) && !(Number.isInteger(p.uses) && (p.uses >= 1)) ) errors.push(`${at}.pilot.uses: a whole number, 1 or more`);
      if ( ("moveCost" in p) && !PILOT_COSTS.includes(p.moveCost) ) errors.push(`${at}.pilot.moveCost: ${PILOT_COSTS.join(", ")}`);
      if ( ("bonusWith" in p) && ((typeof p.bonusWith !== "string") || !p.bonusWith) ) errors.push(`${at}.pilot.bonusWith: item identifier required`);
      if ( ("moveWith" in p) && (p.moveWith !== "caster") ) errors.push(`${at}.pilot.moveWith: caster`);
      for ( const key of ["cluster", "tether"] ) {
        if ( !(key in p) ) continue;
        const c = p[key];
        if ( !isObject(c) || !(Number.isFinite(c.distance) && (c.distance > 0)) || (typeof c.units !== "string") || !c.units ) errors.push(`${at}.pilot.${key}: { distance, units }`);
      }
      for ( const key of Object.keys(p) ) if ( !["cost", "distance", "units", "onCast", "occupies", "shared", "cluster", "leash", "tether", "uses", "moveCost", "moveWith", "bonusWith"].includes(key) ) errors.push(`${at}.pilot.${key}: unknown key`);
    }
  }
  if ( "flies" in summon ) {
    const f = summon.flies;
    if ( !isObject(f) || !(Number.isFinite(f.speed) && (f.speed > 0)) || !(Number.isFinite(f.altitude) && (f.altitude >= 0))
      || (typeof f.units !== "string") || !f.units || (Object.keys(f).length !== 3) ) errors.push(`${at}.flies: { speed, altitude, units }`);
  }
  if ( "minLevels" in summon ) {
    const m = summon.minLevels;
    if ( !isObject(m) || !Object.entries(m).every(([id, level]) => isId(id) && Number.isInteger(level) && (level > 0)) ) {
      errors.push(`${at}.minLevels: { activity id: level }`);
    }
  }
  // C12-c: `commanded` — the summon acts (except Dodge) only when commanded this round by this activity of the item.
  if ( ("commanded" in summon) && !(isObject(summon.commanded) && isId(summon.commanded.activity) && (Object.keys(summon.commanded).length === 1)) ) {
    errors.push(`${at}.commanded: { activity }`);
  }
  for ( const key of Object.keys(summon) ) if ( !["initiative", "pilot", "endsSpell", "endsAtZero", "vanishesAtZero", "vanishesWhenHurt", "vanishesAfterDamage", "pulse", "mimic", "endsIfIncapacitated", "castFrom", "lasts", "familiar", "replaces", "minLevels", "vanishesWithCaster", "endsOnLongRest", "commanded", "hostile", "untargeted", "chooseCount", "wakes", "flies"].includes(key) ) errors.push(`${at}.${key}: unknown key`);
}

export function validateAbsorb(absorb, at, errors) {
  if ( !isObject(absorb) ) return errors.push(`${at}: an object`);
  if ( ("activeAfter" in absorb) && !isId(absorb.activeAfter) ) errors.push(`${at}.activeAfter: activity id (16 characters) expected`);
  if ( "recharge" in absorb ) {
    const r = absorb.recharge;
    if ( !isObject(r) || (typeof r.school !== "string") || !r.school ) errors.push(`${at}.recharge.school: school required`);
    else if ( !(Number.isFinite(r.perLevel) && (r.perLevel > 0)) ) errors.push(`${at}.recharge.perLevel: positive number`);
  }
  for ( const key of Object.keys(absorb) ) if ( !["activeAfter", "recharge"].includes(key) ) errors.push(`${at}.${key}: unknown key`);
}

export function validateTeleport(teleport, at, errors) {
  if ( !isObject(teleport) ) return errors.push(`${at}: an object`);
  // §461: without `distance` or `units`, the range of the named activity gives the distance (monster abilities: "up to [range]").
  const fromRange = !("distance" in teleport) && !("units" in teleport);
  if ( fromRange ) {
    if ( !("activity" in teleport) ) errors.push(`${at}.activity: required without distance (the activity's range is the distance)`);
  } else {
    if ( !(Number.isFinite(teleport.distance) && (teleport.distance > 0)) ) errors.push(`${at}.distance: positive number`);
    if ( (typeof teleport.units !== "string") || !teleport.units ) errors.push(`${at}.units: unit required`);
  }
  if ( ("activity" in teleport) && !isId(teleport.activity) ) errors.push(`${at}.activity: activity id (16 characters) expected`);
  if ( ("then" in teleport) && !isId(teleport.then) ) errors.push(`${at}.then: activity id (16 characters) expected`);
  if ( "passengers" in teleport ) {
    const p = teleport.passengers;
    if ( !isObject(p) || !(Number.isInteger(p.count) && (p.count > 0)) ) errors.push(`${at}.passengers: { count, within?, units?, rider?, grappled? }`);
    else {
      if ( ("within" in p) && !(Number.isFinite(p.within) && (p.within > 0)) ) errors.push(`${at}.passengers.within: positive number`);
      for ( const key of Object.keys(p) ) if ( !["count", "within", "units", "rider", "grappled"].includes(key) ) errors.push(`${at}.passengers.${key}: unknown key`);
      // §884: `rider`, who shares its space; `grappled`, whom it grapples — one or the other, not by distance.
      for ( const key of ["rider", "grappled"] ) if ( (key in p) && ((p[key] !== true) || ("within" in p)) ) errors.push(`${at}.passengers.${key}: true, without within`);
      if ( ("rider" in p) && ("grappled" in p) ) errors.push(`${at}.passengers: rider or grappled, not both`);
    }
  }
  if ( ("unseen" in teleport) && (teleport.unseen !== true) ) errors.push(`${at}.unseen: true or absent`);
  if ( ("maxLight" in teleport) && !["dim", "dark"].includes(teleport.maxLight) ) errors.push(`${at}.maxLight: "dim" or "dark"`);
  // §462: `area: "left"` — the activity's area is placed automatically on the space left (before the jump), without its author;
  // §463: `"arrival"`, around it after the jump.
  // §884: `{ near, units }`, placed with the mouse after the jump, at most `near` from the new space.
  const near = isObject(teleport.area) && (teleport.area.near > 0) && (typeof teleport.area.units === "string") && (Object.keys(teleport.area).length === 2);
  if ( ("area" in teleport) && !near && !["left", "arrival"].includes(teleport.area) ) errors.push(`${at}.area: "left", "arrival", { near, units } or absent`);
  // §884: `mover` — who teleports, the user or a willing creature near it; `targets` — whom the activity then affects, near the new space.
  if ( "mover" in teleport ) {
    const m = teleport.mover;
    if ( !isObject(m) || !(m.within > 0) || (typeof m.units !== "string") || (("subtype" in m) && (typeof m.subtype !== "string"))
      || Object.keys(m).some(k => !["within", "units", "subtype"].includes(k)) ) errors.push(`${at}.mover: { within, units, subtype? }`);
    if ( "passengers" in teleport ) errors.push(`${at}.mover: not with passengers`);
  }
  if ( "targets" in teleport ) {
    const t = teleport.targets;
    if ( !isObject(t) || !(Number.isInteger(t.count) && (t.count > 0)) || !(t.within > 0) || (typeof t.units !== "string") || (Object.keys(t).length !== 3) ) {
      errors.push(`${at}.targets: { count, within, units }`);
    }
    if ( !("activity" in teleport) ) errors.push(`${at}.targets: the activity must be named`);
  }
  // §465: `destination: { near: "creature"|"plant", within, units, trigger? }` — arrival within `within` of a creature seen (the
  // designated target if `trigger`), or of a plant (the GM judges).
  if ( "destination" in teleport ) {
    const d = teleport.destination;
    if ( !isObject(d) || !["creature", "plant"].includes(d.near) || !(Number.isFinite(d.within) && (d.within > 0)) || (typeof d.units !== "string")
      || (("trigger" in d) && (d.trigger !== true)) || Object.keys(d).some(k => !["near", "within", "units", "trigger"].includes(k)) ) {
      errors.push(`${at}.destination: { near: "creature"|"plant", within, units, trigger? }`);
    }
  }
  // §464: `after: "attack"` — the teleportation is offered once the activity's attack is judged (hit or miss), not at use.
  if ( ("after" in teleport) && (teleport.after !== "attack") ) errors.push(`${at}.after: "attack" or absent`);
  for ( const key of Object.keys(teleport) ) if ( !["distance", "units", "activity", "then", "passengers", "unseen", "maxLight", "area", "after", "destination", "mover", "targets"].includes(key) ) errors.push(`${at}.${key}: unknown key`);
}

export function validateTargets(targets, at, facts, errors) {
  if ( !isObject(targets) ) return errors.push(`${at}: an object`);
  if ( "types" in targets ) {
    if ( !Array.isArray(targets.types) || !targets.types.length ) errors.push(`${at}.types: non-empty list of creature types`);
    else for ( const t of targets.types ) if ( !CREATURE_TYPES.includes(t) ) errors.push(`${at}.types: unknown "${t}" (${CREATURE_TYPES.join(", ")})`);
  }
  if ( "unaffectedIf" in targets ) for ( const key of unknownFacts(targets.unaffectedIf, facts) ) errors.push(`${at}.unaffectedIf: unknown fact "${key}"`);
  // §505 (B25): `requires` — a condition that each designated target must meet, otherwise the legality window refuses (forceable).
  if ( "requires" in targets ) {
    if ( !isObject(targets.requires) || !Object.keys(targets.requires).length ) errors.push(`${at}.requires: a condition (facts)`);
    else for ( const key of unknownFacts(targets.requires, facts) ) errors.push(`${at}.requires: unknown fact "${key}"`);
  }
  for ( const key of Object.keys(targets) ) if ( !["types", "unaffectedIf", "requires"].includes(key) ) errors.push(`${at}.${key}: unknown key`);
}

export function validateChoice(choice, at, errors) {
  if ( !isObject(choice) ) return errors.push(`${at}: an object`);
  // §53: `pool` alone links effects of the item to an activity, with nothing to choose (Heroism: Bless).
  // §504 (B24): `outcome` — the choice concerns the outcome of the hit (the damage, or a grapple in its place), not effects.
  const outcome = "outcome" in choice;
  if ( outcome ) {
    const o = choice.outcome;
    if ( !(Array.isArray(o) && (o.length === 2) && o.includes("damage") && o.includes("grapple")) ) errors.push(`${at}.outcome: ["damage", "grapple"]`);
    if ( ("effects" in choice) || ("pool" in choice) || ("roll" in choice) || ("perTarget" in choice) ) errors.push(`${at}.outcome: alone (no effects, pool, roll, perTarget)`);
    const g = choice.grapple;
    if ( ("grapple" in choice) && !(isObject(g) && Object.keys(g).every(k => k === "escapeDc") && (!("escapeDc" in g) || (Number.isInteger(g.escapeDc) && (g.escapeDc >= 1)))) ) {
      errors.push(`${at}.grapple: { escapeDc? } (integer ≥ 1)`);
    }
  }
  else if ( "grapple" in choice ) errors.push(`${at}.grapple: only with outcome`);
  if ( !outcome && (!("pool" in choice) || ("effects" in choice)) && !CHOICE_EFFECTS.includes(choice.effects) ) errors.push(`${at}.effects: ${CHOICE_EFFECTS.join(", ")}`);
  if ( ("prompt" in choice) && (typeof choice.prompt !== "string") ) errors.push(`${at}.prompt: string`);
  if ( ("pool" in choice) && !(isObject(choice.pool) && Object.entries(choice.pool).every(([a, ids]) => isId(a) && Array.isArray(ids) && ids.length && ids.every(isId))) ) {
    errors.push(`${at}.pool: { <activity id>: [effect ids] } (16 characters)`);
  }
  // K3 (§324): `roll` — the effect is rolled on a die (Slaad Chaos Blade: 1d4), in the order of `order` (effect ids) if given.
  if ( ("roll" in choice) && (choice.roll !== true) ) errors.push(`${at}.roll: true or absent`);
  if ( ("order" in choice) && !(Array.isArray(choice.order) && choice.order.length && choice.order.every(isId)) ) errors.push(`${at}.order: effect ids`);
  // §401: `perTarget` — one choice per target (Calm Emotions, Enhance Ability).
  if ( ("perTarget" in choice) && (choice.perTarget !== true) ) errors.push(`${at}.perTarget: true or absent`);
  for ( const key of Object.keys(choice) ) if ( !["effects", "prompt", "pool", "roll", "order", "perTarget", "outcome", "grapple"].includes(key) ) errors.push(`${at}.${key}: unknown key`);
}

export function validateLight(l, at, errors) {
  if ( !isObject(l) ) return errors.push(`${at}: an object`);
  if ( !LIGHT_ON.includes(l.on) ) errors.push(`${at}.on: ${LIGHT_ON.join(", ")}`);
  for ( const key of ["bright", "dim"] ) {
    if ( (key in l) && !(Number.isFinite(l[key]) && (l[key] >= 0)) ) errors.push(`${at}.${key}: non-negative number`);
  }
  if ( (("bright" in l) || ("dim" in l)) && ((typeof l.units !== "string") || !l.units) ) errors.push(`${at}.units: unit required`);
  if ( (l.on === "effect") && !(l.dim > 0) && !(l.bright > 0) ) errors.push(`${at}: a light effect needs a radius`);
  if ( ("effect" in l) && ((l.on !== "effect") || !isId(l.effect)) ) errors.push(`${at}.effect: an effect id (16 characters), with on: "effect" only`);
  if ( (l.on === "area") && !l.darkness && !(l.dim > 0) && !(l.bright > 0) ) errors.push(`${at}: a light area needs a radius`);
  if ( (l.on === "wall") && !(l.dim > 0) && !(l.bright > 0) ) errors.push(`${at}: a wall light needs a radius`);
  if ( (l.on === "caster") && !(l.dim > 0) && !(l.bright > 0) ) errors.push(`${at}: a caster light needs a radius`);
  if ( ("activity" in l) && ((l.on !== "caster") || !isId(l.activity)) ) errors.push(`${at}.activity: an activity id (16 characters), on the caster only`);
  if ( ("color" in l) && !((typeof l.color === "string") && /^#[0-9a-fA-F]{6}$/.test(l.color)) ) errors.push(`${at}.color: "#rrggbb"`);
  if ( ("animation" in l) && (!isObject(l.animation) || (typeof l.animation.type !== "string")) ) errors.push(`${at}.animation: { type, speed?, intensity? }`);
  for ( const flag of ["darkness", "carried", "single"] ) if ( (flag in l) && (l[flag] !== true) ) errors.push(`${at}.${flag}: true or absent`);
  if ( l.darkness && (l.on !== "area") ) errors.push(`${at}.darkness: only on an area`);
  if ( ("dispels" in l) && !(Number.isInteger(l.dispels) && (l.dispels >= 0)) ) errors.push(`${at}.dispels: spell level (integer)`);
  if ( (l.carried || l.single) && (l.on !== "summon") ) errors.push(`${at}: carried and single only apply to a summon`);
  // Core#289: the light is sunlight — `"bright"`: its Bright Light only (Daylight), `true`: all of it (Sunbeam). Never darkness.
  if ( ("sunlight" in l) && !((l.sunlight === true) || (l.sunlight === "bright")) ) errors.push(`${at}.sunlight: true or "bright"`);
  if ( l.sunlight && l.darkness ) errors.push(`${at}.sunlight: not on darkness`);
  for ( const key of Object.keys(l) ) {
    if ( !["on", "effect", "bright", "dim", "units", "darkness", "dispels", "carried", "single", "color", "animation", "activity", "sunlight"].includes(key) ) errors.push(`${at}.${key}: unknown key`);
  }
}

/** §52: a carried light source. */
export function validateCarriedLight(l, at, errors) {
  if ( !isObject(l) ) return errors.push(`${at}: an object`);
  for ( const key of ["bright", "dim"] ) if ( !(Number.isFinite(l[key]) && (l[key] >= 0)) ) errors.push(`${at}.${key}: non-negative number`);
  if ( (typeof l.units !== "string") || !l.units ) errors.push(`${at}.units: unit required`);
  if ( ("angle" in l) && !(Number.isFinite(l.angle) && (l.angle > 0) && (l.angle < 360)) ) errors.push(`${at}.angle: degrees, between 0 and 360`);
  if ( ("animation" in l) && (!isObject(l.animation) || (typeof l.animation.type !== "string")) ) errors.push(`${at}.animation: { type, speed?, intensity? }`);
  // §121: duration of a unit (torch, candle) or of a flask (lamp, lantern), and the fuel (item identifier).
  if ( ("burn" in l) && !(isObject(l.burn) && Number.isFinite(l.burn.value) && (l.burn.value > 0) && ["second", "minute", "hour"].includes(l.burn.units)
    && Object.keys(l.burn).every(k => ["value", "units"].includes(k))) ) errors.push(`${at}.burn: { value > 0, units: second | minute | hour }`);
  if ( ("fuel" in l) && !((typeof l.fuel === "string") && l.fuel) ) errors.push(`${at}.fuel: identifier of the fuel item`);
  if ( ("fuel" in l) && !("burn" in l) ) errors.push(`${at}.fuel: needs burn`);
  // §346: `hooded` — the rays with the hood lowered (Hooded Lantern: Dim Light within 1.5 m); `whileEnchanted` — the light follows
  // an enchantment of the item (profile, effect id: flaming Flame Tongue), without lighting it by hand.
  if ( ("hooded" in l) && !(isObject(l.hooded) && ["bright", "dim"].every(k => Number.isFinite(l.hooded[k]) && (l.hooded[k] >= 0))
    && Object.keys(l.hooded).every(k => ["bright", "dim"].includes(k))) ) errors.push(`${at}.hooded: { bright, dim }`);
  if ( ("whileEnchanted" in l) && !isId(l.whileEnchanted) ) errors.push(`${at}.whileEnchanted: effect id (16 characters)`);
  // Core#289: its light is sunlight (Sun Blade).
  if ( ("sunlight" in l) && (l.sunlight !== true) ) errors.push(`${at}.sunlight: true or absent`);
  // Heroes of Faerun F3: `hands: false` — the source takes no hand (a ring's flame, a cloak's fungi); `worn: true` — it shines only while equipped.
  if ( ("hands" in l) && (l.hands !== false) ) errors.push(`${at}.hands: false or absent`);
  if ( ("worn" in l) && (l.worn !== true) ) errors.push(`${at}.worn: true or absent`);
  for ( const key of Object.keys(l) ) if ( !["bright", "dim", "units", "angle", "animation", "burn", "fuel", "hooded", "whileEnchanted", "sunlight", "hands", "worn"].includes(key) ) errors.push(`${at}.${key}: unknown key`);
}

export function validateEmanation(e, at, errors) {
  if ( !isObject(e) ) return errors.push(`${at}: an object`);
  if ( !EMANATION_MOMENTS.includes(e.on) ) errors.push(`${at}.on: ${EMANATION_MOMENTS.join(", ")}`);
  if ( ("affects" in e) && !EMANATION_AFFECTS.includes(e.affects) ) errors.push(`${at}.affects: ${EMANATION_AFFECTS.join(", ")}`);
  if ( ("sees" in e) && (e.sees !== true) ) errors.push(`${at}.sees: true or absent`);
  // Heroes of Faerun F5, brick 3: the bearer is affected too; only the creatures the bearer sees.
  if ( ("self" in e) && (e.self !== true) ) errors.push(`${at}.self: true or absent`);
  if ( ("seen" in e) && (e.seen !== "bearer") ) errors.push(`${at}.seen: "bearer" or absent`);
  if ( ("radius" in e) && !(Number.isFinite(e.radius) && (e.radius > 0)) ) errors.push(`${at}.radius: positive number`);
  if ( (("radius" in e) || ("radiusFormula" in e)) && ((typeof e.units !== "string") || !e.units) ) errors.push(`${at}.units: unit required with a radius`);
  if ( ("radiusFormula" in e) && ((typeof e.radiusFormula !== "string") || !e.radiusFormula) ) errors.push(`${at}.radiusFormula: a formula`);
  if ( ("whileActive" in e) && (e.whileActive !== true) ) errors.push(`${at}.whileActive: true or absent`);
  if ( ("activity" in e) && !isId(e.activity) ) errors.push(`${at}.activity: activity id (16 characters)`);
  // §447: `atStart` — also at the moment the item's effect arrives on the bearer (with `whileActive`).
  if ( ("atStart" in e) && ((e.atStart !== true) || (e.whileActive !== true)) ) errors.push(`${at}.atStart: true, with whileActive`);
  for ( const key of Object.keys(e) ) if ( !["on", "affects", "sees", "self", "seen", "radius", "radiusFormula", "units", "activity", "whileActive", "atStart"].includes(key) ) errors.push(`${at}.${key}: unknown key`);
}
