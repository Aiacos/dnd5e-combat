/**
 * #363: in which order `requestSaves` (adapter/rolls/saves.mjs) asks when the GM's rolls open a window: every player at once, then the
 * GM's windows one after the other. What surrounds it (item content, Portent, metamagic, windows, the query to a player) is stood in for.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

const log = [];
let answers = [];   // the GM's windows open and not answered yet

vi.mock("../module/scripts/adapter/content/content.mjs", async orig => ({ ...(await orig()), contentOf: () => ({ entry: null }), identifierOf: () => ({ id: null }), castItemOf: () => null }));
vi.mock("../module/scripts/adapter/engine/facts.mjs", async orig => ({ ...(await orig()), creatureTypeOf: () => "beast" }));
vi.mock("../module/scripts/adapter/attack/grapple-rules.mjs", async orig => ({ ...(await orig()), inescapableFor: async () => false }));
vi.mock("../module/scripts/adapter/characters/metamagic.mjs", async orig => ({ ...(await orig()), usageMetamagic: () => [] }));
vi.mock("../module/scripts/adapter/characters/portent.mjs", async orig => ({ ...(await orig()), foretellFor: async () => null }));
vi.mock("../module/scripts/adapter/spells/concentration.mjs", async orig => ({ ...(await orig()), rollerFor: actor => actor.player ?? null }));
vi.mock("../module/scripts/adapter/rolls/save-against.mjs", async orig => ({ ...(await orig()), saveDisadvantageAgainst: () => null }));
vi.mock("../module/scripts/adapter/table/player-wait.mjs", async orig => ({
  ...(await orig()), waitLabel: () => "",
  queryPlayer: async (user, name, { ability }) => { log.push(`asks ${user.id}: ${ability}`); return user.rolls; }
}));
vi.mock("../module/scripts/adapter/table/dialogs.mjs", async orig => ({
  ...(await orig()),
  timedWait: async (config, { awaiting }) => { log.push(`choice for ${awaiting.actor.name}`); return awaiting.actor.picks; },
  rollInWindow: async (actor, roll) => { log.push(`window ${actor.name}`); await new Promise(resolve => answers.push(resolve)); return roll(true); }
}));

const { requestSaves } = await import("../module/scripts/adapter/rolls/saves.mjs");

const tokens = new Map();
const creature = (name, { player=null, best="wis", picks=null }={}) => {
  const actor = { name, uuid: `Actor.${name}`, player, picks, items: [], effects: [], flags: {}, statuses: new Set(), getFlag: () => null,
    system: { abilities: { str: { save: { value: best === "str" ? 5 : 0 } }, dex: { save: { value: best === "dex" ? 5 : 0 } }, wis: { save: { value: 0 } } } },
    rollSavingThrow: async (config, { configure }) => { log.push(`${name} rolls ${config.ability}${configure ? " in the window" : ""}`); return [{}]; } };
  tokens.set(name, { uuid: name, name, actor, parent: null });
  return { token: name, actor: actor.uuid };
};
const activity = { uuid: "act", type: "save", save: {}, messageSources: {}, getRollData: () => ({}), effects: [], actor: null,
  item: { name: "Bane", type: "spell", system: { properties: new Set() } } };
const usage = { id: "usage", speaker: {}, getFlag: () => null, getAssociatedActivity: () => activity };
const settle = () => new Promise(resolve => setTimeout(resolve, 5));

beforeEach(() => {
  log.length = 0;
  answers = [];
  tokens.clear();
  vi.spyOn(console, "log").mockImplementation(() => {});
  globalThis.fromUuid = async uuid => tokens.get(uuid) ?? null;
  globalThis.fromUuidSync = uuid => tokens.get(uuid) ?? null;
  globalThis.game = { users: new Map([["ann", { id: "ann", rolls: true }], ["bob", { id: "bob", rolls: false }]]), i18n: { format: k => k, localize: k => k } };
  globalThis.CONFIG = { DND5E: { abilities: {} }, Dice: { BasicRoll: { constructParts: () => ({ parts: [], data: {} }), replaceFormulaData: formula => formula } } };
  globalThis.ChatMessage = { getSpeaker: () => ({}), implementation: { create: async ({ system }) => { log.push(`request card: ${system.targets.map(t => t.user)}`); } } };
});

describe("saves asked of the GM, with connected players among the targets (#363)", () => {
  const save = { ability: "wis", dc: 13 };

  it("a player listed after the GM's creatures is asked at once; the GM's windows follow, one after the other", async () => {
    const targets = [creature("Bear A"), creature("Bear B"), creature("Mage", { player: "ann" })];
    const done = requestSaves(usage, save, targets, { askRolls: true });
    await settle();
    expect(log).toEqual(["asks ann: wis", "window Bear A"]);
    answers.shift()();
    await settle();
    expect(log.slice(2)).toEqual(["Bear A rolls wis in the window", "window Bear B"]);
    answers.shift()();
    await done;
    expect(log.slice(4)).toEqual(["Bear B rolls wis in the window"]);
  });

  it("a player who closes their window gets the request card without waiting for the GM's answers", async () => {
    const done = requestSaves(usage, save, [creature("Bear A"), creature("Mage", { player: "bob" })], { askRolls: true });
    await settle();
    expect(log).toEqual(["asks bob: wis", "window Bear A", "request card: bob"]);
    answers.shift()();
    await done;
  });

  it("each creature keeps its own ability, its best one or the one the GM picks before its window", async () => {
    const either = { ability: "str", abilities: ["str", "dex"], dc: 13 };
    const targets = () => [creature("Ogre", { best: "str", picks: "dex" }), creature("Cat", { best: "dex", picks: "str" })];
    for ( const [askGM, expected] of [
      [false, ["window Ogre", "Ogre rolls str in the window", "window Cat", "Cat rolls dex in the window"]],
      [true, ["choice for Ogre", "window Ogre", "Ogre rolls dex in the window", "choice for Cat", "window Cat", "Cat rolls str in the window"]]
    ] ) {
      log.length = 0;
      const done = requestSaves(usage, either, targets(), { askRolls: true, askGM });
      for ( let i = 0; i < 2; i++ ) { await settle(); answers.shift()(); }
      await done;
      expect(log).toEqual(expected);
    }
  });

  it("opposite: switch on, the GM's creatures roll at once, without a window, in the order of the targets", async () => {
    await requestSaves(usage, save, [creature("Bear A"), creature("Mage", { player: "ann" }), creature("Bear B")], {});
    expect(log).toEqual(["Bear A rolls wis", "asks ann: wis", "Bear B rolls wis"]);
  });
});
