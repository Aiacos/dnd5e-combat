/**
 * Whose modifier a requested saving throw adds: what `handleSaveQuery` hands to `actor.rollSavingThrow`. dnd5e copies the `data` of that
 * roll over the saver's own (`BasicRoll.mergeConfigs`), so the author's `mod` and `prof` must not be in it.
 */
import { describe, it, expect, vi, afterEach } from "vitest";

vi.mock("../module/scripts/adapter/content/content.mjs", async orig => ({
  ...(await orig()),
  contentOf: () => ({ entry: null, identifier: null })
}));
vi.mock("../module/scripts/adapter/table/dialogs.mjs", async orig => ({
  ...(await orig()),
  inLine: run => run(),
  closeRollDialogAfter: () => () => {}
}));

const { handleSaveQuery } = await import("../module/scripts/adapter/rolls/saves.mjs");

/** The two dnd5e helpers the roll is built with, as dnd5e 6.1 writes them. */
const BasicRoll = {
  constructParts(parts, data={}) {
    const kept = Object.entries(parts).filter(([, value]) => value || (value === 0));
    for ( const [key, value] of kept ) data[key] = value;
    return { parts: kept.map(([key]) => `@${key}`), data };
  },
  replaceFormulaData: (formula, data, { missing }={}) => String(formula).replace(/@([a-z.]+)/gi, (_, key) => String(data[key] ?? missing))
};

/** The roll handed to the saving creature, for an activity with this save bonus and this foretold die. */
async function handed({ bonus="", foretold=null }={}) {
  const rollSavingThrow = vi.fn(async () => [{}]);
  const activity = { uuid: "a", save: { bonus }, item: { type: "feat", system: {} }, effects: [], messageSources: {},
    getRollData: () => ({ mod: 4, prof: 3 }) };
  vi.stubGlobal("CONFIG", { Dice: { BasicRoll } });
  vi.stubGlobal("ChatMessage", { getSpeaker: () => ({}) });
  vi.stubGlobal("ui", { notifications: { info: () => {} } });
  vi.stubGlobal("fromUuid", async () => ({ actor: { name: "Ogre", items: [], effects: [], rollSavingThrow } }));
  vi.stubGlobal("game", { i18n: { format: key => key }, messages: new Map([["u", { id: "u", getAssociatedActivity: () => activity }]]) });
  await handleSaveQuery({ usage: "u", token: "t", ability: "wis", dc: 15, item: "Hex", foretold });
  return rollSavingThrow.mock.calls[0][0].rolls?.[0] ?? null;
}

describe("a saving throw adds the modifier of the creature that saves, not the author's", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("no bonus and no foretold die: nothing is added to the creature's own roll", async () => {
    expect(await handed()).toBeNull();
  });

  it("a foretold die replaces the d20 and hands no data of the author", async () => {
    expect(await handed({ foretold: 3 })).toEqual({ options: { minimum: 3, maximum: 3 } });
  });

  it("the activity's save bonus travels alone, with or without a foretold die", async () => {
    expect(await handed({ bonus: "2" })).toEqual({ parts: ["@activityBonus"], data: { activityBonus: "2" } });
    expect(await handed({ bonus: "2", foretold: 3 }))
      .toEqual({ parts: ["@activityBonus"], data: { activityBonus: "2" }, options: { minimum: 3, maximum: 3 } });
  });

  it("a bonus written with @prof is the author's proficiency, read before it travels", async () => {
    expect(await handed({ bonus: "@prof" })).toEqual({ parts: ["@activityBonus"], data: { activityBonus: "3" } });
  });
});
