/**
 * `afterCast` on an activity that its own usage rule allows only under an effect (`usageLimits.<activity>.whileEffect`): the offer after a
 * cast keeps that rule. The use the engine offers is confirmed beforehand (runtime/turn/turn.mjs, `confirmed`), so nothing refuses it later:
 * without the effect on the caster the activity must not be offered, nor played (`ask: false`).
 */
import { describe, it, expect, vi, beforeAll, beforeEach, afterAll } from "vitest";

const routes = new Map();
const asked = [];
vi.mock("../module/scripts/runtime/router.mjs", async orig => ({ ...(await orig()), route: (hook, handler) => routes.set(hook, handler) }));
vi.mock("../module/scripts/runtime/spells/effect-hit-dice.mjs", () => ({ offerEffectHitDice: async () => {}, registerEffectHitDice: () => {} }));
vi.mock("../module/scripts/adapter/content/content.mjs", async orig => ({ ...(await orig()),
  contentOf: item => ({ identifier: item?.system?.identifier ?? null, entry: item?.content ?? null }),
  identifierOf: item => ({ id: item?.system?.identifier ?? null }) }));
vi.mock("../module/scripts/adapter/spells/after-cast.mjs", async orig => ({ ...(await orig()),
  castOf: message => message.cast, afterCastCandidates: (_rule, cast) => [cast.token] }));
vi.mock("../module/scripts/adapter/turn/turn.mjs", async orig => ({ ...(await orig()), combatantFor: () => null, currentTurnKey: () => null }));
vi.mock("../module/scripts/adapter/engine/choices.mjs", () => ({ askChoice: async (_actor, question) => { asked.push(question); return { id: question.options[1].id }; } }));

const kept = { game: globalThis.game, ChatMessage: globalThis.ChatMessage, fromUuidSync: globalThis.fromUuidSync };
afterAll(() => { for ( const [k, v] of Object.entries(kept) ) { if ( v === undefined ) delete globalThis[k]; else globalThis[k] = v; } });

let onMessage;
beforeAll(async () => {
  globalThis.game = { combat: null, i18n: { localize: k => k, format: k => k } };
  globalThis.ChatMessage = { implementation: { getSpeaker: () => ({}) } };
  globalThis.fromUuidSync = () => null;
  vi.spyOn(console, "log").mockImplementation(() => {});
  const { registerAfterCast } = await import("../module/scripts/runtime/spells/after-cast.mjs");
  registerAfterCast();
  onMessage = routes.get("createChatMessage");
}, 60000);
beforeEach(() => { asked.length = 0; });

const HEAL = "healactivity0000";
const FORM = "formeffect000000";

/** A caster with a feature whose healing is offered after a spell that restores Hit Points, and usable only under the feature's form. */
function caster({ inForm, ask }) {
  const actor = { uuid: "Actor.druid", name: "Druid", getFlag: () => undefined, effects: [], items: [] };
  const use = vi.fn(async () => ({}));
  const activity = { id: HEAL, type: "utility", name: "Healing Light", actor, use };
  const feature = { name: "Radiant Form", actor, system: { identifier: "radiant-form", uses: {}, activities: new Map([[HEAL, activity]]) },
    content: { usageLimits: { [HEAL]: { whileEffect: FORM } }, afterCast: { activity: HEAL, does: "heal", ...(ask === false ? { ask: false } : {}) } } };
  activity.item = feature;
  actor.items.push(feature);
  if ( inForm ) actor.effects.push({ id: "copyoftheform000", disabled: false, _stats: { duplicateSource: `Actor.druid.Item.form.ActiveEffect.${FORM}` } });
  const token = { id: "t", uuid: "Scene.s.Token.t", name: "Druid", actor };
  const cast = { isSpell: true, school: "abj", level: 1, slot: true, slotSpent: true, castTime: "action", does: ["heal"], ownTurn: true,
    spell: { name: "Cure Wounds" }, actor, token };
  return { use, message: { id: `card${inForm}${ask}`, type: "usage", flags: {}, cast } };
}

describe("an activity offered after a cast keeps its own \"only under this effect\" rule", () => {
  it("the effect is on the caster: the activity is offered, and used on a yes", async () => {
    const { use, message } = caster({ inForm: true });
    await onMessage(message);
    expect(asked).toHaveLength(1);
    expect(use).toHaveBeenCalledTimes(1);
  });

  it("the effect is not on the caster: nothing is asked, nothing is used", async () => {
    const { use, message } = caster({ inForm: false });
    await onMessage(message);
    expect(asked).toHaveLength(0);
    expect(use).not.toHaveBeenCalled();
  });

  it("played without asking (`ask: false`): used under the effect only", async () => {
    const out = caster({ inForm: false, ask: false });
    await onMessage(out.message);
    expect(out.use).not.toHaveBeenCalled();
    const under = caster({ inForm: true, ask: false });
    await onMessage(under.message);
    expect(asked).toHaveLength(0);
    expect(under.use).toHaveBeenCalledTimes(1);
  });
});
