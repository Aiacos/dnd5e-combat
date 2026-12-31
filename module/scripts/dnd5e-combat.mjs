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
import { registerPlacedFirst } from "./runtime/areas/placed-first.mjs";
import { registerFormerConcentration, formerConcentrationSource } from "./runtime/spells/former-concentration.mjs";
import { registerGivenUp } from "./runtime/engine/given-up.mjs";
import { asksAfterPayment } from "./ui/after-payment.mjs";
import { registerAreaFirst, areaFirstTools } from "./ui/area-first.mjs";
import { registerAreas } from "./runtime/areas/areas.mjs";
import { registerCarried } from "./runtime/areas/carried.mjs";
import { registerCasterEffects } from "./runtime/spells/caster-effects.mjs";
import { registerLingering } from "./runtime/areas/lingering.mjs";
import { registerPassengers } from "./runtime/movement/passengers.mjs";
import { registerTurnEnds } from "./runtime/areas/turn-ends.mjs";
import { registerLateTargets } from "./runtime/engine/late-targets.mjs";
import { registerTeleportArrival } from "./ui/teleport-arrival.mjs";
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
import { registerLegendaryAsk } from "./runtime/turn/legendary-ask.mjs";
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
import { haltWalks } from "./adapter/movement/movement.mjs";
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
import { registerFlightSpells } from "./runtime/spells/flight-spells.mjs";
import { registerCureUi } from "./ui/cure.mjs";
import { registerWallSideUi } from "./ui/wall-side.mjs";
import { registerKindleUi } from "./ui/kindle.mjs";
import { registerStandingMasteryUi } from "./ui/standing-mastery.mjs";
import { registerSkillAid } from "./runtime/rolls/skill-aid.mjs";
import { registerSkillAidUi } from "./ui/skill-aid.mjs";
import { registerLuckRollUi } from "./ui/luck-roll.mjs";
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
import { searchDieApi } from "./runtime/vision/search-die.mjs";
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
import { registerPointer, pendingTargeting, exclusive, stopTargeting, whilePlacing } from "./ui/pointer.mjs";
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
import { registerChatFollow } from "./ui/chat-follow.mjs";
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
 * Global state of the module, exposed on game.modules.get(MODULE_ID).api for inspection.
 * `routes()`: who listens to which hook, in which order (runtime/router.mjs).
 * `content`: shipped content, world overlay (`set`), what an actor declares (`inspect`).
 * `statuses`: statuses declared by other modules (§625, runtime/effects/statuses.mjs) — `register(source, definitions)`,
 *   `unregister(source)`, `list()`, `validate(definition)`, `effects()`, `isReserved(id)`, `effectId(id)`.
 * `reports`: the items the GM flagged as partial, and the review panel (ui/automation.mjs, SPEC §9.2).
 * `perf`: the survey of the engine's timings on this client (§98, runtime/support/perf.mjs) — `table()`, `report()`, `longTasks()`,
 *   `reset()`.
 * `mcp`: test functions called by the connector (`call-module-api`), arguments and results in JSON (runtime/testing/testing.mjs).
 * `nonLethal`: `get(actor)`, `set(actor, on)` — the actor's non-lethal blows (§210, the DAS UI switch); `knockedOut(actor)`.
 * `ui`: what an external interface reads (§40.1, ui/api.mjs) — `budget(combatant)`, `movement(token)`, `issues(activity)`,
 *   `cost(activity)` (§137), `cell(activity)` (both in one computation, §205),
 *   `ritual(activity)` (§139: "none" / "ritual" / "ask"), `multiattackLeft(actor)`, `light(token)`, `globalLight()`. The engine
 *   knows no interface.
 * `light(token)`: the light a token stands in (ui/illumination.mjs) — the same as `ui.light`, kept under this name.
 * `approach(token, { cells, level })`: make a token walk along the engine's path to the nearest of the given cells
 *   (§39.1) — for modules (Darsh Loot's search); the engine knows none of them.
 * `stopWalks()`: stop the engine's walks started by this client (§102) — for a module that stops everything (Darsh Loot: a
 *   discovery); only the client that started a walk can stop it.
 * `budget.issues(actor, cost)` / `budget.spend(actor, cost)`: what prevents spending from the turn's budget, and the spending
 *   (on the active GM) — for a module's action (§102). Out of combat: nothing costs.
 * `scrolls.spellOf(item)`: a scroll's spell `{ identifier, level, school }` or null (§48) — for the macro that takes over the
 *   world's scrolls (tools/macros/reprendre-parchemins.js).
 * `level()`: the world's automation level, "essentials" | "assisted" | "full" | "cinematic" (§117, #423); `levelAtLeast(niveau)`;
 *   `skippedRoutes()`: the listeners not wired at this level.
 * §179: `approach(token, { target, reachCells, seeing })` — approach a target up to a reach or a range (in cells), seeing
 *   it if asked; `path(token, { cells | target, reachCells, seeing }, { maxCost, extra })` → `{ arrives, moves, door }` or null — a
 *   path without walking it (`extra`: the extra Speed, for a Dash); `basics.take(actor, "dash" | "disengage" | "dodge")` — the
 *   basic action without an item (NPC), through the budget; `basics.give(token)` — #420: the GM gives an NPC token the basic
 *   actions it lacks ("on demand" and "in combat" modes).
 * §180: `flee(token, from, { extra, dryRun })` → `{ moved, from, to, reason? }` — move away from a threat as far as the
 *   turn's movement allows (plus `extra`), or only test it (`dryRun`); `save(actor, { ability, dc, advantage,
 *   disadvantage, flavor })` → `{ total, d20, dc, success }` — a save outside resolution, without a window; `drop(token)` →
 *   `{ items, pile, kept }` — drop what one holds (like the "Drop" order).
 * `vision.canSee(observer, target)` (§178): does the observer see the target, by the engine's vision rules (light, walls,
 *   Darkvision, fog and Darkness, Invisible — so a successful Stealth —, Blinded)? `true` / `false`, or `null` when it
 *   cannot be judged (simulated vision off, no canvas, token not drawn). Tokens or documents; read-only.
 * §196: `climb` — climbing for neighbours (runtime/movement/climb.mjs `climbApi`: `state`, `holds`, `entries`, `up`, `run`,
 *   `ceiling`, `down`, `drop`, `toward`; §224: `enabled()`, `setEnabled(on)` — the GM's switch, hook `dnd5e-combat.climbSystem`);
 *   `gap(a, b)` → `{ cells, vertical }` — the gap between two tokens in cells, in three dimensions (the engine's distance,
 *   from feet to head: 0 overlapping, 1 in contact) and its vertical gap alone (to the ceiling, in flight). Read-only.
 * §242: `rolls` — rolls the GM requests from several characters: `request({ actors, type, key, dc, hideDc, advantage, disadvantage,
 *   bonus, label, group })` → promise of the final status; `open({ actors, values })` (the window, GM); `tracker()` (the tracking,
 *   GM); `force(messageId, actorUuid)` (GM: roll for a player who is late); `view(messageId)`; `mode(actor, request)` (the
 *   Advantage / Disadvantage the system will give); `breakdown(actor,
 *   request)` (the bonus tiles); `title(request)`. Hooks `dnd5e-combat.groupRoll` (the status, at each result, on each client) and
 *   `dnd5e-combat.groupRollPrompt` (an interface takes the player's window: runtime/rolls/group-roll.mjs).
 * `debug`: the debugger (§380, runtime/support/debug.mjs) — `errors()`, `quiet()` (swallowed errors, quiet.mjs), `trailList()`,
 *   `logs()`, `verbose(on)`, `register({ module, repo, collect })`, `trail(module, kind, text)`, `onError(fn)`, `clear()`,
 *   `open({ token })` (the window); §388: `testConnection(user)` (GM: round trips and probe of a player's client → findings),
 *   `openConnectionTest(userId)` (its window); hook `dnd5e-combat.debug` at `setup`, with this API.
 * `welcome.open()`: the welcome screen (§177); `diagnostic.open({ check })`: the world diagnostic (checks, repair after
 *   backup, restore), on a single check if `check` is given ("GM tools" macros);
 *   `diagnostic.registerImporter({ id, flag, name, hint?, icon? })`: another module declares its item importer, recognised by the
 *   flag its items carry — the diagnostic gains a check (id returned) that lists those whose rule cites an id the item does not
 *   have and replaces them with the official item; `diagnostic.unregisterImporter(id)`.
 */
const state = {
  active: false, reason: null, unitFactors: null, routes: describeRoutes, content: contentApi, statuses: statusesApi, reports: reportsApi, mastery: masteryApi,
  // §272: the timer is also started through the connector (`timer`: token of the displayed scene, seconds, label) —
  // it lives in ui/.
  mcp: Object.freeze({ ...lazyTestApi,
    /** Starts on every client a timer of `seconds` s above the token `tokenId` of the displayed scene → `{ id }`. */
    timer: ({ tokenId, seconds=5, label="" }={}) => ({ id: startTimer({ token: canvas.tokens.get(tokenId)?.document, seconds, label }).id }),
    /** The timer bars drawn on this client → `[{ id, tint, pct }]` (SUI-65). */
    timers: () => timerReadings(),
    /** §542: the load-time summon permissions check, as at `ready` → `{ gaps, opened, windowId }` (the window opened, or not). */
    summonAlert: async () => ({ ...(await checkSummonPermissions()), windowId: SUMMON_WINDOW_ID }) }), perf: perfApi,
  ui: uiApi, light: lightState, approach, nonLethal: { get: isNonLethal, set: setNonLethal, knockedOut: isKnockedOut }, scrolls: { spellOf: scrollSpellOf }, basics: { data: basicActionData, take: takeBasicAction, give: giveBasics }, path: pathTo,
  flee: fleeFrom, save: requestSave, drop: dropHeldBy,
  stopWalks: haltWalks, budget: { issues: budgetIssues, spend: spendBudget },
  level: automationLevel, levelAtLeast, skippedRoutes,
  welcome: { open: openWelcome }, releaseNotes: { open: openReleaseNotes }, diagnostic: Object.freeze({ open: openDiagnostic, registerImporter, unregisterImporter }), debug: Object.freeze({ ...debugApi, open: openDebugReport, testConnection, openConnectionTest }), settings: { open: openSettings, registerWindow },
  vision: { canSee: publicCanSee, locates: publicLocates, sensed: publicSensed, cone: publicCone, canHear: publicCanHear },
  factions: { ...factionsApi,
    /** Opens (or brings to the front) the factions window on this client. */
    open: () => openFactions() },
  sneak: stealthApi,
  searchDie: searchDieApi,   // VIS-177: « Search: add a die? » for a neighbour that rolls for a search — `available`, `ask`, `roll`
  climb: climbApi,
  ethereal: etherealApi,   // §225: `is(token)`, `perceives(observer, target)`, `toggle(tokens?, active?)`
  correction: { ...correctionApi, open: openCorrection },   // §396: `apply({ activity, level, targets, damage, attack, save, concentration, effects, consume, zone, public })`, `shape(activity)`, `open(item|activity)`
  combatLaunch: { ...launchApi, open: openCombatLaunch },   // §397: `open()`, `candidates()`, `launch({ participants, npcAuto, grouped, playlist })`, `pending()`
  // §436: `use(itemOrActivity, usage, dialog, message)` — like dnd5e, but a spell refused by the antimagic field alone
  // offers "do it anyway" (alert to the GM); `blocks(activity)`: refused by the field alone?
  antimagic: antimagicApi,
  vanilla: vanillaApi,   // §395: `use(itemOrActivity, { event })` — cast through dnd5e alone; `is(docOrConfig)` — does it come from such a cast?
  theater: theaterApi,   // §220: Theater of the Mind — `active()`, `set(on)`; hook `dnd5e-combat.theater`
  gm: { alert: alertGM, forced: reportForced },   // §408: `api.gm.forced({ actor, item, reasons, targets, token })`; hook `dnd5e-combat.forced`
    // §364: GM alert (`api.gm.alert({ text, item, actor })`); hook `dnd5e-combat.gmAlert`
  rolls: { ...rollsApi, open: openGroupRoll, tracker: openTracker },   // §242: GM-requested rolls — hooks `groupRoll`, `groupRollPrompt`
  combat: combatApi,   // §250: events in the initiative — `addEvent`, `removeEvent`, `events`, `isEvent`; hook `dnd5e-combat.eventTurn`
  gap: publicGap,
  // §400: floating texts — `play(token, kind, text, { roll, mode })`, `open()`, `import(json)`, `export()`, `reset()`, `try(kind)`, `fonts()`, `hpTrace()`,
  // `hpChangeSilent({ byGM, source, gmSilent })` (2026-12-06: its presence also tells a neighbour that the hook `dnd5e-combat.hpChange` is published)
  floats: { play: playFloat, open: openFloatTheme, import: importTheme, export: exportTheme, reset: resetTheme, try: tryKind, fonts: floatFonts, hpTrace: hpFloatTrace,
    hpChangeSilent },
  // §274: a weapon's ammunition — `options(item)`: `{ options: [{ id, name, img, quantity }], current, ask }` (null if the
  // weapon fires none); `set(item, ammoId)`: the ammunition kept for its next attacks.
  // Hook `dnd5e-combat.ammunition` `(item, ammoId)`.
  ammo: {
    /**
     * The ammunition the weapon can fire and the one its next roll would fire: `{ options, current, ask }`, or null if it fires
     * none.
     */
    options: (item, activity=null) => ammoState(item, activity),
    set: setAmmo },
  waits: { list: playerWaits,   // §290: windows without delay, GM waits
    /**
     * GM: forces the wait `id` (the player's client resolves its windows as at the end of the delay) → true if the wait existed;
     * false for a player.
     */
    force: id => forceWait(id),
    open: openPlayerWaits },
  // §421: the GM Queue — what they must decide, the players awaited, the blocked actions.
  queue: { list: queue, force: forceLine, roll: rollBlocked, answer: answerLine, close: closeLine, open: openPlayerWaits },
  // §282: Heroic Inspiration — `has(actor)`, `set(actor, on)` (GM: grants or removes it, card and return to the table), `mode()`:
  // this client's setting ("on", "failure", "off").
  heroic: { has: hasHeroic,
    /** GM: grants (`on` true) or removes the Heroic Inspiration of a player character, with a chat card → true if it changed. */
    set: (actor, on) => (game.user.isGM ? setHeroic(actor, on) : false),
    mode: heroicMode },
  // Issue #32: success at a cost — `enabled()`, `candidates()` (the pauses open on the active GM), `offer(id, { cost? })`,
  // `dismiss(id)`, `offerOnMessage(messageId, { what, cost? })`. Hook `dnd5e-combat.successAtCost` after each answer.
  atCost: atCostApi
};

/** §196: the gap between two tokens in cells (3D, and its vertical void), for a neighbor judging a reach — null if unmeasurable. */
function publicGap(a, b) {
  const da = a?.document ?? a;
  const db = b?.document ?? b;
  if ( !da?.parent?.grid || (da.parent !== db?.parent) ) return null;
  try { return { cells: gapCells(da, db), vertical: verticalGapCells(da, db) }; } catch { return null; }
}

/** §178: the engine's vision for a neighbor (read-only) — null when simulated vision is off or cannot judge. */
function publicCanSee(observer, target) {
  if ( !isVisionAvailable() ) return null;
  return visionCanSee(observer?.document ?? observer, target?.document ?? target);
}

/**
 * Is the target's position known to the observer: they see it, or a sense that is not sight locates it
 * (Tremorsense)? Issue #107: such a sense also pinpoints a creature Hidden from the observer, which stays unseen
 * (`canSee` false) and Hidden. Read-only; null when simulated vision is off or cannot judge.
 */
function publicLocates(observer, target) {
  if ( !isVisionAvailable() ) return null;
  return pinpointsTarget(observer?.document ?? observer, target?.document ?? target);
}

/**
 * What a sense declared by content (`sense`) tells the observer about the target: `"sight"` (sight), `"locate"` (position known,
 * not seen), `"presence"` (presence known, not the position), `"aura"`
 * (an aura on the creature, which another sense must already make visible: `reveals: "aura"`), or null.
 * Read-only; null also when simulated vision is off.
 */
function publicSensed(observer, target) {
  if ( !isVisionAvailable() ) return null;
  return sensedThrough(observer?.document ?? observer, target?.document ?? target);
}

/** §186: the engine's hearing for a neighbor (read-only) — walls and floors that stop sound, Deafened, hidden target; no range. */
function publicCanHear(observer, target) {
  return hearingCanHear(observer?.document ?? observer, target?.document ?? target);
}

/** §182: a creature's vision cone (`{ angle, rotation }`, core convention), or null when it sees in 360°. */
function publicCone(token) {
  return coneOf(token?.document ?? token);
}

/** Why the engine must stay dormant in this world, or null if it can run. */
function standbyReason() {
  // SPEC §2: exclusive with respect to Midi-QOL. When it is present, nothing is wired.
  if ( game.modules.get("midi-qol")?.active ) return "midi-qol";
  if ( foundry.utils.isNewerVersion(MIN_SYSTEM_VERSION, game.system.version) ) return "system";
  return null;
}

// Hooks are wired from `init`: the chat log renders existing messages before
// `ready`, and a render hook set up later does not see them (verdicts missing after an F5).
Hooks.once("init", () => {
  game.modules.get(MODULE_ID).api = state;
  state.reason = standbyReason();
  // §177: the welcome screen and the diagnostic, even when dormant (the diagnostic precisely cleans up Midi-QOL traces).
  // Outside the levels.
  registerWelcome({ menu: !!state.reason });
  registerConnection();   // §388: a client answers the GM's connection test, even when dormant
  registerDebug();   // §380: the debugger, even when dormant and at every level (capture runs from the script load)
  registerTheme();   // the suite's interface theme: windows are themed even on standby (welcome, diagnostic)
  if ( state.reason ) return;
  // The order of these calls is the call order of the listeners of a same hook (runtime/router.mjs).
  // The engine first; the mouse (ui/pointer) before legality (turn): an activity without a target
  // goes into aiming mode before its budget is judged; the rest of the interface last.
  // §117: the automation level first (its setting at the top of the window); each function registers according to it.
  registerLevel();
  registerImposed();   // settings the GM imposes on players (SET-35..41): hidden settings, applied at ready, whatever the level
  gated(registerTheater);   // §220: Theater of the Mind — outside the automation levels: its button always exists
  gated(registerVanilla);   // §395: "without DAS" — marks what stems from a no-DAS action, before any other registration
  gated(registerCorrection);   // §396: GM correction — the restored area resolves nothing on placement
  gated(registerClimbSystem);   // §224: the climbing and falling switch — before altitude and climbing, which read it
  gated(registerFlow);   // §418: the settings of the "Flow" frame (reactions)
  gated(registerPerf);   // §98: the timing survey threshold, before the hooks run
  gated(registerContent);
  gated(registerStatusesApi);   // §625: statuses declared by other modules — asked now, before dnd5e builds its list (i18nInit)
  gated(registerFactions);   // §181: the factions table, before any rule that judges friend / foe
  gated(registerStealthMode);   // §183: PC stealth mode (leaves the mode on entering combat)
  gated(registerIcons);
  gated(registerEngine);
  gated(registerConcentration);
  gated(registerSpellWeapons);   // §554: spell weapons in the favorites, hook for neighbours (after concentration removes the traces)
  gated(registerStaleMarks);   // before anything is written on a summoned token
  gated(registerPilot);   // after concentration: the created item is first attached to it
  gated(registerReduction);   // before 0 HP: what the pool absorbs does not reach the creature
  gated(registerDeath);
  gated(registerCoven);   // after 0 HP: the second phase replaces the fall that registerDeath no longer applies (§19.5)
  gated(registerAltitude);   // before the turn ceiling and Opportunity Attacks: they judge the path aligned on the ground
  gated(registerActions);
  gated(registerFollow);   // §41.3: after the actions — following walks by `approach`
  gated(registerMount);    // §490 (B08): mount (shared movement, fall, Initiative) and order to a companion
  gated(registerDoors);   // §244: door locks (setting, request to the active GM)
  gated(registerDoorReach);   // MOV-172: a player uses a door from close by
  gated(registerDoorLockUi);   // §244: "DAS · Lock" section of the wall configuration
  gated(registerWallGrateUi);   // §468: "DAS · Grate" section of the wall configuration
  gated(registerSceneBrightUi);   // Discord (Fanarie, 2026-11-18): "Bright Light" checkbox of global illumination, hidden by V14
  gated(registerCombatEvents);   // §250: events in the initiative (a trap on its initiative)
  gated(registerCombatOutcome);   // §555: combatEnded / creatureDefeated signals — Essentials, they only observe
  gated(registerSkipDefeated);   // 2026-11-28: the turn passes defeated NPCs (setting, on by default)
  gated(registerDeadIcon);   // DAM-155: the dead creatures' skull, big / small / none (after registerIcons)
  usageTargetingSource(pendingTargeting);
  gated(registerLifecycle);   // §636: first of the preUseActivity listeners — a use begins before anything suspends it
  gated(registerRecast);   // before the mouse: a recast goes back through aiming and legality
  gated(registerPolymorphAgain);   // #463: before the aiming and the legality — choosing the form costs nothing
  gated(registerTeleportArrival);   // §884: before the aims of the mouse — a target or an area chosen after the jump is not asked before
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
  gated(registerProjectiles);   // after aiming (the targets are designated), before legality
  gated(registerUsage);   // §68: before metamagic and legality — the chosen slot is the one they will read
  areaFirstTools({ launch: exclusive, clear: stopTargeting, aside: whilePlacing });
  gated(registerAreaFirst);   // #532: right after the use without a window, before legality and the gates — the place of an area, then the use
  gated(registerMetamagic);   // §32: before registerTurn — Quickened Spell changes the cost that legality reads
  gated(registerAtWillSpells); // Arcana F10: a granted spell cast at will — before registerTurn, which counts the slot
  gated(registerFreeCast);    // Divine Intervention: before registerTurn too — the retained spell goes off at no action cost
  gated(registerCastOption);  // Faerun F5: « modify this spell? » (Blessing of Moonlight), before legality and the Counterspell gate
  gated(registerPotionChoice);   // issue #31: healing potion as an action (maximum healing) — the cost, before legality
  gated(registerFormLock);   // B09 (§488): just before legality — the attempt to change form punished once, then refused
  gated(registerPoleStrike);   // Polearm Master: which held polearm, asked before the legality check; its ability, bonus and mastery at the rolls
  gated(registerHitInstead);   // Energy Bow: damage or Arrow of Restraint, asked before the legality check (its refusals go there)
  gated(registerUseLock);   // #418: just before the legality — a second use waits until the budget paid for the first
  gated(registerTurn);
  gated(registerAmmo);   // §274: after legality — the attack mode and the confirmation are set when the ammunition is chosen
  gated(registerGates);   // after legality: a door opens only for a confirmed use
  gated(registerSummonHandover);   // §118: after legality — a refused use claims nothing from neighbors
  gated(registerAutoTranslate);
  gated(registerDataFixes);   // §335: faulty premium data fixed at creation (after the translation)
  gated(registerClock);   // §251: real-time clock out of combat (off by default)
  gated(registerFlanking);   // §369: Flanking (optional rule of the 2014 DMG), disabled by default
  gated(registerCriticals);   // §207: Critical Hit options (AC margin, critical table), disabled by default   // §204: translation reapplied at creation (items and creatures left in the original language)
  gated(registerReactions);
  gated(registerPortent);   // §36: Portent (Long Rest, diviner's request)
  gated(registerGrimoire);   // §139: rituals without a slot, Arcane Recovery
  gated(registerLeaves);   // §456: an item removed from the sheet leaves its declared effects on it ("Mark of Sacrifice")
  gated(registerUsesSpent);   // §458: an item with spent uses (book read for 48 hours) applies its declared effects
  gated(registerFlee);   // §147: Dissonant Whispers, the flight by Reaction
  gated(registerReactionLoss);   // §501 (B21): "it only loses one reaction"
  gated(registerDodgeLoss);   // §728 (#395): Dodge lost while Incapacitated or at Speed 0
  gated(registerDispel);   // §37.2: Dispel Magic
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
  gated(registerBanish);   // §265: the real Banishment (target Hidden, return at the end)
  gated(registerPolymorph);   // #463: the form after a failed save, the true form at the end of the spell
  gated(registerPassengers);   // §264: passengers of a teleportation (Dimension Door), placed by the active GM
  gated(registerTurnEnds);   // §884: an area that lasts until the end of its creature's next turn
  gated(registerLateTargets);   // §884: a use whose targets are chosen after its jump, resolved then
  gated(registerLingering);   // §261: the terrain left by an instantaneous area (Ice Storm)
  gated(registerContest);   // §72: contest (Insightful Fighting)
  gated(registerStorm);   // §70: Call Lightning, the storm die already there
  gated(registerSelfAreas);   // §47: a "self" area is placed on the caster automatically
  gated(registerPlacedFirst);   // #532: after every listener of dnd5e's placement hooks — it keeps the place they let through for after the payment
  formerConcentrationSource(asksAfterPayment);
  gated(registerFormerConcentration);   // #532: the Concentration a use replaces, kept while that use may still be given up
  gated(registerGivenUp);   // #532: a summon placed nowhere, a roll window closed without rolling — the use is erased
  gated(registerBursts);
  gated(registerCoatings);   // §345: the coated blade (Dagger of Venom) loses its poison on the first hit that lands
  gated(registerGrants);   // C12-d: activities given to another creature (Dragon's Breath)
  gated(registerFelled);
  gated(registerWeaponFeed);
  gated(registerWrath);
  gated(registerBackfire);   // O9h (§363): Horn of Blasting
  gated(registerSpentEnchantments);   // Arcana: Prismatic Rune, an enchantment spent by one casting
  gated(registerProtection);   // O9h (§363): Scroll of Protection
  gated(registerZones);
  gated(registerAuras);
  gated(registerEmanations);
  gated(registerRegeneration);
  gated(registerTerror);   // F8 C: Boon of Terror (a creature starts its turn: window, flight)
  gated(registerBoons);   // F8 C: epic boons that raise a roll or a write (Bountiful Health)
  gated(registerFortitude);   // §61: Undead Fortitude (the due save leaves with the HP, adapter/health/death.mjs)
  gated(registerDamageTraits);   // trait that answers a type of damage taken ("Freeze", "Aversion to Fire")
  gated(registerExtraTurns);   // consecutive turns (Time Stop)
  gated(registerLegendaryAsk);   // legendary actions asked of the GM between turns (setting legendaryActions; after the turns in a row)
  gated(registerDamageByCount);   // damage by the number created (Ring of Shooting Stars)
  gated(registerUseMarks);   // #409: the engine's own mark on the user of an activity (Celestial Revelation)
  gated(registerDrain);
  gated(registerSpaceSharing);
  gated(registerObjectPassage);   // §255
  gated(registerSharedSpace);   // MOV-178: Prone at the end of a turn in another creature's space
  gated(registerEmpower);   // §19.9: Vampiric Bite (Dhampir)
  gated(registerLifesteal);   // §120: Vampiric Touch
  gated(registerDischarge);   // §19.9: Path to the Grave, early end of the curse
  gated(registerMastery);   // §21: weapon mastery properties (after registerTriggers: marks consumed on the same attack message)
  gated(registerMasteryChoices);   // §222: chosen weapon masteries — limit, change on a Long Rest
  gated(registerSneak);   // §20: Sneak Attack (after registerAreas: the chosen damage type is already set), Cunning Strike
  gated(registerFighter);   // §21: "Hero of the Field of Honor", Great Weapon Fighting and Thrown Weapon Fighting styles
  gated(registerFeats);   // §129: "Savage Attacker", Healer
  gated(registerEffectWhile);   // §130: conditional feat effects (Defense, Dueling…)
  gated(registerMonk);   // §24: Stunning Strike, Open Hand Technique
  gated(registerSmite);   // §25: smite spells (after registerSneak: the smite dice follow those of Sneak Attack)
  gated(registerFollowUps);   // §373: activities offered after a hit (after registerSmite: the favor first, then the hold)
  gated(registerManeuverDice);   // §89, §90: maneuver dice (Lunging, Feinting, Evasive Footwork, Sweeping, Maneuvering, Commander's Strike)
  gated(registerSuccessAtCost);   // issue #32: success at a cost (settings, question to the player)
  gated(registerHeroic);   // §282: Heroic Inspiration — before the post-roll dice ("Ambush", Bardic Inspiration), which wait for it
  gated(registerRollBonus);      // §90: a die added to a check or Initiative ("Ambush", Commanding Presence, "Tactical Assessment")
  gated(registerNaturalOne);     // §93: a natural 1 on a D20 Test ("Dark Gifts")
  gated(registerRise);           // §95: rising at 0 HP ("Necrotic Husk", "Strength of the Grave", "Persistent Wrath")
  gated(registerAfterSneak);     // §95: after a Sneak Attack ("Wails from the Grave")
  gated(registerAfterCast);      // Arcana F1: right after casting one's own spell (Abjuration Adept, Undead Vitality…)
  gated(registerSpellSaveRules); // Faerun F5: an option as a spell is cast; a modified casting noted; a failed save against my spell (Absorb Spells, Blessing of Moonlight)
  gated(registerAfterItem);      // Heroes of Faerun F4: right after the use of an item (Second Wind, Bardic Inspiration, Divine Smite…)
  gated(registerOnSummon);       // Arcana F2: a feature applied to each summoned creature on arrival (Durable Summons)
  gated(registerFearWindows);   // F8 (B1): « I frightened a creature »
  gated(registerHpMoments);  // Arcana F8/F12/F13: Bloodied / drop windows, Exhaustion lock and lowering, weapon damage in a shot
  gated(registerAmmunitionHit);  // Arcana F7: the rule of the ammunition an attack fired (Dispelling, Goading Ammunition)
  gated(registerActivityChoice);   // §42.1: dnd5e's activity choice, answered when there is nothing to choose
  gated(registerCantrips);   // §23: cantrips (durations, blocked healing, Toll the Dead, True Strike)
  gated(registerTemplateExpiry);   // Faerun F1: a timed effect template on an item is not expired by V14 (Strike Fear, creature breaths)
  gated(registerEndings);   // §42.2: what follows the end of an effect (Haste lethargy)
  gated(registerTypedResistance);   // F8: a typed Resistance used by hand asks which type (Effulgent Spheres)
  gated(registerItemUsesSpent);   // F8: an effect ends with the last use of its item (Effulgent Spheres)
  gated(registerChosenResistance);   // F8-A: the Resistance an aura's bearer chooses (Aura of Elemental Shielding)
  gated(registerBloodiedWindows);   // F8-A: a hostile creature seen is wounded and Bloodied, not killed outright (Bloodthirst)
  gated(registerWeaponAbility);   // F8-A: Bladesong's Intelligence offered with the weapon's own abilities, not forced (Bladework)
  gated(registerFaerunF8AEndings);   // F8-A: an effect ends with another effect, a Shield donned, a two-handed attack (Frozen Haunt, Bladesong)
  gated(registerActionEnd);   // §43.2: an action ends an effect (request to the active GM)
  gated(registerBarbarian);   // §22: Persistent Rage, Relentless Rage, Reckless Attack (after legality: the question comes once use is confirmed)
  gated(registerSwallow);
  gated(registerBasics);
  gated(registerAwaiting);   // §381: who the table is waiting for — settings, request between clients, disconnections
  gated(registerGmQueue);   // §421: the GM Queue — forcing any player window, rolling for an absent author
  gated(registerPlayerWaits);   // §290: combat windows without delay — the setting, and the "force" request on each player
  gated(registerAnimations);   // §112: applying waits for the end of the animation (Sequencer / BLFX)
  gated(registerFamiliars);   // §107: sight and pocket dimension of familiars (their basic actions: registerBasics)
  gated(registerGrapple);
  gated(registerProne);
  gated(registerClimb);   // §192: climbing walls, fall of a climber who no longer holds
  gated(registerFalls);   // §208: automatic fall (dnd5e "Falling", flying at Speed 0), Step of the Wind
  gated(registerKnockout);   // §210: non-lethal blows (waking up, first aid), surprise on Initiative
  gated(registerReady);
  gated(registerBurning);
  gated(registerImprovised);
  gated(registerArmorTraining);   // §214: armor training   // §213: improvised weapons, asked of the GM   // §212: Burning — burns at the start of the turn, putting out one's flames, spreading   // §211: Ready — the readied action, its trigger, the Reaction
  gated(registerSpeedGrants);   // §195: speeds that content grants (Athlete: climb)
  gated(registerPackOrigins);   // Arcana bench C3: compendium items effects come from, loaded (Diviner Foresight)
  gated(registerBreaks);
  gated(registerChosenOrigin);   // Arcana (Beguiling Shot): the creature an effect comes from, chosen by its caster
  gated(registerCure);
  gated(registerBlink);
  gated(registerWalls);
  gated(registerWallSide);   // §169: Wall of Fire — burning side, thin ring, burning face
  gated(registerElevationSpells);
  gated(registerFlightSpells);
  gated(registerStabilize);   // §50: Healer's Kit
  gated(registerPotions);   // §53: spell of a potion without Concentration
  gated(registerOil);   // §54: the oil catches fire
  gated(registerScatter);   // §187: caltrops and ball bearings scattered on the ground
  gated(registerFlammable);   // §188: oil on the ground, web — areas that ignite
  gated(registerHelp);
  gated(registerSkillAid);   // §113: "Assist" and "Help" requested for a skill check (request to the helper)
  gated(registerGroupRoll);   // §242: GM-requested rolls (request to the player, dnd5e request card)
  gated(registerObjectCombatants);   // TRN-161: an object never enters a combat — before the launch's own preCreateCombatant
  gated(registerCombatLaunch);   // §397: starting a combat (pause, participants, Initiative via roll request, music)
  gated(registerHide);
  gated(registerSearch);
  gated(registerPassivePerception);
  gated(registerIllumination);
  gated(registerLights);
  gated(registerLeash);   // last on a summon's creation: an object placed out of range is removed once the other listeners are done
  gated(registerEffects);
  gated(registerAntimagic);   // §436: dnd5e 6.1 antimagic (Handbook Field behavior, marked magical effects)
  gated(registerWildShape);
  gated(registerEnchant);
  gated(registerTether);
  gated(registerDefenses);
  gated(registerSize);
  gated(registerFlyingStatus);   // the Flying condition gives a Fly Speed to a creature that has none
  gated(registerCompulsion);   // §403: Compulsion, the direction and the walk (after the budget, like orders)
  gated(registerOrders);   // after the budget (registerTurn): an order finishes the turn that the reset has just opened
  gated(registerControl);   // §285: control spells (panic, Confusion, Crown of Madness), same place as orders
  gated(registerCatalyst);   // §289: Second Skin, the involuntary change
  gated(registerCompact);   // §58: before registerChat — the dice summary precedes the verdict
  gated(registerChat);
  gated(registerChatFollow);   // Core#524: the chat log stays at its bottom when a card grows
  gated(registerGmAlert);   // §364: GM alert — the whispered card
  gated(registerHpCost);   // issue #276: an item whose use costs hit points
  gated(registerForced);   // §408: a rule overridden — the GM and the table notified
  gated(registerGmAlertUi);   // §364: its banner on the GM's side
  gated(registerSummonPermissions);   // §542 (issue #43): a player who cannot summon is told why, and so is the GM
  gated(registerSummonPermissionsUi);   // §542: at load, the GM is told when players cannot summon
  gated(registerPurge);
  gated(registerFeedback);
  gated(registerAwaitingUI);   // §381: the hourglass above the token being waited on, the "The GM is deciding…" banner
  gated(registerTimers);   // §272: timers above tokens (search, disarming), seen by the whole table
  gated(registerTracker);
  gated(registerLightIndicator);
  gated(registerPerception);   // §62: fog hides on screen, hearing shows what is heard
  gated(registerEtherealUI);   // §225: the Ethereal token as a ghost, the gray scene seen from the Ethereal Plane
  gated(registerEtherealMovement);   // §225, batch 3: the "Ethereal" movement action (walls crossed)
  gated(registerVigor);
  gated(registerCureUi);
  gated(registerWallSideUi);   // §171: ring of fire — inward or outward
  gated(registerKindleUi);   // §52: tinderbox
  gated(registerStandingMasteryUi);   // §537: standing weapon mastery (Tactical Master)
  gated(registerSkillAidUi);   // §113: "Aids" section of a check's roll window
  gated(registerLuckRollUi);   // #468: « Advantage (Luck Point) » in the d20 roll window
  gated(registerGroupRollUI);   // §242: request window, toolbar die, token HUD, card
  gated(registerSuccessAtCostUI);   // issue #32: GM badge, card buttons and marks
  gated(registerPlayerWaitsUI);   // §290: GM tracking window (who they are waiting for, force)
  gated(registerCombatLaunchUI);   // §397: "Start a combat" window and its button
  gated(registerCorrectionUi);   // §395 / §396: "Launch without DAS" and "GM Correction" in a sheet item's menu
  gated(registerVanillaMark);   // §633: the mark every user sees on an item of the world's "without DAS" list
  gated(registerGroupRollTracker);   // §242: GM tracking window (rolls in progress, roll for a player who is slow)
  gated(registerAutomation);
  gated(registerSpellWeaponsUI);   // §560: a spell weapon's favorite wears the spell's icon
  gated(registerMasteryUI);   // §222: mastery badge on the sheet, mastery window
  gated(registerObjectHud);   // TRN-161: the Token HUD's combat button on an object — the reason, no empty combat
  gated(registerFactionsUI);   // §181: window, toolbar tool, token HUD
  gated(registerStealthUI);   // §183: stealth mode shortcut, cones drawn on the player's side
  gated(registerAreaHeights);   // issue #416: area heights shown while a key is held
  gated(registerDebugReport);   // §380: bug report window, badge, notice, menu entry
  gated(registerConnectionTest);   // §388: "Test the connection (DAS)" in the player list menu
  gated(registerSettingsWindow);   // the settings window: last, it sorts out at `setup` what the others declared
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
