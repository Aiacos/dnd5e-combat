/**
 * Identifiants des items de modules premium qui n'en portent pas (`system.identifier` vide) : dnd5e retombe alors sur le
 * nom (documents/mixins/document.mjs:33, `formatIdentifier(this.name)`), que Babele traduit — « morsure-vampirique » en
 * français, « vampiric-bite » en anglais. Le moteur les reconnaît par leur source de compendium (`_stats.compendiumSource`,
 * que l'avancement de dnd5e garde : documents/advancement/item-grant.mjs:182) ou par leur id, s'ils ont été importés tels
 * quels. Clé : l'id du document dans le compendium (16 caractères) ; valeur : l'identifiant anglais, en kebab-case.
 *
 * Vérifié dans le module premium `dnd-ravenloft-horrors-within` 1.0.1 (pack `options`, extrait dans
 * `Foundry dnd5 module trad Ravenloft/work/rhw-en/options`). The Arcana Unleashed ids were read from a copy of the LevelDB packs of
 * `dnd-arcana-unleashed` 1.0.2 (2026-12-02).
 */

export const SOURCE_IDENTIFIERS = Object.freeze({
  // O1 (§335) : les quatre anneaux de maîtrise élémentaire du Guide partagent l'identifiant « ring-of-elemental-command » ; leurs défauts
  // de donnée diffèrent (content/item-fixes.mjs). La Morsure de Harkon (Ravenloft) n'a pas d'identifiant.
  dmgAirRingOfElem: "ring-of-elemental-command-air",
  dmgEarthRingOfEl: "ring-of-elemental-command-earth",
  dmgFireRingOfEle: "ring-of-elemental-command-fire",
  dmgWaterRingOfEl: "ring-of-elemental-command-water",
  // The eight traps of the Guide all carry the identifier "new-item" on their one item. The falling net's gets its own: its
  // escape check is declared (content/gear.mjs).
  "dmgFallingNetTra.tPDfcQTDsVmAeML0": "dmg-falling-net-trap",
  rhwHarkonsBite2Q: "harkons-bite",
  // K6 (§327) : capacités du Monster Manual et de Ravenloft dont l'identifiant est celui d'une règle du PHB — la Riposte du Capitaine
  // pirate n'est pas la manœuvre du Maître de guerre, la Protection du Gardien bouclier pas le style de combat, le Présage du Cyclope
  // oracle pas celui du Devin, l'Échappatoire brumeuse du Vampire pas l'invocation de l'Occultiste, la Toile de l'Araignée géante pas le
  // sort, le Ralliement de l'Amiral pirate pas l'aptitude du Chevalier occulte. Un identifiant propre : seule la couche texte s'y applique.
  mmRiposte0000000: "mm-riposte",
  // Présence imposante des dragons rouges (SRD 5.2) : l'action légendaire lance Injonction ; elle n'a rien de la
  // « commanding-presence » du Guerrier (un bonus aux tests de Charisme), dont elle portait l'entrée par homonymie.
  "mmAdultRedDragon.mmCommandingPres": "mm-commanding-presence",
  "mmAncientRedDrag.mmCommandingPres": "mm-commanding-presence",
  // The Chain Devil's Chain (SRD 5.2): an attack, not the chain of the adventuring gear ("chain": binding a creature), whose
  // entry it would receive by sharing the identifier.
  "mmChainDevil0000.mmChain000000000": "mm-chain-devil-chain",
  mmProtection0000: "mm-protection",
  mmPortent0000000: "mm-portent",
  mmMistyEscape000: "mm-misty-escape",
  E2ZOsODrA6ydRBro: "mm-misty-escape",
  mmWeb00000000000: "mm-web",
  // §435 : la Submersion de l'Élémentaire de l'eau n'est pas le marteau légendaire « Whelm » du Guide (content/item-fixes.mjs, O3) —
  // l'entrée de l'arme remplaçait la couche texte de la créature, et ses dégâts au début de son tour (`originTurnStart`) étaient perdus.
  mmWhelm000000000: "mm-whelm",
  Z40sOvc1VYKqWqA6: "mm-rally",
  // §334 : défauts de donnée propres à une créature — clé « acteur.item » de la source de compendium (l'id d'item est partagé).
  "mmHomunculus0000.mmBite0000000000": "mm-homunculus-bite",
  "mmPseudodragon00.mmSting000000000": "mm-pseudodragon-sting",
  "mmWereboar000000.mmGore0000000000": "mm-wereboar-gore",
  // Aura de feu « chaque créature » (SRD 5.2), sous l'identifiant partagé « fire-aura » (« de son choix » : Azers, Salamandres).
  "mmFireElemental0.mmFireAura000000": "mm-fire-aura-each",
  "mmBalor000000000.mmFireAura000000": "mm-balor-fire-aura",
  // Morsure des autres lycanthropes (SRD 5.2) : même clause que la Défense du Sanglier-garou, sous l'identifiant partagé « bite ».
  "mmWerebear000000.mmBite0000000000": "mm-werebear-bite",
  "mmWererat0000000.mmBite0000000000": "mm-wererat-bite",
  "mmWeretiger00000.mmBite0000000000": "mm-weretiger-bite",
  "mmWerewolf000000.mmBite0000000000": "mm-werewolf-bite",
  "mmWight000000000.mmLifeDrain00000": "mm-wight-life-drain",
  "mmBeholder000000.mmEyeRays0000000": "mm-beholder-eye-rays",
  "mmDeathTyrant000.mmEyeRays0000000": "mm-beholder-eye-rays",
  // Espèce Dhampir (Ravenloft: The Horrors Within).
  rhwVampiricBitnE: "vampiric-bite",
  rhwSpiderClimb7F: "spider-climb",
  // Domaine de la Tombe (clerc).
  rhwCSCircleofMOG: "circle-of-mortality",
  rhwCSPathtotheCb: "path-to-the-grave",
  rhwCSSentinelaOa: "sentinel-at-deaths-door",
  rhwCSDivineRea8I: "divine-reaper",
  // §93 : Dons sombres.
  rhwAberrantAnato: "aberrant-anatomy",
  rhwEchoingSoulGK: "echoing-soul",
  rhwLivingShadow2: "living-shadow",
  rhwSymbioticBein: "symbiotic-being",
  rhwWatchersGH8OL: "watchers",
  rhwGatheredWhisp: "gathered-whispers",
  rhwSecondSkinkc1: "second-skin",
  // §94 : dons et traits d'espèce.
  rhwSurvivor2zrM3: "survivor-ravenloft",
  rhwMistWalkerlge: "mist-walker",
  rhwSharpEyev8PBf: "sharp-eye-ravenloft",
  rhwKnowledgefraL: "knowledge-from-a-past-life",
  rhwHowlA3f2I58L3: "lupin-howl",
  rhwFeralPounce7E: "feral-pounce",
  // §95 : sous-classes — Patron Mort-vivant, Fantôme, Sorcellerie de l'ombre, Gardien creux.
  rhwUPFormofDreOJ: "form-of-dread",
  rhwUPNecroticHYI: "necrotic-husk",
  rhwPRWailsfromLz: "wails-from-the-grave",
  rhwPRGhostWalkKY: "ghost-walk",
  rhwSSPowerofShNG: "power-of-shadow",
  rhwSSShadowWalqT: "shadow-walk",
  rhwSSUmbralForQw: "umbral-form",   // §447
  rhwUPGraveToucq1: "grave-touched",   // §447
  rhwRERefinedRebY: "refined-reanimation",   // §447
  rhwEverlasting7o: "everlasting",   // §447
  rhwPRDeathsFriHo: "deaths-friend",   // §447
  rhwHWWrathofth3C: "wrath-of-the-wild",
  rhwHWAncientMibA: "ancient-might",
  // §96 : Collège des esprits.
  rhwCSAvengerSpv2: "avenger-spirit",
  rhwCSBruteSpir1q: "brute-spirit",
  rhwCSCowardSpi34: "coward-spirit",
  rhwCSFortuneTeZz: "fortune-teller-spirit",
  rhwCSPriestSpi36: "priest-spirit",
  rhwCSShadeSpirvt: "shade-spirit",
  rhwCSEmpoweredtO: "empowered-channeling",
  // §88 : la Parade du Maître de guerre (Manuel des joueurs) porte l'identifiant « parry » de la Parade du Monster Manual (§74), dont la
  // règle diffère (CA + maîtrise contre réduction des dégâts) : reconnue par sa source.
  phbmnvParry00000: "parry-maneuver",
  // §295 (repasse) : le Maléfice du protecteur Grand Ancien (pack de classes, identifiant « great-old-one-hex ») est le sort Maléfice —
  // mêmes activités, mêmes six effets (avec le Désavantage aux sauvegardes de Maléfice occulte) : reconnu comme « hex » (1d6, choix d'un
  // effet, Délivrance des malédictions). La copie d'Assassinat de Heroes of the Borderlands porte l'identifiant « assasinate » sous le
  // même id que celle du Manuel.
  n2qsI3p9HBVQIjeK: "hex",
  phbrgeAssasinate: "assassinate",
  // §298 : l'Attaque supplémentaire du Collège de la vaillance porte l'identifiant commun « extra-attack » ; elle permet en plus un tour
  // de magie à la place d'une attaque. Reconnue à part (adapter/turn/turn.mjs lui garde ses deux attaques).
  phbbrdExtraAttac: "valor-extra-attack",
  // §652 (issue #346, Aiacos): the Bladesinger's Extra Attack (Heroes of Faerûn, `dnd-heroes-faerun`, pack `options`) carries the
  // common `extra-attack` identifier too, and also lets a Wizard cantrip replace one of the attacks. Id from the issue's reading of
  // the official item; the module is not installed here, so it was not read on disk.
  hofBldExtraAttac: "bladesinger-extra-attack",
  // §305 : le Compagnon réanimé de Ravenloft (sans identifiant propre).
  rhwRECompanionqV: "reanimated-companion",
  // Arcana Unleashed (`dnd-arcana-unleashed` 1.0.2, lot 0): documents shipped with an empty `system.identifier` — dnd5e falls
  // back on the name, which a translation changes. Spells (pack `spells`, 14 of 33):
  aunAuraofEvasiIJ: "aura-of-evasion",
  aunDetonate6PwEy: "detonate",
  aunIllusoryDralw: "au-illusory-dragon",
  aunDisruptiveTaN: "disruptive-tune",
  aunDistortedDiLa: "distorted-distance",
  aunDuelingGrouLS: "dueling-ground",
  aunEnervationNxK: "enervation",
  aunEntrancingMlx: "entrancing-mirrors",
  aunFesteringBlzT: "festering-blast",
  aunFracturedAwZD: "fractured-awareness",
  aunReweaveFate6C: "reweave-fate",
  aunSummonDinosvH: "summon-dinosaur",
  aunSummonPlantZd: "summon-plant",
  aunVisionofElaMG: "vision-of-elapsing-eons",
  aunWavesofExhacv: "waves-of-exhaustion",
  // Origin feats (pack `feats`, 9 of 10; Arcane Infiltrator has its own):
  aunArcaneArtiss3: "arcane-artist",
  aunArcaneEloqum6: "arcane-eloquence",
  aunArcaneOmensJK: "arcane-omens",
  aunArcaneOverlB1: "arcane-overload",
  aunArcaneSafegid: "arcane-safeguard",
  aunArcaneUnder1Z: "arcane-undertaker",
  aunFamiliarFri4q: "familiar-friend",
  aunPortalJumpeRu: "portal-jumper",
  aunTransmutedAqb: "transmuted-anatomy",
  // Magic items (pack `items`, 32 of 69 documents):
  aunDiamondStaftz: "diamond-staff",
  aunDissuader6CCG: "dissuader",
  aunGraveReaperAT: "grave-reaper",
  aunIdolofGoodFyf: "idol-of-good-fortunes",
  aunKeyholesDagoQ: "keyholes-dagger",
  aunMageBreakerFf: "mage-breaker",
  aunMartialistsnF: "martialists-quarterstaff",
  aunNamersNeedlzm: "namers-needle",
  aunOrbofDivinaJS: "orb-of-divination-detection",
  aunOrbofSorcer7q: "orb-of-sorcery",
  aunPotionofTiraT: "potion-of-tirelessness",
  aunPrismaticRu9x: "prismatic-rune",
  aunQueenEhlissFM: "queen-ehlissas-marvelous-nightingale",
  aunRingofDediccN: "ring-of-dedicated-focus",
  aunScholarsAncLx: "scholars-anchoring-bangle",
  aunSecretKeepeVE: "secret-keepers-circlet",
  aunSpellComponkz: "spell-component-ring",
  aunSpellDuelispp: "spell-duelists-trophy",
  aunSpellSlinge9d: "spell-slingers-puppet",
  aunStaffofSkulll: "staff-of-skulls",
  aunStaffoftheL1l: "staff-of-the-lost",
  aunSweepingBroJz: "sweeping-broom",
  aunThespiansPlaZ: "thespians-playbill",
  aunThiefsThimbVp: "thiefs-thimble",
  aunTramontaneAyR: "tramontane-armor",
  aunTravelersPebx: "travelers-pearl",
  aunUniversalPaxD: "universal-pantograph",
  aunWandofFreshlI: "wand-of-freshness",
  aunWandofSlumbzf: "wand-of-slumber",
  aunWandofTeethm4: "wand-of-teeth",
  aunWaveSweptWe1L: "wave-swept-weapon",
  aunWorkshopWrenc: "workshop-wrecker",
  // Creature abilities (pack `actors`, key "actor.item"): empty identifiers, plus identifiers that name another rule — the
  // Darkenbeast's Shadow Stalker is not the shipped `shadow-stealth` (Hide only), the Venger's Telekinesis is not `teleport` and
  // its Crimson Blast not its `crimson-claw`, the three living spells' Spell Mimicry differ from one another. A feature named
  // after the spell it casts, or after a player feature, takes the `aun-` prefix: the spell's own rule applies to the cast copy.
  "aunAbjurerArchma.86uMN4JB9QY8sYu1": "banishing-blast",
  "aunAbjurerArchma.EdN453pEXtkZCi04": "magic-disruption",
  "aunAbjurerArchma.m0KFgJzJLR6ktdf5": "fortify",
  "aunConjurerArchm.IrxKBDlaxHMHyHMP": "aun-benign-transposition",
  "aunTransmuterArc.dfdCoKAFhi0IRKkt": "aun-slow",
  "aunDarkenbeast00.DcD9P8cmiN1nYq23": "shadow-stalker",
  // Lot 1: the Celestial Vestige's Pact Bond, the only one shipped without its effect (the item id is shared by the four vestiges).
  "aunCelestialVest.aunPactBond00000": "celestial-pact-bond",
  "aunVenger0000000.SdJJEOElhdeuE4ob": "aun-telekinesis",
  "aunVenger0000000.aunCrimsonClawCo": "crimson-blast",
  "aunLivingConeOfC.aunSpellMimicry0": "spell-mimicry-cone-of-cold",
  "aunLivingThunder.texA43hYmEU1T2nD": "spell-mimicry-thunderwave",
  "aunLivingVitriol.fBQOFVUh0EVbhDff": "spell-mimicry-vitriolic-sphere",
  // #355: two Phandelver and Below attacks shipped with no damage type, under a shared identifier (`bite`, `constrict`): the fix
  // of the weapon's own dice must reach these two items only (content/phandelver.mjs).
  "pbsoTroglodyte00.ZZRSrIYKijnvt7Av": "pbso-troglodyte-bite",
  "pbsoWaterWeird00.t9sY6EXCDrZ1Gsu2": "pbso-water-weird-constrict",
  // Player's Handbook 2024 (dnd-players-handbook), second lot: features whose items share an identifier or carry none.
  VSfvWi5FOm2U6pfm: "xphb-beast-of-the-land-beasts-strike",
  // Ravenloft: The Horrors Within (`dnd-ravenloft-horrors-within` 2.0.0, packs `actors` and `options`): features of its creatures and
  // two Dark Gifts. Their items carry an identifier several creatures share, or none; each is bound to an identifier of its own
  // (content/ravenloft-features.mjs).
  rhwSSBeastsofIjA: "beasts-of-ill-omen",
  Lvm4rOAMHMogiXSG: "rhw-ankhtepot-hand-of-fate",
  "0lF8tksd8h6IQUZF": "rhw-azalin-rex-paralyzing-touch",
  "27YXQMHnCqs0hdlo": "rhw-bodytaker-plant-entrapping-pod",
  Fay02sPo4HI6ciER: "rhw-bodytaker-plant-transfer-harm",
  "91wal1aZ1z9VWcvX": "rhw-boneless-smother",
  Un9uL9CKCtllMZMX: "rhw-carrion-stalker-stinger",
  "4tM280Qr1ZwMvON4": "rhw-carrion-stalker-tentacle",
  WSLjCUT20BoUKWpD: "rhw-chakuna-barbed-spear",
  em0NMq8buG87RC0X: "rhw-cthulhu-multiattack",
  GSx10MvvKK9gPDxo: "rhw-cthulhu-warp",
  sgU6xcIKK9h5Xsyt: "rhw-deaths-head-tree-overhanging-branches",
  eLOSKOLzVSfZQiB1: "rhw-dullahan-headless-wail",
  GA9PvNBZO0zyXY37: "rhw-ebonbane-multiattack",
  A21ssYMMajuZx0yn: "rhw-ebonbane-possess-dead",
  X2TcdltZnddvrAvV: "rhw-ez-davenir-bolster-allies",
  lQejcNiAniKkjxS1: "rhw-ez-davenir-curse-of-the-all-seeing-eye",
  EAivnKOgUiHdrP1L: "rhw-gallows-speaker-aura-of-violence",
  e0roIguDxJ1VLbNQ: "rhw-gallows-speaker-howling-wind",
  ObipnuT0vRiBo1lM: "rhw-greater-star-spawn-emissary-unearthly-bile",
  r6g6Z6O7TM7sMgNi: "rhw-gug-chew",
  bkbAP80CotZv5I6H: "rhw-harkon-lukas-bite-dire-wolf-or-hybrid-form-only",
  LcP8nktwp4EpulIE: "rhw-harkon-lukas-multiattack",
  bGAsFeY64xKifqZq: "rhw-inquisitor-of-the-mind-fire-multiattack",
  RanU7yDrlCTfn6Go: "rhw-inquisitor-of-the-sword-metabolic-control",
  oC7Q0PtHVXIN50wI: "rhw-ivan-dilisnya-deadly-contraption",
  JANYGGSqiAeg6Ef8: "rhw-ivan-dilisnya-trapped-ground",
  dWHvHc8hlpgJDz3f: "rhw-loup-garou-bite-dire-wolf-or-hybrid-form-only",
  XpPJ4obwe52rHsYZ: "rhw-loup-garou-multiattack",
  GL2hgRPKSrSpjeIn: "rhw-madam-eva-apocalyptic-visions",
  zdZZLWIhuMX5bYvn: "rhw-madam-eva-radiant-flame",
  "18iT0VWz1L1t5frJ": "rhw-mordenheims-monster-violent-leap",
  fiw80gvKH0lptwqZ: "rhw-necrichor-blood-puppeteering",
  KKQ4hk8IPs4riPb0: "rhw-priest-of-osybus-soul-tattoo",
  "87Im8T56aRP1Orly": "rhw-ramya-vasavadan-illusory-disguise",
  fcPBMuApJiupWczg: "rhw-ramya-vasavadan-words-of-silence",
  NougO4ghmlVxJCDo: "rhw-relentless-nightmare-multiattack",
  "3hV1rwvEINA52Z5K": "rhw-rudolph-van-richten-silver-sword-cane",
  Ok0SNjp30aj3jYkx: "rhw-saidra-dhonaire-multiattack",
  tU1l51Dhxm0OMgFS: "rhw-shoggoth-suction-burst",
  "0cJitouE00FEAWbI": "rhw-strahd-von-zarovich-multiattack",
  yFf6sf5BtD1RlIxV: "rhw-strigoi-protective-swarm",
  jxgxAAZwilJRNWrA: "rhw-vampire-mind-flayer-sunlight-hypersensitivity",
  NAgdRSOwQzKLkPM8: "rhw-vampire-nosferatu-sunlight-hypersensitivity",
  "7yX4JhsnwQj8nz3s": "rhw-viktra-mordenheim-bolster-inventions",
  c90Cl09SbCpES3bd: "rhw-viktra-mordenheim-syringe",
  JWanKcqy1P7GWNKU: "rhw-vladeska-drakov-dreadful-impaling",
  qezDHCo0SVdY9OGu: "rhw-waxwork-meltable",
  ZNTd4mGBAzqn7jkw: "rhw-wereraven-beak-raven-or-hybrid-form-only",
  JV3DiFVJj4ql67F9: "rhw-wereraven-multiattack",
  uQPa2pcKxMBowuP9: "rhw-yithian-mind-swap",
  rhwCSWayfarerSqp: "wayfarer-spirit"
});

/**
 * O5b (SPEC §340) : les effets d'enchantement des armes et armures magiques du Guide du maître 2024, par id → l'identifiant de l'objet
 * qui les pose. Une arme enchantée garde son propre identifiant (« longsword ») ; l'enchantement appliqué garde l'id de son effet
 * d'origine (dnd5e, activity/enchant.mjs : `effect.clone(…).toObject()` créé avec `keepId`), même quand l'objet qui l'a posé n'est plus
 * sur la fiche. Relevé dans le pack `equipment` du Guide (2.0.0) ; les enchantements « Enspelled » (ids partagés) n'y sont pas.
 */
export const ENCHANTMENT_SOURCES = Object.freeze({
  rkijTbDVcBViZ8hs: "demon-armor",
  GTBlnwp18lMmlhNY: "dragon-scale-mail", oAMZPSz9ScJ9kzJS: "dragon-scale-mail", YnovzwTfQAEO8okl: "dragon-scale-mail", SXYzllaQnbyxFGJu: "dragon-scale-mail", "7R5dtsUNiWZhXhS3": "dragon-scale-mail", kwIXULk6aDknIZnv: "dragon-scale-mail", "4MsmIVyXTFt4AKuD": "dragon-scale-mail", WnwsmlBDChjhXgAj: "dragon-scale-mail", wVh8ceMKvVud2qyr: "dragon-scale-mail", QzV7iJWMlEePDrjN: "dragon-scale-mail",
  ZveR6kPKafjcwQdY: "dragon-slayer",
  F6NbXlYCpjhBGFRp: "executioners-axe",
  LdDrwdlNhF9ZxLJB: "moon-touched-sword", oZBFpi117yOXca3k: "helm-of-brilliance",
  VtBOwsAVipxkP2f5: "flame-tongue", MHnAqxEXBhUbnjPq: "flame-tongue",
  KDZFGFsxEOF5WvbJ: "frost-brand",
  ZwpawARncDIheC65: "giant-slayer",
  I7Iwl7awPq2wftoF: "holy-avenger",
  "3hRQ0o8Q1nmj5WwB": "luck-blade",
  L4ylYIFxr0vdht6M: "oathbow", J4bEaPvFwAGKSrPm: "berserker-axe", RSpASIW4HbToM7yC: "hammer-of-thunderbolts", qiwTWGRINh3WFPaA: "nine-lives-stealer", fSXff5Y6ILs6gJT7: "sword-of-life-stealing", vRcdxeUa3i4BjM3i: "sword-of-vengeance",
  nxid1s2CZrB06HH8: "sword-of-sharpness",
  // O9h (§363) : Parchemin de protection, un profil par type de créature.
  BFfhMUlqxRCc8RVd: "scroll-of-protection-aberration", S6ExnY9BBE2pR0fr: "scroll-of-protection-beast", bbPsBexnD43dITRz: "scroll-of-protection-celestial", digyUmkB2vUGt81C: "scroll-of-protection-construct", TaWMk1UKev6qtNMW: "scroll-of-protection-dragon",
  Byvwe1NjGChfIS8X: "scroll-of-protection-elemental", xu5cGmok325TaOt5: "scroll-of-protection-humanoid", NzbOdx6nFdfqGIin: "scroll-of-protection-fey", "1MhKOwy5blXJtP9r": "scroll-of-protection-fiend", zECAU6TNjC2wJpGq: "scroll-of-protection-giant",
  IRF1OVqBXs7xNqcq: "scroll-of-protection-monstrosity", "4Xom4fAANNPxjb0k": "scroll-of-protection-ooze", jyIGfsCnReo9WEpN: "scroll-of-protection-plant", JvE43pQh6FVZ42qp: "scroll-of-protection-undead",
  tuFnPbghL64ioL04: "sword-of-wounding",
  CzJMRNHYWlVNvnJN: "vicious-weapon",
  mxrAgEyDsV2h5jla: "vorpal-sword",
  "5rHVxAXfNzLO5zxx": "weapon-of-warning",
  UaQkN55ZMKSt9LGT: "1-wand-of-the-war-mage", jqNFw2MJ4B1HG257: "1-wand-of-the-war-mage",
  kejXxpJFzlSWcpm1: "1-wand-of-the-war-mage",
  "8E4SvTACyo0LzFBk": "dwarven-plate",
  jQnQ2ghbt7j3nWke: "energy-bow",
});
