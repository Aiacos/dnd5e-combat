/**
 * Forgotten Realms: Heroes of Faerûn (`dnd-heroes-faerun` 2.1.1), lot F8, spells. Ids are read from the module's packs; played on the
 * bench (tools/scenarios/faerun-f8-*.mjs).
 */

// The effect "Orbiting Spheres" of Elminster's Effulgent Spheres: the spell's presence on its caster.
const ORBITING = "A9xO0s6vBbdsnF8i";
// The five Resistance effects of Absorb Energy, one per damage type (the Thunder one is fixed in heroes-of-faerun.mjs, lot F0).
// The effect "Holy Star of Mystra": the mote above the caster (state: Three-Quarters Cover); the spell's one activity, "Cast and attack".
const MOTE = "Mn7CmPM3Xk1Kfiae";
const STAR_CAST = "y2TqbGhkeDe8oiei";
const SPHERES = { acid: "Dqub3USZoPPxwiLE", cold: "jool4VGnsBOI3AyP", fire: "no9gAtdli0aOOueV", lightning: "BFluXbNH5nXNnzId", thunder: "R2rdmvqYSGl1cHhD" };

export const HEROES_OF_FAERUN_F8 = Object.freeze({
  // Elminster's Effulgent Spheres (its data fixes are in heroes-of-faerun.mjs: a replaced key is declared once per identifier).
  //  - Absorb Energy and Energy Blast are possible only while the spell is on the caster (the spheres left after it ends are not spent);
  //  - Absorb Energy: a Reaction when the creature is about to take Acid, Cold, Fire, Lightning or Thunder damage; the player picks one of
  //    the types of that damage, and the Resistance to that type only is placed BEFORE the damage lands (so it resists the blow that
  //    triggered it) and ends when the caster's next turn starts. A creature already Resistant or Immune to a type is not offered it;
  //  - the spell ends when the last sphere is spent (Absorb Energy or Energy Blast, whether the bolt hits or not);
  //  - SCOPE: the Absorb Energy window exists only where the Core resolves damage (an attack, a save, a spell the Core plays), like every
  //    other `takesDamage` reaction. Damage applied by other paths (Burning, flammable surfaces, oil, retaliation such as Fire Shield,
  //    smite riders, `damage` steps of triggers, damage entered by hand) opens no window.
  "effulgent-spheres": {
    usageLimits: { DgArj81LsdVxGk2q: { whileEffect: ORBITING }, waTx1EQN0rVbAgQs: { whileEffect: ORBITING } },
    triggers: [{ on: "takesDamage", do: [{ type: "use", activity: "DgArj81LsdVxGk2q" }, { type: "resist", effects: SPHERES }] }],
    effectEnds: Object.fromEntries(Object.values(SPHERES).map(id => [id, "casterTurnStart"])),
    endsWhen: { usesSpent: [ORBITING] }
  },
  // Holy Star of Mystra (its data fixes are in heroes-of-faerun.mjs). The mote belongs to the caster, not to the creature the bolt hits:
  //  - the effect is placed on the caster at the cast and hangs on the concentration; the bolt is a choice (the activity is used with or
  //    without a target) and the later bolts are the same activity again as a Bonus Action, with no new slot (`recast`), which places
  //    nothing more;
  //  - Three-Quarters Cover is a FLOOR (`coverFloor`): the stronger of that and the calculated cover, so Total Cover behind a wall wins;
  //  - while the mote is there, a saving throw succeeded against a spell cast at level 7 or lower that targeted only the bearer and made
  //    no area can be deflected with a Reaction (`saveReflect`, `by: "caster"`): the spell's own caster plays it again against himself,
  //    at the level he cast it, with his own save DC. Nothing is spent but the Reaction. An attack-roll spell has no save to succeed.
  //  - Offered only on the save made when the spell is cast at the bearer, never on a repeated save (end of turn, a zone's tick) or on a
  //    replay (user's decision, 2026-12-19). A spell cast from a scroll is a real spell item of the caster (dnd5e's cast activity uses it),
  //    so it is deflectable. A cover condition set by hand on the bearer replaces the calculation as before (§624): the floor is off then,
  //    unless that condition is weaker than the strongest cover status.
  "holy-star-of-mystra": {
    casterEffects: { [STAR_CAST]: [MOTE] },
    dropsEffects: [MOTE],
    recast: true,
    light: { on: "effect", bright: 5, dim: 10, units: "ft" },
    coverFloor: [MOTE],
    saveReflect: { activity: STAR_CAST, maxLevel: 7, singleTarget: true, noArea: true, whileEffect: MOTE, by: "caster" }
  }
});
