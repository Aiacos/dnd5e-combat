/**
 * The mode of a Concentration save the engine rolls: the button dnd5e's window opens on, and the roll that leaves alone when the window
 * closes without an answer. The real hooks of runtime/characters/feats.mjs (Mage Slayer, Extended Spell) and the real callers of
 * adapter/spells/concentration.mjs; `rollConcentration` below copies what dnd5e 6.1.2 does of it (`Actor5e#rollConcentration`,
 * `D20Roll.applyKeybindings`, `D20RollConfigurationDialog#_prepareButtonsContext`, `BasicRoll.buildConfigure` for the hook that follows
 * the window).
 */
import { describe, it, expect, vi, beforeAll, beforeEach } from "vitest";

const routes = new Map();
vi.mock("../module/scripts/runtime/router.mjs", () => ({ route: (hook, fn) => routes.set(hook, fn) }));
vi.mock("../module/scripts/adapter/table/dialogs.mjs", async original => ({ ...(await original()),
  inLine: run => run(),
  closeRollDialogAfter: (actor, onTimeout) => { onTimeout(); return () => {}; },   // the delay always runs out: only an unanswered window sees it
  rollInWindow: async (actor, roll) => { const rolls = await roll(true); return rolls?.length ? rolls : roll(false); }
}));

let rollConcentration, handleConcentrationQuery, seen, answered;
beforeAll(async () => {
  globalThis.game = { user: { isGM: true }, messages: new Map(), settings: { register() {}, get: () => 0 }, i18n: { localize: k => k, format: k => k } };
  globalThis.Hooks = { on() {}, callAll() {} };
  globalThis.CONFIG = { queries: {}, DND5E: {} };
  globalThis.ChatMessage = class {};
  globalThis.ui = { notifications: { info() {} } };
  await import("../module/scripts/adapter/content/content.mjs");   // first: the import cycle of facts.mjs only resolves from there
  ({ rollConcentration, handleConcentrationQuery } = await import("../module/scripts/adapter/spells/concentration.mjs"));
  (await import("../module/scripts/runtime/characters/feats.mjs")).registerFeats();
}, 60000);
beforeEach(() => { seen = []; answered = true; });

const defaultButton = rolls => {
  const has = (mode, other) => rolls.some(({ options: o }) => o.advantageMode ? (o.advantageMode === (mode === "advantage" ? 1 : -1)) : (o[mode] && !o[other]));
  const advantage = has("advantage", "disadvantage"), disadvantage = has("disadvantage", "advantage");
  return (advantage && !disadvantage) ? "advantage" : (!advantage && disadvantage) ? "disadvantage" : "normal";
};

/**
 * A concentrating creature: `sheet`, the modes its sheet gives; `marked`, just hurt by a Mage Slayer; `extended`, an Extended Spell;
 * `hitAgain`, a Mage Slayer hurts it once more while its window is open.
 */
function creature({ sheet={}, marked=false, extended=false, hitAgain=false }={}) {
  const mark = () => ({ source: "Slayer", at: Date.now() });
  const flags = marked ? { concentrationBreaker: mark() } : {};
  const actor = { uuid: "Actor.a", name: "Caster", isOwner: true, concentration: { effects: new Set([1]) },
    effects: [{ statuses: new Set(["concentrating"]), getFlag: (_, key) => (key === "extendedSpell") && extended }],
    getFlag: (_, key) => flags[key], unsetFlag: async (_, key) => { delete flags[key]; },
    async rollConcentration(config, { configure }, message) {
      const process = { ...config, subject: actor, rolls: [{ parts: [], options: { ...sheet } }] };
      routes.get("dnd5e.preRollConcentrationV2")(process, { configure }, message);
      for ( const { options } of process.rolls ) options.advantageMode =
        Number(!!(options.advantage || process.advantage)) - Number(!!(options.disadvantage || process.disadvantage));
      seen.push({ window: configure, mode: process.rolls[0].options.advantageMode, ...(configure ? { opens: defaultButton(process.rolls) } : {}) });
      if ( configure && hitAgain ) { hitAgain = false; flags.concentrationBreaker = mark(); }
      const rolls = (configure && !answered) ? [] : [{}];
      routes.get("dnd5e.postConcentrationRollConfiguration")?.(rolls, process, { configure }, message);
      return rolls.length ? rolls : null;
    } };
  return actor;
}
let cards = 0;   // each request has its own card
const byGM = (actor, card=`card-${++cards}`) => rollConcentration({ actor, dc: 10 }, card, { ask: true });
const byPlayer = (actor, card=`card-${++cards}`) => { globalThis.fromUuid = async () => actor; return handleConcentrationQuery({ actor: actor.uuid, dc: 10, prompt: card }); };

describe.each([["the GM's window", byGM], ["the player's window", byPlayer]])("a Concentration save, %s", (_, ask) => {
  const opens = async options => { await ask(creature(options)); return seen; };

  it("Advantage from the sheet and Disadvantage from the engine: Normal", async () => {
    expect(await opens({ sheet: { advantage: true }, marked: true })).toEqual([{ window: true, mode: 0, opens: "normal" }]);
  });

  it("Disadvantage from the sheet and Advantage from the engine: Normal", async () => {
    expect(await opens({ sheet: { disadvantage: true }, extended: true })).toEqual([{ window: true, mode: 0, opens: "normal" }]);
  });

  it.each([
    [{ sheet: { advantage: true } }, "advantage", 1], [{ sheet: { disadvantage: true } }, "disadvantage", -1],
    [{ extended: true }, "advantage", 1], [{ marked: true }, "disadvantage", -1], [{}, "normal", 0]
  ])("one side alone is kept: %j opens on %s", async (options, button, mode) => {
    expect(await opens(options)).toEqual([{ window: true, mode, opens: button }]);
  });

  it("no answer: the roll that leaves alone has the mode the window had", async () => {
    answered = false;
    for ( const [options, mode] of [[{ marked: true }, -1], [{ sheet: { advantage: true }, marked: true }, 0], [{ extended: true }, 1]] ) {
      seen = [];
      expect((await opens(options)).map(r => r.mode)).toEqual([mode, mode]);
    }
  });

  it("the mark holds for one save only: the next request has none", async () => {
    const actor = creature({ marked: true });
    await ask(actor);
    await rollConcentration({ actor, dc: 10 }, "next-card");
    expect(seen.map(r => r.mode)).toEqual([-1, 0]);
  });

  it("no answer, and a Mage Slayer's hit while the window was open: that mark is for the next save, not for the roll that leaves alone", async () => {
    answered = false;
    const actor = creature({ hitAgain: true });
    await ask(actor);
    await ask(actor);
    expect(seen.map(r => r.mode)).toEqual([0, 0, -1, -1]);
  });

  it("an answered window is forgotten: a later roll of the same request has no Disadvantage left", async () => {
    const actor = creature({ marked: true });
    const card = `card-${++cards}`;
    await ask(actor, card);
    await ask(actor, card);
    expect(seen.map(r => r.mode)).toEqual([-1, 0]);
  });
});
