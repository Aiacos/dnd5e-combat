/**
 * Les trois niveaux d'automatisation (SPEC §117), du plus léger au plus complet :
 *  - `essentials` (Essentiel) : déplacement à la souris, A*, menus contextuels, budget du tour, vision et lumière, interface ; les
 *    jets restent ceux de dnd5e (cartes natives, rien de résolu par le moteur) ;
 *  - `assisted` (Assisté) : + la résolution (attaque → touché → dégâts appliqués, sauvegardes, effets de l'activité) et les règles
 *    générales du PHB valables pour toute créature (états, abri, concentration, 0 PV, attaques d'opportunité, actions de base) ;
 *  - `full` (Intégral) : + le contenu par objet (sorts, aptitudes, capacités de monstres, créations d'autres modules) ;
 *  - `cinematic` (Cinématique, #423) : runs exactly what Full runs and only changes default values (fewer windows, left-click
 *    moves: core/engine/level-defaults.mjs). No feature has `cinematic` as its minimum.
 *
 * Chaque fonction du point d'entrée (`register…()` de dnd5e-combat.mjs) a son niveau minimal ; au-dessous, elle s'enregistre
 * quand même (réglages, requêtes) mais n'écoute aucun hook (runtime/router.mjs, `suspended`). Le test vérifie que chaque
 * `register…()` du point d'entrée figure ici.
 *
 * Pur : aucune dépendance à Foundry.
 */

export const LEVELS = Object.freeze(["essentials", "assisted", "full", "cinematic"]);
export const DEFAULT_LEVEL = "full";

/** Le rang d'un niveau (inconnu : le niveau par défaut). */
export function levelRank(level) {
  const i = LEVELS.indexOf(level);
  return i >= 0 ? i : LEVELS.indexOf(DEFAULT_LEVEL);
}

/** Le niveau `level` comprend-il ce qui demande `min` ? */
export function atLeast(level, min) {
  return levelRank(level) >= levelRank(min);
}

const E = "essentials";
const A = "assisted";
const F = "full";

/** Le niveau minimal de chaque `register…()` du point d'entrée. */
export const FEATURE_LEVELS = Object.freeze({
  // Toujours : le socle, le déplacement, la souris, le budget du tour, la vision, l'interface.
  registerPerf: E, registerFlow: E, registerGmQueue: E, registerContent: E, registerStatusesApi: E, registerIcons: E, registerAltitude: E, registerFlyingStatus: E, registerClimb: E, registerFalls: E, registerKnockout: E, registerTheater: E, registerCreateOnCanvas: E, registerVanilla: E, registerCorrection: E, registerCorrectionUi: E, registerVanillaMark: E, registerCombatLaunch: E, registerObjectCombatants: E, registerObjectHud: E, registerCombatLaunchUI: E, registerClimbSystem: E, registerActions: E, registerFollow: E, registerDoors: E, registerDoorReach: E, registerDoorLockUi: E, registerWallGrateUi: E, registerSceneBrightUi: E, registerCombatEvents: E, registerCombatOutcome: E, registerSkipDefeated: E, registerDeadIcon: E,
  registerPointer: E, registerAimStack: E, registerStackUnfold: E, registerStackObjects: E, registerClaimWatch: E, registerLifecycle: E, registerQuickConditions: E, registerActorMenu: E, registerHudColumn: E, registerEffectApplier: E, registerEffectApplierUI: E, registerTurn: E, registerUseLock: E, registerFormLock: F, registerAmmo: E, registerVision: E, registerSpace: E, registerBasics: E,
  registerIllumination: E, registerPerception: E, registerEtherealUI: E, registerEtherealMovement: E, registerTracker: E, registerLightIndicator: E, registerFeedback: E, registerTimers: E,
  registerPurge: E, registerAutomation: E, registerSummonHandover: E, registerStaleMarks: E, registerAutoTranslate: E, registerDataFixes: E, registerClock: E, registerCriticals: A, registerFlanking: A, registerFactions: E, registerFactionsUI: E, registerSettingsWindow: E, registerStealthMode: E, registerStealthUI: E, registerAreaHeights: E, registerGroupRoll: E, registerGroupRollUI: E, registerInlineChecks: E, registerGroupRollTracker: E, registerGmAlert: E, registerForced: E, registerGmAlertUi: E, registerSummonPermissions: E, registerSummonPermissionsUi: E, registerPlayerWaits: E, registerPlayerWaitsUI: E, registerDebugReport: E, registerConnectionTest: E, registerAwaiting: E, registerAwaitingUI: E,

  // Assisté : la résolution, et les règles générales qui valent pour toute créature.
  registerEngine: A, registerHeroic: A, registerSuccessAtCost: A, registerSuccessAtCostUI: A, registerConcentration: A, registerSpellWeapons: A, registerSpellWeaponsUI: A, registerDeath: A, registerUsage: A, registerReactions: A, registerReady: A, registerBurning: A, registerImprovised: A, registerArmorTraining: A, registerMasteryChoices: A, registerMasteryUI: A, registerTriggers: A, registerWillingMove: A, registerOncePerCast: A,
  registerConditions: A, registerDodgeLoss: A, registerAreas: A, registerCarried: F, registerCasterEffects: F, registerLingering: A, registerPassengers: A, registerBanish: F, registerPolymorph: F, registerPolymorphAgain: F, registerSelfAreas: A, registerZones: A, registerGrapple: A, registerProne: A, registerSharedSpace: A,
  registerStabilize: A, registerHelp: A, registerHide: A, registerSearch: A, registerPassivePerception: A, registerEffects: A, registerAntimagic: A,
  registerAnimations: A, registerActivityChoice: A, registerCompact: A, registerChat: A,

  // Intégral : ce que déclare le contenu, objet par objet.
  registerPilot: F, registerLeash: F, registerReduction: F, registerCoven: F, registerRecast: F, registerProjectiles: F, registerMetamagic: F, registerFreeCast: F, registerCastOption: F, registerAtWillSpells: F,
  registerGates: F, registerPortent: F, registerDispel: F, registerContest: F, registerStorm: F, registerBursts: F, registerCoatings: F, registerGrants: F,
  registerFelled: F, registerWeaponFeed: F, registerWrath: F, registerBackfire: F, registerSpentEnchantments: F, registerProtection: F, registerAuras: F, registerEmanations: F, registerRegeneration: F, registerFortitude: F, registerDamageTraits: F, registerExtraTurns: F, registerDamageByCount: F, registerUseMarks: F, registerDrain: F,
  registerSpaceSharing: F, registerObjectPassage: E, registerEmpower: F, registerLifesteal: F, registerHpCost: F, registerDischarge: F, registerMastery: F, registerSneak: F, registerFighter: F, registerFeats: F, registerEffectWhile: F, registerSpeedGrants: F, registerPackOrigins: F, registerGrimoire: F, registerLeaves: F, registerUsesSpent: F, registerFlee: F, registerReactionLoss: F,
  registerMonk: F, registerPoleStrike: F, registerSmite: F, registerFollowUps: F, registerManeuverDice: F, registerRollBonus: F, registerNaturalOne: F, registerRise: F,
  registerAfterSneak: F, registerAfterCast: F, registerSpellSaveRules: F, registerAfterItem: F, registerOnSummon: F, registerAmmunitionHit: F, registerHpMoments: F, registerFearWindows: F, registerBloodiedWindows: F, registerFaerunF8AEndings: F, registerWeaponAbility: F, registerChosenResistance: F, registerCantrips: F, registerTemplateExpiry: F, registerEndings: F, registerTypedResistance: F, registerItemUsesSpent: F, registerActionEnd: F, registerBarbarian: F,
  registerSwallow: F, registerMount: F, registerFamiliars: F, registerBreaks: F, registerChosenOrigin: F, registerCure: F, registerBlink: F, registerWalls: F, registerWallSide: F, registerElevationSpells: F, registerPotions: F, registerPotionChoice: A, registerHitInstead: A, registerOil: F, registerScatter: F, registerFlammable: F,
  registerSkillAid: F, registerLights: F, registerWildShape: F, registerEnchant: F, registerTether: F, registerDefenses: F,
  registerSize: F, registerOrders: F, registerCompulsion: F, registerControl: F, registerCatalyst: F, registerVigor: F, registerCureUi: F, registerWallSideUi: F, registerKindleUi: F, registerStandingMasteryUi: F, registerSkillAidUi: F, registerBoons: F, registerTerror: F
});

/** Le niveau minimal d'une fonction (absente de la table : Intégral, par prudence). */
export function featureLevel(name) {
  return FEATURE_LEVELS[name] ?? F;
}
