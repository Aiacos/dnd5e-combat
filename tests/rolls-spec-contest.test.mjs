/**
 * ROLLS spec proofs ROL-142 to ROL-144: the contest (content key `contest`) after an activity's use — who rolls the target's check,
 * the effect of the winner (an exclusive effect removing the author's earlier ones), the chat card with both totals, and the notice with
 * no target. No shipped feature declares a contest: a synthetic rule is used. The router, the skill rolls and the effect placing are faked.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

const routes = new Map();
vi.mock("../module/scripts/runtime/router.mjs", () => ({ route: (hook, handler) => routes.set(hook, handler) }));
vi.mock("../module/scripts/runtime/shared.mjs", () => ({ log: () => {}, loc: k => k, logQuiet: () => {} }));
vi.mock("../module/scripts/adapter/content/content.mjs", () => ({ contentOf: item => ({ entry: item?.rule ?? null }) }));
const placed = [];
vi.mock("../module/scripts/adapter/rolls/saves.mjs", () => ({
  applyEffectsToToken: async (message, tokenUuid, effects) => { placed.push({ tokenUuid, effects }); return effects; }
}));
const rolls = { author: 15, target: 12 };
const rolledOn = [];
vi.mock("../module/scripts/adapter/rolls/contest.mjs", async orig => ({
  ...(await orig()),
  rollContestSkill: async (actor, skills) => { rolledOn.push(actor.name); return { skill: skills[0], total: rolls[actor.role] }; }
}));

const cards = [];
const notices = [];
const me = { id: "gm", active: true, isGM: true };
globalThis.CONFIG = { queries: {}, DND5E: { skills: { ins: { label: "Insight" }, dec: { label: "Deception" } } } };
globalThis.ChatMessage = { implementation: { create: async data => { cards.push(data); return data; }, getSpeaker: () => ({}) } };
globalThis.ui = { notifications: { info: msg => notices.push(msg) } };
globalThis.fromUuidSync = uuid => tokens[uuid] ?? (uuid === "Item.feat" ? item : null);
globalThis.game = { i18n: { localize: k => k, format: (k, d) => `${k} ${JSON.stringify(d)}` }, users: [], user: me };
globalThis.game.user.targets = new Set();

const RULE = { skill: "ins", against: ["dec"], effect: "wonEffect000001", exclusive: true };
const item = { name: "Contest feat", uuid: "Item.feat", rule: { contest: RULE } };
const tokens = {};
const author = { name: "Author", role: "author", testUserPermission: () => false };

/** The target token in a scene where another token bears the author's earlier effect from the same item. */
function scene({ owner=null }={}) {
  const deleted = [];
  const target = { uuid: "Token.target", name: "Target", actor: { name: "Target", role: "target",
    testUserPermission: (u, level) => (u === owner) && (level === "OWNER") } };
  const other = { uuid: "Token.other", name: "Other", actor: { effects: [{ id: "old", origin: "Item.feat" }],
    deleteEmbeddedDocuments: async (type, ids) => deleted.push(...ids) } };
  target.parent = { tokens: [target, other] };
  Object.assign(tokens, { "Token.target": target });
  return { target, deleted };
}
const use = target => routes.get("dnd5e.postUseActivity")({ actor: author, item, id: "act", uuid: "Activity.act" }, {},
  { message: { system: { targets: target ? [{ token: target.uuid }] : [] } } });

const { registerContest } = await import("../module/scripts/runtime/rolls/contest.mjs");

beforeEach(() => {
  routes.clear(); placed.length = 0; rolledOn.length = 0; cards.length = 0; notices.length = 0;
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
    expect(player.query).toHaveBeenCalledWith("dnd5e-combat.contest", { actor: undefined, skills: ["dec"] }, { timeout: 30000 });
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
