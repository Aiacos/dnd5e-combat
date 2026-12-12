/**
 * From a mechanic read in a text to what the engine has for it: the schema key that plays it, the recipe that lets a no-code tool
 * write it, and how to recognize it in an entry that already declares it.
 *
 * ONE LINE PER MECHANIC. Adding a recipe to the catalogue (core/content/recipes.mjs) needs nothing here when a line already names it;
 * giving a mechanic its recipe is changing `recipe:` on its line. Nothing here lists the catalogue: `brickFor` looks the
 * recipe up in the catalogue it is handed, as it exists at run time.
 *
 * `support` of a mechanic, as `brickFor` returns it:
 *  - "native"  : dnd5e's own data holds it (duration, concentration, an activity's save, damage, area, scaling…) — no brick needed;
 *  - "recipe"  : a recipe of the catalogue writes it;
 *  - "engine"  : a schema key plays it, but no recipe expresses it yet — the engine can do it, a no-code tool cannot write it;
 *  - "none"    : nothing in the engine does it. Reported, never invented.
 *
 * Pure.
 */

const list = v => [v ?? []].flat();

/** Does the entry carry a trigger at this moment with a step of this type (and passing `test`)? */
function hasTrigger(entry, moment, stepType, test=null) {
  return list(entry?.triggers).some(t => list(t?.on).includes(moment)
    && list(t?.do).some(step => (step?.type === stepType) && (!test || test(step, t))));
}

/**
 * @type {Record<string, {key?: string|string[], recipe?: string, native?: true,
 *   values?: (v: object) => object, declared?: (entry: object, v: object) => boolean}>}
 */
export const BRICKS = Object.freeze({
  // --- rules a recipe writes ---------------------------------------------------------------------------------------------------
  repeatSave:      { key: "triggers", recipe: "repeatSave", values: v => ({ moments: [v.on] }), declared: (e, v) => hasTrigger(e, v.on, "resave") },
  endsOnDamage:    { key: "triggers", recipe: "endsOnDamage", values: () => ({}), declared: e => hasTrigger(e, "isDamaged", "remove") },
  outcomeStatus:   { key: "triggers", recipe: "outcomeStatus", values: v => ({ on: v.on, status: v.status, ...(v.condition ? { condition: v.condition } : {}) }),
    declared: (e, v) => hasTrigger(e, v.on, "status", s => s.status === v.status) },
  forcedMove:      { key: "triggers", recipe: "forcedMove", values: v => ({ on: v.on, mode: v.mode, distance: v.distance, units: v.units, ...(v.condition ? { condition: v.condition } : {}) }),
    // Same direction AND same distance: a text that now says 20 feet is not "already done" by a rule that pushes 10.
    declared: (e, v) => hasTrigger(e, v.on, "move", s => (s.mode === v.mode) && ((v.distance === undefined) || (s.distance === v.distance))) },
  lastingZone:     { key: "triggers", recipe: "lastingZone", values: v => ({ moments: v.moments }), declared: (e, v) => v.moments.some(m => hasTrigger(e, m, "replay")) },
  teleport:        { key: "teleport", recipe: "teleport", values: v => ({ distance: v.distance, units: v.units }), declared: e => !!e?.teleport },
  reaction:        { key: "triggers", recipe: "reaction", values: v => ({ on: v.on, target: v.target }), declared: (e, v) => hasTrigger(e, v.on, "use") },
  bonusDamage:     { key: "triggers", recipe: "bonusDamage", values: v => ({ formula: v.formula, damageType: v.damageType, scope: v.scope ?? "own" }),
    declared: e => hasTrigger(e, "preDamageRoll", "damage") },
  // §611: a reading that knows its side goes to `bearerAttackModifier` (the side made a condition on the item's own effect).
  attackModifier:  { key: "triggers", recipe: v => (v?.side ? "bearerAttackModifier" : "attackModifier"),
    values: v => ({ mode: v.mode, ...(v.side ? { side: v.side } : { carrier: v.carrier ?? "effect" }), ...(v.condition ? { condition: v.condition } : {}) }),
    declared: (e, v) => hasTrigger(e, "preAttackRoll", v.mode) },
  retaliation:     { key: "triggers", recipe: "retaliation", values: v => ({ formula: v.formula, damageType: v.damageType, carrier: v.carrier ?? "effect", meleeOnly: v.meleeOnly ?? true,
      ...(v.condition ? { condition: v.condition } : {}) }),
    declared: e => hasTrigger(e, "isHit", "damage", s => s.to === "source") },
  turnDamage:      { key: "triggers", recipe: "turnDamage", values: v => ({ on: v.on, formula: v.formula, damageType: v.damageType }),
    declared: (e, v) => hasTrigger(e, v.on, "damage", s => s.to === "bearer") },
  targetTypes:     { key: "targets", recipe: "targetTypes", values: v => ({ creatureTypes: v.types }), declared: e => !!e?.targets?.types },
  casterMark:      { key: "trace", recipe: "casterMark", values: () => ({}), declared: e => !!e?.trace },
  unaffectedTypes: { key: "targets", recipe: "unaffectedTypes", values: v => ({ creatureTypes: v.types }), declared: e => !!e?.targets?.unaffectedIf },
  saveByCreatureType: { key: ["saveDisadvantageFor", "saveAutoFail", "saveAutoSuccess"], recipe: "saveByCreatureType", values: v => ({ creatureTypes: v.types, saveMode: v.saveMode }),
    declared: (e, v) => !!e?.[{ disadvantage: "saveDisadvantageFor", autoFail: "saveAutoFail", autoSuccess: "saveAutoSuccess" }[v.saveMode] ?? "saveDisadvantageFor"] },
  restrictions:    { key: ["noReactions", "actionOrBonus", "blocksHealing", "noOpportunityAttacks"], recipe: "effectRestrictions", values: v => ({ restrictions: v.restrictions }),
    declared: (e, v) => v.restrictions.every(k => k in (e ?? {})) },
  breaksOn:        { key: "breaksOn", recipe: "breaksOn", values: v => ({ breaks: v.breaks }), declared: e => !!e?.breaksOn },
  halfOnMiss:      { key: "halfOnMiss", recipe: "halfOnMiss", values: () => ({}), declared: e => !!e?.halfOnMiss },
  effectsExpire:   { key: "effectsExpire", recipe: "effectsExpire", values: v => ({ rest: v.rest }), declared: e => !!e?.effectsExpire },
  // §611: the owner's Advantage on saves against conditions or magic (a feature, an item).
  saveAdvantage:   { key: "saveAdvantage", recipe: "saveAdvantage", values: v => ({ statuses: v.statuses, magic: v.magic }),
    declared: (e, v) => Array.isArray(e?.saveAdvantage) && (v.statuses ?? []).every(st => e.saveAdvantage.includes(st)) && (!v.magic || e.saveAdvantage.includes("magic")) },
  // Recipes of the 2026-11-30 catalogue (Homebrew ++ lot 6).
  cures:           { key: ["cures", "curesAll"], recipe: "cures", values: v => ({ statuses: v.statuses, cureMode: v.cureMode }),
    declared: (e, v) => v.statuses.every(s => [...(e?.cures ?? []), ...(e?.curesAll ?? [])].includes(s)) },
  ignoresResistance: { key: "ignoresResistance", recipe: "ignoresResistance", values: v => ({ damageTypes: v.types }), declared: e => !!e?.ignoresResistance },
  ignoreCover:     { key: ["attackIgnoresCover", "saveIgnoresCover"], recipe: "ignoreCover", values: v => ({ roll: v.roll, cover: v.cover }),
    declared: (e, v) => !!e?.[(v.roll === "savingThrow") ? "saveIgnoresCover" : "attackIgnoresCover"] },
  lifesteal:       { key: "lifesteal", recipe: "lifesteal", values: v => ({ percent: v.percent, damageType: v.damageType }), declared: e => !!e?.lifesteal },
  noOpportunity:   { key: "noOpportunity", recipe: "noOpportunity", values: v => ({ situation: v.situation }), declared: e => !!e?.noOpportunity },
  // §594: the bearer takes damage when it moves of its own accord (moment `movesWillingly`, recipe `moveDamage`). The reader gives the
  // distance, the damage and whether the effect ends when the text says them; a text without a distance gets the recipe's 5 ft.
  willinglyMoves:  { key: "triggers", recipe: "moveDamage",
    values: v => ({ distance: v.distance, units: v.units, formula: v.formula, damageType: v.damageType, ...((v.ends === undefined) ? {} : { endsEffect: v.ends === true }) }),
    declared: e => hasTrigger(e, "movesWillingly", "damage", s => s.to === "bearer") },
  // §611: an action ends a condition of the item (keyed `status:<id>`); a text naming no condition stays without recipe.
  actionEnds:      { key: "actionEnds", recipe: "actionEnds", values: v => ({ status: v.status, endedBy: v.by, endRoll: v.roll ?? "noRoll" }),
    declared: (e, v) => !!e?.actionEnds && (!v?.status || Object.keys(e.actionEnds).some(k => (k === `status:${v.status}`) || !k.startsWith("status:"))) },
  // §613: the item's area as difficult terrain, heavily obscured; its light or magical darkness.
  difficultTerrain:{ key: "difficultTerrain", recipe: "difficultTerrain", values: v => ({ enemiesOnly: v.enemiesOnly === true }), declared: e => !!e?.difficultTerrain },
  obscures:        { key: "obscures", recipe: "obscures", declared: e => !!e?.obscures },
  light:           { key: "light", recipe: "light",
    values: v => ({ on: v.on, bright: v.bright, dim: v.dim, units: v.units, ...(v.darkness ? { darkness: true } : {}) }), declared: e => !!e?.light },
  // --- rules the engine plays and no recipe writes yet -------------------------------------------------------------------------
  repeatSaveOnce:  { key: "triggers", declared: (e, v) => hasTrigger(e, v.on, "resave", s => !!s.tally) },
  saveDamage:      { key: "saveDamage", declared: e => !!e?.saveDamage },
  movableZone:     { key: "movable", declared: e => !!e?.movable },
  effectEnds:      { key: "effectEnds", recipe: "effectEnds", declared: e => !!e?.effectEnds },
  // §619: the caster picks one of several options ("one of the following effects"). The engine's `choice` picks one of the item's
  // effects; a pasted text has no effect per option, and no recipe writes it: by hand.
  choice:          { key: "choice", declared: e => !!e?.choice },
  // §622: a wall the spell raises: the engine poses walls (`thinWall`, `cellWall`, core walls `walls`, a burning side `wallSide`); no
  // recipe writes them yet.
  wall:            { key: ["thinWall", "cellWall", "walls", "wallSide"], declared: e => !!(e?.thinWall || e?.cellWall || e?.walls || e?.wallSide) },
  // §612: a summoning spell's creature, read from the stat block it prints. The recipe writes how the engine plays it (initiative);
  // the creature and its summon activity are the item's data (a workshop builds them from `reading.statBlock`).
  summon:          { key: "summon", recipe: "summon", values: v => ({ initiative: v.initiative ?? "after" }), declared: e => !!e?.summon },
  // --- what dnd5e's data holds ---------------------------------------------------------------------------------------------------
  summonScaling:   { native: true },
  concentration:   { native: true },
  duration:        { native: true },
  save:            { native: true },
  attack:          { native: true },
  damage:          { native: true },
  healing:         { native: true },
  area:            { native: true },
  saveHalf:        { native: true },
  upcast:          { native: true },
  cantripScaling:  { native: true },
  // §620: the creatures a spell picks and how far (`affects.count`, range); an attack's critical threshold and critical damage.
  target:          { native: true },
  critThreshold:   { native: true },
  critExtra:       { native: true },
  activeEffect:    { native: true },
  upcastOther:     { native: true },
  // --- nothing in the engine -----------------------------------------------------------------------------------------------------
  // §612: traits of one creature for one variant only ("(Air Only)"), and what grows with the spell beyond a bonus (attacks per level).
  summonVariants:  {},
  summonByLevel:   {},
  laterTurnsAction:{},
  commandedTurn:   {},
  obscuredSelf:    {},
  lightChange:     {},
  sceneEffect:     {},
  // §620: an object the spell creates, moving it, passing through barriers, a second target, damage under a further condition.
  conjured:        {},
  movesConjured:   {},
  passesBarriers:  {},
  secondaryTarget: {},
  conditionalDamage: {},
  // §621: a teleport the recipe cannot place (another creature, beside a target), forced movement it cannot place (an area's centre,
  // upward, to one side, a distance by formula, an object).
  teleportOther:   {},
  forcedMoveOther: {},
  blocksTeleport:  {},
  // §622: commanding a creature the caster made or controls; what a Charmed or Frightened creature does beyond the condition.
  commandCreature: {},
  conditionBehaviour: {}
});

/** Every mechanic the reader can name. Each has its label, `DND5ECOMBAT.Lecture.Mecanique.<kind>` (lang/). */
export const BRICK_KINDS = Object.freeze(Object.keys(BRICKS));

/**
 * What the engine has for a mechanic.
 * @param {string} kind           a key of `BRICKS`
 * @param {object} values         what the reader read
 * @param {Record<string, {fields?: Array<{key: string, required?: boolean}>}>} catalogue   the recipes, as they exist now
 * @returns {{support: "native"|"recipe"|"engine"|"none", key: string|string[]|null, recipe: string|null,
 *   values: object|null, missing: string[]}}
 *   `values`: the recipe's values, limited to the fields the recipe declares today. `missing`: its required fields the text did
 *   not give — the GM fills them in.
 */
export function brickFor(kind, values={}, catalogue={}) {
  const line = BRICKS[kind];
  if ( !line ) return { support: "none", key: null, recipe: null, values: null, missing: [] };
  if ( line.native ) return { support: "native", key: null, recipe: null, values: null, missing: [] };
  if ( !line.key ) return { support: "none", key: null, recipe: null, values: null, missing: [] };
  const name = (typeof line.recipe === "function") ? line.recipe(values) : line.recipe;
  const recipe = name ? catalogue?.[name] : null;
  if ( !recipe ) return { support: "engine", key: line.key, recipe: null, values: null, missing: [] };
  const fields = recipe.fields ?? [];
  const wanted = line.values ? line.values(values) : {};
  const kept = Object.fromEntries(Object.entries(wanted).filter(([k, v]) => fields.some(f => f.key === k) && (v !== undefined) && (v !== null)));
  const missing = fields.filter(f => f.required && !(f.key in kept) && (f.default === undefined)).map(f => f.key);
  return { support: "recipe", key: line.key, recipe: name, values: kept, missing };
}

/** Does an entry (the merged content of an item, or one layer) already declare this mechanic? */
export function declaredIn(kind, values, entry) {
  const line = BRICKS[kind];
  if ( !line?.declared || !entry || (typeof entry !== "object") ) return false;
  try { return !!line.declared(entry, values ?? {}); } catch { return false; }
}
