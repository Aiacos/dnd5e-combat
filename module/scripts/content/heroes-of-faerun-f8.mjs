/**
 * Forgotten Realms: Heroes of Faerûn (`dnd-heroes-faerun` 2.1.1), lot F8, spells. Ids are read from the module's packs; played on the
 * bench (tools/scenarios/faerun-f8-*.mjs).
 */

// The effect "Orbiting Spheres" of Elminster's Effulgent Spheres: the spell's presence on its caster.
const ORBITING = "A9xO0s6vBbdsnF8i";
// The five Resistance effects of Absorb Energy, one per damage type (the Thunder one is fixed in heroes-of-faerun.mjs, lot F0).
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
  }
});
