/**
 * Loading the whole module outside Foundry, with fake globals: catches a broken import or
 * export (what the core tests do not see), and checks the router contract —
 * a single listener per Foundry hook, whatever the number of registered features.
 */
import { describe, it, expect, beforeAll } from "vitest";

const hooks = {};
const once = {};
const api = {};

// Load timeout: importing the ~510 module files takes 5 to 7 s alone, but 11 to 13 s in the full `npm test` pass on a
// 16-core Windows PC (measured on 2026-11-11), because the other test files occupy all the cores at the same time —
// hence the systematic failure with the default 10 s timeout. 60 s leaves a margin of nearly five times the worst
// measurement. Same timeout in `reference.test.mjs`, which loads the same module.
const LOAD_TIMEOUT = 60000;

beforeAll(async () => {
  const same = fn => fn;
  globalThis.Hooks = { on: (h, f) => (hooks[h] ??= []).push(f), once: (h, f) => (once[h] ??= []).push(f), callAll() {} };
  globalThis.foundry = { utils: { throttle: same, debounce: same, isNewerVersion: () => false } };
  globalThis.game = {
    modules: { get: id => (id === "dnd5e-combat" ? api : null) },
    system: { version: "6.0.3" }, settings: { register() {}, get() { return undefined; } }, users: {}
  };
  globalThis.CONFIG = { queries: {}, DND5E: { statusEffects: {} } };
  await import("../module/scripts/dnd5e-combat.mjs");
  once.init.forEach(fn => fn());
}, LOAD_TIMEOUT);

describe("loading of the module", () => {
  it("loads and activates without Midi-QOL", () => {
    expect(api.api.active).toBe(true);
    expect(api.api.reason).toBe(null);
  });

  it("exposes its test functions to the connector under api.mcp (call-module-api), and only them", () => {
    expect(Object.keys(api.api.mcp).sort()).toEqual(["actionEnd", "advanceTime", "aimCone", "animations", "atCost", "attackReasons", "attacksThisTurn", "awaiting", "barrier", "budget", "burning", "castFromBar", "castPicked", "catalyst",
      "chainCheck", "chatCards", "clickCard", "climb", "climbCeiling", "climbDown", "climbHolds", "climbState", "climbToward", "clock", "closeWindow", "combatOutcome", "concentrate", "connectionTest", "contentTable", "controlToken", "controls",
      "cover", "coverPreview", "damageTypes", "dash", "debugClear", "debugReport", "debugThrow", "debugVerbose", "diagnosticBackups", "diagnosticForget", "diagnosticGuardTrial", "diagnosticRepair", "diagnosticRestore", "diagnosticScan",
      "door", "dropDown", "effectApplier", "effectOrigins", "enchant", "endings", "etherealWalls", "factions", "familiar", "familiarPocket", "familiarRecall",
      "flammable", "flight", "follow", "followState", "forcePlayerWait", "foreignSetting", "fortified", "gmAlerts", "gmQueue", "gmQueueAnswer", "gmQueueForce", "gmQueueRoll", "grab", "grappleState", "groupRoll", "groupRollBreakdown", "groupRollForce", "groupRollMode", "groupRollState", "hampered", "heal", "hoist", "hood", "hurt", "identify", "inventory", "issues", "itemData", "jump",
      "lightState", "lock", "longRest", "makeScroll", "masteries", "masteryWindow", "menu", "missedOpportunities", "mount", "move", "movement", "naturalOne", "overrideContent", "owners", "perceived", "perf", "pickTargets", "placeItemEffect", "placeMenu", "placeRegionAt",
      "plan", "planning", "portent", "potionOptions", "quickConditions", "range", "rangeCheck", "rangedPlacement", "rawMove", "reachCheck", "ready", "reload", "removeItemEffect", "reports", "restoreItem", "rigD20", "rollCard",
      "rollCheck", "rollSave", "runMacro", "saveChance", "scatter", "sceneBright", "screenAfterUpdate", "screenHere", "scrollReading", "sees", "sequencer", "setOwners", "setting", "settingsChanged", "settingsTransfer", "sheetUse", "shortRest", "sightIssues", "skillAid", "skillAids",
      "stairs", "stairsAt", "stand", "stats", "status", "stealth", "storm", "stormStrike", "summonAlert", "summonAt", "summonBlocked", "summonCaptured", "takeStairs", "teleport",
      "teleportPick", "threats", "timer", "timers", "toggleLight", "tokenLight", "transpose", "unfollow", "upkeep", "use", "verdict", "view", "viewScene", "visionMatrix", "waits", "wall", "wallSide", "windows"]);
    expect(Object.isFrozen(api.api.mcp)).toBe(true);
  });

  // Wave C (2026-12-08): the test code is not shipped to every client at world start; api.mcp holds stand-ins that load it on
  // the first call (runtime/testing/test-loader.mjs).
  it("loads runtime/testing/testing*.mjs only on the first api.mcp call, never from the entry point", async () => {
    const { readdirSync, readFileSync } = await import("node:fs");
    const { join, relative } = await import("node:path");
    const root = join(import.meta.dirname, "..", "module", "scripts");
    const walk = dir => readdirSync(dir, { withFileTypes: true }).flatMap(e => (e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)]));
    const static_ = /(?:^|\n)\s*(?:import|export)\s[^;]*?from\s*["'][^"']*\/testing(?:-[a-z]+)?\.mjs["']/;
    const offenders = walk(root).filter(f => f.endsWith(".mjs"))
      .filter(f => !/[\\/]runtime[\\/]testing[\\/]testing(?:-[a-z]+)?\.mjs$/.test(f))
      .filter(f => static_.test(readFileSync(f, "utf8")))
      .map(f => relative(root, f).split("\\").join("/"));
    expect(offenders, "only runtime/testing/testing*.mjs import each other statically; the rest goes through runtime/testing/test-loader.mjs").toEqual([]);
    const loader = await import("../module/scripts/runtime/testing/test-loader.mjs");
    expect(loader.testApiLoaded()).toBe(false);
  });

  it("lists in test-loader.mjs exactly the test functions of runtime/testing/testing.mjs, and a stand-in reaches the real one", async () => {
    const loader = await import("../module/scripts/runtime/testing/test-loader.mjs");
    const testApi = await loader.loadTestApi();
    expect([...loader.TEST_NAMES]).toEqual(Object.keys(testApi));
    expect(loader.testApiLoaded()).toBe(true);
    // `planning` reads the canvas: through the stand-in, the real function runs (same answer as a direct call).
    globalThis.canvas = { scene: null };
    let direct, through;
    try { direct = testApi.planning(); } catch(err) { direct = err.message; }
    try { through = await api.api.mcp.planning(); } catch(err) { through = err.message; }
    expect(through).toEqual(direct);
    delete globalThis.canvas;
  });

  it("§196: publishes climbing (api.climb) and the three-dimensional gap (api.gap) for the neighbors", () => {
    expect(Object.keys(api.api.climb).sort()).toEqual(["ceiling", "down", "drop", "edges", "enabled", "entries", "grab", "holds", "run", "setEnabled", "state", "toward", "up"]);
    expect(Object.isFrozen(api.api.climb)).toBe(true);
    expect(typeof api.api.gap).toBe("function");
    expect(api.api.gap(null, null)).toBe(null);
    expect(api.api.climb.state(null)).toBe(null);
    expect(api.api.climb.holds(null, { i: 0, j: 0 })).toBe(true);
  });

  it("hooks only one listener per Foundry hook", () => {
    for ( const [hook, listeners] of Object.entries(hooks) ) expect(listeners, hook).toHaveLength(1);
  });

  it("no feature registers through Hooks.once: only the entry point (one listener per hook)", () => {
    for ( const [hook, listeners] of Object.entries(once) ) expect(listeners, hook).toHaveLength(1);
  });

  it("calls createChatMessage's registrants in the intended order: resolution first", () => {
    expect(api.api.routes().createChatMessage.map(r => r.label)).toEqual([
      "resolution interrupted", "concentration: processing interrupted", "pool: recharge not written", "targets released", "Flurry of Blows: targeting not opened",
      "budget: spending not recorded", "Dispel Magic: nothing dispelled", "trace or mark not handled", "manual roll mode: GM not told", "caster effects not placed", "granted activity not given", "backfire: explosion chance not rolled", "spent enchantment not removed", "weapon mastery: mark not used up", "maneuver: Bait and Switch or Commander's Strike not played", "Heroic Inspiration not given by the activity", "Heroic Inspiration not offered on Initiative", "Initiative d20 not rerolled", "after casting one's own spell: nothing offered", "cast option: uses, effects or mark not applied", "after the use of an item: nothing offered", "effect end when the caster targets another creature: not judged", "Rage: upkeep not recorded", "swallow / engulf: action not tracked", "GM queue: not refreshed (new message)", "fall damage not applied", "Ready: \"attacks / casts a spell\" trigger not checked", "effect ending on the caster's action not removed", "help", "group roll: result not processed", "group roll: Luck Point not given back", "tether: not recorded", "single card: roll not folded", "GM alert: not posted", "HP cost: not paid", "GM alert: banner not shown", "chat log purge", "visual feedback: effect ending", "group roll: tracker not opened"
    ]);
  });

  it("the \"without DAS\" marking (§395), the reroll (§16.21), then aiming (ui), use without a window (§68), Metamagic, legality (runtime), the gates, on dnd5e.preUseActivity", () => {
    expect(api.api.routes()["dnd5e.preUseActivity"].map(r => r.label)).toEqual([
      "without DAS: usage not marked", "correction: quiet zone not marked", "use lifecycle: begin not published", "recast of a lasting spell", "Polymorph: form asked again", "teleportation: aim before the jump not set aside", "targeting: target expected", "projectiles: one per target, the rest chained", "use without dialog", "area placed first: use not suspended", "metamagic: spell not modified", "at-will spell: slot not lifted", "free cast: spell not modified", "cast option: spell not modified", "healing potion: Bonus Action or action not chosen", "worn form lock: attempt not punished", "Pole Strike: weapon not chosen", "hitInstead: damage or sibling activity not chosen", "use lock: second use not held (#418)", "use legality", "gates: Sanctuary, Counterspell, pre-attack reactions, Portent", "summon on targets: neighbours asked", "Ritual: cast without a spell slot", "self area: without the \"Place Template\" box", "Sneak Attack: item activity not redirected", "Use Magic Device: charges not noted", "chosen Resistance not asked", "Reckless Attack: prompt",
      "swallow: Bite not refused", "potion: concentration not removed", "ground item: area placed on use, copy kept", "light object: placed on cast", "light source: dnd5e consumption not skipped"
    ]);
  });

  it("declares the system's and core's `pre…` hooks cancelable, `dnd5e.teleport`, `dnd5e.createMeasuredTemplate` (§190) and `dropCanvasData` (called by Hooks.call, board.mjs:2490), and only those", () => {
    // #363: `dnd5e.rollDeathSaveV2` is called with Hooks.call too (documents/actor/actor.mjs, `rollDeathSave`): a result made void by a healing.
    // `dnd5e.postDeathSaveRollConfiguration` too (dice/basic-roll.mjs, `buildConfigure`): a roll window answered once the save was made.
    const cancellable = Object.entries(api.api.routes()).filter(([, rs]) => rs.some(r => r.cancellable)).map(([h]) => h).sort();
    expect(cancellable).toEqual(["dnd5e.createMeasuredTemplate", "dnd5e.postAttackRollConfiguration", "dnd5e.postDamageRollConfiguration", "dnd5e.postDeathSaveRollConfiguration", "dnd5e.preActivityConsumption", "dnd5e.preApplyEnchantment", "dnd5e.preCalculateDamage", "dnd5e.preCombatRecovery", "dnd5e.preCreateMeasuredTemplate", "dnd5e.preDisplayCardV2", "dnd5e.preEndConcentration", "dnd5e.preRollAbilityCheckV2", "dnd5e.preRollAttackV2", "dnd5e.preRollConcentrationV2", "dnd5e.preRollDamageV2", "dnd5e.preRollDeathSaveV2", "dnd5e.preRollHitDieV2", "dnd5e.preRollSavingThrowV2", "dnd5e.preRollSkillV2", "dnd5e.preRollToolCheckV2", "dnd5e.preSummon", "dnd5e.preUseActivity", "dnd5e.rollDeathSaveV2", "dnd5e.teleport", "dropCanvasData", "preCreateActiveEffect", "preCreateCombatant", "preCreateItem", "preMoveToken", "preUpdateActiveEffect", "preUpdateActor", "preUpdateCombat", "preUpdateItem", "preUpdateToken", "preUpdateWall"]);
  });

  it("registers cross-client requests", () => {
    expect(Object.keys(CONFIG.queries).sort()).toEqual([
      "dnd5e-combat.actionEnd", "dnd5e-combat.afterItem", "dnd5e-combat.allocation", "dnd5e-combat.allyReaction", "dnd5e-combat.awaiting", "dnd5e-combat.catalyst", "dnd5e-combat.choice", "dnd5e-combat.climbCheck", "dnd5e-combat.concentration", "dnd5e-combat.connectionConsent", "dnd5e-combat.connectionPing", "dnd5e-combat.connectionProbe", "dnd5e-combat.contest", "dnd5e-combat.contestWin", "dnd5e-combat.criticalTable", "dnd5e-combat.cure", "dnd5e-combat.damageParts", "dnd5e-combat.deathSave", "dnd5e-combat.debug", "dnd5e-combat.debugVerbose", "dnd5e-combat.dismissSummon", "dnd5e-combat.doorLock", "dnd5e-combat.emptyConcentration", "dnd5e-combat.enchant", "dnd5e-combat.extinguish", "dnd5e-combat.extraTurn", "dnd5e-combat.familiarPocket", "dnd5e-combat.familiarRecall", "dnd5e-combat.flipWallSide", "dnd5e-combat.forceWindows", "dnd5e-combat.formLock", "dnd5e-combat.gmAlert", "dnd5e-combat.groupRoll", "dnd5e-combat.heroic", "dnd5e-combat.ignite", "dnd5e-combat.improvised", "dnd5e-combat.legendaryHold", "dnd5e-combat.masteryWindow", "dnd5e-combat.mount", "dnd5e-combat.moveZone", "dnd5e-combat.nearSpace", "dnd5e-combat.notice", "dnd5e-combat.opportunity", "dnd5e-combat.pickUp", "dnd5e-combat.polymorphAgain", "dnd5e-combat.polymorphForm", "dnd5e-combat.portent", "dnd5e-combat.reaction", "dnd5e-combat.restSummons", "dnd5e-combat.revertForm", "dnd5e-combat.revertShape", "dnd5e-combat.rollSave", "dnd5e-combat.search", "dnd5e-combat.searchDie", "dnd5e-combat.setTargets", "dnd5e-combat.skillAid", "dnd5e-combat.stabilize", "dnd5e-combat.successAtCost", "dnd5e-combat.successAtCostMark", "dnd5e-combat.teleportPassengers", "dnd5e-combat.timer", "dnd5e-combat.toppleSave", "dnd5e-combat.transform", "dnd5e-combat.wake", "dnd5e-combat.wasteUse", "dnd5e-combat.zoneChoice"
    ]);
  });
});
