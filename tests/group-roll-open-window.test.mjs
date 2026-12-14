import { describe, it, expect, vi, beforeAll, beforeEach } from "vitest";

/**
 * A requested roll on the player's client, dnd5e's own window (no neighbour takes the request): the roll arrives from elsewhere (the GM
 * rolls for the player) while the window is only open → the window closes; once it is validated, the dice are leaving → nothing is
 * closed. The real runtime/rolls/group-roll.mjs runs; Foundry, the router and the closing of dnd5e's window are stood in for.
 */
const routes = new Map();
const closed = [];
vi.mock("../module/scripts/runtime/router.mjs", () => ({ route: (hook, fn) => routes.set(hook, fn) }));
vi.mock("../module/scripts/adapter/table/awaiting.mjs", async original => ({ ...(await original()), markAwaiting: () => () => {} }));
vi.mock("../module/scripts/adapter/table/dialogs.mjs", async original => ({ ...(await original()),
  closeRollDialogAfter: (actor, onTimeout, seconds) => { if ( seconds === 0 ) closed.push(actor.name); return () => {}; } }));
vi.mock("../module/scripts/adapter/rolls/group-roll.mjs", async original => ({ ...(await original()),
  breakdownOf: () => [], systemModeOf: () => ({}), viewOf: () => null }));

let groupRoll;
beforeAll(async () => {
  globalThis.game = { user: { isGM: false }, messages: new Map(), settings: { register() {}, get: () => 0 }, i18n: { localize: k => k, format: k => k } };
  globalThis.ui = { notifications: { info() {} } };
  globalThis.Hooks = { callAll() {} };
  globalThis.CONFIG = { queries: {}, DND5E: {} };
  globalThis.ChatMessage = class {};
  await import("../module/scripts/adapter/content/content.mjs");   // first: the import cycle of facts.mjs only resolves from there
  groupRoll = await import("../module/scripts/runtime/rolls/group-roll.mjs");
  groupRoll.registerGroupRoll();
}, 60000);
beforeEach(() => { closed.length = 0; });

/** A request card for one character, whose dnd5e window stays open until `answer(rolls)`. */
async function openWindow(id) {
  const flags = { groupRoll: { type: "check", key: "wis", dc: 10 } };
  const card = { id, flags, getFlag: (scope, key) => flags[key], system: { targets: [{ actor: "Actor.mage", result: null }] } };
  let answer, data;
  const actor = { uuid: "Actor.mage", name: "Mage", items: [],
    rollAbilityCheck: (config, dialog, message) => { data = message; return new Promise(resolve => { answer = resolve; }); } };
  globalThis.game.messages = Object.assign(new Map([[id, card]]), { contents: [] });
  const ended = groupRoll.promptGroupRoll(card, actor);
  await vi.waitFor(() => expect(data).toBeTruthy());
  return {
    ended, answer,
    /** dnd5e's hook once its window is answered: the rolls, or none when it was closed. */
    configured: rolls => routes.get("dnd5e.postRollConfiguration")(rolls, {}, {}, data),
    /** The roll of this character reaches the card from another client, or the GM closes the request. */
    fromElsewhere: () => { card.system.targets[0].result = "gmRoll"; routes.get("updateChatMessage")(card); },
    closedByGM: () => { flags.groupRollClosed = true; routes.get("updateChatMessage")(card); }
  };
}

describe("a requested roll made elsewhere while dnd5e's window is on the player's screen", () => {
  it("the window is only open: it closes, nothing is rolled again", async () => {
    const w = await openWindow("c1");
    w.fromElsewhere();
    expect(closed).toEqual(["Mage"]);
    w.configured([]);
    w.answer([]);
    expect(await w.ended).toBe("rolled");
  });

  it("the GM closes the request: the open window closes too", async () => {
    const w = await openWindow("c2");
    w.closedByGM();
    expect(closed).toEqual(["Mage"]);
    w.answer([]);
    await w.ended;
  });

  it("opposite: the window is validated, the dice are leaving: nothing is closed", async () => {
    const w = await openWindow("c3");
    w.configured([{}]);
    w.fromElsewhere();
    expect(closed).toEqual([]);
    w.answer([{}]);
    expect(await w.ended).toBe("rolled");
  });

  it("opposite: another roll of the same player (no request) does not count as this one's dice", async () => {
    const w = await openWindow("c4");
    routes.get("dnd5e.postRollConfiguration")([{}], {}, {}, { data: { flags: {} } });
    routes.get("dnd5e.postRollConfiguration")([{}], {}, {}, undefined);
    w.fromElsewhere();
    expect(closed).toEqual(["Mage"]);
    w.answer([]);
    await w.ended;
  });
});
