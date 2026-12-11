/**
 * ROLLS spec proof ROL-155: help on a check — the helper is asked on its own player's screen, and no answer means no. The runtime's
 * request and the helper's question run with the player query, the timed window and the casting faked.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

const state = { roller: null, query: null, window: null };
const performed = [];
vi.mock("../module/scripts/adapter/spells/concentration.mjs", () => ({ rollerFor: () => state.roller }));
vi.mock("../module/scripts/adapter/table/player-wait.mjs", () => ({
  queryPlayer: vi.fn(async (user, name, payload) => state.query(user, name, payload)), waitLabel: k => k
}));
vi.mock("../module/scripts/adapter/table/dialogs.mjs", () => ({
  timedWait: vi.fn(async (config, options) => state.window(config, options)), combatWindowSeconds: () => 20, windowsUnlimited: () => false
}));
vi.mock("../module/scripts/adapter/rolls/skill-aid.mjs", () => ({ guidanceSpellOf: () => null, guidanceEffectFor: () => null }));
vi.mock("../module/scripts/adapter/characters/inspiration.mjs", () => ({ inspirationSourceOf: () => null, usesLeftFor: () => 0 }));
vi.mock("../module/scripts/runtime/engine/actions.mjs", () => ({ castOnTargets: async () => { performed.push("cast"); } }));
vi.mock("../module/scripts/runtime/engine/reactions.mjs", () => ({ windowHelpsCheck: async () => { performed.push("help"); return true; } }));
vi.mock("../module/scripts/runtime/shared.mjs", () => ({ log: () => {}, loc: k => k, say: async () => {}, locEsc: k => k, tokenOfActor: () => null }));

const { requestSkillAid, handleSkillAidQuery, SKILL_AID_QUERY } = await import("../module/scripts/runtime/rolls/skill-aid.mjs");

const helperPlayer = { id: "p1" };
const helper = { uuid: "Actor.helper", name: "Helper", isOwner: false, concentration: { effects: [] }, system: { attributes: {} } };
const tester = { uuid: "Token.tester", name: "Tester", actor: { name: "Tester" } };
globalThis.game = { user: { id: "gm" }, users: { get: id => (id === "p1" ? helperPlayer : null), activeGM: { id: "gm" } }, i18n: { localize: k => k } };
globalThis.ui = { notifications: { warn: () => {} } };
globalThis.CONFIG = { DND5E: { skills: { ath: { label: "Athletics" } }, tools: {} }, queries: {} };
globalThis.fromUuid = async uuid => ({ "Actor.helper": helper, "Token.tester": tester })[uuid] ?? null;

beforeEach(() => { performed.length = 0; state.roller = "p1"; state.query = async () => true; state.window = async () => "yes"; });

describe("ROL-155 — the helper is asked on its own screen; no answer means no", () => {
  it("the helper's player is another client: the question is sent to that player, whose « yes » gives the help", async () => {
    const seen = [];
    state.query = async (user, name, payload) => { seen.push({ user, name, payload }); return true; };
    expect(await requestSkillAid({ kind: "help", helper, tester, skill: "ath" })).toBe(true);
    expect(seen).toEqual([{ user: helperPlayer, name: SKILL_AID_QUERY,
      payload: { kind: "help", helper: "Actor.helper", tester: "Token.tester", skill: "ath", tool: null } }]);
  });

  it("opposite: the player does not answer (the query fails) — no help", async () => {
    state.query = async () => { throw new Error("timeout"); };
    expect(await requestSkillAid({ kind: "help", helper, tester, skill: "ath" })).toBe(false);
  });

  it("on the helper's screen: a window whose answer at the end of the delay is « no »; « no » gives nothing", async () => {
    let options = null;
    state.window = async (config, o) => { options = o; return o.fallback; };
    expect(await handleSkillAidQuery({ kind: "help", helper: "Actor.helper", tester: "Token.tester", skill: "ath", tool: null })).toBe(false);
    expect(options).toMatchObject({ fallback: "no", seconds: 20 });
    expect(performed).toEqual([]);
  });

  it("« yes » on the helper's screen gives the help", async () => {
    expect(await handleSkillAidQuery({ kind: "help", helper: "Actor.helper", tester: "Token.tester", skill: "ath", tool: null })).toBe(true);
    expect(performed).toEqual(["help"]);
  });
});
