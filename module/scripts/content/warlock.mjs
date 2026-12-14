/**
 * L'Occultiste du Manuel des joueurs 2024 (SPEC §29), module premium `dnd-players-handbook` 2.2.0 (pack `classes`, items `phbwlk…`
 * et manifestations `phbinv…`). Déjà là : Pacte de la lame (§16.45), Frappe occulte (§16.19), Lame assoiffée (budget, §16.25),
 * Bénédiction du ténébreux (§16.25), Décharge occulte (rayons, §16.27), Maléfice.
 *
 * Ce que dnd5e fait déjà seul : Décharge déchirante et Lance occulte (enchantements du tour de magie), Vision du diable, Esprit
 * occulte, Vision sorcière, Résistance fiélonne, Bouclier mental (effets), les sorts lancés sans emplacement (activités « cast »),
 * Rouerie magique, Lumière guérisseuse (soin par la réserve de dés).
 */

export const WARLOCK = Object.freeze({
  // Gaze of Two Minds (SRD 5.2): the warlock touches a willing creature and, until the end of their next turn, may cast spells
  // as if in that creature's space while the two are within 60 ft. The data has no effect: a marker created and linked to the
  // activity lands on the touched creature and holds the link. The activity says 60 ft; the feature is a touch (PR #234 follow-up).
  "gaze-of-two-minds": { castFromBearer: { distance: 60, units: "ft" }, effectEnds: { dasGazeTwoMinds0: "casterTurnEnd" },
    dataFixes: [{ effect: "dasGazeTwoMinds0", create: { name: "Gaze of Two Minds", type: "base", transfer: false, disabled: false,
      statuses: [], system: { changes: [] } } },
    { path: "system.activities.TqjZeWzJpT25ZX8s.effects", from: [], value: [{ _id: "dasGazeTwoMinds0" }] },
    { path: "system.activities.TqjZeWzJpT25ZX8s.range.units", from: "ft", value: "touch" }] },
  // §298 (repasse C3) : Pacte de la chaîne — « vous pouvez lancer Appel de familier par une action Magie » (la donnée dit « 1 heure » :
  // en combat, l'invocation ne coûtait rien).
  // Ne faire qu'un avec les ombres (SRD 5.2) : « tant que vous êtes dans une zone de Lumière faible ou de Ténèbres, vous pouvez
  // lancer Invisibilité sur vous-même sans dépenser d'emplacement » — l'activité de la donnée le permettait en pleine lumière.
  "one-with-shadows": { usageLimits: { uF0beZxnJDJ6LQp8: { light: ["dim", "dark"] } } },
  "pact-of-the-chain": { usageLimits: { uehA2kfgOCKRIqAs: { cost: "action" }, "5W78W2Opzhax0Jcf": { cost: "action" } } },
  // Frappe occulte : au plus une fois par tour, un coup de l'arme de pacte peut coûter un emplacement de Magie de pacte pour
  // ajouter des dégâts de force (1d8, plus 1d8 par niveau d'emplacement) et, au choix, renverser une cible de taille TG au plus —
  // proposée au jet de dégâts du coup (§47 bis) ; l'activité
  // « Frappe » de l'item reste là pour un usage à la main (son déclencheur pose À terre, content/triggers.mjs).
  "eldritch-smite": { hitRider: { damage: "CXJlzDUkMYU9w9i9", status: "prone", sizeAtMost: "huge", slot: "pact", weapon: "pact-of-the-blade", oncePerTurn: true } },
  // Décharge répulsive : chaque rayon qui touche une cible de taille G au plus peut l'éloigner de 3 m en ligne droite — le tour
  // de magie porte l'enchantement « Répulsive » ; la poussée est au choix du joueur, jusqu'à 3 m (`upTo`, #358 étape 3a : une question par rayon qui touche). C12-h : déclarée sur
  // l'invocation elle-même — elle vaut pour le tour de magie qu'elle enchante, quel qu'il soit (Contact glacial, Aspersion empoisonnée…).
  "repelling-blast": { triggers: [{ on: "hit", if: { "activity.enchantedBy": "repelling-blast", "target.sizeAtMost": "lg" },
    do: [{ type: "move", mode: "push", distance: 10, units: "ft", upTo: true }] }] },
  // Lifedrinker (level 9): once per turn (any turn), a pact weapon hit may add 1d6 necrotic, psychic or radiant — offered and typed by
  // the warlock (Core#358; necrotic first, the type used with no answer). The Hit Point Die healing stays with the player (not automated).
  "lifedrinker": { triggers: [{ on: "preDamageRoll", oncePerTurn: true, ask: true, if: { "activity.enchantedBy": "pact-of-the-blade" },
    do: [{ type: "damage", formula: "1d6", damageType: ["necrotic", "psychic", "radiant"] }] }] },
  // Radiant Soul (Celestial 6): once per turn, the Charisma modifier is added to a spell's radiant or fire damage against one of its
  // targets — a choice (Core#358, DAM-11: ticked in advance, it spends no use; the target picked in the window, else the first).
  "radiant-soul": { triggers: [{ on: "preDamageRoll", oncePerTurn: true, ask: true, oneTarget: true, if: { "activity.isSpell": true, "activity.dealsType": ["radiant", "fire"] },
    do: [{ type: "damage", formula: "@abilities.cha.mod", damageType: "weapon" }] }] },
  // Défenses envoûtantes (Archifée 10) : touché par un attaquant visible, l'occultiste peut, en Réaction, diviser les dégâts par
  // deux et soumettre l'attaquant à une sauvegarde de Sagesse — l'activité vise l'attaquant.
  // C12-g : Vengeance ardente (Céleste 14) — les créatures Aveuglées le sont « jusqu'à la fin du tour en cours » (le tour de l'occultiste).
  // §438 : Manuel 3.0.0 — l'Aveuglé commun du compendium `dnd5e.effects` (`4odkdDU1wBQrCMJ1`), posé par l'activité de l'item.
  // `currentTurnEnd` : la fin du tour où l'effet est posé — `casterTurnEnd` le gardait jusqu'à la fin du tour suivant.
  "searing-vengeance": { effectEnds: { KOXCayzftTFF9Kam: "currentTurnEnd", "4odkdDU1wBQrCMJ1": "currentTurnEnd" } },
  // C12-f : « sur un échec, l'attaquant subit des dégâts psychiques égaux aux dégâts que vous avez subis » (`retort`).
  "beguiling-defenses": { retort: { damageType: "psychic" }, triggers: [{ on: "isHit", if: { "target.seesSource": true },
    do: [{ type: "use", activity: "Y2cMdoDnGTyEqs0l", target: "source" }, { type: "halve" }] }] },
  // Chance du ténébreux (Fiélon 6) : « quand vous faites un test de caractéristique ou un jet de sauvegarde, ajoutez 1d10 ; après avoir
  // vu le jet, avant ses effets » (§38) — proposé sur une sauvegarde ratée que le moteur lit ; l'activité « Luck » dépense l'utilisation.
  // §92 : Foulée des fées — après chaque Foulée brumeuse, un effet de plus au choix : Foulée revigorante (1d10 PV temporaires, sur
  // soi ; « ou une créature que vous voyez à 3 m » : au MJ) ou Foulée narquoise (Sagesse pour les créatures à 1,50 m de la case
  // quittée, sinon « Narguée » : Désavantage aux attaques contre d'autres que vous, jusqu'au début de votre tour suivant).
  // §302 : Combattant clairvoyant (Grand Ancien 10) — sauvegarde ratée : « Désavantage à ses jets d'attaque contre vous, Avantage aux vôtres
  // contre elle, pendant le lien ». Durée : 10 minutes (le lien d'Esprit éveillé dure autant de minutes que le niveau ; à partir de 10).
  "clairvoyant-combatant": {
    effectDurations: { HMegeL0quWtCaUFV: { seconds: 600 } },
    triggers: [
      { on: "preAttackRoll", via: "effect", fromEffect: "HMegeL0quWtCaUFV", if: { "target.hasEffectFrom": "clairvoyant-combatant" }, do: [{ type: "advantage" }] },
      { on: "preAttackRoll", via: "effect", fromEffect: "HMegeL0quWtCaUFV", if: { "source.hasEffectFromTarget": "clairvoyant-combatant" }, do: [{ type: "disadvantage" }] }
    ]
  },
  // §438 : Manuel 3.0.0 — l'Échappatoire brumeuse (Archifée 6) est rangée ici, derrière le niveau 6 : la Réaction aux dégâts
  // (« Escape », `Z2DMzP2QpvVjNVLY`, qui renvoie au lancement), Foulée évanescente (`zgz1…`) et Foulée effroyable (`PPfl…`). Les options
  // d'un niveau que l'acteur n'a pas ne sont pas proposées (`levelHidden`). Foulée évanescente : l'Invisible commun (effet distant) cesse à
  // l'attaque, aux dégâts, au sort — par activité (`breaksOnActivity`) : un `breaksOn` de l'item ferait aussi tomber Nargué chez l'ennemi
  // qui attaque.
  "steps-of-the-fey": {
    triggers: [{ on: "preAttackRoll", via: "effect", fromEffect: "sERUxQRn17lzEQbl", if: { "source.hasEffect": "steps-of-the-fey", not: { "source.hasEffectFromTarget": "steps-of-the-fey" } },
      do: [{ type: "disadvantage" }] },
    { on: "isDamaged", do: [{ type: "use", activity: "Z2DMzP2QpvVjNVLY" }] }],
    afterTeleport: { spells: ["misty-step"], options: [{ activity: "QUbshQXhUDQqlu2s" }, { activity: "48TdRWDqCVcC9mh4", around: "left" },
      { activity: "zgz1KLkZUycIeVF9" }, { activity: "PPflqO75qwj2WJP9", around: "left" }, { activity: "PPflqO75qwj2WJP9", around: "arrival" }] },
    saveDamage: { PPflqO75qwj2WJP9: "none" },
    breaksOnActivity: { zgz1KLkZUycIeVF9: ["attack", "damage", "spell"] }
  },
  // §601: Misty Escape (Archfey 6) needs no entry since the Player's Handbook 3.0.0: its options are on steps-of-the-fey (above).
  // The old entry also matched the 2014 SRD Vampire's "Misty Escape" by its identifier.
  // Sorts psychiques (Grand Ancien 3) : « quand vous lancez un sort d'Occultiste qui inflige des dégâts, vous pouvez changer leur type
  // en psychique » — proposé avec les types du sort avant le jet (adapter/engine/messages.mjs). La seconde moitié (Enchantement ou Illusion
  // sans composante verbale ni somatique) reste à la fiche.
  "psychic-spells": { spellDamageTypes: { class: "warlock", types: ["psychic"] } },
  // Projection à travers l'enfer (Fiélon 14) — « une fois par tour, quand vous touchez une créature avec un jet d'attaque » : la
  // sauvegarde de Charisme de l'item (8d10 psychiques et Neutralisé sur un échec) proposée sur le coup, son utilisation dépensée.
  // « Neutralisé jusqu'à la fin de votre prochain tour » : l'effet vient du pack d'effets commun (pas un effet de l'item), sans
  // durée — suivi par son état (`status:`). Restent au joueur : pas de dégâts
  // contre un Fiélon, la cible qui disparaît puis revient, et l'emplacement de pacte qui rend l'utilisation (l'autre activité).
  "hurl-through-hell": { hitRider: { save: "vIY5Deb2vCh5POdP", oncePerTurn: true },
    effectEnds: { "status:incapacitated": "casterTurnEnd" } },
  "dark-ones-own-luck": { rollBonus: { activity: "4A1lkH3i3azHU1YQ", on: ["save", "check"] } }
});
