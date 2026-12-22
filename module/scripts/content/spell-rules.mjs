/**
 * Sorts du Manuel des joueurs 2024 à règles multiples (SPEC §37), une entrée complète par identifiant dnd5e, fusionnée par-dessus
 * les tables par brique comme les classes. Items `phbspl…` du pack `spells` du module premium `dnd-players-handbook` 2.2.0.
 */

/**
 * Malédiction (niveau 3, Clerc, Barde, Magicien…), `phbsplBestowCurs`. Quatre activités de sauvegarde de Sagesse, une par malédiction
 * (le lanceur la choisit en choisissant l'activité) ; la durée et la concentration sont celles des effets et du sort (dnd5e).
 *  - « Curse Ability » ne relie AUCUN des six effets « Cursed <caractéristique> » (Désavantage aux tests et sauvegardes, par
 *    `system.abilities.<x>.check|save.roll.mode`) : la réserve `choice.pool` les propose, le lanceur en choisit un. Défaut des
 *    données : « Cursed Wisdom » porte deux fois le Désavantage aux sauvegardes et pas celui aux tests.
 *  - « Cursed Attacks » (`u7Yc7mxHYPDvipS1`, sans changement) : « Désavantage aux jets d'attaque contre vous ».
 *  - « Cursed Actions » (`T3x6XvQbSkg6kW6u`) : « en combat, un jet de sauvegarde de Sagesse au début de chacun de ses tours, ou
 *    l'action Esquiver » — la sauvegarde de l'activité qui l'a posé ; réussie, la malédiction reste.
 *  - « Cursed Resilience » (`DRsQi8p3Zvhte2G0`) : « si vous lui infligez des dégâts par un jet d'attaque ou un sort, 1d8 dégâts
 *    nécrotiques de plus » — sur l'item du lanceur, comme Maléfice.
 */
const BESTOW_CURSE = {
  // §403 : « avec un emplacement de niveau 4, Concentration jusqu'à 10 minutes ; de niveau 5 ou plus, le sort ne demande pas de
  // Concentration et dure 8 heures (niveau 5–6) ou 24 heures (niveau 7–8) ; de niveau 9, jusqu'à ce qu'il soit dissipé ».
  durationByLevel: [{ from: 4, seconds: 600 }, { from: 5, seconds: 28800, concentration: false },
    { from: 7, seconds: 86400, concentration: false }, { from: 9, concentration: false }],
  // §295 : « Curse Resilience » porte 1d8 nécrotiques sur sa sauvegarde dans la donnée ; ces dés ne tombent qu'aux coups suivants.
  noDamage: ["fkQUKM8bxHgAUcg5"],
  choice: {
    effects: "one",
    pool: { PYFPZ4aLWjKJ1tLZ: ["m5aRx9iXnJi2WWPU", "pG5HdDpW8VELR1O3", "BXWN6AGeNbxrRBUZ", "eA7PgIuucNGqZ1AS", "qLBTtRHOpGfv4IAb", "2Xjz5PKhyDferpZ7"] }
  },
  triggers: [
    { on: "preAttackRoll", via: "effect", fromEffect: "u7Yc7mxHYPDvipS1",
      if: { "source.hasEffectFromTarget": { item: "bestow-curse", effect: "u7Yc7mxHYPDvipS1" } }, do: [{ type: "disadvantage" }] },
    { on: "startOfTurn", via: "effect", fromEffect: "T3x6XvQbSkg6kW6u", do: [{ type: "resave", keep: true, onFail: "dodge" }] },
    { on: "preDamageRoll",
      if: { any: [{ "activity.isAttack": true }, { "activity.isSpell": true }], "target.hasEffectFrom": { item: "bestow-curse", effect: "DRsQi8p3Zvhte2G0" } },
      do: [{ type: "damage", formula: "1d8", damageType: "necrotic" }] }
  ]
};

/** §284 : danser sur place — toutes les Vitesses à 0 tant que l'effet dure (Danse irrésistible d'Otto). */
const DANCE_IN_PLACE = Object.freeze(["walk", "fly", "swim", "climb", "burrow"].map(m => ({ key: `system.attributes.movement.${m}`, type: "override", value: 0 })));

export const SPELL_RULES = Object.freeze({
  // §43.1 : Pétrification — l'effet d'une sauvegarde réussie (Vitesse 0) tombe au début du prochain tour du lanceur.
  // §402 : Discours captivant — « les créatures que vous ou vos compagnons combattez réussissent automatiquement ».
  "enthrall": { saveAutoSuccess: { fighting: true } },
  // Flétrissement (SRD 5.2) : « une Plante rate automatiquement la sauvegarde ».
  "blight": { saveAutoFail: { types: ["plant"] } },
  // §402 : « une Créature artificielle réussit automatiquement » (l’effet sur réussite, Incapable de se déplacer, reste posé).
  "flesh-to-stone": { saveAutoSuccess: { types: ["construct"] }, effectEnds: { sFyjp6wt9bjyIl9W: "casterTurnStart" } },
  // §43.2 — une action met fin à l'effet.
  // Danse irrésistible d'Otto : « à chacun de ses tours, la cible peut prendre une action pour se ressaisir et réitérer la
  // sauvegarde » ; la danse d'une sauvegarde réussie cesse à la fin du prochain tour de la cible.
  // §284 : les deux effets sont vides dans la donnée — « doit dépenser tout son mouvement à danser sur place » (Vitesses à 0) ; sous
  // Charmé, « Désavantage aux JS de Dextérité » (les jets d'attaque : content/triggers.mjs).
  "ottos-irresistible-dance": { actionEnds: { MpToumiJ2o3S16K7: { by: "bearer", roll: "save" } }, effectEnds: { UhFtBDEZEDpVgz9G: "bearerTurnEnd" },
    effectChanges: {
      MpToumiJ2o3S16K7: [...DANCE_IN_PLACE, { key: "system.abilities.dex.save.roll.mode", type: "add", value: "-1" }],
      UhFtBDEZEDpVgz9G: DANCE_IN_PLACE
    } },
  // Forme gazeuse : « ou si elle prend une action Magie pour mettre fin au sort sur elle-même ».
  // §295 : « le sort prend fin si la cible tombe à 0 PV » ; « son seul mode de déplacement est une vitesse de vol de 3 m ».
  "gaseous-form": { actionEnds: { QeYsfnjEj2T9A3C8: { by: "bearer" } }, endsWhen: { zeroHp: true },
    effectChanges: { QeYsfnjEj2T9A3C8: ["walk", "swim", "climb", "burrow"].map(m => ({ key: `system.attributes.movement.${m}`, type: "override", value: "0" })) } },
  // Tremblement de terre, « Buried in Rubble » : « un test de Force (Athlétisme) DD 20 par une action pour s'en extraire ».
  // §91 : « à l'incantation et à la fin de chacun de vos tours, chaque créature au contact du sol de la zone fait un JS de Dextérité ;
  // en cas d'échec, À terre et sa Concentration rompue » — la sauvegarde de l'incantation rejouée à la fin des tours du lanceur, sur
  // les créatures au sol ; terrain difficile. Crevasses et structures : au MJ (activités de la donnée).
  "earthquake": {
    actionEnds: { "6UanNy7OTib1zFSq": { by: "bearer", roll: "check" } },
    casterPulse: { at: "turnEnd", ground: true, by: [{ from: 1, to: 10, activity: "Z1voDdIYLdJfGwMH" }] },
    difficultTerrain: {},
    triggers: [{ on: "failedSave", if: { "activity.id": "Z1voDdIYLdJfGwMH" }, do: [{ type: "status", status: "prone" }, { type: "breakConcentration" }] }]
  },
  // §91 : Boule de feu à retardement — « les dégâts augmentent de 1d6 chaque fois que votre tour prend fin tandis que le sort persiste » :
  // à la fin des tours du lanceur, « Augmenter les dégâts de fin de tour » est UTILISÉE (elle ajoute une utilisation au sort, que
  // l'explosion lit : 12d6 + (@item.uses.value)d6) ; « lorsque le sort prend fin, la bille explose » : la zone tombe, l'explosion
  // (sphère de 6 m) part de son centre. La bille touchée ou lancée : au MJ (« Bille touchée »).
  "delayed-blast-fireball": {
    casterPulse: { at: "turnEnd", by: [{ from: 1, to: 10, activity: "9i14Jmun9em69EnX", use: true }] },
    zoneEnd: { activity: "M15GlfjeWy7Cdiqn" }
  },
  // §91 : Tsunami — « au début de chacun de vos tours suivants, le mur s'éloigne de 15 m de vous ; les créatures dans l'espace où il
  // se déplace font un JS de Force ou 5d10 contondants » : la zone s'éloigne, « Effet de début du tour » paie une utilisation (le
  // compteur des rounds, que ses dés lisent : (@item.uses.value)d10) et rejoue sur ce qui est dedans ; plus d'utilisation, le sort
  // prend fin. Créatures emportées, nage, taille TG au plus : au MJ.
  "tsunami": {
    casterPulse: { at: "turnStart", away: { distance: 50, units: "ft" }, untilSpent: true, by: [{ from: 1, to: 6, activity: "o7MOuS6uL1ZV3dhe", pay: true }] }
  },
  // §91 : Interdiction — la barrière n'a pas de zone dans la donnée : un carré de 60 m (3 600 m²) fourni, posé à la souris ; « une
  // créature désignée qui entre dans la zone pour la première fois d'un tour ou y termine son tour subit 5d10 dégâts nécrotiques ou
  // radiants » — rejeu de « Dégâts créature interdite » ; désignées : les six types que le sort permet (le choix d'un sous-ensemble, le
  // type de dégâts — demandé au jet —, le mot de passe, le voyage planaire et la téléportation : au MJ).
  // Interdiction : le sort peut se lancer en rituel selon son texte — la donnée n'en a pas la propriété.
  "forbiddance": {
    dataFixes: [{ path: "system.properties", from: ["vocal", "somatic", "material"],
      value: ["vocal", "somatic", "material", "ritual"] }],
    selfZone: { T2XK004SAb09LvvP: { type: "cube", size: 200, units: "ft" } },
    targets: { types: ["aberration", "celestial", "elemental", "fey", "fiend", "undead"] },
    triggers: [{ on: ["enter", "turnEnd"], do: [{ type: "replay", activity: "9IBiOeIf2PC1wcLp" }] }]
  },
  // §91 : Tempête vengeresse — la pose (Constitution, 2d6 tonnerre, Assourdi) ; puis au début des tours suivants du lanceur, sur ce
  // qui est sous le nuage : tour 2 pluie acide (4d6), tour 3 six éclairs (Dextérité, 10d6 ; les ennemis d'abord), tour 4 grêle
  // (2d6), tours 5 à 10 bourrasque (1d6 froid). Le texte range dans ces tours 5 à 10 le terrain difficile, la visibilité nulle et,
  // §367, « les attaques à distance avec une arme y sont impossibles » : tous trois dès le quatrième rejeu, pas dès la pose.
  "storm-of-vengeance": {
    casterPulse: { at: "turnStart", by: [
      { from: 1, activity: "WOo8u0FLAzNMpMJN" }, { from: 2, activity: "Fd8ZGgmDyNmJJuj3", max: 6 },
      { from: 3, activity: "H4uCtCkANBkttnov" }, { from: 4, to: 9, activity: "yt2oWWelZl1zV4CB" }] },
    difficultTerrain: { fromPulse: 4 },
    obscures: { fromPulse: 4 },
    noRangedWeapons: { fromPulse: 4 }
  },
  // Secouer un dormeur : « quelqu'un prend une action pour la secouer » — Sommeil (à 1,50 m), Motif hypnotique, Mauvais œil
  // (« Asleep »), Symbole (« Sleeping »).
  // §296 : « chaque créature de votre choix dans la sphère » — les alliés épargnés.
  "sleep": { actionEnds: { "04Wa4xUzjA31kPno": { by: "other", verb: "wake" } }, zoneAffects: "enemy" },
  "hypnotic-pattern": { actionEnds: { mjAs8ssQlgp0AQOp: { by: "other", verb: "wake" } } },
  "eyebite": { actionEnds: { "5btX5iwwleMMzkvj": { by: "other", verb: "wake" } }, targets: { unaffectedIf: { "target.hasMark": "eyebite-saved" } } },
  // §91 : Symbole, Discorde — « ses tests de caractéristique s'effectuent avec le Désavantage » (l'effet de la donnée est vide).
  // §403 : « … la magie du glyphe agit pendant 10 minutes : une créature qui entre dans la sphère, ou qui y finit son tour, y est soumise
  // (une fois par tour) » — la sphère de l'activité déclenchée dure 10 minutes (`zoneLasts`) et rejoue (content/triggers.mjs).
  "symbol": {
    zoneLasts: { seconds: 600 },
    actionEnds: { A1VA7t5gB7ODNsr6: { by: "other", verb: "wake" } },
    effectChanges: { YAwLt85sPQpUCIBI: ["str", "dex", "con", "int", "wis", "cha"].map(a => ({ key: `system.abilities.${a}.check.roll.mode`, type: "add", value: "-1" })) }
  },
  // Frappe piégeuse : la cible, ou toute créature qui l'atteint, peut dépenser une action en test de Force (Athlétisme) contre le
  // DD du lanceur — la cible passe par l'évasion d'une entrave (§16.54) ; ceci ouvre le test à une autre créature.
  // §81 : la sauvegarde du lancement (dnd5eactivity000) porte 1d6 perforants dans la donnée (PHB premium et SRD de dnd5e), que le
  // texte 2024 ne donne pas : les dégâts ne tombent qu'au début des tours de la cible entravée (« Start of Turn Damage », §80).
  // §208 : Saut — « une fois à chacun de ses tours, jusqu'à la fin du sort, la créature peut sauter jusqu'à 9 m pour 3 m de
  // déplacement » : porté par l'effet du sort (« Jump », Esyd01OZ3NCv8gtp) sur la créature touchée.
  "jump": { jump: { fixed: { distance: 30, cost: 10, from: "effect" } } },
  // §206 : comme les châtiments — proposée après un coup d'arme, au corps à corps comme à distance (« immédiatement après avoir touché
  // une créature avec une arme ») ; la cible fait son jet de Force, avec l'Avantage si elle est de taille G ou supérieure.
  "ensnaring-strike": { actionEnds: { tFGMG3cjQTEeAhv2: { by: "other", roll: "check" } }, noDamage: ["dnd5eactivity000"],
    smite: { save: "dnd5eactivity000", any: true }, saveAdvantageSize: "lg" },
  // Hâte (niveau 3), `phbsplHaste00000` : « quand le sort prend fin, la cible est Neutralisée et sa Vitesse est de 0 jusqu'à la fin
  // de son prochain tour » — l'effet « Lethargy » (S5XcFawnnNHO8bUr) posé quand « Hasted » (NEFWcyysYgsE6de3) cesse, d'où que
  // vienne la fin (durée, concentration rompue, dissipation) ; §42.2, runtime/effects/endings.mjs.
  // §157 : « une action supplémentaire à chacun de ses tours, qui ne peut servir qu'à Attaquer (une seule attaque), Foncer, Se
  // désengager, Se cacher ou Utiliser » — `limitedAction` sur l'effet « Hasted ».
  "haste": { limitedAction: "NEFWcyysYgsE6de3", effectThen: { NEFWcyysYgsE6de3: "S5XcFawnnNHO8bUr" }, effectEnds: { S5XcFawnnNHO8bUr: "bearerTurnEnd" } },
  "bestow-curse": BESTOW_CURSE,
  // Dissipation de la magie (niveau 3, Clerc, Druide…), `phbsplDispelMagi` : une activité utilitaire sans effet ; le moteur fait
  // cesser les sorts en cours sur les cibles désignées (§37.2, runtime/spells/dispel.mjs).
  "dispel-magic": { dispel: true },
  // §403 : Bourrasque — « chaque mètre parcouru en direction de vous coûte 2 m de déplacement » dans la Ligne (runtime/movement/move-gate.mjs).
  "gust-of-wind": { windward: true },
  // §403 : Rayon de lune — « tant qu'elle reste dans la lumière, elle ne peut pas prendre une autre forme » : une transformation lancée
  // depuis le cylindre est refusée (la créature qui en vise une autre dedans : au MJ).
  "moonbeam": { formLock: true },
  // §403 : Liberté de mouvement — « la Vitesse de la cible ne peut pas être réduite par la magie » (l'immunité à Paralysé et
  // Entravé, le terrain difficile ignoré : l'effet « Unrestricted Movement » de la donnée). Une réduction déjà posée avant le sort
  // reste ; « 1,50 m de déplacement pour échapper à une empoignade » : au MJ.
  "freedom-of-movement": { keepsSpeed: true },
  // Silence (niveau 2, Clerc, Barde, Rôdeur), `phbsplSilence000` : « une créature entièrement dans la Sphère est immunisée contre les
  // dégâts de tonnerre et Assourdie ; on ne peut pas y lancer de sort à composante verbale » — l'effet « Silenced » de l'item (Assourdi,
  // `silenced` que la légalité lit déjà, §17 ; immunité au tonnerre), porté dans la zone (§37.4).
  "silence": { zoneEffects: true, silences: true },
  // §69 : terrain difficile de la zone, perdu par les données du Manuel des joueurs premium (`behaviors` vide ; le SRD de dnd5e
  // l'a). Enchevêtrement (« le sol de la zone devient un Terrain difficile », plantes), Croissance d'épines (plantes), Toile
  // d'araignée (toiles), Graisse, Tempête de neige (« Terrain difficile »), Tentacules noirs d'Evard. Croissance végétale et Mur
  // d'épines (4 m de déplacement par mètre) ne sont pas du terrain difficile ordinaire : non repris.
  // §70 : Appel de la foudre — le nuage (cylindre de 18 m) reste ; chaque lancement vise un éclair de 1,50 m dessous ; « dehors, par
  // temps d'orage » : +1d10 (question à l'incantation). La relance sans emplacement (`recast`) et l'éclair (`bolt`) : content/bursts.mjs.
  // §469 : Manuel 3.0.0 — « Cast Spell » (utilitaire) ne fait que poser le nuage ; l'éclair est « Lightning Strike » (3d10), et
  // « Lightning Strike (Storm) » (4d10) sa variante quand l'orage était déjà là.
  "call-lightning": { storm: { bonus: "1d10", strike: "dnd5eactivity000", stormStrike: "8DvTC5lYcdKn1Q3r" } },
  // §120 : Caresse du vampire (niveau 3) — « vous regagnez des PV égaux à la moitié des dégâts nécrotiques infligés » (runtime/damage/lifesteal.mjs) ;
  // « tant que le sort dure, vous pouvez refaire l’attaque à chacun de vos tours par une action Magie » : la relance sans emplacement (content/bursts.mjs).
  "vampiric-touch": { lifesteal: { damageType: "necrotic", fraction: 0.5 } },
  // §73 : Protection contre la mort (niveau 4) — « la première fois que la cible devrait tomber à 0 PV, elle tombe à 1 PV, et le sort
  // prend fin » (adapter/health/ward.mjs). L'effet qui tuerait sur le coup sans dégâts : au MJ.
  "death-ward": { wardsAtZero: true },
  // §303 : Aide — les PV maximum relevés avant le soin des PV actuels.
  "aid": { effectsFirst: true },
  // Festin des héros (SRD 5.2) : « ses PV maximum augmentent de 2d10, et elle gagne autant de PV » — « Consume Feast » soigne de
  // 2d10 et pose les bienfaits, mais le maximum ne bougeait pas.
  "heroes-feast": { effectsFirst: true, healRaisesMax: true },
  // §75 : Cordon de flèches — quatre projectiles, puis le sort prend fin (content/triggers.mjs).
  // §303 : « quatre munitions », « deux de plus par niveau d'emplacement au-dessus du 2e » — 2 × le niveau de lancement.
  // §366 : « vous pouvez désigner des créatures, que le sort ignore » — les alliés du lanceur.
  "cordon-of-arrows": { zoneCharges: "2 * @item.level", zoneAffects: "enemy" },
  // §71 : Dague des ombres (Familier de vampire, Monster Manual 2024, `mmUmbralDagger00`) — « si la cible tombe à 0 point de vie en
  // raison de cette attaque, elle se retrouve Stabilisée mais subit l'état Empoisonné pendant 1 heure ; tant qu'elle est Empoisonnée,
  // elle est Paralysée » : l'effet « Empoisonné et Paralysé » de l'item ne passe que si la cible est à 0 PV après les dégâts, et
  // elle est stabilisée (ni jet contre la mort ni mort, même un PNJ).
  "umbral-dagger": { stableAtZero: true, effectsIf: { "target.atZero": true } },
  "entangle": { difficultTerrain: { types: ["plants"] } },
  "spike-growth": { difficultTerrain: { types: ["plants"] } },
  // §158 (relevé des sorts, lot 2 : zones qui durent). Toile d'araignée : « … qui y entre pour la première fois d'un tour ou y
  // commence son tour fait un JS de Dextérité ; raté, Entravée tant qu'elle est dans la toile ou jusqu'à ce qu'elle se libère » ; « une
  // action pour un test de Force (Athlétisme) contre votre DD ». Les 2d4 de feu de la donnée sont ceux d'une toile qui brûle : pas
  // lancés au rejeu (la combustion reste au MJ). Zone légèrement obscurcie : non reprise.
  "web": {
    difficultTerrain: { types: ["webs"] },
    noDamage: ["dnd5eactivity000"],
    triggers: [{ on: ["enter", "turnStart"], do: [{ type: "replay" }] }, { on: "failedSave", do: [{ type: "status", status: "restrained" }] }],
    actionEnds: { "status:restrained": { by: "bearer", roll: "check" } },
    // §188 : « Inflammable. Toute portion de toile exposée au feu brûle en 1 round, infligeant 2d4 dégâts de feu à toute créature
    // qui commence son tour dans le feu. » Toute la toile brûle d'un coup (simplification) ; Entravé tombe avec elle.
    flammable: { damage: "2d4", type: "fire", rounds: 1, seconds: 6, on: ["turnStart"], frees: "restrained" }
  },
  // Graisse : « … qui y entre ou y termine son tour fait un JS de Dextérité ou a l'état À terre ». §195 : une surface glissante (les
  // Pantoufles d'araignée n'y tiennent pas).
  "grease": {
    difficultTerrain: {},
    slippery: true,
    triggers: [{ on: ["enter", "turnEnd"], do: [{ type: "replay" }] }, { on: "failedSave", do: [{ type: "status", status: "prone" }] }]
  },
  // §300 : « pénètre dans le Cylindre pour la première fois d'un tour ou y commence son tour » — rien à l'incantation.
  "sleet-storm": { difficultTerrain: {}, quietPose: true },
  // Flamme sacrée (SRD 5.2) : « la cible ne bénéficie pas d'un abri partiel ni d'un abri aux trois quarts pour cette sauvegarde ».
  "sacred-flame": { saveIgnoresCover: true },
  // Antipathie/sympathie (SRD 5.2) : « quand vous lancez le sort, choisissez s'il crée l'antipathie ou la sympathie » — l'activité
  // « Cast » de la donnée pose les deux marques à la fois.
  "antipathy-sympathy": { choice: { effects: "one" } },
  // Glyphe de protection, rune explosive (SRD 5.2) : « le glyphe libère une énergie magique dans une Sphère de 6 m de rayon
  // centrée sur lui ; chaque créature dans la zone effectue un jet de sauvegarde de Dextérité » — l'activité « Explosive Rune »
  // de la donnée n'a pas de zone (elle hérite de la cible du sort, un objet) : elle ne touchait personne.
  "glyph-of-warding": { dataFixes: [
    { path: "system.activities.dnd5eactivity100.target.override", from: false, value: true },
    { path: "system.activities.dnd5eactivity100.target.template.type", from: null, value: "sphere" },
    { path: "system.activities.dnd5eactivity100.target.template.size", from: null, value: "20" },
    { path: "system.activities.dnd5eactivity100.target.affects.type", from: null, value: "creature" }] },
  // Cercle magique (SRD 5.2) : la donnée n'a qu'une sauvegarde de Charisme (celle d'une téléportation vers l'intérieur). La zone
  // pose une marque sur qui s'y tient, sans sauvegarde ni rien à la pose : c'est elle que lisent le Désavantage des attaquants
  // (content/triggers.mjs) et l'immunité à Charmé et Effrayé (content/endings.mjs).
  "magic-circle": { quietPose: true, zoneEffects: true,
    dataFixes: [{ effect: "dasMagicCircle00", create: { name: "Inside the Magic Circle", type: "base", transfer: false,
      disabled: false, statuses: [], system: { changes: [] } } },
    { path: "system.activities.dnd5eactivity000.effects", from: [], value: [{ _id: "dasMagicCircle00" }] }] },
  // Time Stop (SRD 5.2): "You briefly stop the flow of time for everyone but yourself. No time passes for other creatures, while
  // you take 1d4 + 1 turns in a row" — the tracker stays on the caster for those turns (issue #274). What ends the spell early
  // (an action that affects another creature, moving more than 1,000 feet away) is left to the GM.
  "time-stop": { extraTurns: { formula: "1d4 + 1" } },
  // Zone of Truth, Control Water's whirlpool (SRD 5.2): nothing when placed — the save comes on entering and on each
  // creature's turn (content/triggers.mjs).
  "zone-of-truth": { quietPose: true },
  "control-water": { quietPose: true },
  // §300 : « Croissance » — la zone devient un terrain où chaque mètre coûte 4 mètres de déplacement ; elle reste (durée instantanée).
  // Embroussaillement : « temps d'incantation : action » — la donnée laisse l'activation « spéciale » (rien n'était dépensé).
  "plant-growth": { difficultTerrain: { cost: 4 }, usageLimits: { dnd5eactivity000: { cost: "action" } } },
  // §261 : Tempête de grêle — « la zone devient un terrain difficile jusqu'à la fin de votre prochain tour ».
  "ice-storm": { difficultTerrain: { lingers: "casterNextTurnEnd" } },
  // Tentacules noirs d'Evard : « … qui y entre pour la première fois d'un tour ou y termine son tour » rejoue la sauvegarde ; « une action
  // pour un test de Force (Athlétisme) contre votre DD » met fin à Entravé. « Sur un échec, elle subit 3d6 dégâts » : rien sur une
  // réussite, mais l'activité de la donnée porte `onSave: "half"` (relevé des trous, 2026-10-22 : 4 PV sur une réussite, vu en jeu).
  "evards-black-tentacles": {
    difficultTerrain: {},
    triggers: [{ on: ["enter", "turnEnd"], do: [{ type: "replay" }] }],
    actionEnds: { NDytclFrNmC418CS: { by: "bearer", roll: "check" } },
    saveDamage: { dnd5eactivity000: "none" }
  },
  // Brume mortelle, Nuage incendiaire : la sphère rejoue sa sauvegarde à l'entrée et en fin de tour, et « s'éloigne de 3 m de vous au
  // début de chacun de vos tours » (fortement obscurcie : content/bursts.mjs).
  "cloudkill": { triggers: [{ on: ["enter", "turnEnd"], do: [{ type: "replay" }] }], casterPulse: { at: "turnStart", by: [], away: { distance: 10, units: "ft" } } },
  "incendiary-cloud": { triggers: [{ on: ["enter", "turnEnd"], do: [{ type: "replay" }] }], casterPulse: { at: "turnStart", by: [], away: { distance: 10, units: "ft" } } },
  // Fléau d'insectes : rejeu à l'entrée et en fin de tour, terrain difficile (légèrement obscurci : non repris).
  "insect-plague": { difficultTerrain: {}, triggers: [{ on: ["enter", "turnEnd"], do: [{ type: "replay" }] }] },
  // Barrière de lames : mur ou anneau, rejeu à l'entrée et en fin de tour, terrain difficile. (L'abri des trois quarts à travers le
  // mur : non repris.)
  // §172 : posée sur une rangée de cases ; « le mur offre un abri aux trois quarts ».
  "blade-barrier": { difficultTerrain: {}, cellWall: true, coverThrough: "threeQuarters", triggers: [{ on: ["enter", "turnEnd"], do: [{ type: "replay" }] }] },
  // Tempête radieuse de Jallarzi : « tant qu'elle est dans le Cylindre, une créature est Aveuglée et Assourdie et ne peut lancer de
  // sort à composante verbale » — porté par la zone, pas par la sauvegarde ; dégâts à l'entrée et en fin de tour.
  "jallarzis-storm-of-radiance": { zoneEffects: true, triggers: [{ on: ["enter", "turnEnd"], do: [{ type: "replay" }] }] },
  // Faim de Hadar : terrain difficile (Ténèbres : content/lights.mjs).
  "hunger-of-hadar": { difficultTerrain: {} },
  // Nuage nauséabond : « Empoisonnée jusqu'à la fin du tour en cours ; ainsi Empoisonnée, elle ne peut prendre ni action ni action
  // Bonus » (l'effet « Stinking Poison »).
  // §300 : seule une créature qui COMMENCE son tour dans le nuage sauvegarde — rien à l'incantation.
  "stinking-cloud": { noActions: "gFid0DG5HydORpr3", quietPose: true },
  // §300 : « la Vitesse d'une créature est divisée par deux dans l'émanation » — l'effet tombe à sa sortie.
  // §531 (issue #142): SRD 5.2 — "whenever the Emanation enters a creature's space and whenever a creature enters the Emanation or
  // ends its turn there". Unlike Moonbeam ("When the Cylinder appears, each creature in it…"), nothing happens when it appears:
  // creatures already inside at the cast save at the end of their turn, or when the moving Emanation reaches them (`quietPose`,
  // on both the 3.0.0 form and the older form whose save activity places the zone; replaces §438's `enterOnPose`).
  "spirit-guardians": { zoneBound: true, quietPose: true },
  // §302 : Contagion — « Désavantage aux sauvegardes de la caractéristique choisie » (les effets de la donnée ne posent qu'Empoisonné).
  "contagion": { effectChanges: {
    S8jxTZQbT8KKSg5V: [{ key: "system.abilities.str.save.roll.mode", type: "add", value: "-1" }],
    pqGQCk5wZx196HuY: [{ key: "system.abilities.dex.save.roll.mode", type: "add", value: "-1" }],
    "5aPQT5DlL6Igaxh4": [{ key: "system.abilities.con.save.roll.mode", type: "add", value: "-1" }],
    EruTLG8AjsLULgHj: [{ key: "system.abilities.int.save.roll.mode", type: "add", value: "-1" }],
    J77AMHW5tROddZQg: [{ key: "system.abilities.wis.save.roll.mode", type: "add", value: "-1" }],
    xewLYmHBxPTEKPlU: [{ key: "system.abilities.cha.save.roll.mode", type: "add", value: "-1" }]
  } },
  // §301 : Fontaine de lune — « quand vous subissez des dégâts d'une créature visible à 18 m, votre Réaction : sa sauvegarde de Constitution
  // ou Aveuglée » ; seulement sous le sort (l'effet « Wreathed in Light »).
  "fount-of-moonlight": { triggers: [{ on: "isDamaged", if: { "target.hasEffect": "fount-of-moonlight", "target.seesSource": true, "target.within": { distance: 60, units: "ft" } },
    do: [{ type: "use", activity: "dnd5eactivity000", target: "source" }] }] },
  // §301 : Feuille morte — « Réaction quand vous ou une créature à 18 m tombez : jusqu'à cinq créatures descendent lentement, sans dégâts de
  // chute » — avant l'application, la chute annulée (une créature par carte de chute).
  "feather-fall": { triggers: [{ on: ["falls", "allyFalls"], if: { "target.nearSelf": { distance: 60, units: "ft" } },
    do: [{ type: "use", activity: "dnd5eactivity000", target: "target" }, { type: "cancel" }] }] },
  // §86 : Présence royale de Yolande — « Surround Self » (OJHRKWz8JvLzyl9R) n'a pas d'émanation dans la donnée : 10 ft sur soi,
  // posée d'office ; « une créature que vous voyez… vous pouvez la forcer » : les alliés épargnés. Qui y entre (ou que
  // l'émanation recouvre) ou y finit son tour : « Emanation Save » (dzeoGwKOPG7PHbyE, Sagesse, 4d6 psychiques), une fois par tour ;
  // ratée, À terre, et repoussée de 3 m (§366).
  // §263 : « chaque créature de votre choix » dans la zone — la donnée ne le dit pas (`affects.choice` absent) : les alliés du
  // lanceur sont épargnés, comme pour les Esprits gardiens (§16.23). Audit CAT / CPR : Vague destructrice touchait aussi les alliés.
  "destructive-wave": { zoneAffects: "enemy" },
  // §286 : Chaîne d'éclairs — « vers un maximum de trois autres cibles, que vous choisissez, distantes de 9 m ou moins de la première »
  // (le nombre, « @item.level - 2 », est dans la donnée).
  "chain-lightning": { chain: { radius: 30, units: "ft" } },
  "word-of-radiance": { zoneAffects: "enemy" },
  "conjure-barrage": { zoneAffects: "enemy" },
  "conjure-volley": { zoneAffects: "enemy" },
  "yolandes-regal-presence": {
    selfZone: { OJHRKWz8JvLzyl9R: { type: "radius", size: 10, units: "ft" } },
    zoneAffects: "enemy",
    triggers: [
      { on: ["enter", "turnEnd"], do: [{ type: "replay", activity: "dzeoGwKOPG7PHbyE" }] },
      // §366 : « et vous pouvez la pousser jusqu'à 3 m » ; §401 : la distance demandée au lanceur.
      { on: "failedSave", do: [{ type: "status", status: "prone" }, { type: "move", mode: "push", distance: 10, units: "ft", upTo: true }] }
    ]
  },
  // §86 : Invocation d'êtres sylvestres — « Cast » (dnd5eactivity000, la sauvegarde de la pose) sans émanation dans la donnée :
  // 10 ft sur soi ; alliés épargnés ; entrée et fin de tour : « Emanation Save » (UkXLSgFbCBI9CHMf, Sagesse, 5d8 de force), une
  // fois par tour. (« Se désengager par une action Bonus » : l'activité « Disengage » de l'item.)
  // §157 (relevé des sorts, lot 1). Flou : l'effet « Blurred » (PsuBObX6WLcNEvUw, sans changement) n'est relié à aucune activité —
  // posé sur le lanceur ; « une créature dotée de vision aveugle ou de vision véritable n'est pas affectée ».
  "blur": {
    choice: { pool: { dnd5eactivity000: ["PsuBObX6WLcNEvUw"] } },
    triggers: [{ on: "preAttackRoll", via: "effect",
      if: { "target.hasEffect": "blur", not: { "source.hasSense": ["blindsight", "truesight"] } }, do: [{ type: "disadvantage" }] }]
  },
  // État cadavérique : l'effet « Cataleptic » (LEOWoE0nlVC8VRka : Aveuglé, Neutralisé, Vitesse 0, résistances) n'est relié à aucune
  // activité.
  "feign-death": { choice: { pool: { dnd5eactivity000: ["LEOWoE0nlVC8VRka"] } } },
  // Duel forcé : « Désavantage aux jets d'attaque contre toute créature autre que vous » — l'effet « Compelled » est vide. (La laisse
  // de 9 m et les fins du sort : au MJ.)
  // §402 : « elle ne peut pas se déplacer volontairement dans un espace à plus de 9 m de vous » (`leash`, runtime/movement/move-gate.mjs).
  "compelled-duel": { leash: { distance: 30, units: "ft" },
    triggers: [{ on: "preAttackRoll", via: "effect",
      if: { "source.hasEffect": "compelled-duel", not: { "source.hasEffectFromTarget": "compelled-duel" } }, do: [{ type: "disadvantage" }] }]
  },
  // Châtiment de révélation : « les jets d'attaque contre elle ont l'Avantage » (effet posé par `smite.effect`, content/paladin.mjs).
  "shining-smite": {
    triggers: [{ on: "preAttackRoll", via: "effect", if: { "target.hasEffect": "shining-smite" }, do: [{ type: "advantage" }] }]
  },
  // Châtiment de tonnerre : « repoussée de 3 m et À terre » sur une sauvegarde ratée — À terre par l'effet de la donnée.
  "thunderous-smite": { triggers: [{ on: "failedSave", do: [{ type: "move", mode: "push", distance: 10, units: "ft" }] }] },
  // Châtiment de stupeur : « Étourdie jusqu'à la fin de votre prochain tour » — la sauvegarde de la donnée ne pose rien.
  "staggering-smite": {
    triggers: [{ on: "failedSave", do: [{ type: "status", status: "stunned" }] }],
    effectEnds: { "status:stunned": "casterTurnEnd" }
  },
  // Métal brûlant : qui garde l'objet a « le Désavantage aux jets d'attaque et aux tests de caractéristique jusqu'au début de votre
  // prochain tour » — l'effet « Heated Metal » (VVQbCUE5W44bF4QU) est vide. C12-b : la donnée le pose sur un échec ; la règle fait
  // LÂCHER l'objet sur un échec (son arme tenue) et laisse le Désavantage à qui le garde — sur une réussite (`savedEffects`), ou sur un
  // échec quand rien ne se lâche (armure portée : `elseEffect`).
  "heat-metal": {
    savedEffects: ["VVQbCUE5W44bF4QU"],
    effectChanges: { VVQbCUE5W44bF4QU: ["str", "dex", "con", "int", "wis", "cha"].map(a => ({ key: `system.abilities.${a}.check.roll.mode`, type: "add", value: "-1" })) },
    effectEnds: { VVQbCUE5W44bF4QU: "casterTurnStart" },
    triggers: [
      { on: "failedSave", do: [{ type: "disarm", elseEffect: "VVQbCUE5W44bF4QU" }] },
      { on: "preAttackRoll", via: "effect", fromEffect: "VVQbCUE5W44bF4QU", if: { "source.hasEffect": "heat-metal" }, do: [{ type: "disadvantage" }] }
    ]
  },
  // Repli expéditif : « vous effectuez l'action Foncer, et jusqu'à la fin du sort vous pouvez la refaire par une action Bonus » —
  // l'utilisation prend Foncer ; la relancer pendant la concentration ne dépense pas d'emplacement.
  "expeditious-retreat": { basicActions: { dnd5eactivity000: "dash" }, recast: true },
  // Flèche acide de Melf : « sur un échec, la flèche éclabousse la cible d'acide pour la moitié des dégâts initiaux seulement ».
  "melfs-acid-arrow": { halfOnMiss: true },
  // Héroïsme : « au début de chacun de ses tours, elle gagne des PV temporaires égaux à votre modificateur de caractéristique
  // d'incantation » — l'activité de soin (PV temporaires) rejouée sur le porteur de « Bravery » (zCpsdUyNz8bL3LF5).
  "heroism": { triggers: [{ on: "startOfTurn", via: "effect", fromEffect: "zCpsdUyNz8bL3LF5", do: [{ type: "damage", to: "bearer", activity: "dnd5eactivity000" }] }] },
  // Fracassement : « une Créature artificielle a le Désavantage au jet de sauvegarde ».
  "shatter": { saveDisadvantageFor: ["construct"] },
  // §159 : Aura de vie — « un allié à 0 PV qui commence son tour dans l'aura regagne 1 PV » ; Aura de pureté — « Avantage aux JS
  // pour éviter ou finir Aveuglé, Charmé, Assourdi, Effrayé, Paralysé, Empoisonné ou Étourdi » ; Cercle de pouvoir — « Avantage aux
  // JS contre les sorts et autres effets magiques » (« aucun dégât sur une réussite à moitié » : non repris). Portés par l'effet
  // de l'aura (content/auras.mjs).
  "aura-of-life": { triggers: [{ on: "startOfTurn", via: "effect", if: { "target.atZero": true }, do: [{ type: "damage", to: "bearer", formula: "1", damageType: "healing" }] }] },
  "aura-of-purity": { saveAdvantage: ["blinded", "charmed", "deafened", "frightened", "paralyzed", "poisoned", "stunned"] },
  // §402 : « … n'en subit aucun » sur une réussite contre la magie, à moitié des dégâts (`magicEvasion`, lu sur l'effet de l'aura).
  "circle-of-power": { saveAdvantage: ["magic"], magicEvasion: true },
  // §160 (relevé des sorts, lot 4 : soins, états, seuils de PV). Guérison : « met fin à Aveuglé, Assourdi et Empoisonné » ; Guérison
  // de groupe : idem, sur chaque cible (la réserve de 700 PV à répartir : au MJ — chaque cible regagne jusqu'à 700) ; Mot de pouvoir
  // guérisseur : « Charmé, Effrayé, Paralysé, Empoisonné, Étourdi prennent fin » (se relever par sa Réaction : au joueur).
  "heal": { curesAll: ["blinded", "deafened", "poisoned"] },
  // §296 : « jusqu'à 700 PV répartis entre autant de créatures que vous voulez à portée (18 m) » — la liste, puis la réserve partagée.
  "mass-heal": { curesAll: ["blinded", "deafened", "poisoned"], healPool: { activities: ["eCa5jzMXR0Pgp3ZV"], choose: true },
    pickTargets: { activities: ["eCa5jzMXR0Pgp3ZV"], radius: 60, units: "ft", self: true, check: "allies" } },
  "power-word-heal": { standsWithReaction: true, curesAll: ["charmed", "frightened", "paralyzed", "poisoned", "stunned"] },
  // Délivrance des malédictions : « toutes les malédictions qui affectent une créature prennent fin » — celles des sorts.
  // C12-e : Maléfice occulte (Occultiste du Grand Ancien 10) — « la cible a aussi le Désavantage aux jets de sauvegarde de la
  // caractéristique choisie », sur l'effet de Maléfice choisi quand le lanceur porte l'aptitude.
  "hex": {
    effectChanges: Object.fromEntries([["ljMTBKPVmEnLPX1b", "str"], ["Mmss2SPIy7wtt2PV", "dex"], ["XVQwGWbC0A1svBNm", "con"], ["FfVB2Yyb7wfgpsQB", "int"],
      ["k2569xtIeXKRReLU", "wis"], ["sC2IXWDs07oTt5JN", "cha"]].map(([id, a]) => [id, [{ key: `system.abilities.${a}.save.roll.mode`, type: "add", value: "-1", ifCaster: "eldritch-hex" }]]))
  },
  "remove-curse": { endsCurses: ["bestow-curse", "hex"] },
  // §366 : Restauration suprême — « … met fin à une malédiction » (les mêmes que Délivrance des malédictions).
  "greater-restoration": { endsCurses: ["bestow-curse", "hex"] },
  // Régénération : « la cible regagne 1 PV au début de chacun de ses tours » (l'effet « Regenerating » est vide).
  "regenerate": { triggers: [{ on: "startOfTurn", via: "effect", fromEffect: "O73gdwM6cCbr9LXn", do: [{ type: "damage", to: "bearer", formula: "1", damageType: "healing" }] }] },
  // Mot de pouvoir fortifiant : 120 PV temporaires répartis à parts égales entre les cibles (jusqu'à six).
  "power-word-fortify": { tempHpPool: 120 },
  // Résurrection, Résurrection suprême : « revient à la vie avec tous ses PV » (l'état Mort cesse : content/spells.mjs, `cures`).
  // §402 : « le malus diminue de 1 à chaque Repos long » — les quatre effets de −1 de la donnée tombent un par un (jour 4 d'abord).
  // Rappel à la vie : le texte du sort donne une portée de contact ; la donnée dit « soi-même ».
  "raise-dead": {
    dataFixes: [{ path: "system.range.units", from: "self", value: "touch" }],
    fadesOnLongRest: ["vyf4vVVoGkZPyAqa", "0EAyGy8YaKbvgvkm", "QUWVMgg2HidYsUxy", "etY0sDrXe6DcFEzc"]
  },
  "resurrection": { revivesFull: true, fadesOnLongRest: ["xHPAupRPOI8N2VkA", "PO5KOrBEorm2xGGz", "NvAysJa5PCR83GRb", "yC37XvN0jzIDyHTr"] },
  "true-resurrection": { revivesFull: true },
  // Mot de pouvoir mortel : « 100 PV ou moins : elle meurt ; sinon, 12d12 dégâts psychiques ».
  "power-word-kill": { hpTiers: [{ atMost: 100, damage: false, statuses: ["dead"] }, {}] },
  // Mot de pouvoir étourdissant : « 150 PV ou moins : Étourdie ; sinon, Vitesse 0 jusqu'au début de votre prochain tour ». C12-e :
  // « à la fin de chacun de ses tours, elle réitère un JS de Constitution » — la donnée n'a pas d'activité de sauvegarde : déclarée ici.
  // C12-j : Protection contre le mal et le bien — la copie de Heroes of the Borderlands donne à l'activité une portée « personnelle » pour un
  // sort de contact : la visée d'une autre créature, au contact.
  // §402 : « … déjà Charmée ou Effrayée par une créature de ces types, elle a l'Avantage à toute nouvelle sauvegarde contre cet effet ».
  "protection-from-evil-and-good": { ranges: { zFTMr0vFdY214UIY: { value: 5, units: "ft" } },
    saveAdvantageFrom: { types: ["aberration", "celestial", "elemental", "fey", "fiend", "undead"], statuses: ["charmed", "frightened"] } },
  // C12-a : Force fantasmagorique — « la cible peut prendre l'action Étudier : un test d'Intelligence (Investigation) contre votre DD ; réussi,
  // le sort prend fin » (l'activité « Study », proposée à la cible).
  "phantasmal-force": { actionEnds: { QyPQcXhcl8sTDQ3d: { by: "bearer", roll: "check", spell: true } } },
  // C12-g : Double illusoire — « vous devenez Invisible au moment où un double illusoire de vous apparaît » : l'effet « Invisible » de
  // l'activité d'invocation va au lanceur (dnd5e le posait sur le double) ; il tombe quand le lanceur attaque, inflige des dégâts ou lance
  // un sort (`breaksOn`, content/spells.mjs).
  "mislead": { summonEffectsOnCaster: true },
  // C12-d : Souffle du dragon — « touchez une créature consentante » : la créature touchée reçoit « Exhale », qu'elle utilise par sa propre
  // action Magie, au DD et au niveau du lanceur, jusqu'à la fin de la concentration (`grants`, runtime/spells/grants.mjs). « Cast » se donne au
  // contact (portée « personnelle » dans la donnée).
  "dragons-breath": { ranges: { dnd5eactivity000: { value: 5, units: "ft" } }, grants: { from: "dnd5eactivity000", activity: "61nfYLT1M7MOTibf" } },
  // C12-f : Désintégration — « une créature réduite à 0 PV par ce sort est désintégrée » : morte, sans jets contre la mort.
  "disintegrate": { killsAtZero: true },
  // C12-f : Modification de mémoire — « le sort prend fin si la cible subit des dégâts ».
  "modify-memory": { triggers: [{ on: "isDamaged", via: "effect", fromEffect: "ayfixWGhTtaIUusk", do: [{ type: "remove" }] }] },
  "power-word-stun": {
    hpTiers: [{ atMost: 150, effects: ["o7XJceFSBTiIIPFo"] }, { effects: ["B5dLPDfw1fDtfRW1"] }], effectEnds: { B5dLPDfw1fDtfRW1: "casterTurnStart" },
    triggers: [{ on: "endOfTurn", via: "effect", fromEffect: "o7XJceFSBTiIIPFo", do: [{ type: "resave", ability: "con" }] }]
  },
  // Parole divine, sur une sauvegarde ratée : 20 PV ou moins, morte ; 30, Aveuglée, Assourdie, Étourdie ; 40, Aveuglée et Assourdie ;
  // 50, Assourdie ; au-delà, rien. Deux effets de la donnée n'ont pas leurs états. §402 : « quels que soient ses PV », un Céleste, un
  // Élémentaire, une Fée ou un Fiélon qui rate est renvoyé sur son plan d'origine (`banish` : retiré de la scène et du combat ; son
  // retour au bout de 24 heures : au MJ). Durées propres à chaque palier : au MJ.
  "divine-word": {
    triggers: [{ on: "failedSave", if: { any: ["celestial", "elemental", "fey", "fiend"].map(t => ({ "target.creatureType": t })) },
      do: [{ type: "banish" }] }],
    hpTiers: [{ atMost: 20, effects: [], statuses: ["dead"] }, { atMost: 30, effects: ["grWj3oo8iH8egvi1"] },
      { atMost: 40, effects: ["8O8KymREuOZFi45g"] }, { atMost: 50, effects: ["qZvAfjU2H6Fg6y6M"] }],
    effectStatuses: { "8O8KymREuOZFi45g": ["blinded", "deafened"], qZvAfjU2H6Fg6y6M: ["deafened"] }
  },
  // §161 (relevé des sorts, lot 5a). Détection de l'invisibilité : « vous voyez les créatures et objets Invisibles comme s'ils étaient
  // visibles » (le plan Éthéré : non repris).
  "see-invisibility": { seesInvisible: true },
  // Sens déclarés (`sense`, core/vision/senses.mjs) — sorts de Divination du lanceur, tant que leur effet dure ; arrêtés par les murs
  // (une épaisseur de pierre, de terre, de bois, de métal ou de plomb : le moteur ne lit que « un mur »).
  // Détection du mal et du bien : l'emplacement des créatures de six types, à 9 m.
  "detect-evil-and-good": { sense: { kind: "locate", range: 30, units: "ft", via: "effect", magic: "div",
    detects: { "target.creatureType": ["aberration", "celestial", "elemental", "fey", "fiend", "undead"] } } },
  // Détection du poison et des maladies : l'emplacement des créatures venimeuses, à 9 m (poisons et contagions : des objets et des
  // effets que le moteur ne suit pas).
  "detect-poison-and-disease": { sense: { kind: "locate", range: 30, units: "ft", via: "effect", magic: "div",
    detects: { "target.poisonous": true } } },
  // Détection de la magie : une aura autour de toute créature visible à 9 m qui porte de la magie (`reveals: "aura"` — rien n'est
  // localisé ni vu de plus). Le sort demande une action Magie pour voir l'aura : elle est montrée tant que l'effet dure. L'école
  // de la magie perçue reste au MJ.
  "detect-magic": { sense: { kind: "locate", range: 30, units: "ft", via: "effect", magic: "div", reveals: "aura",
    detects: { "target.carriesMagic": true } } },
  // Ce qui protège de la détection (`wardsDetection`). Antidétection : la cible ne peut être visée par un sort de Divination.
  // Esprit impénétrable : rien ne détecte magiquement son emplacement. Dissimulation : ni Divination, ni détection magique.
  "nondetection": { wardsDetection: ["div"] },
  "mind-blank": { wardsDetection: ["magic"] },
  "sequester": { wardsDetection: ["div", "magic"] },
  // §225, lot 4 : traits du Bestiaire 2024 — « se téléporte du plan matériel au plan Éthéré ou inversement » (araignée de phase) ;
  // Foulée éthérée emmène aussi les créatures désignées.
  "ethereal-jaunt": { etherealShift: true },
  "ethereal-stride": { etherealShift: { others: true } },
  // Injonction (Compulsion) : §403 — « vous pouvez prendre une action Bonus pour désigner une direction… chaque cible doit utiliser autant
  // de déplacement que possible pour aller dans cette direction à son prochain tour… après s'être déplacée ainsi, elle refait le JS de
  // Sagesse » : la direction demandée au début du tour du lanceur, la marche au tour de la cible (runtime/spells/compulsion.mjs), la sauvegarde
  // à sa fin de tour seulement après cette marche (`ifCompelled`).
  "compulsion": { compels: true, triggers: [{ on: "endOfTurn", via: "effect", do: [{ type: "resave", ifCompelled: true }] }] },
  // Télékinésie : sur un JS de Force raté, « … Entravée jusqu'à la fin de votre prochain tour » ; relancée par une action Magie pendant
  // la concentration, sans emplacement (le déplacement de 9 m dans la direction choisie : au MJ).
  "telekinesis": {
    recast: true,
    triggers: [{ on: "failedSave", do: [{ type: "status", status: "restrained" }] }],
    effectEnds: { "status:restrained": "casterTurnEnd" }
  },
  // Sphère résiliente d'Otiluke : « rien — objets physiques, énergie ou effets de sorts — ne la traverse » : la cible enfermée est
  // immunisée contre tous les dégâts (l'effet « Enclosed in Sphere » est vide). §232 : « une créature dans la sphère ne peut rien
  // endommager dehors » ni être atteinte du dehors (`encloses`) ; « une créature non consentante doit réussir » la sauvegarde — une
  // consentante l'enferme sans jet (`willingFails`).
  // §283 : Sphère glacée d'Otiluke, `phbsplOtilukesFr` — « 10d6 Cold damage » ; la donnée (« Cast and Fire », « Throw Held Globe »)
  // laisse ses dégâts sans type.
  "otilukes-freezing-sphere": { untypedDamage: "cold" },
  // La donnée du SRD (« Resilient Sphere ») n'a pas la propriété Concentration, que le texte du sort demande (« Concentration,
  // jusqu'à 1 minute ») ; celle du Manuel des joueurs l'a, et n'est pas touchée (`from` ne lui correspond pas).
  "otilukes-resilient-sphere": { dataFixes: [{ path: "system.properties", from: ["vocal", "somatic", "material"],
    value: ["vocal", "somatic", "material", "concentration"] }],
    encloses: true, willingFails: true, effectChanges: { U5UciD171a5jcc7s: ["acid", "bludgeoning", "cold", "fire", "force", "lightning", "necrotic", "piercing", "poison", "psychic", "radiant", "slashing", "thunder"].map(t => ({ key: "system.traits.di.value", type: "add", value: t })) } },
  // Globe d'invulnérabilité : « un sort de niveau 5 ou moins lancé de l'extérieur ne peut affecter quoi que ce soit dans l'Émanation de
  // 3 m » (la montée d'emplacement du globe : non reprise).
  "globe-of-invulnerability": { globe: { radius: 10, units: "ft", maxLevel: 5 } },
  // Petite hutte (SRD 5.2) : « les sorts de niveau 3 ou moins ne peuvent pas être lancés à travers elle, et les effets de tels
  // sorts ne peuvent pas s'y étendre » — le même `globe`, au niveau 3. Le sort n'a ni concentration ni effet dans la donnée : une
  // marque créée, reliée à l'activité et posée sur le lanceur (`ranges` : sur soi) tient le globe, pour la durée du sort.
  // Discord 2026-12-06 (Buck): the mark also holds the Emanation (adapter/areas/held-areas.mjs) — removing one removes the other. "The spell
  // ends early if you leave the Emanation or if you cast it again": `leavesArea`, `reused`.
  "tiny-hut": { globe: { radius: 10, units: "ft", maxLevel: 3 }, ranges: { dnd5eactivity000: { units: "self" } },
    endsWhen: { leavesArea: true, reused: true },
    dataFixes: [{ effect: "dasTinyHut000000", create: { name: "Tiny Hut", type: "base", transfer: false, disabled: false,
      statuses: [], duration: { value: 8, units: "hours" }, system: { changes: [] } } },
    { path: "system.activities.dnd5eactivity000.effects", from: [], value: [{ _id: "dasTinyHut000000" }] }] },
  // Clignotement : 1d6 en fin de tour, 4–6 → Éthéré jusqu'au début du tour suivant (runtime/spells/blink.mjs).
  "blink": { blink: "La5ofK0TnPSTL3iq" },
  // Invocation d'élémentaires mineurs : « tant que le sort dure, vos attaques infligent 2d8 dégâts de plus (acide, froid, feu ou foudre,
  // au choix) à une créature dans l'Émanation de 4,50 m ». §403 : « l'Émanation est un terrain difficile pour vos ennemis » — l'activité
  // « Cast » pose l'émanation sur le lanceur (`selfZone`, rattachée à son token), terrain difficile sauf pour sa disposition.
  "conjure-minor-elementals": { selfZone: { VSwMJFQoi3KU3Ais: { type: "radius", size: 15, units: "ft" } }, difficultTerrain: { enemiesOnly: true },
    triggers: [{ on: "preDamageRoll",
    if: { "activity.isAttack": true, "source.hasEffect": "conjure-minor-elementals", "target.within": { distance: 15, units: "ft" } },
    do: [{ type: "damage", formula: "2d8", damageType: ["acid", "cold", "fire", "lightning"] }] }] },
  // §162 : les murs se posent par points (ui/pointer.mjs, `aimWall`) et lèvent les murs du cœur qu'ils sont. Mur de force, Mur de glace,
  // Cage de force : rien ne les traverse (la vue, si : le Mur de force est invisible, la glace et la cage laissent voir) ; Mur de
  // pierre : ni le déplacement ni la vue ; Mur prismatique, Mur d'épines : la vue est arrêtée, on peut les traverser (et en subir les
  // effets). (Les sections de CA et de PV des murs de glace et de pierre, les créatures prises dans le mur : au MJ.)
  // §169 : « opaque » — des murs du cœur qui arrêtent la vue, pas le déplacement ; face brûlante à 3 m.
  "wall-of-fire": { walls: { move: false, sight: true }, wallSide: { distance: 10, units: "ft" } },
  // §173 : murs fins — posés sans diagonale, les créatures qui touchent le mur à l'apparition, un globe en anneau fin.
  "wall-of-force": { walls: { ethereal: true }, thinWall: true },   // §225 : « s'étend aussi dans le plan Éthéré »
  "wall-of-ice": { walls: { activities: ["c4ttlpiIpyf3dFdf", "zjpb29Tww0iuv1P3"] }, thinWall: true },
  "forcecage": { walls: { ethereal: true } },   // §225 : « bloque le voyage éthéré »
  "wall-of-stone": { walls: { sight: true }, thinWall: true },
  // §173 : la traversée — les sept couches d'un coup (une sauvegarde : simplification), l'aveuglement à 6 m, rien ne passe au travers ;
  // « vous et les créatures que vous désignez » : le lanceur et ses alliés épargnés.
  "prismatic-wall": { walls: { move: false, sight: true, activities: ["5f0JerdDSOQQXiTe", "fOYr1bgsB1VXROcm"] }, thinWall: true, zoneAffects: "enemy",
    coverThrough: "total", prismatic: { indigo: "CbAuJQPoOViKebWs", violet: "EIaFpuWAfQKSkFyp", all: true, activities: ["fxEIn0sNwZReZJhV"] },
    wallAura: { distance: 20, units: "ft", activity: "Pm0Re9Gt8pJNaF1C", on: ["enter", "turnStart"] },
    triggers: [{ on: ["enter"], do: [{ type: "replay", activity: "fxEIn0sNwZReZJhV" }] },
      // C12-b : la couche indigo (Entravé) — même règle que les Embruns : Constitution en fin de tour, trois réussites ou trois échecs.
      { on: "endOfTurn", via: "effect", fromEffect: "CbAuJQPoOViKebWs", do: [{ type: "resave", ability: "con", tally: { successes: 3, failures: 3, status: "petrified" } }] }] },
  // §173 : « les flèches, carreaux et autres projectiles ordinaires lancés sur des cibles derrière le mur […] ratent automatiquement ».
  "wind-wall": { thinWall: true, coverThrough: { degree: "total", against: "rangedWeapon" } },
  // §172 : posé sur une rangée de cases ; « pour chaque tranche de 30 cm parcourue dans le mur, il faut dépenser 1,20 m » : ×4.
  "wall-of-thorns": { walls: { move: false, sight: true }, cellWall: true, difficultTerrain: { cost: 4 } },
  // §163 : Champ antimagie — « les sorts n'affectent rien dans l'Émanation, et on n'y en lance pas » (la suspension des effets et objets
  // magiques déjà là, la téléportation : au MJ) ; Coquille antivie — « empêche les créatures autres que les Créatures artificielles et
  // les Morts-vivants d'y entrer ou d'atteindre à travers » (le sort qui prend fin quand le lanceur force une créature à la traverser : au MJ).
  // §164 (relevé des sorts, lot 5c). Esprits d'Invocation d'élémentaire (items de l'esprit invoqué) : « une créature Entravée refait la
  // sauvegarde au début de chacun de ses tours ; ratée, 4d8 ; réussie, elle se libère ». Le feu : son effet Entravé n'est relié à rien.
  "air-element": { triggers: [{ on: "startOfTurn", via: "effect", fromEffect: "NGnrAr3HdReYoTjS", do: [{ type: "resave" }, { type: "damage", to: "bearer", activity: "OeBjTLqhK4uDBBuD" }] }] },
  "earth-element": { triggers: [{ on: "startOfTurn", via: "effect", fromEffect: "i5T6yzxlsSnXxGGa", do: [{ type: "resave" }, { type: "damage", to: "bearer", activity: "BpPMuUAvi25WtIqp" }] }] },
  "fire-element": { choice: { pool: { kKPSUm9WDEDhhQtt: ["BWZxm9qxlXDSF6Dy"] } }, triggers: [{ on: "startOfTurn", via: "effect", fromEffect: "BWZxm9qxlXDSF6Dy", do: [{ type: "resave" }, { type: "damage", to: "bearer", activity: "5PCXGij7otAlYyL2" }] }] },
  "water-element": { triggers: [{ on: "startOfTurn", via: "effect", fromEffect: "fwIobATMREr7g26x", do: [{ type: "resave" }, { type: "damage", to: "bearer", activity: "K1lCqatPi2PsSDio" }] }] },
  // Invocation de céleste : le Cylindre rejoue, une fois par tour, quand une créature y entre ou y finit son tour — Lumière guérisseuse
  // pour un allié, Lumière brûlante pour un ennemi (déplaçable : content/movables.mjs). C12-b : aussi sur celles qu'il recouvre en
  // apparaissant (`enterOnPose`).
  "conjure-celestial": { enterOnPose: true,
    // « Lumière curative » : le texte ajoute le modificateur d'incantation aux 4d12 — la donnée n'a que les dés.
    dataFixes: [{ path: "system.activities.ke8eykrnAdAq5nfZ.healing.bonus", from: "", value: "@mod" }],
    triggers: [
    { on: ["enter", "turnEnd"], if: { "target.allied": true }, do: [{ type: "replay", activity: "ke8eykrnAdAq5nfZ" }] },
    { on: ["enter", "turnEnd"], if: { "target.allied": false }, do: [{ type: "replay", activity: "naMU3mLP7jLZu1IG" }] }
  ] },
  // Suites d'un sort déjà lancé, que la donnée (PHB 3.0.0) fait payer d'un second emplacement — `consumption.spellSlot` resté à vrai,
  // alors que les suites des autres sorts (Tempête vengeresse, Embruns prismatiques, Ennemi subconscient) l'ont à faux.
  // Détection des pensées : « par une action Magie à votre tour suivant, vous pouvez tenter de sonder plus profondément » (« Probe
  // Deeper »). Invocation de fée : « par une action Bonus à vos tours suivants, vous pouvez téléporter l'esprit » (« Teleport and
  // Attack »). Gardien de la foi, Sphère de feu : la sauvegarde de l'ennemi qui approche le gardien, que la sphère percute ou qui finit
  // son tour près d'elle — le moteur la joue par l'invocation (content/summons.mjs) ; cliquée sur la fiche, elle prenait un emplacement.
  // Détection des pensées, option de perception : la présence — pas l'emplacement — des créatures qui connaissent une langue ou
  // sont télépathes, à 9 m, tant que la concentration dure.
  "detect-thoughts": { dataFixes: [{ path: "system.activities.dnd5eactivity000.consumption.spellSlot", from: true, value: false }],
    sense: { kind: "locate", range: 30, units: "ft", via: "effect", magic: "div", reveals: "presence",
      detects: { "target.speaksLanguage": true } } },
  "conjure-fey": { dataFixes: [{ path: "system.activities.sKmRcy0IDp9aOuAt.consumption.spellSlot", from: true, value: false }] },
  "guardian-of-faith": { dataFixes: [{ path: "system.activities.dnd5eactivity100.consumption.spellSlot", from: true, value: false }] },
  "flaming-sphere": { dataFixes: [{ path: "system.activities.dnd5eactivity100.consumption.spellSlot", from: true, value: false }] },
  // §644, Flame Blade: « if you let go of the blade, it disappears, but you can evoke it again as a Bonus Action » — while its
  // concentration holds and the blade is no longer in hand, evoking it again spends no slot (runtime/spells/recast.mjs: only then).
  "flame-blade": { recast: true, recastCost: "bonus" },
  // Vif carquois : « quand vous lancez le sort, et par une action Bonus à chacun de vos tours suivants, deux attaques avec une arme à
  // munitions » — deux attaques gratuites ouvertes (comme le Déluge de coups), la relance à l'action Bonus. (Seulement une arme à
  // munitions : au joueur.)
  "swift-quiver": { flurry: { activity: "DE7WqJFIWGteZ8xU", strikes: 2, weapons: true }, recast: true, recastCost: "bonus" },
  // Lévitation : la cible s'élève de 6 m ; « quand le sort prend fin, elle redescend doucement jusqu'au sol si elle est encore en l'air »
  // (se déplacer par une action Magie : au MJ). §195 : tant qu'elle lévite, elle ne tombe pas — l'effet porte l'immunité à « En chute »
  // de dnd5e, qui sinon la ferait chuter dès qu'elle s'élève ; l'effet fini, elle se pose sur le sol que dnd5e trouve sous elle, sans dégâts.
  // §295 : seule une créature non consentante sauvegarde.
  "levitate": {
    willingFails: true,
    levitate: { effect: "axhLHcJQHprSpHRD", height: 20, units: "ft" },
    effectChanges: { axhLHcJQHprSpHRD: [{ key: "system.traits.ci.value", type: "add", value: "falling" }] }
  },
  // Pattes d'araignée : « une vitesse d'escalade égale à votre Vitesse » — l'effet des données écrit la formule `@attributes.movement.walk`
  // en `upgrade`, qui donne 1 ft (§194) : remplacée par la Vitesse du porteur, lue à la pose (§195).
  "spider-climb": {
    effectChanges: { q2ug9SpVRCGuudoG: [{ key: "system.attributes.movement.climb", type: "upgrade", value: "@walk", replace: true }] }
  },
  // Inversion de la gravité : sur un échec, la créature tombe vers le haut, au sommet du Cylindre (30 m) ; le sort fini, elle chute
  // (§195 : la chute de dnd5e, 1d6 par 3 m, À terre si elle subit des dégâts).
  "reverse-gravity": { triggers: [{ on: "failedSave", do: [{ type: "lift", height: 100, units: "ft" }] }] },
  // Embruns prismatiques : un d8 par cible pour la couleur (la sauvegarde rejouée de l'indigo, la téléportation du violet : au MJ).
  "prismatic-spray": { prismatic: { indigo: "cCQh7iXKnT8PKmc1", violet: "jFAGct9YCYvLJodW" } },
  // Grêle d'épines : « immédiatement après avoir touché une créature avec une arme à distance » ; la cible et chaque créature à 1,50 m
  // d'elle font la sauvegarde.
  "hail-of-thorns": { smite: { save: "dnd5eactivity000", ranged: true, burst: { radius: 5, units: "ft" } } },
  // §288 : Flèche de foudre — « au moment où votre attaque touche ou rate la cible […] au lieu de subir les dégâts et les autres effets de
  // l'attaque, la cible subit 4d8 dégâts de foudre si l'attaque touche, la moitié si elle rate. Chaque créature dans un rayon de 3 m de la
  // cible effectue ensuite un jet de sauvegarde de Dextérité » (2d8, moitié). La donnée : une sauvegarde sans caractéristique (les 4d8) et
  // une activité de dégâts sans sauvegarde (les 2d8).
  "lightning-arrow": { smite: { damage: "dnd5eactivity000", ranged: true, replaces: true, onMiss: "half",
    blast: { activity: "dnd5eactivity200", radius: 10, units: "ft", ability: "dex" } } },
  // §288 : Dissipation du mal et du bien — l'effet de « Cast » (RMeb9TUrFdhXMTzz) manque à la donnée : une trace sur le lanceur porte le
  // Désavantage (content/triggers.mjs) ; Renvoi et Rupture d'enchantement mettent fin au sort ; Rupture fait cesser Charmé ou Effrayé.
  // §459 : « Cast » cite toujours cet effet absent (Manuel 3.0.0 ; le SRD 6.1 l'a, vide) — le lien est retiré, la trace du moteur suffit.
  "dispel-evil-and-good": { trace: { activity: "0vS3We98acymzUXC" }, endsOnUse: ["dnd5eactivity000", "eBbyE0du7mEJWDbZ"],
    cures: ["charmed", "frightened"], curesOn: "eBbyE0du7mEJWDbZ",
    dataFixes: [{ path: "system.activities.0vS3We98acymzUXC.effects", from: [{ _id: "RMeb9TUrFdhXMTzz" }], value: [] }] },
  // §288 : Dédale — l'effet « Banished » (vide) transporte la cible (§265) ; « elle peut entreprendre l'action Étude pour tenter de
  // s'évader : test d'Intelligence (Investigation) DD 20 ; réussi, elle s'évade et le sort prend fin » — proposé au début de son tour.
  "maze": { checkPoses: true, banishes: ["y7cYsJ0DCzXt4Tvy"], actionEnds: { y7cYsJ0DCzXt4Tvy: { by: "bearer", roll: "check", spell: true, turnStart: true } } },
  "antimagic-field": { globe: { radius: 10, units: "ft", maxLevel: 9, everywhere: true } },
  // §459 : le Manuel 3.0.0 a perdu l'effet « Antilife Shell » que son activité pose (le SRD 6.1 l'a : marque d'une heure sur le lanceur) —
  // recréé ; la barrière tient aussi par la concentration (adapter/areas/barriers.mjs, tout effet venu du sort).
  "antilife-shell": { barrier: { radius: 10, units: "ft", exceptTypes: ["construct", "undead"] },
    dataFixes: [{ effect: "IrE5td3goSQtcc0U", create: { name: "Antilife Shell", type: "base", transfer: false, disabled: false, statuses: [],
      img: "icons/magic/control/silhouette-hold-beam-blue.webp", duration: { value: 3600, units: "seconds", expiry: "turnStart" },
      system: { magical: true, changes: [] } } }] },
  "arcane-gate": { pointWall: false },
  "gate": { pointWall: false },
  "demiplane": { pointWall: false },
  "mordenkainens-magnificent-mansion": { pointWall: false },
  "conjure-woodland-beings": {
    // C12-c : « Disengage » — l'action Bonus de l'activité donne l'action Se désengager.
    basicActions: { GAQKUmYcWR3SjxiV: "disengage" },
    selfZone: { dnd5eactivity000: { type: "radius", size: 10, units: "ft" } },
    zoneAffects: "enemy",
    triggers: [{ on: ["enter", "turnEnd"], do: [{ type: "replay", activity: "UkXLSgFbCBI9CHMf" }] }]
  },
  // §295 (repasse terme par terme, lot C1) —
  // Bouclier : « jusqu'au début de votre prochain tour » ; lancé en Réaction au tour d'un ennemi, la durée « 1 round » de la donnée se
  // comptait depuis ce combattant.
  "shield": { effectEnds: { Bv3EoHGfYCprLdG1: "casterTurnStart" } },
  // §296 (lot C2) — Lenteur : « jusqu'à six créatures de votre choix dans un cube de 12 m » ; Lueur d'espoir : « autant de créatures que
  // vous voulez à portée (9 m) », vous compris. (Soins de groupe, soin d'une zone : reporté, le jet de dnd5e part avant la zone.)
  "slow": { zoneAffects: "enemy", zoneMax: 6 },
  // §300 : « jusqu'à six créatures » — au choix dans la liste, à portée (60 ft). Simplification : la sphère de 9 m autour d'un point
  // n'est pas contrôlée.
  // §300 : « Create Aura » — le soin de l'incantation va à UNE créature de l'aura (30 ft), au choix.
  "aura-of-vitality": { pickTargets: { activities: ["dnd5eactivity000"], radius: 30, units: "ft", self: true, check: "allies", max: 1 } },
  "mass-cure-wounds": { pickTargets: { activities: ["dnd5eactivity000"], radius: 60, units: "ft", self: true, check: "allies", max: 6 } },
  "beacon-of-hope": { pickTargets: { activities: ["dnd5eactivity000"], radius: 30, units: "ft", self: true, check: "allies" } },
  // Enlarge/Reduce (and Levitate, above): only an UNWILLING creature saves; a target that is not an enemy is asked.
  "enlarge-reduce": { willingFails: true },
  // Issue #463: Polymorph's text does not speak of willing creatures; the general rule does (SRD 5.2, Saving Throws: failing without a roll).
  "polymorph": { willingFails: true, transformsOnFail: true },
  // Aura sacrée : l'attaquant Fiélon ou Mort-vivant est Aveuglé « jusqu'à la fin de son prochain tour ».
  "holy-aura": { effectEnds: { wqBjgsd2xRnmSm8Z: "bearerTurnEnd" } },
  // Contact avec les plans : 6d6 psychiques « sur un échec » seulement (la donnée : la moitié sur une réussite).
  "contact-other-plane": { saveDamage: { dnd5eactivity000: "none" } },
  // Quête : les 5d10 ne tombent que si la cible désobéit (au MJ, dégâts de l'effet) — pas au lancement.
  "geas": { noDamage: ["dnd5eactivity000"] },
  // Invocation d'animaux, Songe : les dégâts ne tombent que sur une sauvegarde ratée, mais l'activité de la donnée porte
  // `onSave: "half"`. Pour la meute, l'objet « Pack Damage » de la créature invoquée (que le moteur joue : content/summons.mjs)
  // dit déjà « none » ; l'activité du sort, cliquée sur la fiche, infligeait la moitié sur une réussite.
  "conjure-animals": { dataFixes: [{ path: "system.activities.dnd5eactivity100.damage.onSave", from: "half", value: "none" }] },
  "dream": { dataFixes: [{ path: "system.activities.dnd5eactivity000.damage.onSave", from: "half", value: "none" }] }
});
