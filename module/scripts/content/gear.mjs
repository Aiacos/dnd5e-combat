/**
 * Les objets du Manuel des joueurs 2024 (SPEC §49) : ce que dnd5e laisse à la main sur leurs effets.
 */

/** L'effet « Burning. » / « Embrasement » que pose le feu grégeois (même id dans le Manuel des joueurs et ses copies). */
const ALCHEMISTS_FIRE_BURNING = "HL12olRyPOCmmMQ5";

/** Les activités de la trousse de soins dont la portée est « personnelle » (Manuel des joueurs, et une copie tierce courante) : au contact. */
const HEALERS_KIT_ACTIVITIES = ["bsWqOT06BB3Vb2hg", "1jlZEx9V2TITY9OT"];

/** Flamme nue : lumière orangée qui vacille (animation « torch » du cœur). */
const FLAME = { type: "torch", speed: 2, intensity: 2 };

/** §121 : une heure (torche, bougie) ; une flasque d'huile, 6 heures. */
const HOUR = { value: 1, units: "hour" };
const OIL = { value: 6, units: "hour" };
/** §346 : la Lanterne à capuchon, capuchon baissé — Lumière faible sur 1,50 m. */
const HOOD = { bright: 0, dim: 5 };
const BULLSEYE = { bright: 60, dim: 120, units: "ft", angle: 53, burn: OIL, fuel: "oil" };

/** The "bound" effect a Chain or a Rope places: Restrained, until the creature escapes. */
const BOUND = Object.freeze({ name: "Bound", type: "base", transfer: false, disabled: false, statuses: ["restrained"],
  system: { changes: [] } });

export const GEAR = Object.freeze({
  // §52 : sources de lumière portées (Manuel des joueurs 2024) — rayon de la lumière vive, puis rayon EXTÉRIEUR de la faible.
  // Bougie : « Lumière vive sur 1,50 m et faible sur 1,50 m de plus » ; Lampe : « vive sur 4,50 m et faible sur 9 m de plus » ;
  // Lanterne à capuchon : « vive sur 9 m et faible sur 9 m de plus » ; §346 : « une action Bonus pour baisser le capuchon : Lumière faible
  // sur 1,50 m » (`hooded`, menu de l'objet allumé) ;
  // Lanterne sourde : « vive dans un cône de 18 m et faible sur 18 m de plus » ; Torche : « vive sur 6 m et faible sur 6 m de plus ».
  // §121 : « une torche brûle 1 heure », « une bougie allumée […] pendant 1 heure » (l'unité brûlée disparaît) ; « une lampe [une
  // lanterne] brûle de l'Huile » — « une flasque d'Huile brûle 6 heures […] ; pas forcément d'affilée : on peut l'éteindre et la
  // rallumer jusqu'à 6 heures en tout ». La torche et la bougie aussi s'éteignent et se rallument (choix de l'utilisateur, 2026-10-10).
  "candle": { carriedLight: { bright: 5, dim: 10, units: "ft", animation: FLAME, burn: HOUR } },
  "lamp": { carriedLight: { bright: 15, dim: 45, units: "ft", animation: FLAME, burn: OIL, fuel: "oil" } },
  "lantern-hooded": { carriedLight: { bright: 30, dim: 60, units: "ft", burn: OIL, fuel: "oil", hooded: HOOD } },
  // O1 (§335) : une seconde Lanterne à capuchon du Manuel, en consommable, sous l'identifiant « hooded-lantern ».
  "hooded-lantern": { carriedLight: { bright: 30, dim: 60, units: "ft", burn: OIL, fuel: "oil", hooded: HOOD } },
  // La lanterne sourde : « lantern-bullseye » dans le Manuel des joueurs, « bullseye-lantern » dans le SRD de dnd5e.
  "lantern-bullseye": { carriedLight: BULLSEYE },
  "bullseye-lantern": { carriedLight: BULLSEYE },
  "torch": { carriedLight: { bright: 20, dim: 40, units: "ft", animation: FLAME, burn: HOUR } },
  // Boîte à amadou : « l'utiliser pour allumer une Bougie, une Lampe, une Lanterne ou une Torche […] prend une action Bonus ».
  "tinderbox": { kindles: true },
  // §187 : Chausse-trapes — « couvrir une case de 1,50 m à 1,50 m de soi ; une créature qui entre dans la zone pour la première fois
  // d'un tour fait un JS de Dextérité DD 15 ou subit 1 dégât perforant et sa Vitesse tombe à 0 jusqu'au début de son prochain tour ;
  // il faut 10 minutes pour les récupérer ». Billes — « une zone de 3 m de côté à 3 m de soi ; […] DD 10 ou À terre ; 10 minutes pour
  // les récupérer ». La zone reste au sol (runtime/items/scatter.mjs) : qui y entre s'arrête sur sa première case, puis la sauvegarde.
  // Chain (SRD 5.2): "As a Utilize action, you can wrap a Chain around an unwilling creature within 5 feet of yourself that has
  // the Grappled, Incapacitated, or Restrained condition if you succeed on a DC 13 Strength (Athletics) check. If the creature's
  // legs are bound, the creature has the Restrained condition until it escapes. Escaping the Chain requires the creature to make
  // a successful DC 18 Dexterity (Acrobatics) check as an action." The data carries the three checks; nothing placed the
  // condition, and the escape is written as plain text (no enricher): `escapeCheck` gives it to the engine.
  "chain": { contest: { activity: "nkqvEiPdXCyiJ9ub", skill: "ath", dc: 13, effect: "dasChainBound000" },
    escapeCheck: { skill: "acr", dc: 18 },
    dataFixes: [{ effect: "dasChainBound000", create: BOUND },
      { path: "system.activities.nkqvEiPdXCyiJ9ub.effects", from: [], value: [{ _id: "dasChainBound000" }] }] },
  // Rope (SRD 5.2): "As a Utilize action, you can tie a knot with Rope if you succeed on a DC 10 Dexterity (Sleight of Hand)
  // check. [...] You can bind an unwilling creature with the Rope only if the creature has the Grappled, Incapacitated, or
  // Restrained condition. If the creature's legs are bound, the creature has the Restrained condition until it escapes. Escaping
  // the Rope requires the creature to make a successful DC 15 Dexterity (Acrobatics) check as an action." Reading: the knot
  // tied on a creature binds it.
  "rope": { contest: { activity: "Y0LvyxjfVHNbp4CG", skill: "slt", dc: 10, effect: "dasRopeBound0000" },
    escapeCheck: { skill: "acr", dc: 15 },
    dataFixes: [{ effect: "dasRopeBound0000", create: BOUND },
      { path: "system.activities.Y0LvyxjfVHNbp4CG.effects", from: [], value: [{ _id: "dasRopeBound0000" }] }] },
  // The falling net trap of the Dungeon Master's Guide 2024 (official Foundry module, read in 3.0.0; recognised by its source,
  // content/sources.mjs): a creature caught is Restrained until it escapes, by an Athletics check as an action, whose DC is the
  // one of the save and grows with the level bracket — one « Trigger » activity per bracket. The item's text writes that check in
  // plain words; its only roll link is the Perception check that finds the trap, which the text reader took for the escape.
  // Not carried: freeing another creature within reach, the automatic success of a Huge or larger creature, destroying the net.
  "dmg-falling-net-trap": { escapeCheck: { skill: "ath", dc: 10,
    dcByActivity: { "6WqmHWV90mAkdAeH": 10, "rmt1MtwWIH7aBw3K": 12, "NTDTHoQD2IlXyilR": 14, "9KsWyFHzUljZAn3j": 16 } } },
  "caltrops": { scatter: true, triggers: [{ on: "enter", do: [{ type: "replay" }] }] },
  "ball-bearings": { scatter: true, triggers: [{ on: "enter", do: [{ type: "replay" }] }] },
  // §54 : Huile — une sauvegarde de Dextérité ratée laisse la cible huilée pendant 1 minute ; tant qu'elle l'est, des dégâts de
  // feu lui en infligent 5 de plus (runtime/items/oil.mjs). L'activité « Lancer »
  // ne pose aucun effet : la marque « oiled » le porte.
  // §188 : « lorsque vous effectuez l'action Attaque, vous pouvez remplacer l'une de vos attaques par le jet d'une flasque » (le lancer,
  // pas l'étalage) ; « étaler […] une zone de 1,50 m de côté » qui, « embrasée, brûle jusqu'à la fin du tour 2 rounds après son
  // allumage (12 secondes) et inflige 5 dégâts de feu à toute créature qui pénètre dans la zone ou y termine son tour, une fois par
  // tour » (runtime/areas/flammable.mjs).
  "oil": {
    triggers: [{ on: "failedSave", do: [{ type: "mark", mark: "oiled", label: "Marque.Huile", seconds: 60 }] }],
    replacesAttack: ["FoeoumkYcnAsGCRo"],
    flammable: { ground: true, damage: "5", type: "fire", rounds: 2, seconds: 12, on: ["enter", "turnEnd"] },
    // §195 : la flaque est une surface glissante (« couverte de glace ou d'huile », Pantoufles d'araignée).
    slippery: true
  },
  // §195 : Pantoufles d'araignée (Guide du maître) — « monter, descendre, traverser des surfaces verticales et marcher au plafond, les
  // mains libres. Vous avez une vitesse d'escalade égale à votre Vitesse. Mais pas sur une surface glissante, couverte de glace ou d'huile
  // par exemple ». Le plafond : core/movement/climb.mjs ; la vitesse, absente des données, tenue par le MJ actif tant qu'elles sont portées et
  // harmonisées (runtime/movement/speed-grants.mjs). Limite : sur une surface glissante, cette vitesse d'escalade reste (seul le plafond est refusé).
  "slippers-of-spider-climbing": { notOnSlippery: true, grantsSpeeds: { climb: "walk" } },
  // Cape d'arachnide : « une vitesse d'escalade égale à votre Vitesse » — l'effet des données écrit 1 (`upgrade`), comme Pattes
  // d'araignée ; l'effet est transféré par l'item (pas créé sur l'acteur) : la Vitesse lui est accordée à côté, et l'`upgrade` garde la
  // plus grande des deux.
  "cloak-of-arachnida": { grantsSpeeds: { climb: "walk" } },
  // Yeux de l'aigle, Robe aux yeux (SRD 5.2) : « vous avez l'Avantage aux tests de Sagesse (Perception) qui reposent sur la vue » —
  // la donnée n'en porte rien. À l'action Chercher, qui ne trouve que ce que le chercheur peut voir (core/vision/search.mjs).
  "eyes-of-the-eagle": { searchBonus: { advantage: true } },
  "robe-of-eyes": { searchBonus: { advantage: true } },
  // §53 : Élixir de santé — « les états suivants prennent fin : Aveuglé, Assourdi, Paralysé et Empoisonné » ; Potion de vitalité —
  // « supprime tout niveau d'Épuisement et met fin à l'état Empoisonné » (les dés de vie au maximum pendant 24 h : au MJ).
  "elixir-of-health": { curesAll: ["blinded", "deafened", "paralyzed", "poisoned"] },
  "potion-of-vitality": { curesAll: ["exhaustion", "poisoned"] },
  // §208 : Bottes de saut et de célérité — « une fois à chacun de vos tours, sauter jusqu'à 9 m pour seulement 3 m de déplacement ».
  "boots-of-striding-and-springing": { jump: { fixed: { distance: 30, cost: 10, from: "equipped" } } },
  // §53 : Croissance — « l'effet "agrandir" du sort Agrandissement/rapetissement » ; Rapetissement — « l'effet "rapetisser" »
  // (effets du sort, mêmes ids dans le Manuel des joueurs et le SRD : content/spells.mjs, SIZE_CHANGES).
  "potion-of-growth": { potionEffect: "Wi2E10l7n6Ka8k6u" },
  // « Quand vous buvez cette potion, vous pouvez lancer la version de niveau 3 du sort Amitié avec les animaux » : sur une bête.
  "potion-of-animal-friendship": { castTargets: true },
  // Héroïsme : « 10 points de vie temporaires […] et l'effet du sort Bénédiction » — l'effet « Blessed » (dHNT1jBXfvYuNH16) de l'item
  // n'est pas relié à l'activité de soin (gdyQxFAXH5PM9qy5) dans les données du Guide : on l'y relie.
  "potion-of-heroism": { choice: { pool: { gdyQxFAXH5PM9qy5: ["dHNT1jBXfvYuNH16"] } } },
  // Vol : « une vitesse de vol égale à votre Vitesse […] et vous pouvez faire du vol stationnaire » — l'effet « Flyer » ne donne que
  // le vol stationnaire. Escalade : « une vitesse d'escalade égale à votre Vitesse » — l'effet « Climber » n'a aucun changement.
  "potion-of-flying": { effectChanges: { GIybtF2qEmtPCOZj: [{ key: "system.attributes.movement.fly", type: "upgrade", value: "@walk" }] } },
  "potion-of-climbing": { effectChanges: { D6fYii3nkDC4Tsbi: [{ key: "system.attributes.movement.climb", type: "upgrade", value: "@walk" }] } },
  "potion-of-diminution": { potionEffect: "NXdtOxX4HvPeodml" },
  // Trousse de soins : une action Utiliser et une utilisation stabilisent une créature Inconsciente à 0 PV, sans test de
  // Médecine — l'activité utilitaire de dnd5e ne fait rien (runtime/health/stabilize.mjs).
  // Sa portée est « personnelle » dans le Manuel des joueurs (et une copie tierce courante) alors qu'elle vise une créature : au contact.
  "healers-kit": {
    stabilizes: true,
    ranges: Object.fromEntries(HEALERS_KIT_ACTIVITIES.map(id => [id, { value: 5, units: "ft" }])),
    targets: { unaffectedIf: { any: [{ "target.atZero": false }, { "target.isDead": true }] } }
  },
  // Feu grégeois : « la cible […] subit 1d4 dégâts de feu et commence à brûler » — l'effet posé n'a pas l'état `burning` de dnd5e
  // (simple nom) : `burns` le déclare « En feu », la règle générale fait le reste (§212, runtime/effects/burning.mjs : 1d4 de feu au début de
  // chacun de ses tours, « Éteindre les flammes » par une action, À terre).
  "alchemists-fire": { burns: [ALCHEMISTS_FIRE_BURNING] }
});
