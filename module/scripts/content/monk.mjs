/**
 * Le Moine du Manuel des joueurs 2024 (SPEC §24), module premium `dnd-players-handbook` 2.2.0 (pack `classes`, items `phbmnk…`).
 * Vocabulaire du PHB-fr (voir `translations/classes` du PHB-fr).
 *
 * Ce que dnd5e fait déjà seul : Défense sans armure, Déplacement sans armure, le dé d'arts martiaux et la Dextérité des frappes à
 * mains nues (item « Unarmed Strike » du moine, activités d'enchantement des armes de moine), Esquive totale (§20), Attaque
 * supplémentaire (budget). Le moteur ajoute ce qui suit (runtime/characters/monk.mjs, runtime/turn/turn.mjs).
 */

export const MONK = Object.freeze({
  // §301 : Chute ralentie (niveau 4) — « votre Réaction quand vous tombez : réduisez les dégâts de chute de cinq fois votre niveau » —
  // avant leur application (l'activité « soin » donne le montant retiré).
  // Défense supérieure (Moine 18, SRD 5.2) : « pendant 1 minute ou jusqu'à ce que vous ayez l'état Neutralisé ».
  "superior-defense": { endsWhen: { incapacitated: "bearer" } },
  // Déplacement sans armure (SRD 5.2) : « tant que vous ne portez pas d'armure et ne maniez pas de Bouclier ».
  "unarmored-movement": { effectWhile: { OEYjH4cLYd0VPaKm: { if: { unarmored: true } } } },
  "slow-fall": { triggers: [{ on: "falls", do: [{ type: "use", activity: "cWpSb7kUmzdpFoc4" }, { type: "reduce" }] }] },
  // §123 : « touchez une créature » — Main guérisseuse (Guerrier de la miséricorde), Toucher du médecin (sa Main guérisseuse),
  // Ultime miséricorde (« touchez le cadavre ») : « personnelles » dans les données du Manuel des joueurs, au contact en vrai.
  "hand-of-healing": { ranges: { iDDZmeoYTIdWukLQ: { value: 5, units: "ft" }, ugC7uePiAZLSL55l: { value: 5, units: "ft" } },
    // §438 : Manuel 3.0.0 — la Main guérisseuse du Toucher du médecin est l'activité `ugC7uePiAZLSL55l` de cet item (niveau 6, quand le
    // Toucher du médecin arrive) ; l'item Toucher du médecin n'a plus d'activité.
    cures: ["blinded", "deafened", "paralyzed", "poisoned", "stunned"], curesOn: "ugC7uePiAZLSL55l" },
  // C12-f : Toucher du médecin — la Main guérisseuse « met aussi fin à l'un de ces états : Aveuglé, Assourdi, Paralysé, Empoisonné, Étourdi ».
  "physicians-touch": { ranges: { stWL2fvcxsh0HFw2: { value: 5, units: "ft" } }, cures: ["blinded", "deafened", "paralyzed", "poisoned", "stunned"], curesOn: "stWL2fvcxsh0HFw2" },
  // C12-f : Incarnation élémentaire — « la Résistance à l'un de ces types, au choix » (la donnée pose les cinq) ; les clés de la foudre et du
  // tonnerre de la donnée (`system.traits.dr`, sans `.value`) ne donnent rien : complétées.
  "elemental-epitome": {
    effectChanges: { ZgNs0IRUKwUrZGn9: [{ key: "system.traits.dr.value", type: "add", value: "lightning" }], rajbPA9Inl0nYnlP: [{ key: "system.traits.dr.value", type: "add", value: "thunder" }] }
  },
  // C12-g : « elle revient à la vie […] et les états Aveuglé, Assourdi, Paralysé, Empoisonné et Étourdi cessent » — Mort compris.
  "hand-of-ultimate-mercy": { ranges: { XtgmW9115BzcLiFr: { value: 5, units: "ft" } }, curesAll: ["dead", "blinded", "deafened", "paralyzed", "poisoned", "stunned"] },
  // C12-g : Concentration parfaite (Moine 15) — « quand vous jouez l'initiative et avez 3 points de concentration ou moins, vous remontez à 4 »
  // (« si vous n'utilisez pas le Métabolisme surnaturel » : celui-ci est proposé d'abord, runtime/rolls/roll-bonus.mjs).
  "perfect-focus": { regainOnInitiative: { item: "monks-focus", upTo: 4 } },
  // Métabolisme surnaturel (Moine 2) — « quand vous jouez l'initiative, vous pouvez regagner tous vos points de crédo dépensés ;
  // vous lancez alors votre dé d'arts martiaux et regagnez autant de points de vie, plus votre niveau de Moine ; une fois par
  // repos long ». L'activité de l'item fait les trois (points rendus, soins, utilisation) : proposée s'il y a des points à regagner.
  "uncanny-metabolism": { regainOnInitiative: { items: ["monks-focus"], activity: "RfyAj9VDmzAJkTL3" } },
  // C12-a : Survivant discipliné (Moine 14) — « si vous ratez une sauvegarde, vous pouvez dépenser 1 point de concentration pour la relancer,
  // et vous devez utiliser le nouveau jet » (l'activité dépense le point).
  "disciplined-survivor": { rollBonus: { activity: "P38SXEOizo5QaG8h", on: ["save"], reroll: {} } },
  // Arts martiaux : « vous pouvez faire une frappe à mains nues par une action Bonus ».
  "martial-arts": { martialArts: true },
  // Concentration du moine : Déluge de coups (2ghJTBhilLrFn9xT) — « 1 point : deux frappes à mains nues par une action Bonus » ;
  // Défense patiente — gratuite : Se désengager (EFzidO6yAapw8d60) ; 1 point : Se désengager et Esquiver (7xj7b6e8tDznDSrE) ;
  // Pas du vent — 1 point : Se désengager et Foncer ; sans point : Foncer seul. L'activité 0MuRZ0Ur95xQTKFq est la version payée
  // dans le Manuel 2.2.0 et la version GRATUITE dans le SRD 5.2 et le Manuel 3.0.0 (le point y passe à `Iv2Y…`) : `{ paid, free }`
  // tranche d'après ce que l'activité dépense, et le saut n'est doublé que pour la forme payée.
  // §236 : Auto-restauration (niveau 10) — « à la fin de chacun de vos tours, vous pouvez mettre fin à l'un de ces états sur vous ».
  "self-restoration": { endsOwnConditions: ["charmed", "frightened", "poisoned"] },
  // §236 : Pas véloce (Main ouverte 11) — « quand vous prenez une action Bonus autre que Pas du vent, vous pouvez aussi utiliser Pas du
  // vent juste après » : gratuit une fois ce tour-là (simplification : jusqu'à la fin du tour, pas seulement « juste après »).
  // §295 : Credo accru (Moine 10) — « trois frappes à mains nues au Déluge de coups au lieu de deux ».
  "heightened-focus": { flurryStrikes: 3 },
  "fleet-step": { fleetStep: { item: "monks-focus", activity: "0MuRZ0Ur95xQTKFq" } },
  "monks-focus": {
    // §438 : Manuel 3.0.0 — à partir du niveau 10, le Déluge, la Défense patiente et le Pas du vent payés d'un point sont des activités
    // « Heightened » de cet item (`r0ou…`, `KpoK…`, `R3sq…`), et le Pas du vent payé d'un point (`Iv2Y…`) est distinct du gratuit.
    flurry: { activity: ["2ghJTBhilLrFn9xT", "r0ou3Al6Dn3tgUC6"], strikes: 2 },
    basicActions: { EFzidO6yAapw8d60: "disengage", "7xj7b6e8tDznDSrE": ["disengage", "dodge"],
      "0MuRZ0Ur95xQTKFq": { paid: ["dash", "disengage"], free: "dash" },
      KpoKztsxm5yuJWk6: ["disengage", "dodge"], Iv2YrISquTZWEjjN: ["dash", "disengage"], R3sqnBDwAjve0FvW: ["dash", "disengage"] },
    // §208 : Pas du vent par un point de focus — « et votre distance de saut est doublée pour le tour ».
    jump: { double: ["0MuRZ0Ur95xQTKFq", "Iv2YrISquTZWEjjN", "R3sqnBDwAjve0FvW"] }
  },
  // Frappe étourdissante (niveau 5) : au plus une fois par tour, sur un coup d'arme de moine ou à mains nues, 1 point impose un JS
  // de Constitution ; la cible qui le rate est Étourdie jusqu'au début du prochain tour du moine, celle qui le réussit voit sa
  // Vitesse réduite de moitié et la prochaine attaque contre elle gagne l'Avantage, sur la même durée. Effets de l'item : Stunned (échec), Slowed (réussite).
  // Paume vibratoire (Main ouverte 17) — « quand vous touchez une créature avec une attaque à mains nues, vous pouvez dépenser 4
  // points de crédo pour déclencher des vibrations » : proposée sur le coup, l'effet « Lethal Vibrations » de l'item posé sur la
  // cible ; « une seule créature à la fois » ; « quand vous y mettez fin, la cible fait un jet de sauvegarde de Constitution » —
  // l'activité de sauvegarde de l'item (10d12 de force, la moitié sur une réussite), qui retire l'effet une fois résolue. Y mettre
  // fin sans dégâts, et à la place d'une attaque de l'action Attaque, restent au joueur.
  "quivering-palm": { hitRider: { effect: "GnIJc9uI54mfAQz8", unarmed: true, pays: "monks-focus", cost: 4 },
    heldEffect: { effect: "GnIJc9uI54mfAQz8", single: true, endedBy: "lBn87Q4yyJXWzLqg" } },
  "stunning-strike": {
    stunningStrike: { activity: "Xto99a8Zt46VLwaR", focus: "monks-focus" },
    savedEffects: ["cj9HhBNKtF6iOsH4"],
    effectEnds: { vofnieSTB0l8rpRg: "casterTurnStart", cj9HhBNKtF6iOsH4: "casterTurnStart" },
    triggers: [{ on: "preAttackRoll", via: "effect", fromEffect: "cj9HhBNKtF6iOsH4", if: { "target.hasEffect": "stunning-strike" },
      do: [{ type: "advantage" }, { type: "consume", side: "target" }] }]
  },
  // Technique de la main ouverte (Main ouverte 3) : « chaque fois que vous touchez une créature d'une attaque du Déluge de coups » —
  // Déstabiliser (pas d'attaque d'opportunité jusqu'au début de son prochain tour), Repousser (JS de Force ou 4,50 m), Renverser
  // (JS de Dextérité ou À terre).
  "open-hand-technique": {
    openHand: { addle: "1jdSaWanuRrdkVs3", push: "XoaS0RtDCGAqrQsf", topple: "5Qgc0K3TfuonkPIG" },
    noOpportunityAttacks: true,
    effectEnds: { uQ474o5Wsv3sEAJK: "bearerTurnStart" },
    triggers: [{ on: "failedSave", if: { "activity.id": "XoaS0RtDCGAqrQsf" }, do: [{ type: "move", mode: "push", distance: 15, units: "ft" }] }]
  },
  // C12-e, #172: Elemental Attunement (Warrior of the Elements 3). While it is on, the Unarmed Strikes reach farther and may deal an
  // elemental type; such a hit offers the Strength save, a failure pushes or pulls the target. It ends when the Monk is Incapacitated.
  "elemental-attunement": {
    attunedStrike: { reach: { value: 10, units: "ft" }, types: ["acid", "cold", "fire", "lightning", "thunder"], save: "vUWH2QBMG6gewncl", move: { value: 10, units: "ft" } },
    endsWhen: { incapacitated: "bearer" },
    // Its only save: `activity.type`, since dnd5e gives the copy it adds to the feature a new id.
    triggers: [{ on: "failedSave", if: { "activity.type": "save" }, do: [{ type: "move", mode: "choose", distance: 10, units: "ft" }] }] },
  // Parade (Deflect Attacks, niveau 3) : « quand un jet d'attaque vous touche et que ses dégâts comptent des dégâts contondants,
  // perforants ou tranchants, votre Réaction réduit les dégâts totaux de 1d10 + Dextérité + niveau de Moine » — l'activité « Reduce »
  // (un soin dans les données) donne le montant, qui est retiré des dégâts de l'attaque au lieu de soigner.
  // §195 : Mouvement acrobatique (niveau 9) — « sans armure ni bouclier, vous pouvez vous déplacer sur des surfaces verticales et sur les
  // liquides pendant votre tour sans tomber pendant ce déplacement » : « Courir sur le mur » (runtime/movement/climb.mjs), sans test, sans
  // vitesse d'escalade ni plafond ; le moine qui finit son tour au mur tombe. Les liquides : non joués.
  "acrobatic-movement": { climbsOnTurn: true },
  // C12-a : Parade d'énergie (Moine 13) — « contre des attaques de tout type de dégâts », pas seulement contondant, perforant, tranchant.
  "deflect-attacks": { triggers: [{ on: "isHit", if: { any: [{ "activity.dealsType": ["bludgeoning", "piercing", "slashing"] }, { "target.hasFeature": "deflect-energy" }] },
    do: [{ type: "use", activity: "rQwRKkuZ7WhnB7v7" }, { type: "reduce" }] }] }
});
