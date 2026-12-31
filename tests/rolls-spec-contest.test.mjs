/**
 * ROLLS spec proofs ROL-142 to ROL-144: the contest (content key `contest`) after an activity's use — who rolls the target's check,
 * the effect of the winner (an exclusive effect removing the author's earlier ones), the chat card with both totals, and the notice with
 * no target. A synthetic rule is used. The router, the skill rolls and the effect placing are faked. ROL-190 for a contest: the real skill
 * check waits for what follows the die; the question lasts as long as the player's windows; the die of a player who left counts.
 * ROL-143 for a player who wins against a creature that is not theirs: the active GM writes, after checking the sender and both cards.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const routes = new Map();
vi.mock("../module/scripts/runtime/router.mjs", () => ({ route: (hook, handler) => routes.set(hook, handler) }));
vi.mock("../module/scripts/runtime/shared.mjs", async orig => ({ viaActiveGM: (await orig()).viaActiveGM,
  log: () => {}, loc: k => k, logQuiet: () => {}, rolledAndShown: fn => fn() }));
vi.mock("../module/scripts/adapter/table/dialogs.mjs", () => ({ answerWaitMs: () => 56000, windowsUnlimited: () => false, forceOpenWindows: () => 0 }));
vi.mock("../module/scripts/adapter/content/content.mjs", () => ({ contentOf: item => ({ entry: item?.rule ?? null }) }));
const placed = [];
vi.mock("../module/scripts/adapter/rolls/saves.mjs", () => ({
  applyEffectsToToken: async (message, tokenUuid, effects) => { placed.push({ tokenUuid, effects }); return effects; }
}));
const rolls = { author: 15, target: 12 };
const rolledOn = [];
const settles = [];
vi.mock("../module/scripts/adapter/rolls/contest.mjs", async orig => ({
  ...(await orig()),
  rollContestSkill: async (actor, skills, settle) => { rolledOn.push(actor.name); settles.push(typeof settle); return { skill: skills[0], total: rolls[actor.role] }; }
}));

const cards = [];
const notices = [];
const me = { id: "gm", active: true, isGM: true };
globalThis.CONFIG = { queries: {}, DND5E: { skills: { ins: { label: "Insight" }, dec: { label: "Deception" } } } };
globalThis.ChatMessage = { implementation: { create: async data => {
  const card = { id: `card${cards.length}`, author: game.user, ...data };
  cards.push(card); messages.push(card); return card; }, getSpeaker: () => ({}) } };
globalThis.ui = { notifications: { info: msg => notices.push(msg), warn: msg => notices.push(msg) } };
globalThis.fromUuid = async uuid => tokens[uuid]?.actor ?? null;
globalThis.fromUuidSync = uuid => tokens[uuid] ?? (uuid === "Item.feat" ? item : null);
globalThis.game = { i18n: { localize: k => k, format: (k, d) => `${k} ${JSON.stringify(d)}` }, users: [], user: me };
globalThis.game.user.targets = new Set();
globalThis.game.messages = { get: id => messages.find(m => m.id === id), keys: () => messages.map(m => m.id), get contents() { return messages; } };
globalThis.foundry = { utils: { randomID: () => "wait" } };
globalThis.Hooks = { callAll: () => {} };
const messages = [];

const RULE = { skill: "ins", against: ["dec"], effect: "wonEffect000001", exclusive: true };
const item = { documentName: "Item", name: "Contest feat", uuid: "Item.feat", rule: { contest: RULE } };
const tokens = {};
const author = { name: "Author", role: "author", testUserPermission: () => false };

/** The target token in a scene where another token bears the author's earlier effect from the same item. */
function scene({ owner=null, mine=true, otherMine=true }={}) {
  const deleted = [];
  const target = { uuid: "Token.target", name: "Target", actor: { id: "targetActor", name: "Target", role: "target", isOwner: mine,
    testUserPermission: (u, level) => (u === owner) && (level === "OWNER") } };
  const other = { uuid: "Token.other", name: "Other", actor: { isOwner: otherMine, effects: [{ id: "old", origin: "Item.feat" }],
    deleteEmbeddedDocuments: async (type, ids) => deleted.push(...ids) } };
  target.parent = { tokens: [target, other] };
  Object.assign(tokens, { "Token.target": target });
  return { target, deleted };
}
/** The item of a use is a clone of the sheet's (dnd5e). */
const use = target => routes.get("dnd5e.postUseActivity")({ actor: author, item: { ...item }, id: "act", uuid: "Activity.act" }, {},
  { message: { system: { targets: target ? [{ token: target.uuid }] : [] } } });

const { registerContest } = await import("../module/scripts/runtime/rolls/contest.mjs");

beforeEach(() => {
  routes.clear(); messages.length = 0; placed.length = 0; rolledOn.length = 0; cards.length = 0; notices.length = 0;
  Object.assign(rolls, { author: 15, target: 12 });
  game.users = [me];
  registerContest();
});

describe("ROL-142 — the target's roll is made on its connected player's client, otherwise on the author's", () => {
  it("a connected player owns the target: the roll is asked of that player, and its answer is used", async () => {
    const player = { id: "p1", active: true, isGM: false, query: vi.fn(async () => ({ skill: "dec", total: 18 })) };
    game.users = [me, player];
    const { target } = scene({ owner: player });
    await use(target);
    expect(player.query).toHaveBeenCalledWith("dnd5e-combat.contest", { actor: undefined, skills: ["dec"] }, { timeout: 56000 });
    expect(rolledOn).toEqual(["Author"]);
    expect(cards[0].flags["dnd5e-combat"].contest).toMatchObject({ mine: 15, theirs: 18, outcome: "lose" });
  });

  it("opposite: no connected player, or the player does not answer: the target's roll is made here", async () => {
    const { target } = scene();
    await use(target);
    expect(rolledOn).toEqual(["Author", "Target"]);
    rolledOn.length = 0;
    const silent = { id: "p2", active: true, isGM: false, query: vi.fn(async () => { throw new Error("timeout"); }) };
    game.users = [me, silent];
    await use(scene({ owner: silent }).target);
    expect(rolledOn).toEqual(["Author", "Target"]);
  });
});

describe("ROL-190 — a contest is judged on the totals that are kept", () => {
  const card = (id, skill, total, target) => ({ id, speaker: { actor: "targetActor" }, system: { skill }, rolls: [{ total, options: { target } }] });
  /** A player who rolls (`posted`: the cards), then leaves before the answer. */
  const leaves = posted => ({ id: "p3", active: true, isGM: false, query: vi.fn(async () => { messages.push(...posted); throw new Error("disconnected"); }) });

  it("the player left after their die: that die counts, the check is not made again here", async () => {
    const player = leaves([card("m1", "dec", 17)]);
    game.users = [me, player];
    await use(scene({ owner: player }).target);
    expect(rolledOn).toEqual(["Author"]);
    expect(cards[0].flags["dnd5e-combat"].contest).toMatchObject({ mine: 15, theirs: 17, outcome: "lose" });
  });

  it("opposite: another skill, a check with a DC, a die thrown again (no skill), an older card: the check is made here", async () => {
    messages.push(card("old", "dec", 17));
    const player = leaves([card("m1", "ath", 17), card("m2", "dec", 17, 15), card("m3", undefined, 17)]);
    game.users = [me, player];
    await use(scene({ owner: player }).target);
    expect(rolledOn).toEqual(["Author", "Target"]);
    expect(cards[0].flags["dnd5e-combat"].contest).toMatchObject({ theirs: 12 });
  });

  it("each side's roll, and the one asked of the player, go through that wait", async () => {
    settles.length = 0;
    await use(scene().target);
    await CONFIG.queries["dnd5e-combat.contest"]({ actor: "Token.target", skills: ["dec"] });
    expect(settles).toEqual(["function", "function", "function"]);
  });

  it("the skill check gives the total settled after the die, not the die's", async () => {
    const { rollContestSkill } = await vi.importActual("../module/scripts/adapter/rolls/contest.mjs");
    const actor = { system: { skills: { dec: { total: 2 } } }, rollSkill: vi.fn(async () => [{ total: 4 }]) };
    const settle = vi.fn(async roll => { await roll(); return [{ total: 22 }]; });
    expect(await rollContestSkill(actor, ["dec"], settle)).toEqual({ skill: "dec", total: 22 });
    expect(actor.rollSkill).toHaveBeenCalledTimes(1);
  });
});

describe("ROL-143 — the winner gets the feature's effect; an exclusive effect removes the author's earlier ones", () => {
  it("a win (15 against 12): the earlier effect of the same item elsewhere is removed, the effect is placed on the target", async () => {
    const { target, deleted } = scene();
    await use(target);
    expect(deleted).toEqual(["old"]);
    expect(placed).toEqual([{ tokenUuid: "Token.target", effects: [{ id: "wonEffect000001", activity: "Activity.act" }] }]);
  });

  it("opposite: a tie or a loss places nothing and removes nothing", async () => {
    for ( const theirs of [15, 17] ) {
      rolls.target = theirs;
      const { target, deleted } = scene();
      await use(target);
      expect(deleted).toEqual([]);
    }
    expect(placed).toEqual([]);
  });
});

describe("ROL-143 — a player who wins against a creature that is not theirs: the active GM places the effect", () => {
  const player = { id: "p1", active: true, isGM: false };
  const gm = { id: "gm2", active: true, isGM: true, query: vi.fn(async (name, data) => CONFIG.queries[name](data, { user: player })) };
  const owned = { ...author, testUserPermission: (u, level) => (u === player) && (level === "OWNER") };
  /** The player's use of the item, with a real usage card. */
  const play = async (target, { actor=owned }={}) => {
    const activity = { actor, item: { ...item }, id: "act", uuid: "Activity.act" };
    const usage = { id: "usage", author: player, system: { targets: [{ token: target.uuid }] }, getAssociatedActivity: () => activity };
    messages.push(usage);
    await routes.get("dnd5e.postUseActivity")(activity, {}, { message: usage });
  };
  const PLACED = [{ tokenUuid: "Token.target", effects: [{ id: "wonEffect000001", activity: "Activity.act" }] }];
  const settle = (activeGM=gm) => {
    gm.query.mockClear();
    game.user = player;
    game.users = Object.assign([player], { activeGM });
    globalThis.fromUuid = async uuid => tokens[uuid] ?? null;
  };
  afterEach(() => { game.user = me; globalThis.fromUuid = async uuid => tokens[uuid]?.actor ?? null; });

  it("the target is not theirs: the GM is asked, with both cards; the effect is placed and the earlier one removed, once", async () => {
    settle();
    const { target, deleted } = scene({ mine: false, otherMine: false });
    await play(target);
    expect(gm.query).toHaveBeenCalledExactlyOnceWith("dnd5e-combat.contestWin", { usage: "usage", card: "card0" }, { timeout: 10000 });
    expect(placed).toEqual(PLACED);
    expect(deleted).toEqual(["old"]);
  });

  it("the target is theirs but the earlier effect is on a creature that is not: the GM is asked too", async () => {
    settle();
    const { target, deleted } = scene({ otherMine: false });
    await play(target);
    expect(gm.query).toHaveBeenCalledTimes(1);
    expect([placed, deleted]).toEqual([PLACED, ["old"]]);
  });

  it("opposite: everything is theirs — written here, the GM is not asked", async () => {
    settle();
    const { target, deleted } = scene();
    await play(target);
    expect(gm.query).not.toHaveBeenCalled();
    expect([placed, deleted]).toEqual([PLACED, ["old"]]);
  });

  it("no GM connected: a warning, nothing written", async () => {
    settle(null);
    const { target, deleted } = scene({ mine: false });
    await play(target);
    expect(notices).toEqual(["DND5ECOMBAT.Opposition.SansMJ"]);
    expect([placed, deleted]).toEqual([[], []]);
  });

  it("opposite: a request without a contest won by its sender places nothing", async () => {
    settle();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { target, deleted } = scene({ mine: false });
    const ask = (data={ usage: "usage", card: "card0" }) => CONFIG.queries["dnd5e-combat.contestWin"](data, { user: player });
    rolls.target = 17;
    await play(target);
    expect(await ask()).toBe(0);                               // lost
    const won = cards[0].flags["dnd5e-combat"].contest;
    won.outcome = "win";
    expect(await ask({ usage: "usage" })).toBe(0);             // no contest card
    expect(await ask({ card: "card0" })).toBe(0);              // no usage card
    cards[0].author = me;
    expect(await ask()).toBe(0);                               // the GM's contest
    cards[0].author = player;
    won.item = "Item.other";
    expect(await ask()).toBe(0);                               // won with another item
    won.item = "Item.feat";
    messages[0].getAssociatedActivity = () => ({ actor: author, item, id: "act", uuid: "Activity.act" });
    expect(await ask()).toBe(0);                               // the activity of a creature that is not theirs
    expect([placed, deleted]).toEqual([[], []]);
    expect(warn).toHaveBeenCalledTimes(6);
    warn.mockRestore();
  });
});

describe("ROL-144 — a chat card shows both totals and who won; with no target, a notice and nothing rolled", () => {
  it("the card names both skills and totals, and the outcome", async () => {
    await use(scene().target);
    expect(cards).toHaveLength(1);
    expect(cards[0].flags["dnd5e-combat"].contest).toMatchObject({ item: "Item.feat", target: "Token.target", mine: 15, theirs: 12, outcome: "win" });
    expect(cards[0].content).toContain("DND5ECOMBAT.Opposition.Gagne");
    expect(cards[0].content).toContain("\"against\":\"Deception\",\"theirs\":12");
  });

  it("opposite: no target — a notice, no roll, no card", async () => {
    await use(null);
    expect(notices).toEqual(["Opposition.SansCible"]);
    expect(rolledOn).toEqual([]);
    expect(cards).toEqual([]);
  });
});
