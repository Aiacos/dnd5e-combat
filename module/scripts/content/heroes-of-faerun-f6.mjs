/**
 * Forgotten Realms: Heroes of Faerûn (`dnd-heroes-faerun` 2.1.1), lot F6 ("Help, initiative, a weapon attack allowed"). Identifiers and
 * ids are read from the module's packs; played on the bench (tools/scenarios/faerun-f6-*.mjs). What waits for the window an ally's player
 * answers is the Duo of `emerald-enclave-fledgling` (brick B2, `helpSwap`).
 */

const RALLYING_CRY = "x7pM3AZJgz3lZZBx";

export const HEROES_OF_FAERUN_F6 = Object.freeze({
  // Harper Agent (origin feat), Distracting Melody: the Help action taken to distract an enemy for an ally's attack reaches 30 feet instead of
  // touch, if the enemy sees or hears the helper. The thieves' cant and the instrument come from the item's own data (dnd5e traits). The Help given to
  // an ability check keeps its own reach. Beyond touch, an enemy that neither sees nor hears the helper is out of reach: a refusal with its reason,
  // which the table can force.
  "harper-agent": {
    helpReach: { value: 30, units: "ft", perceived: true }
  },
  // Emerald Enclave Fledgling (origin feat), Duo: when the bearer takes the Help action on an enemy, his player may swap places with a willing ally
  // within 5 feet (1.5 m): the ally's player (else the GM) accepts or refuses, an Incapacitated ally is not offered, the swap provokes no opportunity attack
  // and costs nothing more than the Help action. Speak with Animals, always prepared, comes from the item's own data (dnd5e): the rule only carries the
  // Duo. The Help given to an ability check offers the swap too; an ally out of reach or Incapacitated is shown greyed and the bearer's player may force it. Only the 8 hours of a ritual cast are not carried (kept partial).
  "emerald-enclave-fledgling": {
    helpSwap: { within: 5, units: "ft" }
  },
  // Rallying Cry (Purple Dragon Rook): when the bearer rolls his first Initiative of a combat, if he is not Incapacitated and the use is left, a
  // list of the creatures he sees within 30 feet (9 m) is asked of his player, none preticked, as many as his proficiency bonus at most (the bearer is
  // not in the list: reading Q2 = A of the term sheet). The ones ticked, once the GM has checked them, receive Heroic Inspiration (a character who
  // already has it receives nothing more; a creature that cannot have it, as an NPC, receives nothing). Closing the list or ticking nobody is "no":
  // the use is not spent. The activity stays usable by hand from the sheet (an encounter activation, outside the turn's budget).
  // The Heroic Inspiration is given by the GM from what it accepted (`atInitiative.inspires`), not by `givesInspiration` from the targets of the card.
  "purple-dragon-rook": {
    atInitiative: { offers: { [RALLYING_CRY]: "picked" }, able: true, inspires: true },
    pickTargets: { activities: [RALLYING_CRY], radius: 30, units: "ft", max: "@prof", sees: true }
  },

  // Song of Victory (Bladesinger 14): after casting a spell whose casting time is one action, on his own turn, the bearer may make ONE weapon
  // attack with a Bonus Action. Reading Q1 = A of the term sheet: not an offer right after the cast, a permission for the rest of the turn:
  // a mark in the turn budget, and the next weapon attack, once the Action (and the attacks it gave) is spent, is paid by the Bonus Action
  // instead of being refused. A cantrip cast in place of an attack counts (its data says "action"); a Quickened spell does not (its casting
  // time becomes a Bonus Action). Weapon attacks only: an unarmed strike and a spell attack are refused as before. The Bladesinger's Blade
  // Song is not required (the text does not ask for it).
  "song-of-victory": {
    afterCast: { castTime: "action", ownTurn: true, strike: "bonus" }
  }
});
