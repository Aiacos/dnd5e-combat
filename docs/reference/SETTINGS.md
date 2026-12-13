# Réglages

> Généré par `npm run reference` (`tools/reference.mjs`) : ne pas modifier à la main. `npm test` échoue si cette page n'est plus à jour.

157 réglages, relevés sur chaque `game.settings.register` du module chargé. **Portée** : `world` = la table (MJ),
`client` = ce poste, `user` = ce joueur. **Onglet** : celui de la fenêtre de réglages DAS (`core/support/settings-layout.mjs`) ; sans onglet,
le réglage est une mémoire interne ou se règle ailleurs (interrupteur, fenêtre dédiée). Le libellé est celui de `lang/fr.json`.

## Onglet `general`

| Clé | Libellé | Portée | Type | Défaut | Choix | Fichier |
|---|---|---|---|---|---|---|
| `automationLevel` | Niveau d'automatisation | world | String | `"full"` | essentials, assisted, full | `runtime/engine/levels.mjs` |
| `autoTranslate` | Traduire à la création | world | Boolean | `true` |  | `runtime/support/auto-translate.mjs` |
| `autoUsage` | Utiliser sans la fenêtre de dnd5e | world | Boolean | `true` |  | `runtime/engine/usage.mjs` |
| `combatLaunchButton` | Bouton « Lancer un combat » | world | Boolean | `true` |  | `runtime/turn/combat-launch.mjs` |
| `damageFlow` | Dégâts et soins | world | String | `"level"` | level, auto, click, validate, clickValidate, clickPlayers, clickPlayersValidate | `runtime/engine/flow.mjs` |
| `dataFixes` | Corriger la donnée premium à la création | world | Boolean | `true` |  | `runtime/content/data-fixes.mjs` |
| `effectApplierMenu` | Appliquer un effet : entrée du menu contextuel | world | Boolean | `true` |  | `ui/effect-applier.mjs` |
| `etherealPlane` | Plan Éthéré automatisé | world | Boolean | `true` |  | `runtime/vision/ethereal.mjs` |
| `groupRollSeconds` | Jets demandés : délai des joueurs (s) | world | Number | `60` |  | `runtime/rolls/group-roll.mjs` |
| `inlineChecksEngine` | Jets demandés : jets des textes de journal | world | Boolean | `false` |  | `ui/inline-check.mjs` |
| `npcBasicActions` | Actions de base sur les PNJ et les monstres | world | String | `"never"` | never, request, combat | `runtime/turn/basics.mjs` |
| `provideBasicActions` | Actions de base sur les personnages | world | Boolean | `true` |  | `runtime/turn/basics.mjs` |
| `reactionPrompts` | Réactions | world | String | `"level"` | level, ask, players, off | `runtime/engine/flow.mjs` |
| `realTimeClock` | Horloge en temps réel hors combat | world | Boolean | `false` |  | `runtime/table/clock.mjs` |
| `refusalMode` | Action impossible | world | String | `"level"` | level, window, notice, strict, off | `runtime/engine/forced.mjs` |
| `sidebarButton` | Bouton DAS dans l'onglet Réglages | client | Boolean | `true` |  | `ui/settings.mjs` |
| `theaterOfMind` | Théâtre de l'esprit | world | Boolean | `false` |  | `runtime/table/theater.mjs` |
| `uiTheme` | Thème de l'interface (table) | world | String | `"dnd5e-auto"` | dnd5e-auto, dnd5e-light, dnd5e-dark, bg3 | `ui/theme.mjs` |
| `uiThemeUser` | Thème de l'interface (pour moi) | user | String | `""` | , dnd5e-auto, dnd5e-light, dnd5e-dark, bg3 | `ui/theme.mjs` |

## Onglet `combat`

| Clé | Libellé | Portée | Type | Défaut | Choix | Fichier |
|---|---|---|---|---|---|---|
| `areaVisibility` | Zones de sort visibles par | world | String | `"all"` | all, gm, layer | `adapter/areas/area-visibility.mjs` |
| `aurasOnlyInCombat` | Auras : seulement en combat | world | Boolean | `false` |  | `runtime/areas/auras.mjs` |
| `combatWindowSeconds` | Délai des fenêtres du combat (secondes) | world | Number | `10` |  | `runtime/turn/basics.mjs` |
| `combatWindowUnlimited` | Fenêtres du combat sans délai | world | Boolean | `false` |  | `runtime/table/player-waits.mjs` |
| `cover` | Abri | world | Boolean | `true` |  | `runtime/vision/vision.mjs` |
| `coverProne` | Une créature À terre ne donne pas d'abri (règle maison) | world | Boolean | `false` |  | `runtime/vision/vision.mjs` |
| `criticalMode` | Coups critiques | world | String | `"standard"` | standard, choice, table | `runtime/attack/criticals.mjs` |
| `criticalNpc` | Table de critiques pour les PNJ aussi | world | Boolean | `false` |  | `runtime/attack/criticals.mjs` |
| `criticalTable` | Table de critiques | world | String | `""` |  | `runtime/attack/criticals.mjs` |
| `critMargin` | Critique en dépassant la CA | world | Number | `0` |  | `runtime/attack/criticals.mjs` |
| `endUnaffected` | Fin de concentration quand personne n'est affecté | world | Boolean | `true` |  | `runtime/effects/endings.mjs` |
| `flanking` | Prise en tenaille (règle maison) | world | String | `"off"` | off, advantage | `runtime/attack/flanking.mjs` |
| `flankingConga` | Prise en tenaille : pas de tenaille en chaîne | world | Boolean | `false` |  | `runtime/attack/flanking.mjs` |
| `flankingSide` | Prise en tenaille : qui en profite | world | String | `"all"` | all, pc, npc | `runtime/attack/flanking.mjs` |
| `fumbleMode` | Échecs critiques (1 naturel) | world | String | `"off"` | off, choice, table | `runtime/attack/criticals.mjs` |
| `fumbleNpc` | Table d'échecs critiques pour les PNJ aussi | world | Boolean | `false` |  | `runtime/attack/criticals.mjs` |
| `fumbleTable` | Table d'échecs critiques | world | String | `""` |  | `runtime/attack/criticals.mjs` |
| `heroicInspiration` | Inspiration héroïque (ce poste) | client | String | `"on"` | on, failure, off | `runtime/rolls/heroic.mjs` |
| `legendaryResistance` | Résistance légendaire (PNJ) | world | String | `"ask"` | ask, always, never | `runtime/turn/basics.mjs` |
| `masteryRules` | Bottes d'arme : nombre et changements | world | Boolean | `true` |  | `runtime/attack/mastery-choices.mjs` |
| `nonLethalMenu` | Coups non létaux dans le menu contextuel | world | Boolean | `false` |  | `ui/pointer.mjs` |
| `npcSaveChoice` | Sauvegarde au choix de la cible (PNJ) | world | String | `"ask"` | ask, best | `runtime/turn/basics.mjs` |
| `portent` | Présage du Devin | world | Boolean | `true` |  | `runtime/characters/portent.mjs` |
| `potionHealing` | Potions de soins : action Bonus ou action (règle maison) | world | Boolean | `false` |  | `runtime/items/potion-choice.mjs` |
| `savageAttackerMode` | Sauvagerie martiale | world | String | `"ask"` | ask, auto | `runtime/characters/feats.mjs` |
| `skipDefeatedNpcs` | Passer le tour des PNJ vaincus | world | Boolean | `true` |  | `runtime/turn/skip-defeated.mjs` |
| `sneakAttackMode` | Attaque sournoise | world | String | `"auto"` | auto, ask | `runtime/characters/sneak.mjs` |
| `somaticHands` | Main libre pour les composantes somatiques | world | String | `"pc"` | pc, all, off | `adapter/spells/hands.mjs` |
| `successAtCost` | Succès à un prix | world | Boolean | `false` |  | `runtime/rolls/success-at-cost.mjs` |
| `successAtCostHold` | Succès à un prix : pause (secondes) | world | Number | `5` |  | `runtime/rolls/success-at-cost.mjs` |
| `zoneChoice` | Zones « créatures de votre choix » | world | String | `"mixed"` | mixed, always, never | `adapter/areas/zone-choice.mjs` |

## Onglet `movement`

| Clé | Libellé | Portée | Type | Défaut | Choix | Fichier |
|---|---|---|---|---|---|---|
| `altitude` | Modes de déplacement et élévation | world | Boolean | `true` |  | `runtime/movement/altitude.mjs` |
| `autoFall` | Chute automatique | world | String | `"combat"` | off, combat, always | `runtime/movement/falls.mjs` |
| `clickToMove` | Déplacement au clic gauche | client | String | `"off"` | always, combat, off | `ui/pointer.mjs` |
| `climbRules` | Règles d'escalade | world | String | `"2024"` | 2024, house | `runtime/movement/climb.mjs` |
| `climbSystem` | Système d'escalade et de chute | world | Boolean | `true` |  | `runtime/movement/climb-system.mjs` |
| `climbSystemButton` | Bouton « Escalade et chutes » dans la barre du MJ | world | Boolean | `true` |  | `runtime/movement/climb-system.mjs` |
| `fireSpread` | Propagation des flammes (règle maison) | world | Boolean | `false` |  | `runtime/effects/burning.mjs` |
| `grateWalls` | Murs grilles : tout mur qui laisse voir | world | Boolean | `false` |  | `runtime/movement/doors.mjs` |
| `highJumpMenu` | « Sauter en hauteur ici » dans le menu (bêta) | world | Boolean | `false` |  | `ui/pointer.mjs` |
| `lockFailure` | Serrures : après un échec | world | String | `"free"` | free, once | `runtime/movement/doors.mjs` |
| `pathPreview` | Aperçu du chemin en combat | client | Boolean | `true` |  | `ui/pointer.mjs` |
| `teleportPlanning` | Téléportation : choisir la destination aussitôt | client | Boolean | `true` |  | `ui/pointer.mjs` |
| `volumes` | Élévation et volumes | world | Boolean | `true` |  | `runtime/movement/space.mjs` |

## Onglet `vision`

| Clé | Libellé | Portée | Type | Défaut | Choix | Fichier |
|---|---|---|---|---|---|---|
| `anonymousLocated` | Localisé, pas vu : marqueur anonyme | world | Boolean | `false` |  | `runtime/vision/illumination.mjs` |
| `coneAngles` | Angle des cônes de vision | world | String | `"120; beast 150; ooze 360; plant 360"` |  | `runtime/vision/vision.mjs` |
| `factionIcons` | Factions : icônes sur les tokens et la barre d'outils | world | Boolean | `false` |  | `ui/factions.mjs` |
| `factionRules` | Factions : règles par type de créature | world | Boolean | `true` |  | `runtime/table/factions.mjs` |
| `hearingRange` | Portée de l'ouïe (règle maison) | world | String | `""` |  | `runtime/vision/illumination.mjs` |
| `lightIndicator` | Indicateur de lumière | client | Boolean | `true` |  | `ui/illumination.mjs` |
| `passivePerception` | Perception passive contre la Furtivité | world | String | `"auto"` | auto, gm, off | `runtime/vision/passive.mjs` |
| `stealthRules` | Règles de Furtivité | world | String | `"2024"` | 2024, bg3, off | `runtime/vision/stealth.mjs` |
| `surpriseFromStealth` | Surprise par un ennemi caché | world | Boolean | `true` |  | `runtime/health/knockout.mjs` |
| `twilightDarkness` | Crépuscule : seuil d'obscurité | world | Number | `0.6` |  | `runtime/vision/illumination.mjs` |
| `unconsciousSenses` | Inconscient : ni vue ni ouïe | world | Boolean | `false` |  | `runtime/vision/illumination.mjs` |
| `vision` | Vision simulée | world | Boolean | `true` |  | `runtime/vision/vision.mjs` |
| `visionCones` | Cônes de vision hors combat | world | Boolean | `true` |  | `runtime/vision/vision.mjs` |

## Onglet `mouse`

| Clé | Libellé | Portée | Type | Défaut | Choix | Fichier |
|---|---|---|---|---|---|---|
| `ammoPrompt` | Demander la munition à tirer | client | Boolean | `true` |  | `runtime/attack/ammo.mjs` |
| `attackLine` | Ligne de visée | world | Boolean | `false` |  | `ui/attack-line.mjs` |
| `attackLineCurve` | Ligne de visée courbe | world | Boolean | `false` |  | `ui/attack-line.mjs` |
| `attackLineMelee` | Ligne de visée au contact | world | Boolean | `true` |  | `ui/attack-line.mjs` |
| `attackLinePulse` | Ligne de visée animée | world | Boolean | `true` |  | `ui/attack-line.mjs` |
| `clickToAttack` | Attaque de base au clic sur un ennemi | client | String | `"off"` | always, combat, off | `ui/pointer.mjs` |
| `closeSheetOnUse` | Fermer la fiche en choisissant une attaque ou un sort | client | Boolean | `true` |  | `ui/pointer.mjs` |
| `coverPreview` | Aperçu de l'abri | world | Boolean | `false` |  | `ui/hitchance.mjs` |
| `fastAttack` | Attaque à la souris sans dialogue | client | Boolean | `true` |  | `ui/pointer.mjs` |
| `hitChance` | Chance de toucher au survol | client | Boolean | `true` |  | `ui/hitchance.mjs` |
| `hitChancePlayers` | Chance de toucher : ce que voient les joueurs | world | String | `"full"` | full, percent, advantage, off | `ui/hitchance.mjs` |
| `quickRolls` | Jets sans fenêtre (attaque, dégâts, soins) | client | Boolean | `true` |  | `ui/pointer.mjs` |
| `releaseTargets` | Relâcher les cibles automatiquement | client | Boolean | `true` |  | `ui/pointer.mjs` |
| `situationalCursor` | Curseur selon la situation | client | Boolean | `true` |  | `ui/pointer.mjs` |
| `targetingBanner` | Visée : bandeau de consigne | client | Boolean | `true` |  | `ui/pointer.mjs` |
| `targetingMode` | Mode visée | client | Boolean | `true` |  | `ui/pointer.mjs` |

## Onglet `chat`

| Clé | Libellé | Portée | Type | Défaut | Choix | Fichier |
|---|---|---|---|---|---|---|
| `animationWait` | Attente maximale d'une animation | world | Number | `3` |  | `runtime/engine/animations.mjs` |
| `chatCompact` | Carte unique par action | world | Boolean | `true` |  | `ui/compact.mjs` |
| `chatLight` | Journal de chat allégé | world | Boolean | `true` |  | `runtime/engine/engine.mjs` |
| `chatPurgeKeep` | Purge du journal : messages gardés | world | Number | `150` |  | `runtime/table/purge.mjs` |
| `chatPurgeMax` | Purge du journal : au-delà de | world | Number | `300` |  | `runtime/table/purge.mjs` |
| `chatRows` | Une rangée par cible | world | Boolean | `false` |  | `ui/chat.mjs` |
| `forcedAlerts` | Prévenir quand un joueur passe outre une règle | world | Boolean | `true` |  | `runtime/engine/forced.mjs` |
| `gmAlertBanner` | Alertes MJ : bandeau | client | Boolean | `true` |  | `ui/gm-alert.mjs` |
| `gmAlerts` | Alertes MJ | world | Boolean | `true` |  | `runtime/table/gm-alert.mjs` |
| `gmAlertSeconds` | Alertes MJ : secondes à l'écran | client | Number | `15` |  | `ui/gm-alert.mjs` |
| `overrideVisibility` | Dérogations visibles par | world | String | `"all"` | all, hideGM, gmOnly | `runtime/engine/forced.mjs` |
| `syncAnimations` | Synchroniser avec les animations | world | Boolean | `true` |  | `runtime/engine/animations.mjs` |

## Onglet `float`

| Clé | Libellé | Portée | Type | Défaut | Choix | Fichier |
|---|---|---|---|---|---|---|
| `awaitingGm` | Décisions du MJ pour un PNJ | world | String | `"discreet"` | discreet, token, hidden | `runtime/table/awaiting.mjs` |
| `awaitingHide` | Masquer le sablier sur cet ordinateur | client | Boolean | `false` |  | `runtime/table/awaiting.mjs` |
| `awaitingShow` | Sablier quand la table attend une réponse | world | Boolean | `true` |  | `runtime/table/awaiting.mjs` |
| `feedbackText` | Retour visuel au-dessus des tokens | client | Boolean | `true` |  | `ui/feedback.mjs` |
| `floatAdvantage` | Afficher : Avantage et Désavantage | world | Boolean | `true` |  | `ui/feedback.mjs` |
| `floatAttacks` | Afficher : critique et raté | world | Boolean | `true` |  | `ui/feedback.mjs` |
| `floatChecks` | Afficher : tests de caractéristique et de compétence | world | Boolean | `true` |  | `ui/feedback.mjs` |
| `floatCover` | Afficher : abri | world | Boolean | `true` |  | `ui/feedback.mjs` |
| `floatDice` | Résultat des dés | world | Boolean | `true` |  | `ui/feedback.mjs` |
| `floatDirection` | Sens des textes | world | String | `"down"` | down, up | `ui/feedback.mjs` |
| `floatDistance` | Course d'un texte (cases) | world | Number | `1.5` |  | `ui/feedback.mjs` |
| `floatDuration` | Durée d'un texte (secondes) | world | Number | `4` |  | `ui/feedback.mjs` |
| `floatEffects` | Afficher : effets | world | Boolean | `true` |  | `ui/feedback.mjs` |
| `floatHits` | Afficher : « Touché » | world | Boolean | `false` |  | `ui/feedback.mjs` |
| `floatHpGmSilent` | Modifications manuelles du MJ silencieuses | world | Boolean | `true` |  | `ui/feedback.mjs` |
| `floatHpNpc` | Points de vie : PNJ | world | String | `"all"` | all, gm, none | `ui/feedback.mjs` |
| `floatHpPc` | Points de vie : personnages joueurs | world | String | `"all"` | all, gm, none | `ui/feedback.mjs` |
| `floatIcons` | Pictogrammes | world | Boolean | `true` |  | `ui/feedback.mjs` |
| `floatInitiative` | Afficher : initiative | world | Boolean | `true` |  | `ui/feedback.mjs` |
| `floatPrompts` | Afficher : invites et refus | world | Boolean | `true` |  | `ui/feedback.mjs` |
| `floatReactions` | Afficher : réactions | world | Boolean | `true` |  | `ui/feedback.mjs` |
| `floatResources` | Afficher : ressources | world | Boolean | `true` |  | `ui/feedback.mjs` |
| `floatSaves` | Afficher : sauvegardes | world | Boolean | `true` |  | `ui/feedback.mjs` |
| `floatScale` | Taille des textes (%) | world | Number | `100` |  | `ui/feedback.mjs` |
| `floatSounds` | Sons de l'hexagone de jet | client | Boolean | `true` |  | `ui/feedback.mjs` |
| `floatSoundVolume` | Volume des sons de l'hexagone (%) | client | Number | `40` |  | `ui/feedback.mjs` |
| `floatSpacing` | Écart entre deux textes (secondes) | world | Number | `1` |  | `ui/feedback.mjs` |
| `floatStrikes` | Afficher : dégâts en plus | world | Boolean | `true` |  | `ui/feedback.mjs` |
| `floatSystem` | Textes flottants DAS | world | Boolean | `true` |  | `ui/feedback.mjs` |
| `timerHideSeconds` | Minuteries sans les secondes | world | Boolean | `false` |  | `ui/timers.mjs` |

## Onglet `advanced`

| Clé | Libellé | Portée | Type | Défaut | Choix | Fichier |
|---|---|---|---|---|---|---|
| `automationBadges` | Pastilles d'automatisation (MJ) | client | Boolean | `true` |  | `ui/automation.mjs` |
| `connectionTest` | Test de connexion des joueurs | world | Boolean | `false` |  | `runtime/support/connection.mjs` |
| `debugAllModules` | Rapport de bug : tous les modules | client | Boolean | `false` |  | `runtime/support/debug.mjs` |
| `debugCapture` | Rapport de bug : relever les erreurs | client | Boolean | `true` |  | `runtime/support/debug.mjs` |
| `debugMenu` | Rapport de bug : entrée du menu contextuel | world | Boolean | `true` |  | `ui/debug-report.mjs` |
| `debugNotify` | Rapport de bug : prévenir à la première erreur | client | Boolean | `true` |  | `ui/debug-report.mjs` |
| `perfWarnMs` | Relevé des temps : seuil (ms) | client | Number | `50` |  | `runtime/support/perf.mjs` |

## Hors de la fenêtre de réglages

| Clé | Libellé | Portée | Type | Défaut | Choix | Fichier |
|---|---|---|---|---|---|---|
| `autoRotateNotice` |  | world | Boolean | `false` |  | `ui/welcome.mjs` |
| `combatLaunch` |  | world | Object | `{}` |  | `runtime/turn/combat-launch.mjs` |
| `combatLaunchPlaylist` |  | client | String | `""` |  | `runtime/turn/combat-launch.mjs` |
| `contentOverrides` |  | world | Object | `{}` |  | `runtime/content/content.mjs` |
| `ddbNotice` |  | world | Number | `0` |  | `ui/welcome.mjs` |
| `effectApplierFavourites` |  | user | Array | `[]` |  | `ui/effect-applier.mjs` |
| `effectApplierRecent` |  | user | Array | `[]` |  | `ui/effect-applier.mjs` |
| `factions` |  | world | Object | `{"factions":[{"id":"party","color":"#3a…` |  | `runtime/table/factions.mjs` |
| `floatCoreMuted` |  | world | Boolean | `false` |  | `ui/feedback.mjs` |
| `floatTheme` |  | world | Object | `{}` |  | `ui/feedback.mjs` |
| `itemReports` |  | world | Object | `{}` |  | `ui/automation.mjs` |
| `quickConditionFavourites` |  | user | Array | `[]` |  | `ui/quick-conditions.mjs` |
| `quickConditionsOpen` |  | client | Boolean | `false` |  | `ui/quick-conditions.mjs` |
| `summonPermissionsSeen` |  | world | String | `""` |  | `ui/summon-permissions.mjs` |
| `welcomeSeen` |  | world | String | `""` |  | `ui/welcome.mjs` |
| `withoutDas` |  | world | Array | `[]` |  | `runtime/table/vanilla.mjs` |
