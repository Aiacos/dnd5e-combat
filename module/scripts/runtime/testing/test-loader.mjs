/**
 * The connector's test functions (`api.mcp`), without shipping their code to every client at world start (wave C, 2026-12-08).
 *
 * `runtime/testing/testing*.mjs` (~2 800 lines) is test code: only the scenario runner calls it, through the connector's
 * `call-module-api`, on the GM client. The entry point no longer imports it; `api.mcp` holds one small stand-in per test
 * function, and the first call loads the test code with a dynamic `import()`, once per client. The connector awaits the
 * result, so a stand-in that answers with a promise is transparent to it. Once loaded, a stand-in calls the real function
 * directly and returns what it returns (a synchronous value stays synchronous for in-page callers).
 *
 * The connector reads `Object.keys(api.mcp)` before any call, so the names are listed here without loading the code;
 * `tests/load.test.mjs` keeps this list equal to `testApi` of `runtime/testing/testing.mjs`.
 */

/** When the engine's code was loaded in this client: changes at every reload (`api.mcp.status`, `tools/reload.mjs`). */
export const BOOTED_AT = Date.now();

/** The keys of `testApi` (runtime/testing/testing.mjs), in its order. */
export const TEST_NAMES = Object.freeze(["effectApplier", "combatOutcome", "rigD20", "summonBlocked", "gmQueue", "gmQueueForce",
  "gmQueueRoll", "gmQueueAnswer", "atCost", "barrier", "gmAlerts", "controls", "menu", "quickConditions", "wall", "wallSide", "cover",
  "coverPreview", "issues", "planning", "stormStrike", "storm", "placeRegionAt", "effectOrigins", "enchant", "overrideContent", "heal",
  "hurt", "rollSave", "rollCheck", "range", "rangeCheck", "naturalOne", "perf", "threats", "missedOpportunities", "attackReasons",
  "perceived", "inventory", "budget", "potionOptions", "identify", "verdict", "contentTable", "itemData", "stairs", "plan", "movement",
  "move", "windows", "closeWindow", "view", "reports", "rollCard", "status", "reload", "clickCard", "summonAt", "castFromBar",
  "summonCaptured", "owners", "makeScroll", "scrollReading", "hampered", "stats", "teleport", "teleportPick", "restoreItem", "runMacro",
  "saveChance", "portent", "transpose", "dash", "chatCards", "setting", "foreignSetting", "viewScene", "sequencer", "stairsAt",
  "takeStairs", "follow", "unfollow", "followState", "mount", "endings", "actionEnd", "use", "sheetUse", "familiar", "familiarPocket",
  "familiarRecall", "skillAids", "skillAid", "animations", "toggleLight", "hood", "removeItemEffect", "lightState", "advanceTime",
  "longRest", "shortRest", "clock", "door", "lock", "diagnosticScan", "diagnosticRepair", "diagnosticBackups", "diagnosticRestore",
  "diagnosticForget", "diagnosticGuardTrial", "factions", "sees", "stealth", "scatter", "flammable", "climb", "climbState", "climbHolds", "climbToward",
  "climbCeiling", "climbDown", "reachCheck", "dropDown", "rawMove", "jump", "hoist", "grab", "ready", "burning", "masteries",
  "masteryWindow", "etherealWalls", "flight", "groupRoll", "groupRollState", "groupRollBreakdown", "groupRollForce", "groupRollMode",
  "placeMenu", "settingsChanged", "placeItemEffect", "concentrate", "upkeep", "stand", "rangedPlacement", "aimCone", "chainCheck", "tokenLight",
  "damageTypes", "fortified", "catalyst", "grappleState", "attacksThisTurn", "waits", "awaiting", "forcePlayerWait", "pickTargets",
  "castPicked", "debugThrow", "debugReport", "debugClear", "debugVerbose", "connectionTest", "visionMatrix", "screenHere", "setOwners",
  "sightIssues", "screenAfterUpdate", "controlToken", "sceneBright", "settingsTransfer"]);

let loaded = null;
let loading = null;

/**
 * Loads the test code once in this client (dynamic import of runtime/testing/testing.mjs) → its `testApi`. A failed load is not kept:
 * the next call tries again.
 * @returns {Promise<object>}
 */
export function loadTestApi() {
  if ( loaded ) return Promise.resolve(loaded);
  loading ??= import("./testing.mjs").then(module => (loaded = module.testApi), err => { loading = null; throw err; });
  return loading;
}

/** Whether the test code is already loaded in this client. */
export const testApiLoaded = () => loaded !== null;

/** The stand-in of one test function: loads the test code on first use, then calls the real function. */
const standIn = name => (...args) => (loaded ? loaded[name](...args) : loadTestApi().then(api => api[name](...args)));

/** `api.mcp` minus the engine's own inline entries: one stand-in per test function. */
export const lazyTestApi = Object.freeze(Object.fromEntries(TEST_NAMES.map(name => [name, standIn(name)])));
