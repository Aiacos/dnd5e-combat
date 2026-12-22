/**
 * The simple view of the DAS settings window (issue #386, study `tri-demandes/REGLAGES-386-ETUDE.md`, validated by the user on
 * 2026-12-13): every setting the window shows has one class — simple, advanced or house rule. Two switches at the top of the window,
 * "Advanced" and "House rules", each the viewing user's own, reveal the advanced and the house-rule settings; with both off only the
 * simple ones show. Hiding a setting never changes its value; the search always finds every setting, hidden ones included.
 *
 * A module declares its advanced and house-rule settings (`advanced`, `houseRules` of `api.settings.registerWindow`); a setting it
 * does not list is simple, so nothing disappears by omission. The Core's own lists are below.
 *
 * Pure: no dependency on Foundry.
 */

import { offeredControls } from "../table/hud-controls.mjs";

/** The three classes, from the most shown to the most hidden. */
export const CLASSES = Object.freeze(["simple", "advanced", "house"]);

/**
 * The Core's advanced settings: fine tuning, display details, per-case choices, menu entries and buttons, compatibility,
 * performance, debugging. `npcBasicActions` (#420, its own branch) is classed ahead of its merge.
 */
export const CORE_ADVANCED = Object.freeze([
  // General
  "etherealPlane", "provideBasicActions", "npcBasicActions", "autoTranslate", "dataFixes", "groupRollSeconds", "inlineChecksEngine",
  "combatLaunchButton", "sidebarButton", "effectApplierMenu",
  // Combat rules
  "skipDefeatedNpcs", "aurasOnlyInCombat", "zoneChoice", "areaVisibility", "npcSaveChoice", "legendaryResistance", "npcChoices", "portent",
  "combatWindowSeconds", "masteryRules", "sneakAttackMode", "savageAttackerMode", "nonLethalMenu", "endUnaffected", "somaticHands",
  // Movement
  "climbSystemButton", "altitude", "autoFall", "highJumpMenu", "volumes", "pathPreview", "teleportPlanning", "allySpaceOutOfCombat", "grateWalls",
  // Vision and stealth
  "passivePerception", "twilightDarkness", "unconsciousSenses", "anonymousLocated", "visionCones", "coneAngles", "surpriseFromStealth",
  "factionRules", "factionIcons", "lightIndicator",
  // Mouse and targeting
  "targetingMode", "fastAttack", "ammoPrompt", "releaseTargets", "situationalCursor", "targetingBanner", "closeSheetOnUse",
  "coverPreview", "attackLine", "attackLineMelee", "attackLineCurve", "attackLinePulse",
  // Context menu (#460): the switch of the Token HUD column stays simple, the choice of its controls is advanced (defaults chosen); the
  // portraits of stacked elements (MNU-108) are on by default, their switch is fine tuning
  ...offeredControls().map(c => c.setting), "createOnCanvasButton", "menuPortraits",
  // Chat and feedback
  "chatLight", "chatRows", "chatPurgeMax", "chatPurgeKeep", "syncAnimations", "animationWait", "gmAlertBanner", "gmAlertSeconds",
  "forcedAlerts", "overrideVisibility",
  // Floating texts
  "floatSounds", "floatSoundVolume", "floatDuration", "floatSpacing", "floatDistance", "floatDirection", "floatScale", "floatDice",
  "floatIcons", "floatAttacks", "floatHits", "floatAdvantage", "floatSaves", "floatChecks", "floatCover", "floatReactions",
  "floatStrikes", "floatEffects", "floatResources", "floatPrompts", "floatInitiative", "floatHpGmSilent", "timerHideSeconds",
  "awaitingShow", "awaitingGm", "awaitingHide",
  // Advanced
  "perfWarnMs", "automationBadges", "debugCapture", "debugAllModules", "debugNotify", "debugMenu", "connectionTest"
]);

/**
 * The Core's house rules: their non-default value adds or changes a rule the book does not have (variants, optional rules of a
 * Dungeon Master's Guide), with the options that only matter when they are on. A house rule defaults to the book's rule.
 */
export const CORE_HOUSE_RULES = Object.freeze([
  "coverProne", "flanking", "flankingSide", "flankingConga", "critMargin", "criticalMode", "criticalTable", "criticalNpc", "fumbleMode",
  "fumbleTable", "fumbleNpc", "successAtCost", "successAtCostHold", "potionHealing", "climbRules", "fireSpread", "lockFailure",
  "hearingRange"
]);

/**
 * #425: the Core's client settings that only matter to a GM (GM alerts, automation badges): the settings window never shows them to a
 * player, in a tab, in the search or in the hidden-changed reminder. A neighbour declares its own through `registerWindow({ gmOnly })`.
 */
export const CORE_GM_ONLY = Object.freeze(["gmAlertBanner", "gmAlertSeconds", "automationBadges",
  // #460, MNU-51: the Token HUD column's boxes for a GM's controls (scene level, lock, visibility), as in the Token HUD.
  ...offeredControls().filter(c => c.gm).map(c => c.setting)]);

/**
 * #425: may this viewer see a setting's row? A world setting needs the right to change world settings; a module's « GM only » key
 * needs a GM. Pure.
 * @param {string} key
 * @param {{scope: string, gmOnly?: string[], isGM: boolean, canEditWorld: boolean}} viewer
 */
export function visibleTo(key, { scope, gmOnly=[], isGM, canEditWorld }) {
  return ((scope !== "world") || canEditWorld) && (isGM || !gmOnly.includes(key));
}

/**
 * A setting's class for a module's lists (`{ advanced, houseRules }`): "house", "advanced", else "simple".
 * @param {string} key
 * @param {{advanced?: string[], houseRules?: string[]}} [lists]
 */
export function classOf(key, { advanced=[], houseRules=[] }={}) {
  if ( houseRules.includes(key) ) return "house";
  if ( advanced.includes(key) ) return "advanced";
  return "simple";
}

/**
 * Is a setting of this class shown with these switches? Simple always; advanced with "Advanced"; house rules with "House rules".
 * @param {string} cls
 * @param {{advanced?: boolean, house?: boolean}} [view]
 */
export function shownWith(cls, { advanced=false, house=false }={}) {
  if ( cls === "advanced" ) return !!advanced;
  if ( cls === "house" ) return !!house;
  return true;
}

/**
 * The problems of a module's two lists (empty = valid): each an array of setting keys, no key twice, none in both. Whether each key
 * is one of the module's settings is checked where the settings are known (the window, at declaration).
 * @param {{advanced?: unknown, houseRules?: unknown}} def
 * @returns {string[]}
 */
export function classProblems(def) {
  const problems = [];
  const seen = new Set();
  for ( const field of ["advanced", "houseRules"] ) {
    const list = def?.[field];
    if ( list === undefined ) continue;
    if ( !Array.isArray(list) || list.some(k => (typeof k !== "string") || !k) ) {
      problems.push(`${field}: array of setting keys expected`);
      continue;
    }
    for ( const key of list ) {
      if ( seen.has(key) ) problems.push(`${field}: "${key}" listed twice`);
      seen.add(key);
    }
  }
  // #425: `gmOnly` is a separate list (a GM-only key may also be advanced).
  const gm = def?.gmOnly;
  if ( (gm !== undefined) && (!Array.isArray(gm) || gm.some(k => (typeof k !== "string") || !k)) ) problems.push("gmOnly: array of setting keys expected");
  return problems;
}

/**
 * An option is never simpler than its rule: in a tab's groups, each `sub` option has its rule's class, or its rule is simple. An
 * option shown while its rule is hidden would be greyed with no rule above it. Returns the offending `option → rule` pairs.
 * @param {Array<{groups?: Array<{sub?: object}>}>} tabs
 * @param {{advanced?: string[], houseRules?: string[]}} lists
 * @returns {string[]}
 */
export function optionProblems(tabs, lists) {
  const problems = [];
  for ( const tab of tabs ?? [] ) for ( const group of tab.groups ?? [] ) {
    for ( const [key, rule] of Object.entries(group.sub ?? {}) ) {
      const parent = classOf(rule.parent, lists);
      if ( (parent !== "simple") && (classOf(key, lists) !== parent) ) problems.push(`${key} → ${rule.parent}`);
    }
  }
  return problems;
}

/**
 * The hidden settings whose value is not their default, among `rows` (`[{ cls, value, default }]`, the value pending a save
 * included): what the window counts in its « N hidden settings changed » reminder.
 * @param {Array<{cls: string, value: unknown, default: unknown}>} rows
 * @param {{advanced?: boolean, house?: boolean}} view
 * @param {(a: unknown, b: unknown) => boolean} equals
 */
export function hiddenChanged(rows, view, equals) {
  return rows.filter(r => !shownWith(r.cls, view) && !equals(r.value, r.default));
}

/**
 * #424 A1: what « Save » does with each pending row. A row the tab's « defaults » button marked (`remove`) loses its stored value
 * when it has one, and is never written; any other row is written only when its value differs from the value read.
 * @param {Array<[string, unknown]>} pending           « module.key » → value waiting for the save
 * @param {Set<string>} remove                         rows marked « remove the stored value »
 * @param {{stored: (id: string) => boolean, read: (id: string) => unknown, equals: (a: unknown, b: unknown) => boolean}} io
 * @param {Set<string>} [keep]                       #424 A2: rows whose padlock closed (or whose value changed): stored even when
 *                                                    the value equals the one read, so a row with nothing stored keeps that value
 * @returns {Array<{id: string, action: "remove"|"write", value?: unknown}>}
 */
export function saveSteps(pending, remove, { stored, read, equals }, keep=new Set()) {
  const steps = [];
  for ( const [id, value] of pending ) {
    if ( remove.has(id) ) {
      if ( stored(id) ) steps.push({ id, action: "remove" });
    }
    else if ( !equals(value, read(id)) || (keep.has(id) && !stored(id)) ) steps.push({ id, action: "write", value });
  }
  return steps;
}
