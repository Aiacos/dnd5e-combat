/**
 * K12 (SPEC §333) : défauts de la donnée du Monster Manual 2024 que le texte ne suffit pas à corriger, par identifiant dnd5e.
 * Ids d'effets relevés dans le pack `actors` du module premium.
 */
/** « Désavantage aux jets d'attaque et aux tests de caractéristique » : une source de Désavantage par caractéristique. */
const ATTACK_AND_CHECK_DISADVANTAGE = Object.freeze(["str", "dex", "con", "int", "wis", "cha"].flatMap(a => ["attack", "check"]
  .map(roll => ({ key: `system.abilities.${a}.${roll}.roll.mode`, value: -1, priority: null, type: "add" }))));

/**
 * A lycanthrope's curse (SRD 5.2): "If the target is a Humanoid, it is subjected to the following effect", and "Success: The
 * target is immune to this werewolf's curse for 24 hours". The mark is held in the effects gate: a targets gate would also
 * drop the hit's damage (core/monsters/monster-text.mjs, `monsterImmunity`). One mark per kind.
 */
const lycanthropeCurse = kind => ({
  effectsIf: { "target.creatureType": "humanoid", not: { "target.hasMark": `immune:${kind}-curse` } },
  triggers: [{ on: "savedSave", do: [{ type: "mark", mark: `immune:${kind}-curse`, label: "Marque.Immunite", seconds: 86400 }] }]
});

/**
 * #355: attack damage the module ships with dice and no damage type (Monster Manual module 1.4.0), so resistances, immunities and
 * `activity.dealsType` see none. The type is the stat block's (page given per item). Values only: each fix names the empty list it
 * expects (`from`), so a copy that already has a type, or one edited by hand, is left alone; a fix on an activity is read only by
 * the item that has that activity (many creatures share the identifier `ram`).
 */
export const untypedBase = type => ({ path: "system.damage.base.types", from: [], value: [type] });
/** The one extra part of an activity. The list is replaced whole (a path into it would drop the part's dice), dice and bonus kept. */
export const untypedPart = (activity, number, denomination, type, bonus="") => ({ path: `system.activities.${activity}.damage.parts`,
  from: [{ number, denomination, bonus, types: [] }],
  value: [{ custom: { enabled: false, formula: "" }, number, denomination, bonus, types: [type], scaling: { number: 1 } }] });

export const MONSTERS = Object.freeze({
  // Miasme nocif (dragons verts) : l'effet vise `system.armor.value`, sans effet sur une créature ; −2 à la CA.
  "noxious-miasma": { effectChanges: { TSWsGeApnMgxOyIF: [{ key: "system.attributes.ac.bonus", type: "add", value: "-2" }] } },
  // Frappe draconique (Dracomancien githyanki) : l'effet de la donnée pose À terre ; le texte dit Effrayé (lu dans le texte, §334).
  // #355: its 2d6 has no type; Slashing (Githyanki Dracomancer, p. 135).
  "draconic-strike": { dropsEffects: ["3EaKpE9izXLyKuZ0"], dataFixes: [untypedBase("slashing")] },
  // #355, the same defect on six other attacks. The weapon's own dice:
  "ritual-sickle": { dataFixes: [untypedBase("slashing")] },   // Cultist, p. 84
  "frost-axe": { dataFixes: [untypedBase("slashing")] },   // Frost Giant, p. 124
  "tail-stinger": { dataFixes: [untypedBase("piercing")] },   // Purple Worm, p. 250
  "umbral-dagger": { dataFixes: [untypedBase("piercing")] },   // Vampire Familiar, p. 314 (its rule: content/spell-rules.mjs)
  // The extra dice of one activity: Grave Strike's 3d8 Necrotic (Vampire Umbral Lord, p. 318), the 2d8 Bludgeoning of the Giant
  // Seahorse's charge (p. 359).
  "grave-strike": { dataFixes: [untypedPart("cyu0AKgdlXdB7Mys", 3, 8, "necrotic")] },
  "ram": { dataFixes: [untypedPart("YI7aqJ7iiFSYAT7z", 2, 8, "bludgeoning", "@mod")] },
  // §334, restes de K1 à K9.
  // Dévorer l'intellect, Vol de poussière funéraire : l'état dure « jusqu'à la fin du prochain tour » de la créature.
  "devour-intellect": { effectEnds: { ZaYIN5Q0TftqUIDM: "casterTurnEnd" } },
  "grave-dust-flight": { effectEnds: { j48yvRFstRgyvy4r: "casterTurnEnd" } },
  // Souffle affaiblissant (dragons d'or) : Désavantage aux tests de Force et −3 aux dégâts (la donnée : −1d4 aux tests de Force).
  "weakening-breath": { effectChanges: { wpkp78XzdLs9q2C3: [
    { key: "system.abilities.str.bonuses.check", type: "add", value: "0", replace: true },
    { key: "system.abilities.str.check.roll.mode", type: "add", value: "-1" },
    { key: "system.abilities.str.save.roll.mode", type: "add", value: "-1" },
    ...["mwak", "rwak", "msak", "rsak"].map(k => ({ key: `system.bonuses.${k}.damage`, type: "add", value: "-3" }))
  ] } },
  // Nuée (§505) : « The swarm can't regain Hit Points or gain Temporary Hit Points » — le trait, sans effet, vaut pour la nuée.
  // (Son espace partagé : content/emanations.mjs, `SPACE_SHARERS`.)
  "swarm": { blocksHealing: true, blocksTempHp: true },
  // Absorption de vie (Feu follet) : seulement une créature à 0 PV.
  "consume-life": { targets: { unaffectedIf: { "target.atZero": false } } },
  // Identifiants propres (content/sources.mjs, clé « acteur.item ») : « sting » et « bite » sont partagés.
  // Dard (Pseudodragon) : Inconscient tant qu'Empoisonné (l'effet cité par l'activité n'existe pas), réveillé par des dégâts.
  "mm-pseudodragon-sting": { effectStatuses: { q8stMoNP0ENULsOn: ["unconscious"] },
    triggers: [{ on: "isDamaged", via: "effect", fromEffect: "q8stMoNP0ENULsOn", do: [{ type: "remove" }] }] },
  // Morsure (Homoncule) : Empoisonné jusqu'à la fin de son prochain tour ; raté de 5 ou plus, Inconscient, réveillé par des dégâts.
  "mm-homunculus-bite": { effectEnds: { V1AmhFqcodun54W7: "casterTurnEnd" }, failMargins: { "1xPlmvipGrfrNiPY": { min: 5 } },
    triggers: [{ on: "isDamaged", via: "effect", fromEffect: "1xPlmvipGrfrNiPY", do: [{ type: "remove" }] }] },
  // Faiblesse au soleil (Ombre, SRD 5.2) : « tant qu'elle est à la lumière du soleil, l'ombre a le Désavantage aux Tests de d20 » —
  // jets d'attaque, tests de caractéristique et jets de sauvegarde. La lecture du texte ne connaît que « … aux jets d'attaque ».
  "sunlight-weakness": { rollDisadvantage: { on: ["check", "save"], if: { "self.inSunlight": true } },
    triggers: [{ on: "preAttackRoll", if: { "source.inSunlight": true }, do: [{ type: "disadvantage" }] }] },
  // Faiblesses du vampire (Vampire, Vampirien ; SRD 5.2) : 20 dégâts radiants s'il commence son tour au soleil, le Désavantage aux
  // jets d'attaque et aux tests de caractéristique tant qu'il y est, 20 dégâts d'acide s'il finit son tour dans l'eau courante. Le
  // trait a plusieurs rubriques : la lecture du texte n'en tirait que les jets d'attaque. L'interdit et le pieu restent au MJ.
  "vampire-weakness": { rollDisadvantage: { on: ["check"], if: { "self.inSunlight": true } },
    triggers: [{ on: "preAttackRoll", if: { "source.inSunlight": true }, do: [{ type: "disadvantage" }] },
      { on: "startOfTurn", if: { "self.inSunlight": true },
        do: [{ type: "damage", to: "self", formula: "20", damageType: "radiant" }] },
      { on: "endOfTurn", if: { "self.inRunningWater": true },
        do: [{ type: "damage", to: "self", formula: "20", damageType: "acid" }] }] },
  // Pirate Captain's Riposte (SRD 5.2): "the pirate adds 3 to its AC against that attack". The item's "+3 AC" effect lasts a round
  // in its data: it holds for the triggering attack only. `mm-riposte` is its own identifier (sources.mjs, K6 §327), apart from the
  // Battle Master's `riposte`.
  "mm-riposte": { forOneAttack: true },
  // Perception de la magie (Chuul, SRD 5.2) : « le chuul perçoit la magie dans un rayon de 36 m ; ce trait fonctionne par ailleurs
  // comme le sort Détection de la magie, sans être lui-même magique » — permanent, sans effet à porter.
  "sense-magic": { sense: { kind: "locate", range: 120, units: "ft", reveals: "aura", detects: { "target.carriesMagic": true } } },
  // Résistance supérieure à la magie (Rakshasa, SRD 5.2) : « le rakshasa réussit automatiquement ses jets de sauvegarde contre
  // les sorts et autres effets magiques, et les jets d'attaque des sorts le ratent automatiquement ».
  "greater-magic-resistance": { saveAutoSuccessAgainst: ["magic"], spellAttacksMiss: true },
  // Gel (Élémentaire de l'eau, SRD 5.2) : « s'il subit des dégâts de froid, sa Vitesse diminue de 6 m jusqu'à la fin de son
  // prochain tour » — l'effet est dans la donnée, rien ne le posait. Sa durée de donnée (un tour, au début du tour) le ferait
  // tomber un tour trop tôt : `effectEnds` le tient jusqu'à la fin du prochain tour du porteur.
  "freeze": { onDamageTaken: { types: ["cold"], effect: "B3otZdkyUcUlgrmk" },
    effectEnds: { B3otZdkyUcUlgrmk: "bearerTurnEnd" } },
  // Aversion au feu (Golem de chair, SRD 5.2) : « s'il subit des dégâts de feu, il a le Désavantage aux jets d'attaque et aux tests
  // de caractéristique jusqu'à la fin de son prochain tour » — l'effet « Averse » de la donnée est vide.
  "aversion-to-fire": { onDamageTaken: { types: ["fire"], effect: "kJYNjmfI0RpvF7CQ" },
    effectEnds: { kJYNjmfI0RpvF7CQ: "bearerTurnEnd" },
    dataFixes: [{ effect: "kJYNjmfI0RpvF7CQ", path: "system.changes", from: [], value: ATTACK_AND_CHECK_DISADVANTAGE }] },
  // Gore (Wereboar), Bite (Werebear, Wererat, Weretiger, Werewolf): the curse only targets a Humanoid (a bitten Beast used to
  // receive it), and a successful save makes the target immune for 24 hours.
  "mm-wereboar-gore": lycanthropeCurse("wereboar"),
  "mm-werebear-bite": lycanthropeCurse("werebear"),
  "mm-wererat-bite": lycanthropeCurse("wererat"),
  "mm-weretiger-bite": lycanthropeCurse("weretiger"),
  "mm-werewolf-bite": lycanthropeCurse("werewolf"),
  // Ravenloft. Brochette psychique (Ancien) : Épuisement et Étourdi seulement pour une cible Charmée.
  "psychic-skewer": { effectsIf: { "target.hasStatus": "charmed" } },
  // Voile d'ombre (Saidra) : Invisible jusqu'au début de son prochain tour, tombe dès qu'elle inflige des dégâts.
  "shadow-veil": { breaksOn: ["damage"], effectEnds: { "3FJI2gtOiaXvSxrs": "bearerTurnStart" } },
  // Aiguille d'argent (Carrionette) : la malédiction ne vise qu'un Humanoïde.
  "silver-needle": { effectsIf: { "target.creatureType": "humanoid" } },
  // Esquive (Bête éclipsante) : rien sur une réussite, la moitié sur un échec, pour toute sauvegarde à moitié des dégâts.
  "avoidance": { avoidance: true },
  // Peau barbelée (Diable barbelé, SRD 5.2) : au début de chacun de ses tours, 1d10 perforants à toute créature qu'il agrippe ou qui
  // l'agrippe.
  "barbed-hide": { grappleDamage: { formula: "1d10", damageType: "piercing", grapplers: true } },
  // Absorption de vie (Nécrophage) : la donnée laisse les dégâts sans type ; nécrotiques.
  "mm-wight-life-drain": { untypedDamage: "necrotic" },
  // Rayons oculaires (Tyrannœil, Tyran de la mort ; identifiant propre, content/sources.mjs) : chaque rayon par son effet ou son
  // activité. Charme et sommeil tombent aux dégâts ; paralysie rejouée en fin de tour ; pétrification : Entravé au premier échec,
  // Pétrifié au second, à la place d'Entravé (#349, §658 ; l'effet « Restrained » de la donnée porte Pétrifié, son double Pétrifié est écarté) ; ralentissement : ni
  // Réaction ni « action et action Bonus » (sa copie de vitesse écartée) ; énervation : pas de soins tant qu'Empoisonné ; durées
  // « jusqu'à la fin de son prochain tour » ; le rayon de sommeil épargne Artificiels et Morts-vivants.
  "mm-beholder-eye-rays": {
    triggers: [
      { on: "isDamaged", via: "effect", fromEffect: "OZBZrDI0m8zZSCxq", do: [{ type: "remove" }] },
      { on: "endOfTurn", via: "effect", fromEffect: "uqejMIv7S1xZmEcD", do: [{ type: "resave" }] },
      { on: "isDamaged", via: "effect", fromEffect: "TlR4l9cSFcUEbsJW", do: [{ type: "remove" }] },
      { on: "endOfTurn", via: "effect", fromEffect: "K1dTJYj98PUwPBTZ", do: [{ type: "resave", tally: { successes: 1, failures: 1, status: "petrified", replaces: "restrained" } }] }
    ],
    dropsEffects: ["l6MomayhxYuMYQR3", "DDygZ3FWo4nRabwO"],
    effectStatuses: { K1dTJYj98PUwPBTZ: { set: ["restrained"] } },
    noReactions: ["1zE4l88npB9r24MV"], actionOrBonus: ["1zE4l88npB9r24MV"], blocksHealing: ["XvZO30AwVhzcboC7"],
    effectEnds: { okGmSea9t9idzzrp: "bearerTurnEnd", XvZO30AwVhzcboC7: "bearerTurnEnd", "1zE4l88npB9r24MV": "bearerTurnEnd", "5tr2oDlFLN7khXBT": "casterTurnStart" },
    targets: { unaffectedIf: { "activity.id": "CSKrXM1Pkhlf23et", any: [{ "target.creatureType": "construct" }, { "target.creatureType": "undead" }] } }
  },
  // Lance de glace (Diable gelé) : ni action Bonus ni Réaction (lue dans le texte), Vitesse −10 ft jusqu'à la fin de son prochain tour ;
  // « se déplacer ou agir, pas les deux » reste au MJ.
  "ice-spear": { noBonus: "273sG6C6R7qUcL2v", effectChanges: { "273sG6C6R7qUcL2v": [{ key: "system.attributes.movement.walk", type: "add", value: "-10" }] } },
  // Réactions de monstres dont le déclencheur ne suffit pas (§334) — l'effet de la réponse avec les briques de Réaction.
  // Fuite toxique (Yochlol) : la moitié des dégâts du coup, puis la sauvegarde du nuage ; la téléportation reste au MJ.
  "toxic-escape": { triggers: [{ on: "isHit", do: [{ type: "use", activity: "f6zHSW2bzTmUO9oR" }, { type: "halve" }] }] },
  // Prévoyance limitée (Cyclope sentinelle) : Désavantage au jet d'attaque contre lui.
  "limited-foresight": { triggers: [{ on: "isAttacked", do: [{ type: "use", activity: "oNKuSb8WamcMktfk" }, { type: "disadvantage" }] }] },
  // Ravenloft. Parer le coup (Laurie Weathermay) : les dégâts du coup réduits par le jet de l'activité.
  "deflect-blow": { triggers: [{ on: "isHit", do: [{ type: "use", activity: "qvWn7DuBd5mmvZ1M" }, { type: "reduce" }] }] },
  // Réactif (Marilith) : une Réaction à chaque tour du combat.
  "reactive": { reactions: { perRound: 20 } },
  // Têtes réactives (Hydre, SRD 5.2) : « pour chaque tête au-delà de la première, l'hydre dispose d'une Réaction supplémentaire,
  // qui ne sert qu'aux attaques d'opportunité » — cinq têtes : cinq Réactions par round (elle n'a pas d'autre Réaction). Le compte
  // suit les cinq têtes du bloc de statistiques ; les têtes mortes ou repoussées restent au MJ.
  "reactive-heads": { reactions: { perRound: 5 } },
  // Disparition : rien ici. Plusieurs monstres portent le même item (identifiant, ids) sans la même règle ; celle du Feu follet
  // tombe après un jet d'attaque — lu dans son texte (core/monsters/monster-text.mjs, `monsterBreaksOn`).
  // Ravenloft. Protection ésotérique (Gennifer) : Étourdi seulement pour un Mort-vivant.
  "esoteric-ward": { effectsIf: { "target.creatureType": "undead" } },
  // Déformation du corps (Émissaire stellaire inférieur) : Étourdi « jusqu'au début de son prochain tour » — celui de la cible.
  "warp-body": { effectEnds: { TWb6uCeWCkVjk9eZ: "bearerTurnStart" } },
  // Savoir interdit (Azalin Rex) : Étourdi « jusqu'à la fin du prochain tour d'Azalin ».
  "forbidden-knowledge": { effectEnds: { uOo6EccSwmKB7CUp: "casterTurnEnd" } },
  // Forme tourbillonnante (Porte-parole du gibet) : entre dans la case d'une créature et s'y arrête.
  "whirling-form": { sharesSpace: "enter" },
  // Chair qui se défait (Désossé) : se déplace ensuite sans provoquer d'attaque d'opportunité.
  "unraveling-flesh": { noOpportunity: "afterUse" },
  // §460, Ravenloft. Absorption d'énergie (Jiangshi) : sur un échec comme sur une réussite, il regagne autant de PV que les dégâts
  // nécrotiques subis par la cible (runtime/damage/lifesteal.mjs). Le gain de Vitesse de vol et l'action Bonus offerte restent au MJ.
  "consume-energy": { lifesteal: { damageType: "necrotic" } }
});
