# Réglages

> Généré par `npm run reference` (`tools/reference.mjs`) : ne pas modifier à la main. `npm test` échoue si cette page n'est plus à jour.

193 réglages, relevés sur chaque `game.settings.register` du module chargé. **Portée** : `world` = la table (MJ),
`client` = ce poste, `user` = ce joueur. **Onglet** : celui de la fenêtre de réglages DAS (`core/support/settings-layout.mjs`) ; sans onglet,
le réglage est une mémoire interne ou se règle ailleurs (interrupteur, fenêtre dédiée). Le libellé est celui de `lang/fr.json`.
**Classe** (#386, `core/support/settings-view.mjs`) : `simple` se montre toujours ; `avancé` avec l'interrupteur « Avancé » ; `règle maison`
avec l'interrupteur « Règles maison ».

## Onglet `general`

| Clé | Libellé | Portée | Type | Défaut | Choix | Classe | Fichier |
|---|---|---|---|---|---|---|---|
| `autoTranslate` | Traduire à la création | world | Boolean | `true` |  | avancé | `runtime/support/auto-translate.mjs` |
| `autoUsage` | Utiliser sans la fenêtre de dnd5e | world | Boolean | `true` |  | simple | `runtime/engine/usage.mjs` |
| `combatLaunchButton` | Bouton « Lancer un combat » | world | Boolean | `true` |  | avancé | `runtime/turn/combat-launch.mjs` |
| `damageFlow` | Dégâts et soins | world | String | `"level"` | level, auto, click, validate, clickValidate, clickPlayers, clickPlayersValidate, clickNpc, clickNpcValidate | simple | `runtime/engine/flow.mjs` |
| `dataFixes` | Corriger la donnée premium à la création | world | Boolean | `true` |  | avancé | `runtime/content/data-fixes.mjs` |
| `etherealPlane` | Plan Éthéré automatisé | world | Boolean | `true` |  | avancé | `runtime/vision/ethereal.mjs` |
| `groupRollSeconds` | Jets demandés : délai des joueurs (s) | world | Number | `60` |  | avancé | `runtime/rolls/group-roll.mjs` |
| `inlineChecksEngine` | Jets demandés : jets des textes de journal | world | Boolean | `false` |  | avancé | `ui/inline-check.mjs` |
| `npcBasicActions` | Actions de base sur les PNJ et les monstres | world | String | `"never"` | never, request, combat | avancé | `runtime/turn/basics.mjs` |
| `provideBasicActions` | Actions de base sur les personnages | world | Boolean | `true` |  | avancé | `runtime/turn/basics.mjs` |
| `reactionPrompts` | Réactions | world | String | `"level"` | level, ask, players, off | simple | `runtime/engine/flow.mjs` |
| `realTimeClock` | Horloge en temps réel hors combat | world | Boolean | `false` |  | simple | `runtime/table/clock.mjs` |
| `refusalMode` | Action impossible | world | String | `"level"` | level, window, notice, strict, off | simple | `runtime/engine/forced.mjs` |
| `sidebarButton` | Bouton DAS dans l'onglet Réglages | client | Boolean | `true` |  | avancé | `ui/settings.mjs` |
| `theaterOfMind` | Théâtre de l'esprit | world | Boolean | `false` |  | simple | `runtime/table/theater.mjs` |
| `uiTheme` | Thème de l'interface (table) | world | String | `"dnd5e-auto"` | dnd5e-auto, dnd5e-light, dnd5e-dark, bg3 | simple | `ui/theme.mjs` |
| `uiThemeUser` | Thème de l'interface (pour moi) | user | String | `""` | , dnd5e-auto, dnd5e-light, dnd5e-dark, bg3 | simple | `ui/theme.mjs` |

## Onglet `automation`

| Clé | Libellé | Portée | Type | Défaut | Choix | Classe | Fichier |
|---|---|---|---|---|---|---|---|
| `automationLevel` | Niveau d'automatisation | world | String | `"full"` | essentials, assisted, full, cinematic | simple | `runtime/engine/levels.mjs` |

## Onglet `combat`

| Clé | Libellé | Portée | Type | Défaut | Choix | Classe | Fichier |
|---|---|---|---|---|---|---|---|
| `areaVisibility` | Zones de sort visibles par | world | String | `"all"` | all, gm, layer | avancé | `adapter/areas/area-visibility.mjs` |
| `aurasOnlyInCombat` | Auras : seulement en combat | world | Boolean | `false` |  | avancé | `runtime/areas/auras.mjs` |
| `combatWindowSeconds` | Délai des fenêtres du combat (secondes) | world | Number | `10` |  | avancé | `runtime/turn/basics.mjs` |
| `combatWindowUnlimited` | Fenêtres du combat sans délai | world | Boolean | `false` |  | simple | `runtime/table/player-waits.mjs` |
| `cover` | Abri | world | Boolean | `true` |  | simple | `runtime/vision/vision.mjs` |
| `coverCreatures` | Les créatures donnent un abri | world | Boolean | `true` |  | simple | `runtime/vision/vision.mjs` |
| `coverProne` | Une créature À terre ne donne pas d'abri (règle maison) | world | Boolean | `false` |  | règle maison | `runtime/vision/vision.mjs` |
| `criticalMode` | Coups critiques | world | String | `"standard"` | standard, choice, table, maxDice | règle maison | `runtime/attack/criticals.mjs` |
| `criticalNpc` | Table de critiques pour les PNJ aussi | world | Boolean | `false` |  | règle maison | `runtime/attack/criticals.mjs` |
| `criticalTable` | Table de critiques | world | String | `""` |  | règle maison | `runtime/attack/criticals.mjs` |
| `critMargin` | Critique en dépassant la CA | world | Number | `0` |  | règle maison | `runtime/attack/criticals.mjs` |
| `deadIcon` | Crâne des créatures mortes | world | String | `"big"` | big, small, none | simple | `runtime/health/dead-icon.mjs` |
| `endUnaffected` | Fin de concentration quand personne n'est affecté | world | Boolean | `true` |  | avancé | `runtime/effects/endings.mjs` |
| `flanking` | Prise en tenaille (règle maison) | world | String | `"off"` | off, advantage, bonus | règle maison | `runtime/attack/flanking.mjs` |
| `flankingConga` | Prise en tenaille : pas de tenaille en chaîne | world | Boolean | `false` |  | règle maison | `runtime/attack/flanking.mjs` |
| `flankingSide` | Prise en tenaille : qui en profite | world | String | `"all"` | all, pc, npc | règle maison | `runtime/attack/flanking.mjs` |
| `fumbleMode` | Échecs critiques (1 naturel) | world | String | `"off"` | off, choice, table | règle maison | `runtime/attack/criticals.mjs` |
| `fumbleNpc` | Table d'échecs critiques pour les PNJ aussi | world | Boolean | `false` |  | règle maison | `runtime/attack/criticals.mjs` |
| `fumbleTable` | Table d'échecs critiques | world | String | `""` |  | règle maison | `runtime/attack/criticals.mjs` |
| `heroicInspiration` | Inspiration héroïque (ce poste) | client | String | `"on"` | on, failure, off | simple | `runtime/rolls/heroic.mjs` |
| `legendaryActions` | Actions légendaires (PNJ) | world | String | `"auto"` | auto, ask | avancé | `runtime/turn/basics.mjs` |
| `legendaryResistance` | Résistance légendaire (PNJ) | world | String | `"ask"` | ask, always, never | avancé | `runtime/turn/basics.mjs` |
| `luckBeforeRoll` | Chanceux : point de chance avant le jet | world | Boolean | `false` |  | avancé | `ui/luck-roll.mjs` |
| `masteryRules` | Bottes d'arme : nombre et changements | world | Boolean | `true` |  | avancé | `runtime/attack/mastery-choices.mjs` |
| `npcChoices` | Choix des créatures du MJ | world | String | `"max"` | max, ask | avancé | `runtime/turn/basics.mjs` |
| `npcSaveChoice` | Sauvegarde au choix de la cible (PNJ) | world | String | `"ask"` | ask, best | avancé | `runtime/turn/basics.mjs` |
| `portent` | Présage du Devin | world | Boolean | `true` |  | avancé | `runtime/characters/portent.mjs` |
| `potionHealing` | Potions de soins : action Bonus ou action (règle maison) | world | Boolean | `false` |  | règle maison | `runtime/items/potion-choice.mjs` |
| `savageAttackerMode` | Sauvagerie martiale | world | String | `"ask"` | ask, auto | avancé | `runtime/characters/feats.mjs` |
| `skipDefeatedNpcs` | Passer le tour des PNJ vaincus | world | Boolean | `true` |  | avancé | `runtime/turn/skip-defeated.mjs` |
| `sneakAttackMode` | Attaque sournoise | world | String | `"ask"` | auto, ask | avancé | `runtime/characters/sneak.mjs` |
| `somaticHands` | Main libre pour les composantes somatiques | world | String | `"pc"` | pc, all, off | avancé | `adapter/spells/hands.mjs` |
| `successAtCost` | Succès à un prix | world | Boolean | `false` |  | règle maison | `runtime/rolls/success-at-cost.mjs` |
| `successAtCostHold` | Succès à un prix : pause (secondes) | world | Number | `5` |  | règle maison | `runtime/rolls/success-at-cost.mjs` |
| `zoneChoice` | Zones « créatures de votre choix » | world | String | `"mixed"` | mixed, always, never | avancé | `adapter/areas/zone-choice.mjs` |

## Onglet `movement`

| Clé | Libellé | Portée | Type | Défaut | Choix | Classe | Fichier |
|---|---|---|---|---|---|---|---|
| `allySpaceOutOfCombat` | Case d'un allié hors combat | world | String | `"allowed"` | allowed, refused | avancé | `runtime/movement/ally-space.mjs` |
| `altitude` | Modes de déplacement et élévation | world | Boolean | `true` |  | avancé | `runtime/movement/altitude.mjs` |
| `autoFall` | Chute automatique | world | String | `"combat"` | off, combat, always | avancé | `runtime/movement/falls.mjs` |
| `clickToMove` | Déplacement au clic gauche | client | String | `"off"` | always, combat, off | simple | `ui/pointer.mjs` |
| `climbRules` | Règles d'escalade | world | String | `"2024"` | 2024, house | règle maison | `runtime/movement/climb.mjs` |
| `climbSystem` | Système d'escalade et de chute | world | Boolean | `true` |  | simple | `runtime/movement/climb-system.mjs` |
| `climbSystemButton` | Bouton « Escalade et chutes » dans la barre du MJ | world | Boolean | `true` |  | avancé | `runtime/movement/climb-system.mjs` |
| `doorReach` | Portes : seulement de près | world | Boolean | `true` |  | simple | `runtime/movement/door-reach.mjs` |
| `fireSpread` | Propagation des flammes (règle maison) | world | Boolean | `false` |  | règle maison | `runtime/effects/burning.mjs` |
| `grateWalls` | Murs grilles : tout mur qui laisse voir | world | Boolean | `false` |  | avancé | `runtime/movement/doors.mjs` |
| `highJumpMenu` | « Sauter en hauteur ici » dans le menu (bêta) | world | Boolean | `false` |  | avancé | `ui/pointer.mjs` |
| `lockFailure` | Serrures : après un échec | world | String | `"free"` | free, once | règle maison | `runtime/movement/doors.mjs` |
| `pathPreview` | Aperçu du chemin en combat | client | Boolean | `true` |  | avancé | `ui/pointer.mjs` |
| `sharedSpaceProne` | À terre dans l'espace d'une autre créature | world | Boolean | `true` |  | avancé | `runtime/movement/shared-space.mjs` |
| `teleportPlanning` | Téléportation : choisir la destination aussitôt | client | Boolean | `true` |  | avancé | `ui/pointer.mjs` |
| `volumes` | Élévation et volumes | world | Boolean | `true` |  | avancé | `runtime/movement/space.mjs` |

## Onglet `vision`

| Clé | Libellé | Portée | Type | Défaut | Choix | Classe | Fichier |
|---|---|---|---|---|---|---|---|
| `anonymousLocated` | Localisé, pas vu : marqueur anonyme | world | Boolean | `false` |  | avancé | `runtime/vision/illumination.mjs` |
| `coneAngles` | Angle des cônes de vision | world | String | `"120; beast 150; ooze 360; plant 360"` |  | avancé | `runtime/vision/vision.mjs` |
| `factionIcons` | Factions : icônes sur les tokens et la barre d'outils | world | Boolean | `false` |  | avancé | `ui/factions.mjs` |
| `factionRules` | Factions : règles par type de créature | world | Boolean | `true` |  | avancé | `runtime/table/factions.mjs` |
| `hearingRange` | Portée de l'ouïe (règle maison) | world | String | `""` |  | règle maison | `runtime/vision/illumination.mjs` |
| `lightIndicator` | Indicateur de lumière | client | Boolean | `true` |  | avancé | `ui/illumination.mjs` |
| `passivePerception` | Perception passive contre la Furtivité | world | String | `"auto"` | auto, gm, off | avancé | `runtime/vision/passive.mjs` |
| `stealthRules` | Règles de Furtivité | world | String | `"2024"` | 2024, bg3, off | simple | `runtime/vision/stealth.mjs` |
| `surpriseFromStealth` | Surprise par un ennemi caché | world | Boolean | `true` |  | avancé | `runtime/health/knockout.mjs` |
| `twilightDarkness` | Crépuscule : seuil d'obscurité | world | Number | `0.6` |  | avancé | `runtime/vision/illumination.mjs` |
| `unconsciousSenses` | Inconscient : ni vue ni ouïe | world | Boolean | `false` |  | avancé | `runtime/vision/illumination.mjs` |
| `vision` | Vision simulée | world | Boolean | `true` |  | simple | `runtime/vision/vision.mjs` |
| `visionCones` | Cônes de vision hors combat | world | Boolean | `true` |  | avancé | `runtime/vision/vision.mjs` |

## Onglet `mouse`

| Clé | Libellé | Portée | Type | Défaut | Choix | Classe | Fichier |
|---|---|---|---|---|---|---|---|
| `ammoPrompt` | Demander la munition à tirer | client | Boolean | `true` |  | avancé | `runtime/attack/ammo.mjs` |
| `attackLine` | Ligne de visée | world | Boolean | `false` |  | avancé | `ui/attack-line.mjs` |
| `attackLineCurve` | Ligne de visée courbe | world | Boolean | `false` |  | avancé | `ui/attack-line.mjs` |
| `attackLineMelee` | Ligne de visée au contact | world | Boolean | `true` |  | avancé | `ui/attack-line.mjs` |
| `attackLinePulse` | Ligne de visée animée | world | Boolean | `true` |  | avancé | `ui/attack-line.mjs` |
| `clickToAttack` | Attaque de base au clic sur un ennemi | client | String | `"off"` | always, combat, off | simple | `ui/pointer.mjs` |
| `closeSheetOnUse` | Fermer la fiche en choisissant une attaque ou un sort | client | Boolean | `true` |  | avancé | `ui/pointer.mjs` |
| `coverPreview` | Aperçu de l'abri | world | Boolean | `false` |  | avancé | `ui/hitchance.mjs` |
| `fastAttack` | Attaque à la souris sans dialogue | client | Boolean | `true` |  | avancé | `ui/pointer.mjs` |
| `hitChance` | Chance de toucher au survol | client | Boolean | `true` |  | simple | `ui/hitchance.mjs` |
| `hitChancePlayers` | Chance de toucher : ce que voient les joueurs | world | String | `"full"` | full, percent, advantage, off | simple | `ui/hitchance.mjs` |
| `quickRolls` | Jets sans fenêtre (attaque, dégâts, soins) | client | Boolean | `true` |  | simple | `ui/pointer.mjs` |
| `releaseTargets` | Relâcher les cibles automatiquement | client | Boolean | `true` |  | avancé | `ui/pointer.mjs` |
| `situationalCursor` | Curseur selon la situation | client | Boolean | `true` |  | avancé | `ui/pointer.mjs` |
| `targetingBanner` | Visée : bandeau de consigne | client | Boolean | `true` |  | avancé | `ui/pointer.mjs` |
| `targetingMode` | Mode visée | client | Boolean | `true` |  | avancé | `ui/pointer.mjs` |

## Onglet `menu`

| Clé | Libellé | Portée | Type | Défaut | Choix | Classe | Fichier |
|---|---|---|---|---|---|---|---|
| `actorMenuGesture` | Ouverture du menu DAS | user | String | `"right"` | right, shift, middle, hud | simple | `ui/actor-menu.mjs` |
| `actorMenuHud` | Boutons du HUD de token à droite du menu | user | Boolean | `false` |  | simple | `ui/actor-menu.mjs` |
| `actorMenuHudBars` | Barres d'attributs | user | Boolean | `false` |  | avancé | `ui/actor-menu.mjs` |
| `actorMenuHudCombat` | Combat | user | Boolean | `true` |  | avancé | `ui/actor-menu.mjs` |
| `actorMenuHudConfig` | Configuration | user | Boolean | `false` |  | avancé | `ui/actor-menu.mjs` |
| `actorMenuHudElevation` | Élévation | user | Boolean | `true` |  | avancé | `ui/actor-menu.mjs` |
| `actorMenuHudLevels` | Niveau de la scène | user | Boolean | `true` |  | avancé | `ui/actor-menu.mjs` |
| `actorMenuHudLock` | Verrou | user | Boolean | `false` |  | avancé | `ui/actor-menu.mjs` |
| `actorMenuHudMovement` | Mode de déplacement | user | Boolean | `false` |  | avancé | `ui/actor-menu.mjs` |
| `actorMenuHudSort` | Devant ou derrière | user | Boolean | `false` |  | avancé | `ui/actor-menu.mjs` |
| `actorMenuHudStatuses` | États | user | Boolean | `true` |  | avancé | `ui/actor-menu.mjs` |
| `actorMenuHudTarget` | Cible | user | Boolean | `false` |  | avancé | `ui/actor-menu.mjs` |
| `actorMenuHudVisibility` | Cacher ou montrer | user | Boolean | `false` |  | avancé | `ui/actor-menu.mjs` |
| `actorMenuOffensiveRed` | Actions offensives en rouge | user | Boolean | `false` |  | simple | `ui/actor-menu.mjs` |
| `debugMenu` | Rapport de bug : entrée du menu contextuel | world | Boolean | `true` |  | simple | `ui/debug-report.mjs` |
| `effectApplierMenu` | Appliquer un effet : entrée du menu contextuel | world | Boolean | `true` |  | avancé | `ui/effect-applier.mjs` |
| `groupRollMenu` | Demander un jet : entrée du menu contextuel | world | Boolean | `true` |  | simple | `ui/group-roll.mjs` |
| `menuPortraits` | Portraits des éléments superposés | user | Boolean | `true` |  | simple | `ui/actor-menu.mjs` |
| `nonLethalMenu` | Coups non létaux dans le menu contextuel | world | Boolean | `false` |  | avancé | `ui/pointer.mjs` |
| `stackUnfold` | Pile dynamique | user | Boolean | `true` |  | avancé | `ui/stack-unfold-on.mjs` |
| `tokenHudMenu` | HUD du token : entrée du menu contextuel | user | Boolean | `true` |  | simple | `ui/actor-menu.mjs` |

## Onglet `chat`

| Clé | Libellé | Portée | Type | Défaut | Choix | Classe | Fichier |
|---|---|---|---|---|---|---|---|
| `animationWait` | Attente maximale d'une animation | world | Number | `3` |  | avancé | `runtime/engine/animations.mjs` |
| `chatCompact` | Carte unique par action | world | Boolean | `true` |  | simple | `ui/compact.mjs` |
| `chatLight` | Journal de chat allégé | world | Boolean | `true` |  | avancé | `runtime/engine/engine.mjs` |
| `chatPurgeKeep` | Purge du journal : messages gardés | world | Number | `150` |  | avancé | `runtime/table/purge.mjs` |
| `chatPurgeMax` | Purge du journal : au-delà de | world | Number | `300` |  | avancé | `runtime/table/purge.mjs` |
| `chatRows` | Une rangée par cible | world | Boolean | `false` |  | avancé | `ui/chat.mjs` |
| `forcedAlerts` | Prévenir quand un joueur passe outre une règle | world | Boolean | `true` |  | avancé | `runtime/engine/forced.mjs` |
| `gmAlertBanner` | Alertes MJ : bandeau | client | Boolean | `true` |  | avancé | `ui/gm-alert.mjs` |
| `gmAlerts` | Alertes MJ | world | Boolean | `true` |  | simple | `runtime/table/gm-alert.mjs` |
| `gmAlertSeconds` | Alertes MJ : secondes à l'écran | client | Number | `15` |  | avancé | `ui/gm-alert.mjs` |
| `overrideVisibility` | Dérogations visibles par | world | String | `"all"` | all, hideGM, gmOnly | avancé | `runtime/engine/forced.mjs` |
| `syncAnimations` | Synchroniser avec les animations | world | Boolean | `true` |  | avancé | `runtime/engine/animations.mjs` |

## Onglet `float`

| Clé | Libellé | Portée | Type | Défaut | Choix | Classe | Fichier |
|---|---|---|---|---|---|---|---|
| `awaitingGm` | Décisions du MJ pour un PNJ | world | String | `"discreet"` | discreet, token, hidden | avancé | `runtime/table/awaiting.mjs` |
| `awaitingHide` | Masquer le sablier sur cet ordinateur | client | Boolean | `false` |  | avancé | `runtime/table/awaiting.mjs` |
| `awaitingShow` | Sablier quand la table attend une réponse | world | Boolean | `true` |  | avancé | `runtime/table/awaiting.mjs` |
| `feedbackText` | Retour visuel au-dessus des tokens | client | Boolean | `true` |  | simple | `ui/feedback.mjs` |
| `floatAdvantage` | Afficher : Avantage et Désavantage | world | Boolean | `true` |  | avancé | `ui/feedback.mjs` |
| `floatAttacks` | Afficher : critique et raté | world | Boolean | `true` |  | avancé | `ui/feedback.mjs` |
| `floatChecks` | Afficher : tests de caractéristique et de compétence | world | Boolean | `true` |  | avancé | `ui/feedback.mjs` |
| `floatCover` | Afficher : abri | world | Boolean | `true` |  | avancé | `ui/feedback.mjs` |
| `floatDice` | Résultat des dés | world | Boolean | `true` |  | avancé | `ui/feedback.mjs` |
| `floatDirection` | Sens des textes | world | String | `"down"` | down, up | avancé | `ui/feedback.mjs` |
| `floatDistance` | Course d'un texte (cases) | world | Number | `1.5` |  | avancé | `ui/feedback.mjs` |
| `floatDuration` | Durée d'un texte (secondes) | world | Number | `4` |  | avancé | `ui/feedback.mjs` |
| `floatEffects` | Afficher : effets | world | Boolean | `true` |  | avancé | `ui/feedback.mjs` |
| `floatHits` | Afficher : « Touché » | world | Boolean | `false` |  | avancé | `ui/feedback.mjs` |
| `floatHpGmSilent` | Modifications manuelles du MJ silencieuses | world | Boolean | `true` |  | avancé | `ui/feedback.mjs` |
| `floatHpNpc` | Points de vie : PNJ | world | String | `"all"` | all, gm, none | simple | `ui/feedback.mjs` |
| `floatHpPc` | Points de vie : personnages joueurs | world | String | `"all"` | all, gm, none | simple | `ui/feedback.mjs` |
| `floatIcons` | Pictogrammes | world | Boolean | `true` |  | avancé | `ui/feedback.mjs` |
| `floatInitiative` | Afficher : initiative | world | Boolean | `true` |  | avancé | `ui/feedback.mjs` |
| `floatPrompts` | Afficher : invites et refus | world | Boolean | `true` |  | avancé | `ui/feedback.mjs` |
| `floatReactions` | Afficher : réactions | world | Boolean | `true` |  | avancé | `ui/feedback.mjs` |
| `floatResources` | Afficher : ressources | world | Boolean | `true` |  | avancé | `ui/feedback.mjs` |
| `floatSaves` | Afficher : sauvegardes | world | Boolean | `true` |  | avancé | `ui/feedback.mjs` |
| `floatScale` | Taille des textes (%) | world | Number | `100` |  | avancé | `ui/feedback.mjs` |
| `floatSounds` | Sons de l'hexagone de jet | client | Boolean | `true` |  | avancé | `ui/feedback.mjs` |
| `floatSoundVolume` | Volume des sons de l'hexagone (%) | client | Number | `40` |  | avancé | `ui/feedback.mjs` |
| `floatSpacing` | Écart entre deux textes (secondes) | world | Number | `1` |  | avancé | `ui/feedback.mjs` |
| `floatStrikes` | Afficher : dégâts en plus | world | Boolean | `true` |  | avancé | `ui/feedback.mjs` |
| `floatSystem` | Textes flottants DAS | world | Boolean | `true` |  | simple | `ui/feedback.mjs` |
| `timerHideSeconds` | Minuteries sans les secondes | world | Boolean | `false` |  | avancé | `ui/timers.mjs` |

## Onglet `advanced`

| Clé | Libellé | Portée | Type | Défaut | Choix | Classe | Fichier |
|---|---|---|---|---|---|---|---|
| `automationBadges` | Pastilles d'automatisation (MJ) | client | Boolean | `true` |  | avancé | `ui/automation.mjs` |
| `connectionTest` | Test de connexion des joueurs | world | Boolean | `false` |  | avancé | `runtime/support/connection.mjs` |
| `debugAllModules` | Rapport de bug : tous les modules | client | Boolean | `false` |  | avancé | `runtime/support/debug.mjs` |
| `debugCapture` | Rapport de bug : relever les erreurs | client | Boolean | `true` |  | avancé | `runtime/support/debug.mjs` |
| `debugNotify` | Rapport de bug : prévenir à la première erreur | client | Boolean | `true` |  | avancé | `ui/debug-report.mjs` |
| `perfWarnMs` | Relevé des temps : seuil (ms) | client | Number | `50` |  | avancé | `runtime/support/perf.mjs` |

## Hors de la fenêtre de réglages

| Clé | Libellé | Portée | Type | Défaut | Choix | Classe | Fichier |
|---|---|---|---|---|---|---|---|
| `actorMenuShiftOnly` |  | user | Boolean | `false` |  |  | `ui/actor-menu.mjs` |
| `autoRollAttackNpc` |  | world | Boolean | `true` |  |  | `runtime/engine/auto-roll.mjs` |
| `autoRollAttackPlayers` |  | world | Boolean | `true` |  |  | `runtime/engine/auto-roll.mjs` |
| `autoRollSavesNpc` |  | world | Boolean | `true` |  |  | `runtime/engine/auto-roll.mjs` |
| `autoRotateNotice` |  | world | Boolean | `false` |  |  | `ui/welcome.mjs` |
| `combatLaunch` |  | world | Object | `{}` |  |  | `runtime/turn/combat-launch.mjs` |
| `combatLaunchPlaylist` |  | client | String | `""` |  |  | `runtime/turn/combat-launch.mjs` |
| `contentOverrides` |  | world | Object | `{}` |  |  | `runtime/content/content.mjs` |
| `ddbNotice` |  | world | Number | `0` |  |  | `ui/welcome.mjs` |
| `effectApplierFavourites` |  | user | Array | `[]` |  |  | `ui/effect-applier.mjs` |
| `effectApplierRecent` |  | user | Array | `[]` |  |  | `ui/effect-applier.mjs` |
| `factions` |  | world | Object | `{"factions":[{"id":"party","color":"#3a…` |  |  | `runtime/table/factions.mjs` |
| `floatCoreMuted` |  | world | Boolean | `false` |  |  | `ui/feedback.mjs` |
| `floatTheme` |  | world | Object | `{}` |  |  | `ui/feedback.mjs` |
| `imposedAside` |  | client | Object | `{}` |  |  | `runtime/support/settings-imposed.mjs` |
| `imposedSettings` |  | world | Object | `{}` |  |  | `runtime/support/settings-imposed.mjs` |
| `itemReports` |  | world | Object | `{}` |  |  | `ui/automation.mjs` |
| `quickConditionFavourites` |  | user | Array | `[]` |  |  | `ui/quick-conditions.mjs` |
| `quickConditionsOpen` |  | client | Boolean | `false` |  |  | `ui/quick-conditions.mjs` |
| `sneakDefaultSettled` |  | world | Boolean | `false` |  |  | `runtime/characters/sneak.mjs` |
| `summonPermissionsSeen` |  | world | String | `""` |  |  | `ui/summon-permissions.mjs` |
| `viewAdvanced` |  | user | Boolean | `false` |  |  | `ui/settings-view.mjs` |
| `viewHouseRules` |  | user | Boolean | `false` |  |  | `ui/settings-view.mjs` |
| `viewNoteSeen` |  | user | Boolean | `false` |  |  | `ui/settings-view.mjs` |
| `welcomeSeen` |  | world | String | `""` |  |  | `ui/welcome.mjs` |
| `withoutDas` |  | world | Array | `[]` |  |  | `runtime/table/vanilla.mjs` |
