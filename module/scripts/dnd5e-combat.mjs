import { registerLevel, gated, automationLevel, levelAtLeast } from "./runtime/engine/levels.mjs";
import { registerImposed } from "./runtime/support/settings-imposed.mjs";
import { registerFlow } from "./runtime/engine/flow.mjs";
import { MODULE_ID, MIN_SYSTEM_VERSION } from "./constants.mjs";
import { readUnitFactors } from "./adapter/movement/units.mjs";
import { registerEngine } from "./runtime/engine/engine.mjs";
import { registerUsage } from "./runtime/engine/usage.mjs";
import { registerStorm } from "./runtime/spells/storm.mjs";
import { registerContest } from "./runtime/rolls/contest.mjs";
import { registerConcentration } from "./runtime/spells/concentration.mjs";
import { registerSpellWeapons } from "./runtime/spells/spell-weapons.mjs";
import { registerPilot } from "./runtime/summons/pilot.mjs";
import { registerStaleMarks } from "./runtime/summons/stale-marks.mjs";
import { registerLeash } from "./runtime/summons/leash.mjs";
import { registerDeath } from "./runtime/health/death.mjs";
import { registerCoven } from "./runtime/monsters/coven.mjs";
import { registerReduction } from "./runtime/damage/reduction.mjs";
import { registerZones } from "./runtime/areas/zones.mjs";
import { registerAltitude } from "./runtime/movement/altitude.mjs";
import { registerFlyingStatus } from "./runtime/movement/flying-status.mjs";
import { registerActions, approach, pathTo, fleeFrom, gapCells, verticalGapCells } from "./runtime/engine/actions.mjs";
import { registerFollow } from "./runtime/movement/follow.mjs";
import { registerMount } from "./runtime/summons/mount.mjs";
import { registerDoors } from "./runtime/movement/doors.mjs";
import { registerDoorReach } from "./runtime/movement/door-reach.mjs";
import { registerDoorLockUi } from "./ui/door-lock.mjs";
import { registerWallGrateUi } from "./ui/wall-grate.mjs";
import { registerSceneBrightUi } from "./ui/scene-bright.mjs";
import { registerCombatEvents, combatApi } from "./runtime/turn/combat-events.mjs";
import { registerCombatOutcome } from "./runtime/turn/combat-outcome.mjs";
import { registerSkipDefeated } from "./runtime/turn/skip-defeated.mjs";
import { registerDeadIcon } from "./runtime/health/dead-icon.mjs";
import { registerTurn } from "./runtime/turn/turn.mjs";
import { registerUseLock } from "./runtime/turn/use-lock.mjs";
import { registerFormLock } from "./runtime/items/form-lock.mjs";
import { registerMetamagic } from "./runtime/characters/metamagic.mjs";
import { registerFreeCast } from "./runtime/characters/free-cast.mjs";
import { registerAtWillSpells } from "./runtime/spells/components.mjs";
import { registerReactions } from "./runtime/engine/reactions.mjs";
import { registerGates } from "./runtime/engine/gates.mjs";
import { registerPortent } from "./runtime/characters/portent.mjs";
import { registerGrimoire } from "./runtime/characters/grimoire.mjs";
import { registerLeaves } from "./runtime/effects/leaves.mjs";
import { registerUsesSpent } from "./runtime/effects/uses-spent.mjs";
import { registerFlee } from "./runtime/spells/flee.mjs";
import { registerReactionLoss } from "./runtime/turn/reaction-loss.mjs";
import { registerDodgeLoss } from "./runtime/effects/dodge-loss.mjs";
import { registerDispel } from "./runtime/spells/dispel.mjs";
import { registerTriggers } from "./runtime/engine/triggers.mjs";
import { registerWillingMove } from "./runtime/movement/willing-move.mjs";
import { registerOncePerCast } from "./runtime/spells/once-per-cast.mjs";
import { registerContent, contentApi } from "./runtime/content/content.mjs";
import { registerStatusesApi, statusesApi } from "./runtime/effects/statuses.mjs";
import { registerIcons } from "./runtime/effects/icons.mjs";
import { registerConditions } from "./runtime/effects/conditions.mjs";
import { registerVision } from "./runtime/vision/vision.mjs";
import { canSee as visionCanSee, pinpointsTarget, sensedThrough, isVisionAvailable } from "./adapter/vision/vision.mjs";
import { registerSpace } from "./runtime/movement/space.mjs";
import { registerSelfAreas } from "./runtime/areas/self-area.mjs";
import { registerAreas } from "./runtime/areas/areas.mjs";
import { registerCarried } from "./runtime/areas/carried.mjs";
import { registerCasterEffects } from "./runtime/spells/caster-effects.mjs";
import { registerLingering } from "./runtime/areas/lingering.mjs";
import { registerPassengers } from "./runtime/movement/passengers.mjs";
import { registerBanish } from "./runtime/spells/banish.mjs";
import { registerPolymorph } from "./runtime/spells/polymorph.mjs";
import { registerPolymorphAgain } from "./runtime/spells/polymorph-again.mjs";
import { registerBursts } from "./runtime/areas/bursts.mjs";
import { registerCoatings } from "./runtime/items/coatings.mjs";
import { registerGrants } from "./runtime/spells/grants.mjs";
import { registerFelled } from "./runtime/characters/felled.mjs";
import { registerWeaponFeed } from "./runtime/items/weapon-feed.mjs";
import { registerWrath } from "./runtime/items/wrath.mjs";
import { registerBackfire } from "./runtime/items/backfire.mjs";
import { registerSpentEnchantments } from "./runtime/items/spent-enchantments.mjs";
import { registerProtection } from "./runtime/areas/protection.mjs";
import { registerProjectiles } from "./runtime/spells/projectiles.mjs";
import { registerAuras } from "./runtime/areas/auras.mjs";
import { registerEmanations } from "./runtime/monsters/emanations.mjs";
import { registerRegeneration } from "./runtime/monsters/regeneration.mjs";
import { registerTerror } from "./runtime/characters/terror.mjs";
import { registerBoons } from "./runtime/characters/boons.mjs";
import { registerFortitude } from "./runtime/monsters/fortitude.mjs";
import { registerDamageTraits } from "./runtime/damage/damage-traits.mjs";
import { registerExtraTurns } from "./runtime/turn/extra-turns.mjs";
import { registerDamageByCount } from "./runtime/damage/damage-by-count.mjs";
import { registerUseMarks } from "./runtime/effects/use-mark.mjs";
import { registerDrain } from "./runtime/monsters/drain.mjs";
import { registerSpaceSharing, registerObjectPassage } from "./runtime/movement/space-sharing.mjs";
import { registerSharedSpace } from "./runtime/movement/shared-space.mjs";
import { registerEmpower } from "./runtime/characters/empower.mjs";
import { registerLifesteal } from "./runtime/damage/lifesteal.mjs";
import { registerDischarge } from "./runtime/characters/discharge.mjs";
import { registerSneak } from "./runtime/characters/sneak.mjs";
import { registerMastery } from "./runtime/attack/mastery.mjs";
import { registerMasteryChoices } from "./runtime/attack/mastery-choices.mjs";
import { registerFighter } from "./runtime/characters/fighter.mjs";
import { registerFeats } from "./runtime/characters/feats.mjs";
import { registerEffectWhile } from "./runtime/characters/effect-while.mjs";
import { registerBarbarian } from "./runtime/characters/barbarian.mjs";
import { registerCantrips } from "./runtime/spells/cantrips.mjs";
import { registerTemplateExpiry } from "./runtime/effects/template-expiry.mjs";
import { registerEndings } from "./runtime/effects/endings.mjs";
import { registerItemUsesSpent } from "./runtime/effects/item-uses-spent.mjs";
import { registerFaerunF8AEndings } from "./runtime/effects/endings-f8-a.mjs";
import { registerBloodiedWindows } from "./runtime/health/bloodied-windows.mjs";
import { registerChosenResistance } from "./runtime/areas/chosen-resistance.mjs";
import { registerWeaponAbility } from "./runtime/effects/weapon-ability.mjs";
import { registerTypedResistance } from "./runtime/damage/typed-resistance.mjs";
import { registerActionEnd } from "./runtime/effects/action-end.mjs";
import { registerActivityChoice } from "./runtime/engine/activity-choice.mjs";
import { registerMonk } from "./runtime/characters/monk.mjs";
import { registerSmite } from "./runtime/characters/smite.mjs";
import { registerFollowUps } from "./runtime/attack/follow-ups.mjs";
import { registerManeuverDice } from "./runtime/characters/maneuver-dice.mjs";
import { registerRollBonus } from "./runtime/rolls/roll-bonus.mjs";
import { registerHeroic, setHeroic } from "./runtime/rolls/heroic.mjs";
import { registerSuccessAtCost, atCostApi } from "./runtime/rolls/success-at-cost.mjs";
import { registerSuccessAtCostUI } from "./ui/success-at-cost.mjs";
import { hasHeroic, heroicMode } from "./adapter/rolls/heroic.mjs";
import { registerNaturalOne } from "./runtime/rolls/natural-one.mjs";
import { registerRise } from "./runtime/health/rise.mjs";
import { registerAfterSneak } from "./runtime/characters/after-sneak.mjs";
import { registerAfterCast } from "./runtime/spells/after-cast.mjs";
import { registerCastOption, registerSpellSaveRules } from "./runtime/spells/spell-save-rules.mjs";
import { registerAfterItem } from "./runtime/items/after-item.mjs";
import { registerOnSummon } from "./runtime/summons/on-summon.mjs";
import { registerAmmunitionHit } from "./runtime/attack/ammunition-hit.mjs";
import { registerHpMoments } from "./runtime/health/hp-moments.mjs";
import { registerFearWindows } from "./runtime/engine/fear-windows.mjs";
import { registerSwallow } from "./runtime/monsters/swallow.mjs";
import { registerBasics, giveBasics } from "./runtime/turn/basics.mjs";
import { registerFamiliars } from "./runtime/summons/familiar.mjs";
import { registerAnimations } from "./runtime/engine/animations.mjs";
import { basicActionData } from "./adapter/turn/basics.mjs";
import { stopAllWalks } from "./adapter/movement/movement.mjs";
import { budgetIssues, spendBudget, takeBasicAction, requestSave, dropHeldBy } from "./runtime/turn/neighbours.mjs";
import { registerGrapple } from "./runtime/attack/grapple.mjs";
import { registerProne } from "./runtime/movement/prone.mjs";
import { registerClimb, climbApi } from "./runtime/movement/climb.mjs";
import { registerSpeedGrants } from "./runtime/movement/speed-grants.mjs";
import { registerPackOrigins } from "./runtime/effects/pack-origins.mjs";
import { registerBreaks } from "./runtime/effects/breaks.mjs";
import { registerChosenOrigin } from "./runtime/effects/chosen-origin.mjs";
import { registerCure } from "./runtime/effects/cure.mjs";
import { registerBlink } from "./runtime/spells/blink.mjs";
import { registerWalls } from "./runtime/areas/walls.mjs";
import { registerWallSide } from "./runtime/areas/wall-side.mjs";
import { registerElevationSpells } from "./runtime/spells/elevation-spells.mjs";
import { registerCureUi } from "./ui/cure.mjs";
import { registerWallSideUi } from "./ui/wall-side.mjs";
import { registerKindleUi } from "./ui/kindle.mjs";
import { registerStandingMasteryUi } from "./ui/standing-mastery.mjs";
import { registerSkillAid } from "./runtime/rolls/skill-aid.mjs";
import { registerSkillAidUi } from "./ui/skill-aid.mjs";
import { registerGroupRoll, rollsApi } from "./runtime/rolls/group-roll.mjs";
import { registerGroupRollUI, openGroupRoll } from "./ui/group-roll.mjs";
import { registerInlineChecks } from "./ui/inline-check.mjs";
import { registerGroupRollTracker, openTracker } from "./ui/group-roll-tracker.mjs";
import { registerPlayerWaits, forceWait } from "./runtime/table/player-waits.mjs";
import { registerGmQueue, queue, forceLine, rollBlocked, answerLine, closeLine } from "./runtime/table/gm-queue.mjs";
import { registerAwaiting } from "./runtime/table/awaiting.mjs";
import { registerAwaitingUI } from "./ui/awaiting.mjs";
import { registerPlayerWaitsUI, openPlayerWaits } from "./ui/player-waits.mjs";
import { playerWaits } from "./adapter/table/player-wait.mjs";
import { registerHelp } from "./runtime/attack/help.mjs";
import { registerHide } from "./runtime/vision/hide.mjs";
import { registerSearch } from "./runtime/vision/search.mjs";
import { registerPassivePerception } from "./runtime/vision/passive.mjs";
import { registerIllumination } from "./runtime/vision/illumination.mjs";
import { registerLights } from "./runtime/vision/lights.mjs";
import { registerEffects } from "./runtime/effects/effects.mjs";
import { registerAntimagic, antimagicApi } from "./runtime/spells/antimagic.mjs";
import { registerWildShape } from "./runtime/characters/wildshape.mjs";
import { registerEnchant } from "./runtime/spells/enchant.mjs";
import { registerTether } from "./runtime/spells/tether.mjs";
import { registerDefenses } from "./runtime/damage/defenses.mjs";
import { registerSize } from "./runtime/movement/size.mjs";
import { registerOrders } from "./runtime/spells/orders.mjs";
import { registerCompulsion } from "./runtime/spells/compulsion.mjs";
import { registerControl } from "./runtime/spells/control.mjs";
import { registerCatalyst } from "./runtime/characters/catalyst.mjs";
import { registerSummonHandover } from "./runtime/summons/summon-handover.mjs";
import { registerSummonPermissions } from "./runtime/summons/summon-permissions.mjs";
import { registerSummonPermissionsUi, checkSummonPermissions, SUMMON_WINDOW_ID } from "./ui/summon-permissions.mjs";
import { registerAutoTranslate } from "./runtime/support/auto-translate.mjs";
import { registerDataFixes } from "./runtime/content/data-fixes.mjs";
import { registerClock } from "./runtime/table/clock.mjs";
import { registerCriticals } from "./runtime/attack/criticals.mjs";
import { registerFlanking } from "./runtime/attack/flanking.mjs";
import { registerFalls } from "./runtime/movement/falls.mjs";
import { registerKnockout } from "./runtime/health/knockout.mjs";
import { registerTheater, theaterApi } from "./runtime/table/theater.mjs";
import { registerCreateOnCanvas, createOnCanvasApi } from "./runtime/table/create-on-canvas.mjs";
import { registerVanilla, vanillaApi } from "./runtime/table/vanilla.mjs";
import { registerCorrection, correctionApi } from "./runtime/table/correction.mjs";
import { registerCorrectionUi, openCorrection } from "./ui/correction.mjs";
import { registerVanillaMark } from "./ui/vanilla-mark.mjs";
import { registerCombatLaunch, launchApi } from "./runtime/turn/combat-launch.mjs";
import { registerObjectCombatants } from "./runtime/turn/object-combatants.mjs";
import { registerObjectHud } from "./ui/object-hud.mjs";
import { registerCombatLaunchUI, openCombatLaunch } from "./ui/combat-launch.mjs";
import { registerClimbSystem } from "./runtime/movement/climb-system.mjs";
import { registerReady } from "./runtime/turn/ready.mjs";
import { registerBurning } from "./runtime/effects/burning.mjs";
import { registerImprovised } from "./runtime/attack/improvised.mjs";
import { registerArmorTraining } from "./runtime/items/armor-training.mjs";
import { isNonLethal, setNonLethal, isKnockedOut } from "./adapter/health/knockout.mjs";
import { describeRoutes, skippedRoutes } from "./runtime/router.mjs";
// Test code (runtime/testing/testing*.mjs) is loaded on the first api.mcp call, not here (wave C, journal §648).
import { lazyTestApi } from "./runtime/testing/test-loader.mjs";
import { registerPointer, pendingTargeting } from "./ui/pointer.mjs";
import { registerClaimWatch } from "./ui/click-claim-watch.mjs";
import { registerLifecycle, usageTargetingSource } from "./runtime/engine/lifecycle.mjs";
import { registerAmmo } from "./runtime/attack/ammo.mjs";
import { ammoState, setAmmo } from "./adapter/attack/ammo.mjs";
import { registerRecast } from "./runtime/spells/recast.mjs";
import { registerChat } from "./ui/chat.mjs";
import { registerGmAlert, alertGM } from "./runtime/table/gm-alert.mjs";
import { registerForced, reportForced } from "./runtime/engine/forced.mjs";
import { registerHpCost } from "./runtime/health/hp-cost.mjs";
import { registerGmAlertUi } from "./ui/gm-alert.mjs";
import { registerCompact } from "./ui/compact.mjs";
import { registerPurge } from "./runtime/table/purge.mjs";
import { registerPerf, perfApi } from "./runtime/support/perf.mjs";
import { registerFeedback, playFloat, floatFonts, hpFloatTrace } from "./ui/feedback.mjs";
import { hpChangeSilent } from "./core/table/float-text.mjs";
import { openFloatTheme, importTheme, exportTheme, resetTheme, tryKind } from "./ui/float-theme.mjs";
import { registerTimers, startTimer, timerReadings } from "./ui/timers.mjs";
import { registerTracker } from "./ui/tracker.mjs";
import { registerLightIndicator, lightState } from "./ui/illumination.mjs";
import { registerPerception } from "./ui/perception.mjs";
import { registerEtherealUI } from "./ui/ethereal.mjs";
import { etherealApi, registerEtherealMovement } from "./runtime/vision/ethereal.mjs";
import { registerVigor } from "./ui/vigor.mjs";
import { registerAutomation, reportsApi } from "./ui/automation.mjs";
import { registerMasteryUI, masteryApi } from "./ui/mastery.mjs";
import { registerSpellWeaponsUI } from "./ui/spell-weapons.mjs";
import { uiApi } from "./ui/api.mjs";
import { registerTheme } from "./ui/theme.mjs";
import { registerQuickConditions } from "./ui/quick-conditions.mjs";
import { registerActorMenu } from "./ui/actor-menu.mjs";
import { registerHudColumn } from "./ui/menu-hud-column.mjs";
import { registerAimStack } from "./ui/aim-stack.mjs";
import { registerStackUnfold } from "./ui/stack-unfold.mjs";
import { registerStackObjects } from "./ui/stack-objects.mjs";
import { registerEffectApplier } from "./runtime/effects/effect-applier.mjs";
import { registerEffectApplierUI } from "./ui/effect-applier.mjs";
import { scrollSpellOf } from "./adapter/items/scrolls.mjs";
import { registerStabilize } from "./runtime/health/stabilize.mjs";
import { registerPotions } from "./runtime/items/potions.mjs";
import { registerPotionChoice } from "./runtime/items/potion-choice.mjs";
import { registerPoleStrike } from "./runtime/characters/pole-strike.mjs";
import { registerHitInstead } from "./runtime/attack/hit-instead.mjs";
import { registerOil } from "./runtime/items/oil.mjs";
import { registerScatter } from "./runtime/items/scatter.mjs";
import { registerFlammable } from "./runtime/areas/flammable.mjs";
import { registerWelcome, openWelcome } from "./ui/welcome.mjs";
import { openReleaseNotes } from "./ui/release-notes.mjs";
import { registerFactions, factionsApi } from "./runtime/table/factions.mjs";
import { coneOf } from "./adapter/vision/cone.mjs";
import { canHear as hearingCanHear } from "./adapter/vision/hearing.mjs";
import { registerStealthMode, stealthApi } from "./runtime/vision/stealth.mjs";
import { registerStealthUI } from "./ui/stealth.mjs";
import { registerAreaHeights } from "./ui/area-heights.mjs";
import { registerFactionsUI, openFactions } from "./ui/factions.mjs";
import { registerSettingsWindow, openSettings, registerWindow } from "./ui/settings.mjs";
import { openDiagnostic } from "./ui/diagnostic.mjs";
import { registerImporter, unregisterImporter } from "./runtime/diagnostic/index.mjs";
import { registerDebug, debugApi } from "./runtime/support/debug.mjs";
import { registerDebugReport, openDebugReport } from "./ui/debug-report.mjs";
import { registerConnection, testConnection } from "./runtime/support/connection.mjs";
import { registerConnectionTest, openConnectionTest } from "./ui/connection-test.mjs";

/**
 * État global du module, exposé sur game.modules.get(MODULE_ID).api pour l'inspection.
 * `routes()` : qui écoute quel hook, dans quel ordre (runtime/router.mjs).
 * `content` : contenu livré, surcouche du monde (`set`), ce qu'un acteur déclare (`inspect`).
 * `statuses`: statuses declared by other modules (§625, runtime/effects/statuses.mjs) — `register(source, definitions)`, `unregister(source)`,
 *   `list()`, `validate(definition)`, `effects()`, `isReserved(id)`, `effectId(id)`.
 * `reports` : les items signalés en partie par le MJ, et le panneau du bilan (ui/automation.mjs, SPEC §9.2).
 * `perf` : le relevé des temps du moteur sur ce client (§98, runtime/support/perf.mjs) — `table()`, `report()`, `longTasks()`, `reset()`.
 * `mcp` : fonctions de test appelées par le connecteur (`call-module-api`), arguments et résultats en JSON (runtime/testing/testing.mjs).
 * `nonLethal` : `get(actor)`, `set(actor, on)` — les coups non létaux de l'acteur (§210, l'interrupteur de DAS UI) ; `knockedOut(actor)`.
 * `ui` : ce qu'une interface externe lit (§40.1, ui/api.mjs) — `budget(combatant)`, `movement(token)`, `issues(activity)`, `cost(activity)` (§137), `cell(activity)` (les deux en un calcul, §205),
 *   `ritual(activity)` (§139 : « none » / « ritual » / « ask »),
 *   `multiattackLeft(actor)`, `light(token)`, `globalLight()`. Le moteur ne connaît aucune interface.
 * `light(token)` : la lumière où se tient un token (ui/illumination.mjs) — le même que `ui.light`, gardé à ce nom.
 * `approach(token, { cells, level })` : faire marcher un token par le chemin du moteur jusqu'à la plus proche des cases
 *   données (§39.1) — pour les modules (fouille de Darsh Loot) ; le moteur n'en connaît aucun.
 * `stopWalks()` : arrêter les marches du moteur lancées par ce client (§102) — pour un module qui arrête tout (Darsh Loot : une
 *   découverte) ; seul le client qui a lancé une marche peut l'arrêter.
 * `budget.issues(actor, cost)` / `budget.spend(actor, cost)` : ce qui empêche une dépense du budget du tour, et la dépense
 *   (chez le MJ actif) — pour une action d'un module (§102). Hors combat : rien ne coûte.
 * `scrolls.spellOf(item)` : le sort d'un parchemin `{ identifier, level, school }` ou null (§48) — pour la macro de reprise des
 *   parchemins du monde (tools/macros/reprendre-parchemins.js).
 * `level()` : le niveau d'automatisation du monde, « essentials » | « assisted » | « full » | « cinematic » (§117, #423) ; `levelAtLeast(niveau)` ;
 *   `skippedRoutes()` : les écoutes non branchées à ce niveau.
 * §179 : `approach(token, { target, reachCells, seeing })` — s'approcher d'une cible jusqu'à une allonge ou une portée (en cases), en
 *   la voyant si demandé ; `path(token, { cells | target, reachCells, seeing }, { maxCost, extra })` → `{ arrives, moves, door }` ou null — un
 *   chemin sans le parcourir (`extra` : la Vitesse en plus, pour un Sprint) ; `basics.take(actor, "dash" | "disengage" | "dodge")` — l'action de base sans item (PNJ), par le budget ; `basics.give(token)` — #420 : le MJ donne à un token de PNJ les actions de base qui lui manquent (modes « à la demande » et « en combat »).
 * §180 : `flee(token, from, { extra, dryRun })` → `{ moved, from, to, reason? }` — s'éloigner d'une menace aussi loin que le
 *   déplacement du tour le permet (plus `extra`), ou seulement tester (`dryRun`) ; `save(actor, { ability, dc, advantage,
 *   disadvantage, flavor })` → `{ total, d20, dc, success }` — une sauvegarde hors résolution, sans fenêtre ; `drop(token)` → `{ items,
 *   pile, kept }` — lâcher ce qu'on tient (comme l'ordre « Lâche »).
 * `vision.canSee(observer, target)` (§178) : l'observateur voit-il la cible, selon les règles de vision du moteur (lumière, murs,
 *   vision dans le noir, brume et ténèbres, Invisible — donc une Furtivité réussie —, Aveuglé) ? `true` / `false`, ou `null` quand on
 *   ne peut pas juger (vision simulée coupée, canevas absent, token non dessiné). Tokens ou documents ; lecture seule.
 * §196 : `climb` — l'escalade pour les voisins (runtime/movement/climb.mjs `climbApi` : `state`, `holds`, `entries`, `up`, `run`, `ceiling`,
 *   `down`, `drop`, `toward` ; §224 : `enabled()`, `setEnabled(on)` — l'interrupteur du MJ, hook `dnd5e-combat.climbSystem`) ;
 *   `gap(a, b)` → `{ cells, vertical }` — l'écart de deux tokens en cases, en trois dimensions (la distance
 *   du moteur, des pieds à la tête : 0 superposés, 1 au contact) et son seul vide vertical (au plafond, en vol). Lecture seule.
 * §242 : `rolls` — jets demandés par le MJ à plusieurs personnages : `request({ actors, type, key, dc, hideDc, advantage, disadvantage,
 *   bonus, label, group })` → promesse du point final ; `open({ actors, values })` (la fenêtre, MJ) ; `tracker()` (le suivi, MJ) ;
 *   `force(messageId, actorUuid)` (MJ : lancer pour un joueur qui tarde) ; `view(messageId)` ; `mode(actor, request)` (l'Avantage /
 *   le Désavantage que le système donnera) ; `breakdown(actor,
 *   request)` (les tuiles de bonus) ; `title(request)`. Hooks `dnd5e-combat.groupRoll` (le point, à chaque résultat, sur chaque client) et
 *   `dnd5e-combat.groupRollPrompt` (une interface prend la fenêtre du joueur : runtime/rolls/group-roll.mjs).
 * `debug` : le débogueur (§380, runtime/support/debug.mjs) — `errors()`, `quiet()` (swallowed errors, quiet.mjs), `trailList()`, `logs()`, `verbose(on)`, `register({ module, repo, collect })`,
 *   `trail(module, kind, text)`, `onError(fn)`, `clear()`, `open({ token })` (la fenêtre) ; §388 : `testConnection(user)` (MJ : allers-retours et sonde du
 *   client d'un joueur → constats), `openConnectionTest(userId)` (sa fenêtre) ; hook `dnd5e-combat.debug` au `setup`, avec cette API.
 * `welcome.open()` : l'écran d'accueil (§177) ; `diagnostic.open({ check })` : le diagnostic du monde (vérifications, réparation après
 *   sauvegarde, restauration), sur une seule vérification si `check` est donné (macros « Outils du MJ ») ;
 *   `diagnostic.registerImporter({ id, flag, name, hint?, icon? })` : un autre module déclare son importeur d'objets, reconnu au flag
 *   que ses objets portent — le diagnostic gagne une vérification (id rendu) qui liste ceux dont la règle cite un id que l'objet n'a
 *   pas et les remplace par l'objet officiel ; `diagnostic.unregisterImporter(id)`.
 */
const state = {
  active: false, reason: null, unitFactors: null, routes: describeRoutes, content: contentApi, statuses: statusesApi, reports: reportsApi, mastery: masteryApi,
  // §272 : la minuterie se lance aussi par le connecteur (`timer` : token de la scène affichée, secondes, libellé) — elle vit dans ui/.
  mcp: Object.freeze({ ...lazyTestApi,
    /** Lance chez tous les clients une minuterie de `seconds` s au-dessus du token `tokenId` de la scène affichée → `{ id }`. */
    timer: ({ tokenId, seconds=5, label="" }={}) => ({ id: startTimer({ token: canvas.tokens.get(tokenId)?.document, seconds, label }).id }),
    /** The timer bars drawn on this client → `[{ id, tint, pct }]` (SUI-65). */
    timers: () => timerReadings(),
    /** §542: the load-time summon permissions check, as at `ready` → `{ gaps, opened, windowId }` (the window opened, or not). */
    summonAlert: async () => ({ ...(await checkSummonPermissions()), windowId: SUMMON_WINDOW_ID }) }), perf: perfApi,
  ui: uiApi, light: lightState, approach, nonLethal: { get: isNonLethal, set: setNonLethal, knockedOut: isKnockedOut }, scrolls: { spellOf: scrollSpellOf }, basics: { data: basicActionData, take: takeBasicAction, give: giveBasics }, path: pathTo,
  flee: fleeFrom, save: requestSave, drop: dropHeldBy,
  stopWalks: stopAllWalks, budget: { issues: budgetIssues, spend: spendBudget },
  level: automationLevel, levelAtLeast, skippedRoutes,
  welcome: { open: openWelcome }, releaseNotes: { open: openReleaseNotes }, diagnostic: Object.freeze({ open: openDiagnostic, registerImporter, unregisterImporter }), debug: Object.freeze({ ...debugApi, open: openDebugReport, testConnection, openConnectionTest }), settings: { open: openSettings, registerWindow },
  vision: { canSee: publicCanSee, locates: publicLocates, sensed: publicSensed, cone: publicCone, canHear: publicCanHear },
  factions: { ...factionsApi,
    /** Ouvre (ou ramène devant) la fenêtre des factions sur ce client. */
    open: () => openFactions() },
  sneak: stealthApi,
  climb: climbApi,
  ethereal: etherealApi,   // §225 : `is(token)`, `perceives(observer, target)`, `toggle(tokens?, active?)`
  correction: { ...correctionApi, open: openCorrection },   // §396 : `apply({ activity, level, targets, damage, attack, save, concentration, effects, consume, zone, public })`, `shape(activity)`, `open(item|activity)`
  combatLaunch: { ...launchApi, open: openCombatLaunch },   // §397 : `open()`, `candidates()`, `launch({ participants, npcAuto, grouped, playlist })`, `pending()`
  // §436 : `use(itemOrActivity, usage, dialog, message)` — comme dnd5e, mais un sort refusé par le seul champ antimagie propose « le faire
  // quand même » (alerte au MJ) ; `blocks(activity)` : refusée par le seul champ ?
  antimagic: antimagicApi,
  vanilla: vanillaApi,   // §395 : `use(itemOrActivity, { event })` — lancer par dnd5e seul ; `is(docOrConfig)` — vient-il d'un tel lancement ?
  theater: theaterApi,   // §220 : Théâtre de l'esprit — `active()`, `set(on)` ; hook `dnd5e-combat.theater`
  createOnCanvas: createOnCanvasApi,   // MNU-95: this GM's « Create on canvas » button — `active()`, `set(on)`; hook `dnd5e-combat.createOnCanvas`
  gm: { alert: alertGM, forced: reportForced },   // §408 : `api.gm.forced({ actor, item, reasons, targets, token })` ; hook `dnd5e-combat.forced`
    // §364 : alerte MJ (`api.gm.alert({ text, item, actor })`) ; hook `dnd5e-combat.gmAlert`
  rolls: { ...rollsApi, open: openGroupRoll, tracker: openTracker },   // §242 : jets demandés par le MJ — hooks `groupRoll`, `groupRollPrompt`
  combat: combatApi,   // §250 : évènements dans l'initiative — `addEvent`, `removeEvent`, `events`, `isEvent` ; hook `dnd5e-combat.eventTurn`
  gap: publicGap,
  // §400 : textes flottants — `play(token, kind, text, { roll, mode })`, `open()`, `import(json)`, `export()`, `reset()`, `try(kind)`, `fonts()`, `hpTrace()`,
  // `hpChangeSilent({ byGM, source, gmSilent })` (2026-12-06: its presence also tells a neighbour that the hook `dnd5e-combat.hpChange` is published)
  floats: { play: playFloat, open: openFloatTheme, import: importTheme, export: exportTheme, reset: resetTheme, try: tryKind, fonts: floatFonts, hpTrace: hpFloatTrace,
    hpChangeSilent },
  // §274 : munitions d'une arme — `options(item)` : `{ options: [{ id, name, img, quantity }], current, ask }` (null si l'arme n'en tire
  // pas) ; `set(item, ammoId)` : la munition retenue pour ses prochaines attaques. Hook `dnd5e-combat.ammunition` `(item, ammoId)`.
  ammo: {
    /**
     * Les munitions que l'arme peut tirer et celle que son prochain jet tirerait : `{ options, current, ask }`, ou null si elle n'en tire
     * pas.
     */
    options: (item, activity=null) => ammoState(item, activity),
    set: setAmmo },
  waits: { list: playerWaits,   // §290 : fenêtres sans délai, attentes du MJ
    /**
     * MJ : force l'attente `id` (le client du joueur résout ses fenêtres comme au bout du délai) → vrai si l'attente existait ; faux pour
     * un joueur.
     */
    force: id => forceWait(id),
    open: openPlayerWaits },
  // §421 : la File du MJ — ce qu'il doit décider, les joueurs attendus, les actions bloquées.
  queue: { list: queue, force: forceLine, roll: rollBlocked, answer: answerLine, close: closeLine, open: openPlayerWaits },
  // §282 : Inspiration héroïque — `has(actor)`, `set(actor, on)` (MJ : la donne ou la retire, carte et retour à la table), `mode()` : le
  // réglage de ce client (« on », « failure », « off »).
  heroic: { has: hasHeroic,
    /** MJ : donne (`on` vrai) ou retire l'Inspiration héroïque d'un personnage joueur, avec une carte de chat → vrai si elle a changé. */
    set: (actor, on) => (game.user.isGM ? setHeroic(actor, on) : false),
    mode: heroicMode },
  // Issue #32 : succès à un prix — `enabled()`, `candidates()` (les pauses ouvertes chez le MJ actif), `offer(id, { cost? })`,
  // `dismiss(id)`, `offerOnMessage(messageId, { what, cost? })`. Hook `dnd5e-combat.successAtCost` après chaque réponse.
  atCost: atCostApi
};

/** §196 : l'écart de deux tokens en cases (3D, et son vide vertical), pour un voisin qui juge une allonge — null s'il ne se mesure pas. */
function publicGap(a, b) {
  const da = a?.document ?? a;
  const db = b?.document ?? b;
  if ( !da?.parent?.grid || (da.parent !== db?.parent) ) return null;
  try { return { cells: gapCells(da, db), vertical: verticalGapCells(da, db) }; } catch { return null; }
}

/** §178 : la vision du moteur pour un voisin (lecture seule) — null quand la vision simulée est coupée ou ne peut pas juger. */
function publicCanSee(observer, target) {
  if ( !isVisionAvailable() ) return null;
  return visionCanSee(observer?.document ?? observer, target?.document ?? target);
}

/**
 * La position de la cible est-elle connue de l'observateur : il la voit, ou un sens qui n'est pas une vue la localise
 * (perception des vibrations) ? Issue #107: such a sense also pinpoints a creature Hidden from the observer, which stays unseen
 * (`canSee` false) and Hidden. Lecture seule ; null quand la vision simulée est coupée ou ne peut pas juger.
 */
function publicLocates(observer, target) {
  if ( !isVisionAvailable() ) return null;
  return pinpointsTarget(observer?.document ?? observer, target?.document ?? target);
}

/**
 * Ce qu'un sens déclaré par du contenu (`sense`) dit de la cible à l'observateur : `"sight"` (vue), `"locate"` (position connue,
 * pas vue), `"presence"` (présence sue, pas la position), `"aura"` (une aura sur la créature, qu'un autre sens doit déjà faire
 * voir : `reveals: "aura"`), ou null. Lecture seule ; null aussi quand la vision simulée est coupée.
 */
function publicSensed(observer, target) {
  if ( !isVisionAvailable() ) return null;
  return sensedThrough(observer?.document ?? observer, target?.document ?? target);
}

/** §186 : l'ouïe du moteur pour un voisin (lecture seule) — murs et planchers qui arrêtent le son, Assourdi, cible cachée ; sans portée. */
function publicCanHear(observer, target) {
  return hearingCanHear(observer?.document ?? observer, target?.document ?? target);
}

/** §182 : le cône de vision d'une créature (`{ angle, rotation }`, convention du cœur), ou null quand elle voit à 360°. */
function publicCone(token) {
  return coneOf(token?.document ?? token);
}

/** Pourquoi le moteur doit rester en veille dans ce monde, ou null s'il peut tourner. */
function standbyReason() {
  // SPEC §2 : exclusif vis-à-vis de Midi-QOL. En sa présence, on ne branche rien.
  if ( game.modules.get("midi-qol")?.active ) return "midi-qol";
  if ( foundry.utils.isNewerVersion(MIN_SYSTEM_VERSION, game.system.version) ) return "system";
  return null;
}

// Les hooks se branchent dès `init` : le journal de chat rend les messages existants avant
// `ready`, et un hook de rendu posé plus tard ne les voit pas (verdicts absents après un F5).
Hooks.once("init", () => {
  game.modules.get(MODULE_ID).api = state;
  state.reason = standbyReason();
  // §177 : l'accueil et le diagnostic, même en veille (le diagnostic nettoie justement les traces de Midi-QOL). Hors niveaux.
  registerWelcome({ menu: !!state.reason });
  registerConnection();   // §388 : un client répond au test de connexion du MJ, même en veille
  registerDebug();   // §380 : le débogueur, même en veille et à tout niveau (la capture tourne depuis le chargement du script)
  registerTheme();   // the suite's interface theme: windows are themed even on standby (welcome, diagnostic)
  if ( state.reason ) return;
  // L'ordre de ces appels est l'ordre d'appel des inscrits d'un même hook (runtime/router.mjs).
  // Le moteur d'abord ; la souris (ui/pointer) avant la légalité (turn) : une activité sans cible
  // passe en mode visée avant qu'on juge son budget ; le reste de l'interface en dernier.
  // §117 : le niveau d'automatisation d'abord (son réglage en tête de la fenêtre) ; chaque fonction s'inscrit selon lui.
  registerLevel();
  registerImposed();   // settings the GM imposes on players (SET-35..41): hidden settings, applied at ready, whatever the level
  gated(registerTheater);   // §220 : Théâtre de l'esprit — hors des niveaux d'automatisation : son bouton existe toujours
  gated(registerCreateOnCanvas);   // MNU-90: the « Create on canvas » button, beside the theatre's
  gated(registerVanilla);   // §395 : « sans DAS » — marque ce qui découle d'une action lancée sans DAS, avant toute autre inscription
  gated(registerCorrection);   // §396 : correction du MJ — la zone remise ne résout rien à la pose
  gated(registerClimbSystem);   // §224 : l'interrupteur de l'escalade et des chutes — avant l'altitude et l'escalade, qui le lisent
  gated(registerFlow);   // §418 : les réglages du cadre « Déroulement » (réactions)
  gated(registerPerf);   // §98 : le seuil du relevé des temps, avant que les hooks ne tournent
  gated(registerContent);
  gated(registerStatusesApi);   // §625: statuses declared by other modules — asked now, before dnd5e builds its list (i18nInit)
  gated(registerFactions);   // §181 : la table des factions, avant toute règle qui juge ami / ennemi
  gated(registerStealthMode);   // §183 : mode furtif des PJ (sort du mode à l'entrée en combat)
  gated(registerIcons);
  gated(registerEngine);
  gated(registerConcentration);
  gated(registerSpellWeapons);   // §554: spell weapons in the favorites, hook for neighbours (after concentration removes the traces)
  gated(registerStaleMarks);   // before anything is written on a summoned token
  gated(registerPilot);   // après la concentration : l'objet créé y est d'abord rattaché
  gated(registerReduction);   // avant les 0 PV : ce que la réserve absorbe n'atteint pas la créature
  gated(registerDeath);
  gated(registerCoven);   // après les 0 PV : la seconde phase remplace la chute que registerDeath ne pose plus (§19.5)
  gated(registerAltitude);   // avant le plafond du tour et les attaques d'opportunité : ils jugent le chemin aligné sur le sol
  gated(registerActions);
  gated(registerFollow);   // §41.3 : après les actions — le suivi marche par `approach`
  gated(registerMount);    // §490 (B08) : monture (déplacement commun, chute, initiative) et ordre à un compagnon
  gated(registerDoors);   // §244 : serrures des portes (réglage, requête au MJ actif)
  gated(registerDoorReach);   // MOV-172: a player uses a door from close by
  gated(registerDoorLockUi);   // §244 : section « DAS · Serrure » de la configuration du mur
  gated(registerWallGrateUi);   // §468 : section « DAS · Grille » de la configuration du mur
  gated(registerSceneBrightUi);   // Discord (Fanarie, 2026-11-18) : case « Lumière vive » de l'illumination globale, cachée par V14
  gated(registerCombatEvents);   // §250 : évènements dans l'initiative (un piège à son initiative)
  gated(registerCombatOutcome);   // §555: combatEnded / creatureDefeated signals — Essentials, they only observe
  gated(registerSkipDefeated);   // 2026-11-28: the turn passes defeated NPCs (setting, on by default)
  gated(registerDeadIcon);   // DAM-155: the dead creatures' skull, big / small / none (after registerIcons)
  usageTargetingSource(pendingTargeting);
  gated(registerLifecycle);   // §636: first of the preUseActivity listeners — a use begins before anything suspends it
  gated(registerRecast);   // avant la souris : une relance repasse par la visée et la légalité
  gated(registerPolymorphAgain);   // #463: before the aiming and the legality — choosing the form costs nothing
  gated(registerPointer);
  gated(registerAimStack);   // MNU-147: after the mouse — Tab over a pile during an aim changes the token the click takes
  gated(registerStackUnfold);   // the dynamic stack: the pile under a resting pointer unfolds, the chip under the pointer is the click's
  gated(registerStackObjects);   // STK-96, STK-97: the target key leaves out a trap under a creature, the selection rectangle a locked one
  gated(registerClaimWatch);   // §39.3: a neighbour's claim on the click, asked again when the creature under the mouse changes
  gated(registerEffectApplier);   // §628: the GM's effect applier — its index is forgotten when a compendium changes
  gated(registerEffectApplierUI);   // §628: its menu entry's setting
  gated(registerQuickConditions);   // the GM's quick-conditions drawer of the token menu: its two memories (open, favourites)
  gated(registerActorMenu);   // #460: the context menu of actors — "Menu only with Shift + right-click"
  gated(registerHudColumn);   // #460: the menu's Token HUD column follows its token's changes
  gated(registerProjectiles);   // après la visée (les cibles sont désignées), avant la légalité
  gated(registerUsage);   // §68 : avant la métamagie et la légalité — l'emplacement choisi est celui qu'elles liront
  gated(registerMetamagic);   // §32 : avant registerTurn — le Sort accéléré change le coût que la légalité lit
  gated(registerAtWillSpells); // Arcana F10: a granted spell cast at will — before registerTurn, which counts the slot
  gated(registerFreeCast);    // Intervention divine : avant registerTurn aussi — le sort retenu part sans coût d'action
  gated(registerCastOption);  // Faerun F5: « modify this spell? » (Blessing of Moonlight), before legality and the Counterspell gate
  gated(registerPotionChoice);   // issue #31 : potion de soins en action (soin maximal) — le coût, avant la légalité
  gated(registerFormLock);   // B09 (§488) : juste avant la légalité — la tentative de changer de forme punie une fois, puis refusée
  gated(registerPoleStrike);   // Polearm Master: which held polearm, asked before the legality check; its ability, bonus and mastery at the rolls
  gated(registerHitInstead);   // Energy Bow: damage or Arrow of Restraint, asked before the legality check (its refusals go there)
  gated(registerUseLock);   // #418: just before the legality — a second use waits until the budget paid for the first
  gated(registerTurn);
  gated(registerAmmo);   // §274 : après la légalité — le mode d'attaque et la confirmation sont posés quand la munition se choisit
  gated(registerGates);   // après la légalité : une porte ne s'ouvre que pour une utilisation confirmée
  gated(registerSummonHandover);   // §118 : après la légalité — une utilisation refusée ne réclame rien aux voisins
  gated(registerAutoTranslate);
  gated(registerDataFixes);   // §335 : donnée premium fautive corrigée à la création (après la traduction)
  gated(registerClock);   // §251 : horloge en temps réel hors combat (coupée par défaut)
  gated(registerFlanking);   // §369 : prise en tenaille (règle optionnelle du DMG 2014), désactivée par défaut
  gated(registerCriticals);   // §207 : options de coup critique (écart à la CA, table de critiques), désactivées par défaut   // §204 : traduction reprise à la création (objets et créatures restés dans la langue d'origine)
  gated(registerReactions);
  gated(registerPortent);   // §36 : Présage (Repos long, requête du devin)
  gated(registerGrimoire);   // §139 : rituels sans emplacement, Restauration magique
  gated(registerLeaves);   // §456 : un objet retiré de la fiche y laisse ses effets déclarés (Marque du sacrifice)
  gated(registerUsesSpent);   // §458 : un objet aux utilisations épuisées (livre lu 48 heures) pose ses effets déclarés
  gated(registerFlee);   // §147 : Murmures dissonants, la fuite par la Réaction
  gated(registerReactionLoss);   // §501 (B21) : « elle ne perd qu'une réaction »
  gated(registerDodgeLoss);   // §728 (#395): Dodge lost while Incapacitated or at Speed 0
  gated(registerDispel);   // §37.2 : Dissipation de la magie
  gated(registerInlineChecks);   // §536: inline journal checks to the requested-roll flow — before every other pre-roll listener
  gated(registerTriggers);
  gated(registerWillingMove);   // §594: the bearer of an effect moves of its own accord (movesWillingly)
  gated(registerOncePerCast);   // #291 (§569): dnd5e rule bonuses limited to one damage roll per cast
  gated(registerVision);
  gated(registerSpace);
  gated(registerConditions);
  gated(registerAreas);
  gated(registerCasterEffects);   // F2: effects that belong to the caster when an activity covers an area (casterEffects)
  gated(registerCarried);   // F2: effects an area carries to the creatures it affects (zoneCarries)
  gated(registerBanish);   // §265 : le Bannissement réel (cible cachée, retour à la fin)
  gated(registerPolymorph);   // #463: the form after a failed save, the true form at the end of the spell
  gated(registerPassengers);   // §264 : les passagers d'une téléportation (Porte dimensionnelle), posés par le MJ actif
  gated(registerLingering);   // §261 : le terrain que laisse une zone instantanée (Tempête de grêle)
  gated(registerContest);   // §72 : test en opposition (Combat perspicace)
  gated(registerStorm);   // §70 : Appel de la foudre, le dé de l'orage déjà là
  gated(registerSelfAreas);   // §47 : une zone « sur soi » se pose d'office sur le lanceur
  gated(registerBursts);
  gated(registerCoatings);   // §345 : la lame enduite (Dague venimeuse) perd son poison au premier coup qui touche
  gated(registerGrants);   // C12-d : activités données à une autre créature (Souffle du dragon)
  gated(registerFelled);
  gated(registerWeaponFeed);
  gated(registerWrath);
  gated(registerBackfire);   // O9h (§363) : Cor de dévastation
  gated(registerSpentEnchantments);   // Arcana: Prismatic Rune, an enchantment spent by one casting
  gated(registerProtection);   // O9h (§363) : Parchemin de protection
  gated(registerZones);
  gated(registerAuras);
  gated(registerEmanations);
  gated(registerRegeneration);
  gated(registerTerror);   // F8 C: Boon of Terror (a creature starts its turn: window, flight)
  gated(registerBoons);   // F8 C: epic boons that raise a roll or a write (Bountiful Health)
  gated(registerFortitude);   // §61 : Robustesse de la non-vie (la sauvegarde due part avec les PV, adapter/health/death.mjs)
  gated(registerDamageTraits);   // trait qui répond à un type de dégâts subi (Gel, Aversion au feu)
  gated(registerExtraTurns);   // des tours d'affilée (Arrêt du temps)
  gated(registerDamageByCount);   // damage by the number created (Ring of Shooting Stars)
  gated(registerUseMarks);   // #409: the engine's own mark on the user of an activity (Celestial Revelation)
  gated(registerDrain);
  gated(registerSpaceSharing);
  gated(registerObjectPassage);   // §255
  gated(registerSharedSpace);   // MOV-178: Prone at the end of a turn in another creature's space
  gated(registerEmpower);   // §19.9 : Morsure vampirique (Dhampir)
  gated(registerLifesteal);   // §120 : Caresse du vampire
  gated(registerDischarge);   // §19.9 : Chemin vers la tombe, fin anticipée de la malédiction
  gated(registerMastery);   // §21 : bottes d'arme (après registerTriggers : les marques consommées au même message d'attaque)
  gated(registerMasteryChoices);   // §222 : bottes choisies — limite, changement au Repos long
  gated(registerSneak);   // §20 : Attaque sournoise (après registerAreas : le type de dégâts choisi est déjà posé), Frappes rusées
  gated(registerFighter);   // §21 : Héros du champ d'honneur, styles Armes à deux mains et Armes de jet
  gated(registerFeats);   // §129 : Sauvagerie martiale, Guérisseur
  gated(registerEffectWhile);   // §130 : effets de don conditionnels (Défense, Duel…)
  gated(registerMonk);   // §24 : Frappe étourdissante, Technique de la main ouverte
  gated(registerSmite);   // §25 : sorts de châtiment (après registerSneak : les dés du châtiment suivent ceux de l'Attaque sournoise)
  gated(registerFollowUps);   // §373 : activités proposées après un coup (après registerSmite : la faveur d'abord, puis la prise)
  gated(registerManeuverDice);   // §89, §90 : dés de manœuvre (Fente, Feinte, Jeu de jambes évasif, Balayage, Chassé-croisé, Frappe commandée)
  gated(registerSuccessAtCost);   // issue #32 : succès à un prix (réglages, question au joueur)
  gated(registerHeroic);   // §282 : Inspiration héroïque — avant les dés d'après le jet (Embuscade, Inspiration bardique), qui l'attendent
  gated(registerRollBonus);      // §90 : un dé ajouté à un test ou à l'initiative (Embuscade, Autorité naturelle, Évaluation tactique)
  gated(registerNaturalOne);     // §93 : un 1 naturel à un Test d20 (Dons sombres de Ravenloft)
  gated(registerRise);           // §95 : se relever à 0 PV (Cosse nécrotique, Force du tombeau, Courroux persistant)
  gated(registerAfterSneak);     // §95 : après une Attaque sournoise (Lamentations d'outre-tombe)
  gated(registerAfterCast);      // Arcana F1: right after casting one's own spell (Abjuration Adept, Undead Vitality…)
  gated(registerSpellSaveRules); // Faerun F5: an option as a spell is cast; a modified casting noted; a failed save against my spell (Absorb Spells, Blessing of Moonlight)
  gated(registerAfterItem);      // Heroes of Faerun F4: right after the use of an item (Second Wind, Bardic Inspiration, Divine Smite…)
  gated(registerOnSummon);       // Arcana F2: a feature applied to each summoned creature on arrival (Durable Summons)
  gated(registerFearWindows);   // F8 (B1): « I frightened a creature »
  gated(registerHpMoments);  // Arcana F8/F12/F13: Bloodied / drop windows, Exhaustion lock and lowering, weapon damage in a shot
  gated(registerAmmunitionHit);  // Arcana F7: the rule of the ammunition an attack fired (Dispelling, Goading Ammunition)
  gated(registerActivityChoice);   // §42.1 : le choix d'activité de dnd5e, répondu quand il n'y a rien à choisir
  gated(registerCantrips);   // §23 : tours de magie (durées, soins bloqués, Glas, Frappe assurée)
  gated(registerTemplateExpiry);   // Faerun F1: a timed effect template on an item is not expired by V14 (Strike Fear, creature breaths)
  gated(registerEndings);   // §42.2 : ce qui suit la fin d'un effet (léthargie de Hâte)
  gated(registerTypedResistance);   // F8: a typed Resistance used by hand asks which type (Effulgent Spheres)
  gated(registerItemUsesSpent);   // F8: an effect ends with the last use of its item (Effulgent Spheres)
  gated(registerChosenResistance);   // F8-A: the Resistance an aura's bearer chooses (Aura of Elemental Shielding)
  gated(registerBloodiedWindows);   // F8-A: a hostile creature seen is wounded and Bloodied, not killed outright (Bloodthirst)
  gated(registerWeaponAbility);   // F8-A: Bladesong's Intelligence offered with the weapon's own abilities, not forced (Bladework)
  gated(registerFaerunF8AEndings);   // F8-A: an effect ends with another effect, a Shield donned, a two-handed attack (Frozen Haunt, Bladesong)
  gated(registerActionEnd);   // §43.2 : une action met fin à un effet (requête au MJ actif)
  gated(registerBarbarian);   // §22 : Rage entretenue, Rage implacable, Témérité (après la légalité : la question vient une fois l'usage confirmé)
  gated(registerSwallow);
  gated(registerBasics);
  gated(registerAwaiting);   // §381 : qui la table attend — réglages, requête entre clients, déconnexions
  gated(registerGmQueue);   // §421 : la File du MJ — forcer toute fenêtre d'un joueur, lancer pour un auteur parti
  gated(registerPlayerWaits);   // §290 : fenêtres du combat sans délai — le réglage, et la requête « forcer » chez chaque joueur
  gated(registerAnimations);   // §112 : l'application attend la fin de l'animation (Sequencer / BLFX)
  gated(registerFamiliars);   // §107 : vision et poche dimensionnelle des familiers (leurs actions de base : registerBasics)
  gated(registerGrapple);
  gated(registerProne);
  gated(registerClimb);   // §192 : grimper aux murs, chute du grimpeur qui ne tient plus
  gated(registerFalls);   // §208 : chute automatique (« En chute » de dnd5e, vol à Vitesse 0), Pas du vent
  gated(registerKnockout);   // §210 : coups non létaux (réveil, premiers soins), surprise à l'initiative
  gated(registerReady);
  gated(registerBurning);
  gated(registerImprovised);
  gated(registerArmorTraining);   // §214 : formation au port d'armure   // §213 : armes improvisées, demandées au MJ   // §212 : En feu — brûlures au début du tour, éteindre ses flammes, propagation   // §211 : Se tenir prêt — l'action préparée, son déclencheur, la Réaction
  gated(registerSpeedGrants);   // §195 : vitesses que le contenu accorde (Athlète : escalade)
  gated(registerPackOrigins);   // Arcana bench C3: compendium items effects come from, loaded (Diviner Foresight)
  gated(registerBreaks);
  gated(registerChosenOrigin);   // Arcana (Beguiling Shot): the creature an effect comes from, chosen by its caster
  gated(registerCure);
  gated(registerBlink);
  gated(registerWalls);
  gated(registerWallSide);   // §169 : Mur de feu — côté brûlant, anneau fin, face brûlante
  gated(registerElevationSpells);
  gated(registerStabilize);   // §50 : trousse de soins
  gated(registerPotions);   // §53 : sort d'une potion sans concentration
  gated(registerOil);   // §54 : l'huile s'enflamme
  gated(registerScatter);   // §187 : chausse-trapes et billes répandues au sol
  gated(registerFlammable);   // §188 : huile au sol, toile — zones qui s'embrasent
  gated(registerHelp);
  gated(registerSkillAid);   // §113 : Assistance et Soutien demandés pour un test de compétence (requête à l'aidant)
  gated(registerGroupRoll);   // §242 : jets demandés par le MJ (requête au joueur, carte de demande de dnd5e)
  gated(registerObjectCombatants);   // TRN-161: an object never enters a combat — before the launch's own preCreateCombatant
  gated(registerCombatLaunch);   // §397 : lancer un combat (pause, participants, initiative par la demande de jets, musique)
  gated(registerHide);
  gated(registerSearch);
  gated(registerPassivePerception);
  gated(registerIllumination);
  gated(registerLights);
  gated(registerLeash);   // last on a summon's creation: an object placed out of range is removed once the other listeners are done
  gated(registerEffects);
  gated(registerAntimagic);   // §436 : antimagie de dnd5e 6.1 (comportement du Champ du Manuel, effets magiques marqués)
  gated(registerWildShape);
  gated(registerEnchant);
  gated(registerTether);
  gated(registerDefenses);
  gated(registerSize);
  gated(registerFlyingStatus);   // the Flying condition gives a Fly Speed to a creature that has none
  gated(registerCompulsion);   // §403 : Compulsion, la direction et la marche (après le budget, comme les ordres)
  gated(registerOrders);   // après le budget (registerTurn) : un ordre achève le tour que la remise à neuf vient d'ouvrir
  gated(registerControl);   // §285 : sorts de contrôle (panique, Confusion, Couronne du dément), même place que les ordres
  gated(registerCatalyst);   // §289 : Seconde peau, le changement involontaire
  gated(registerCompact);   // §58 : avant registerChat — le résumé des dés précède le verdict
  gated(registerChat);
  gated(registerGmAlert);   // §364 : alerte MJ — la carte chuchotée
  gated(registerHpCost);   // issue #276: an item whose use costs hit points
  gated(registerForced);   // §408 : une règle passée outre — le MJ et la table prévenus
  gated(registerGmAlertUi);   // §364 : son bandeau chez le MJ
  gated(registerSummonPermissions);   // §542 (issue #43): a player who cannot summon is told why, and so is the GM
  gated(registerSummonPermissionsUi);   // §542: at load, the GM is told when players cannot summon
  gated(registerPurge);
  gated(registerFeedback);
  gated(registerAwaitingUI);   // §381 : le sablier au-dessus du token qu'on attend, le bandeau « Le MJ décide… »
  gated(registerTimers);   // §272 : minuteries au-dessus des tokens (fouille, désamorçage), vues de toute la table
  gated(registerTracker);
  gated(registerLightIndicator);
  gated(registerPerception);   // §62 : la brume cache à l'écran, l'ouïe montre ce qu'on entend
  gated(registerEtherealUI);   // §225 : le token Éthéré en fantôme, la scène grise vue de l'Éthéré
  gated(registerEtherealMovement);   // §225, lot 3 : l'action de déplacement « Éthéré » (murs traversés)
  gated(registerVigor);
  gated(registerCureUi);
  gated(registerWallSideUi);   // §171 : anneau de feu — vers l'intérieur ou vers l'extérieur
  gated(registerKindleUi);   // §52 : boîte à amadou
  gated(registerStandingMasteryUi);   // §537 : standing weapon mastery (Tactical Master)
  gated(registerSkillAidUi);   // §113 : section « Aides » de la fenêtre de jet d'un test
  gated(registerGroupRollUI);   // §242 : fenêtre de demande, dé de la barre d'outils, HUD du token, carte
  gated(registerSuccessAtCostUI);   // issue #32 : pastille du MJ, boutons et marques des cartes
  gated(registerPlayerWaitsUI);   // §290 : fenêtre de suivi du MJ (qui il attend, forcer)
  gated(registerCombatLaunchUI);   // §397 : fenêtre « Lancer un combat » et son bouton
  gated(registerCorrectionUi);   // §395 / §396 : « Lancer sans DAS » et « Correction du MJ » dans le menu d'un objet de la fiche
  gated(registerVanillaMark);   // §633: the mark every user sees on an item of the world's "without DAS" list
  gated(registerGroupRollTracker);   // §242 : fenêtre de suivi du MJ (jets en cours, lancer pour un joueur qui tarde)
  gated(registerAutomation);
  gated(registerSpellWeaponsUI);   // §560: a spell weapon's favorite wears the spell's icon
  gated(registerMasteryUI);   // §222 : pastille de botte sur la fiche, fenêtre des bottes
  gated(registerObjectHud);   // TRN-161: the Token HUD's combat button on an object — the reason, no empty combat
  gated(registerFactionsUI);   // §181 : fenêtre, outil de la barre, HUD du token
  gated(registerStealthUI);   // §183 : raccourci du mode furtif, cônes dessinés chez le joueur
  gated(registerAreaHeights);   // issue #416: area heights shown while a key is held
  gated(registerDebugReport);   // §380 : fenêtre du rapport de bug, pastille, avis, entrée du menu
  gated(registerConnectionTest);   // §388 : « Tester la connexion (DAS) » dans le menu de la liste des joueurs
  gated(registerSettingsWindow);   // la fenêtre de réglages : en dernier, elle range au `setup` ce que les autres ont déclaré
  state.active = true;
});

Hooks.once("ready", () => {
  if ( state.reason === "midi-qol" ) {
    if ( game.user.isGM ) ui.notifications.warn("DND5ECOMBAT.MidiActif", { localize: true, permanent: true });
    return;
  }
  if ( state.reason === "system" ) {
    if ( game.user.isGM ) ui.notifications.warn(
      game.i18n.format("DND5ECOMBAT.SystemeTropAncien", { version: game.system.version }), { permanent: true });
    return;
  }
  state.unitFactors = readUnitFactors();
  console.log(`${MODULE_ID} | active — dnd5e ${game.system.version}, Foundry ${game.version}`);
});
