/**
 * The three automation levels (SPEC §117), from the lightest to the most complete:
 *  - `essentials` (Essentials): mouse movement, A*, context menus, turn budget, vision and light, interface; the
 *    rolls stay dnd5e's (native cards, nothing resolved by the engine);
 *  - `assisted` (Assisted): + the resolution (attack → hit → damage applied, saves, the activity's effects) and the general
 *    PHB rules valid for any creature (conditions, Cover, Concentration, 0 HP, Opportunity Attacks, basic actions);
 *  - `full` (Full): + the per-item content (spells, features, monster abilities, other modules' creations);
 *  - `cinematic` (Cinematic, #423): runs exactly what Full runs and only changes default values (fewer windows, left-click
 *    moves: core/engine/level-defaults.mjs). No feature has `cinematic` as its minimum.
 *
 * Each function of the entry point (`register…()` of dnd5e-combat.mjs) has its minimum level; below it, it still registers
 * (settings, requests) but listens to no hook (runtime/router.mjs, `suspended`). The test checks that every
 * `register…()` of the entry point is listed here.
 *
 * Pure: no dependency on Foundry.
 */

export const LEVELS = Object.freeze(["essentials", "assisted", "full", "cinematic"]);
export const DEFAULT_LEVEL = "full";

/** The rank of a level (unknown: the default level). */
export function levelRank(level) {
  const i = LEVELS.indexOf(level);
  return i >= 0 ? i : LEVELS.indexOf(DEFAULT_LEVEL);
}

/** Does the level `level` include what requires `min`? */
export function atLeast(level, min) {
  return levelRank(level) >= levelRank(min);
}

const E = "essentials";
const A = "assisted";
const F = "full";

/** The minimum level of each `register…()` of the entry point. */
export const FEATURE_LEVELS = Object.freeze({
  // Always: the base, movement, the mouse, the turn budget, vision, the interface.
  registerPerf: E, registerFlow: E, registerGmQueue: E, registerContent: E, registerStatusesApi: E, registerIcons: E, registerAltitude: E, registerFlyingStatus: E, registerClimb: E, registerFalls: E, registerKnockout: E, registerTheater: E, registerVanilla: E, registerCorrection: E, registerCorrectionUi: E, registerVanillaMark: E, registerCombatLaunch: E, registerObjectCombatants: E, registerObjectHud: E, registerCombatLaunchUI: E, registerClimbSystem: E, registerActions: E, registerFollow: E, registerDoors: E, registerDoorReach: E, registerDoorLockUi: E, registerWallGrateUi: E, registerSceneBrightUi: E, registerCombatEvents: E, registerCombatOutcome: E, registerSkipDefeated: E, registerDeadIcon: E,
  registerPointer: E, registerAimStack: E, registerStackUnfold: E, registerStackObjects: E, registerClaimWatch: E, registerLifecycle: E, registerAreaFirst: E, registerPlacedFirst: E, registerFormerConcentration: E, registerGivenUp: E, registerTeleportArrival: E, registerQuickConditions: E, registerActorMenu: E, registerHudColumn: E, registerEffectApplier: E, registerEffectApplierUI: E, registerTurn: E, registerUseLock: E, registerFormLock: F, registerAmmo: E, registerVision: E, registerSpace: E, registerBasics: E,
  registerIllumination: E, registerPerception: E, registerEtherealUI: E, registerEtherealMovement: E, registerTracker: E, registerLightIndicator: E, registerFeedback: E, registerTimers: E,
  registerChatFollow: E, registerPurge: E, registerAutomation: E, registerSummonHandover: E, registerStaleMarks: E, registerAutoTranslate: E, registerDataFixes: E, registerClock: E, registerCriticals: A, registerFlanking: A, registerFactions: E, registerFactionsUI: E, registerSettingsWindow: E, registerStealthMode: E, registerStealthUI: E, registerAreaHeights: E, registerGroupRoll: E, registerGroupRollUI: E, registerInlineChecks: E, registerGroupRollTracker: E, registerGmAlert: E, registerForced: E, registerGmAlertUi: E, registerSummonPermissions: E, registerSummonPermissionsUi: E, registerPlayerWaits: E, registerPlayerWaitsUI: E, registerDebugReport: E, registerConnectionTest: E, registerAwaiting: E, registerAwaitingUI: E,

  // Assisted: resolution, and the general rules that apply to any creature.
  registerEngine: A, registerHeroic: A, registerSuccessAtCost: A, registerSuccessAtCostUI: A, registerConcentration: A, registerSpellWeapons: A, registerSpellWeaponsUI: A, registerDeath: A, registerUsage: A, registerReactions: A, registerReady: A, registerBurning: A, registerImprovised: A, registerArmorTraining: A, registerMasteryChoices: A, registerMasteryUI: A, registerTriggers: A, registerWillingMove: A, registerOncePerCast: A,
  registerConditions: A, registerDodgeLoss: A, registerAreas: A, registerCarried: F, registerCasterEffects: F, registerLingering: A, registerPassengers: A, registerTurnEnds: A, registerLateTargets: A, registerBanish: F, registerPolymorph: F, registerPolymorphAgain: F, registerSelfAreas: A, registerZones: A, registerGrapple: A, registerProne: A, registerSharedSpace: A,
  registerStabilize: A, registerHelp: A, registerHide: A, registerSearch: A, registerPassivePerception: A, registerEffects: A, registerAntimagic: A,
  registerAnimations: A, registerActivityChoice: A, registerCompact: A, registerChat: A,

  // Full: what the content declares, item by item.
  registerPilot: F, registerLeash: F, registerReduction: F, registerCoven: F, registerRecast: F, registerProjectiles: F, registerMetamagic: F, registerFreeCast: F, registerCastOption: F, registerAtWillSpells: F,
  registerGates: F, registerPortent: F, registerDispel: F, registerContest: F, registerStorm: F, registerBursts: F, registerCoatings: F, registerGrants: F,
  registerFelled: F, registerWeaponFeed: F, registerWrath: F, registerBackfire: F, registerSpentEnchantments: F, registerProtection: F, registerAuras: F, registerEmanations: F, registerRegeneration: F, registerFortitude: F, registerDamageTraits: F, registerExtraTurns: F, registerLegendaryAsk: F, registerDamageByCount: F, registerUseMarks: F, registerDrain: F,
  registerSpaceSharing: F, registerObjectPassage: E, registerEmpower: F, registerLifesteal: F, registerHpCost: F, registerDischarge: F, registerMastery: F, registerSneak: F, registerFighter: F, registerFeats: F, registerEffectWhile: F, registerSpeedGrants: F, registerPackOrigins: F, registerGrimoire: F, registerLeaves: F, registerUsesSpent: F, registerFlee: F, registerReactionLoss: F,
  registerMonk: F, registerPoleStrike: F, registerSmite: F, registerFollowUps: F, registerManeuverDice: F, registerRollBonus: F, registerNaturalOne: F, registerRise: F,
  registerAfterSneak: F, registerAfterCast: F, registerSpellSaveRules: F, registerAfterItem: F, registerOnSummon: F, registerAmmunitionHit: F, registerHpMoments: F, registerFearWindows: F, registerBloodiedWindows: F, registerFaerunF8AEndings: F, registerWeaponAbility: F, registerChosenResistance: F, registerCantrips: F, registerTemplateExpiry: F, registerEndings: F, registerTypedResistance: F, registerItemUsesSpent: F, registerActionEnd: F, registerBarbarian: F,
  registerSwallow: F, registerMount: F, registerFamiliars: F, registerBreaks: F, registerChosenOrigin: F, registerCure: F, registerBlink: F, registerWalls: F, registerWallSide: F, registerElevationSpells: F, registerFlightSpells: F, registerPotions: F, registerPotionChoice: A, registerHitInstead: A, registerOil: F, registerScatter: F, registerFlammable: F,
  registerSkillAid: F, registerLights: F, registerWildShape: F, registerEnchant: F, registerTether: F, registerDefenses: F,
  registerSize: F, registerOrders: F, registerCompulsion: F, registerControl: F, registerCatalyst: F, registerVigor: F, registerCureUi: F, registerWallSideUi: F, registerKindleUi: F, registerStandingMasteryUi: F, registerSkillAidUi: F, registerLuckRollUi: F, registerBoons: F, registerTerror: F
});

/** The minimum level of a function (absent from the table: Full, to be safe). */
export function featureLevel(name) {
  return FEATURE_LEVELS[name] ?? F;
}
