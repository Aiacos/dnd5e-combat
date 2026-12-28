/**
 * Le Roublard du Manuel des joueurs 2024 (SPEC §20), module premium `dnd-players-handbook` 2.2.0 (pack `classes`, items
 * `phbrge…`). Ids d'activités et d'effets relevés dans ce pack ; identifiants dnd5e gardés par les copies sur les fiches.
 *
 * Ce que dnd5e fait déjà seul : Expertise, Talent fiable (effet : 10 au minimum aux tests de compétence maîtrisés), Esprit
 * fuyant (maîtrises de sauvegarde), Bottes d'arme ; Assassinat : l'Avantage à l'Initiative (effet de l'item).
 */

/** Frappes rusées (niveau 5) : Poison (trousse d'empoisonneur), Croc-en-jambe (G ou moins), Repli — 1d6 chacune. */
const CUNNING_STRIKES = Object.freeze({
  poison: { cost: 1, activity: "n64fvJMT9fPUy7DH", requires: "poisoners-kit" },
  trip: { cost: 1, activity: "dWcCw1vTWRMx4YzD", sizeAtMost: "lg" },
  withdraw: { cost: 1, withdraw: true }
});

/** Frappes sournoises (niveau 14) : Hébétement (2d6), Assommer (6d6), Aveugler (3d6). */
const DEVIOUS_STRIKES = Object.freeze({
  daze: { cost: 2, activity: "4TnBjQTJzt9UjUos" },
  knockOut: { cost: 6, activity: "3eq7lcmpkJJBU2KO" },
  obscure: { cost: 3, activity: "ki4lIPVGNA0HjEzH" }
});

export const ROGUE = Object.freeze({
  // §299, #487: Psychic Veil (Soulknife 13) — ends after damage dealt to another creature or a saving throw forced on one. An attack roll
  // is not an ending: a miss, or a hit that deals nothing, leaves it. Partial: a save activity used on nobody ends it too.
  "psychic-veil": { breaksOn: ["dealsDamage", "forcesSave"] },
  // §727 (#372): Psychic Blade (Soulknife 3) — Vex is the wielder's without Weapon Mastery (the item has no base weapon), and the
  // blade vanishes after the attack: a throw spends nothing and leaves nothing on the ground or in the target.
  "psychic-blade": { ownMastery: true, vanishes: true },
  // Attaque sournoise : les dés de l'item (`@scale.rogue.sneak-attack`), une fois par tour (core/characters/sneak.mjs).
  "sneak-attack": { sneakAttack: true },
  // §208 : Monte-en-l'air (Voleur 3), Sauteur — « la distance de saut avec la Dextérité au lieu de la Force ».
  "second-story-work": { jump: { useDex: true } },

  // Ruse (niveau 2) : « à votre tour, vous pouvez effectuer l'une des actions suivantes par une action Bonus : Foncer, Se
  // désengager ou Se cacher ». Les trois activités de l'item coûtent déjà l'action Bonus ; le moteur y pose l'état du tour (Foncer,
  // Se désengager) ou fait le test de Discrétion de Se cacher (runtime/vision/hide.mjs) — l'effet « Hiding » de l'item n'est pas posé.
  "cunning-action": { basicActions: { NtS3iThuWWwm8O62: "dash", AeCciDTvw3kS583a: "disengage", NiI5qEhg9TepZxMh: "hide" } },

  // Visée stable (niveau 3) : action Bonus qui donne l'Avantage à la prochaine attaque du tour ; seulement si le roublard n'a pas
  // encore bougé ce tour-ci, et sa Vitesse tombe à 0 jusqu'à la fin du tour. La trace de l'item porte l'Avantage, consommé au premier jet d'attaque, retiré à la fin du tour.
  "steady-aim": {
    usageLimits: { VGVYnecMRcu0f5Sq: { unmoved: true } },
    holdsStill: true,
    trace: { activity: "VGVYnecMRcu0f5Sq", show: true },
    triggers: [
      { on: "preAttackRoll", via: "effect", if: { "source.hasEffect": "steady-aim" }, do: [{ type: "advantage" }, { type: "consume", side: "source" }] },
      // #351: "on the current turn" — the unused trace ends with the turn it was placed in.
      { on: "endOfTurn", via: "effect", do: [{ type: "remove", currentTurn: true }] }
    ]
  },

  // Frappes rusées : l'auteur les choisit avant ses dégâts ; Poison se rejoue à la fin de chaque tour de la cible.
  // §433 : l'effet « Empoisonné » sous ses deux formes — celui de l'item (`RazTM6biKVtNtjEW` : Manuel des joueurs, SRD jusqu'à dnd5e 6.0)
  // et l'effet commun du compendium `dnd5e.effects` que l'activité du SRD de dnd5e 6.1 pose à sa place (`wAnw5y4atBxNJHUP`).
  "cunning-strike": {
    cunningStrikes: CUNNING_STRIKES,
    triggers: [
      { on: "endOfTurn", via: "effect", fromEffect: "RazTM6biKVtNtjEW", do: [{ type: "resave" }] },
      { on: "endOfTurn", via: "effect", fromEffect: "wAnw5y4atBxNJHUP", do: [{ type: "resave" }] }
    ]
  },
  // §236 : Faufilement suprême (Voleur 9) — option de Frappe rusée Attaque furtive (1d6) : caché par Se cacher, l'attaque n'y met pas
  // fin si le roublard finit son tour derrière un abri aux trois quarts ou total (runtime/characters/sneak.mjs, runtime/vision/hide.mjs).
  "supreme-sneak": { cunningStrikes: { stealthAttack: { cost: 1, keepsHidden: true } } },
  // §236 : Réflexes du voleur (Voleur 17) — deux tours au premier round, le second à l'initiative moins 10 (runtime/rolls/roll-bonus.mjs).
  // Utilisation d'objets magiques (Voleur 13), Charges — « chaque fois que vous utilisez une propriété d'objet magique qui dépense
  // des charges, lancez 1d6 ; sur un 6, vous l'utilisez sans les dépenser ». La quatrième harmonisation est l'effet de l'item, la
  // lecture de tout parchemin est dans adapter/items/scrolls.mjs.
  "use-magic-device": { savesCharges: { die: 6, on: 6 } },
  "thiefs-reflexes": { extraFirstTurn: { minus: 10 } },
  // Frappe rusée améliorée (niveau 11) : « jusqu'à deux effets de Frappe rusée ».
  "improved-cunning-strike": { cunningStrikeMax: 2 },
  // Frappes sournoises (niveau 14). Assommer : « Inconscient pendant 1 minute ou jusqu'à ce qu'elle subisse des dégâts ; elle
  // réitère le JS à la fin de chacun de ses tours ». Hébétement : « à son prochain tour, la cible ne peut faire qu'une seule de
  // ces choses : se déplacer, prendre une action ou prendre une action Bonus » — l'effet « Dazed » de l'item le porte, jusqu'à
  // la fin de ce tour-là.
  "devious-strikes": {
    cunningStrikes: DEVIOUS_STRIKES,
    oneThingPerTurn: "wWFV1p8u9C1TUPg5",
    effectEnds: { wWFV1p8u9C1TUPg5: "bearerTurnEnd" },
    triggers: [
      { on: "endOfTurn", via: "effect", fromEffect: "C2IGgt4PnRMxZVey", do: [{ type: "resave" }] },
      { on: "isDamaged", via: "effect", fromEffect: "C2IGgt4PnRMxZVey", do: [{ type: "remove" }] },
      // §433 : « Inconscient » du compendium `dnd5e.effects`, posé par l'activité du SRD de dnd5e 6.1.
      { on: "endOfTurn", via: "effect", fromEffect: "HjLkxDzLNBogspf9", do: [{ type: "resave" }] },
      { on: "isDamaged", via: "effect", fromEffect: "HjLkxDzLNBogspf9", do: [{ type: "remove" }] }
    ]
  },

  // Dérobade (niveau 7) et Insaisissable (niveau 18).
  "evasion": { evasion: true },
  "elusive": { elusive: true },
  // Coup de chance (niveau 20) — « si vous ratez un Test d20, vous pouvez faire du jet un 20 » : une fois par repos court ou long
  // (l'utilisation de l'item, dépensée par son activité). Un 20 ainsi obtenu sur une attaque n'en fait pas un coup critique ici :
  // le texte ne le dit pas, et rien n'est ajouté au-delà du total.
  "stroke-of-luck": { rollBonus: { activity: "y4PG8Ow1eNEle580", on: ["attack", "save", "check"], reroll: { sets: 20 } } },

  // Assassin (niveau 3), Assassinat : au premier round d'un combat, Avantage contre qui n'a pas encore agi ; une Attaque sournoise
  // réussie pendant ce round ajoute autant de dégâts (type de l'arme) que le niveau de Roublard.
  "assassinate": {
    sneakBonus: { formula: "@classes.rogue.levels", firstRound: true },
    triggers: [{ on: "preAttackRoll", if: { "target.hasNotActed": true }, do: [{ type: "advantage" }] }]
  }
});
