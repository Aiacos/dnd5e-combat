/**
 * Where the source of an effect stands, for the two rules that end with its sight: Frightened's Disadvantage (ATK-71, VIS-52) and Fear's
 * repeated save. A source that left the creature's scene is not in sight; one that took another form is still there; one that never had a
 * token (a hazard used from an actor nobody placed) is unknown, and the effect goes on.
 */
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

const sight = { available: true, seen: true, viewed: null };
vi.mock("../module/scripts/adapter/vision/vision.mjs", async original => ({ ...(await original()), isVisionAvailable: () => sight.available,
  canSee: (observer, target) => ((observer && target) ? sight.seen : null),
  tokenOnViewedScene: actor => sight.viewed?.tokens.find(t => t.actor === actor) ?? null }));
vi.mock("../module/scripts/adapter/engine/facts.mjs", async original => ({ ...(await original()), originItemOf: effect => effect.item }));
const { casterInSight, fearSources, frightenedSourceSeen } = await import("../module/scripts/adapter/effects/conditions.mjs");

let here, away, actors, messages;
const scene = () => { const tokens = []; tokens.has = id => tokens.some(t => t.id === id); return { tokens }; };
/** A sheet of the world; `form`: the sheet this one was transformed from. */
const sheet = (id, form=null) => { const actor = { id, isPolymorphed: !!form, getFlag: () => form }; actors.set(id, actor); return actor; };
const stand = (actor, parent) => { const token = { id: `token-${actor.id}`, actorId: actor.id, actorLink: true, actor, parent }; parent.tokens.push(token); return token; };
/** A Frightened effect of this source; `speaker`: the token its usage card noted (null: it had none), nothing: no card any more. */
const by = (actor, speaker) => {
  const message = `ChatMessage.${messages.size}`;
  if ( speaker !== undefined ) messages.set(message.split(".")[1], { speaker: { scene: "s", token: speaker, actor: actor.id } });
  return { statuses: new Set(["frightened"]), item: actor ? { actor } : null, system: { origin: { message } } };
};
const bearer = (...effects) => stand({ id: "bearer", statuses: new Set(["frightened"]), effects }, here);

let priest;
beforeEach(() => {
  [here, away, actors, messages] = [scene(), scene(), new Map(), new Map()];
  Object.assign(sight, { available: true, seen: true, viewed: here });
  vi.stubGlobal("canvas", { get scene() { return sight.viewed; } });
  vi.stubGlobal("game", { actors, messages, scenes: [here, away] });
  priest = sheet("priest");
});
afterAll(() => vi.unstubAllGlobals());

/** Both rules on the same effect: is the source seen (Frightened: true, false, null), and is the caster held as seen (Fear)? */
const both = effect => { const token = bearer(effect); return [frightenedSourceSeen(token), casterInSight(token, effect, effect.item?.actor ?? null)]; };

describe("the source left the creature's scene: not in sight", () => {
  it("it stands on another scene, whichever the GM is viewing", () => {
    stand(priest, away);
    expect(both(by(priest))).toEqual([false, false]);
    sight.viewed = away;
    expect(both(by(priest))).toEqual([false, false]);
    sight.available = false;
    expect(both(by(priest))).toEqual([false, false]);
  });

  it("its token removed: its usage card noted the token it had", () => {
    expect(both(by(priest, "token-priest"))).toEqual([false, false]);
    expect(fearSources(bearer(by(priest, "token-priest")))).toEqual([]);
  });

  it("an unlinked creature's token on another scene", () => {
    const twin = { id: "priest", isToken: true };
    twin.token = stand(twin, away);
    expect(both(by(twin))).toEqual([false, false]);
  });

  it("opposite: another source is there and seen, or is unknown: the condition applies", () => {
    stand(priest, away);
    const ghost = sheet("ghost");
    stand(ghost, here);
    expect(frightenedSourceSeen(bearer(by(priest), by(ghost)))).toBe(true);
    expect(frightenedSourceSeen(bearer(by(priest), by(null)))).toBe(null);
  });
});

describe("the source took another form: its token is the form's", () => {
  it("in plain sight: seen; behind a wall: not seen", () => {
    stand(sheet("wolf", "priest"), here);
    expect(both(by(priest, "token-priest"))).toEqual([true, true]);
    sight.seen = false;
    expect(both(by(priest, "token-priest"))).toEqual([false, false]);
  });

  it("frightening in a form, then back in its own or in another one: seen", () => {
    const wolf = sheet("wolf", "priest");
    const own = stand(priest, here);
    expect(both(by(wolf, "token-wolf"))).toEqual([true, true]);
    here.tokens.splice(here.tokens.indexOf(own), 1);
    stand(sheet("bear", "priest"), here);
    expect(both(by(wolf, "token-wolf"))).toEqual([true, true]);
  });

  it("the form stands on another scene: not seen; another druid's form here does not count", () => {
    stand(sheet("wolf", "priest"), away);
    sheet("druid");
    stand(sheet("bear", "druid"), here);
    expect(both(by(priest))).toEqual([false, false]);
  });
});

describe("the source the creature may not move closer to (`fearSources`)", () => {
  it("in another form: its form's token, whichever scene is viewed", () => {
    const wolf = stand(sheet("wolf", "priest"), here);
    expect(fearSources(bearer(by(priest)))).toEqual([wolf]);
    sight.viewed = away;
    expect(fearSources(bearer(by(priest)))).toEqual([wolf]);
  });

  it("a form on another scene, another creature's form, an unlinked copy of the sheet: none", () => {
    stand(sheet("wolf", "priest"), away);
    sheet("druid");
    stand(sheet("bear", "druid"), here);
    expect(fearSources(bearer(by(priest)))).toEqual([]);
    stand(priest, here).actorLink = false;
    sight.viewed = away;
    expect(fearSources(bearer(by(priest)))).toEqual([]);
  });
});

describe("the source never had a token: unknown, the effect goes on", () => {
  it("its usage card noted none, or is gone and no scene has it", () => {
    expect(both(by(priest, null))).toEqual([null, true]);
    expect(both(by(priest))).toEqual([null, true]);
  });

  it("the card noted none, though a token of it stands on another scene: still unknown", () => {
    stand(priest, away);
    expect(both(by(priest, null))).toEqual([null, true]);
  });
});

describe("the source is there: as before", () => {
  it("seen, not seen, sight that cannot be told", () => {
    const token = stand(priest, here);
    expect(both(by(priest))).toEqual([true, true]);
    expect(fearSources(bearer(by(priest)))).toEqual([token]);
    sight.seen = false;
    expect(both(by(priest))).toEqual([false, false]);
    sight.available = false;
    expect(both(by(priest))).toEqual([null, true]);
  });

  it("the GM is viewing another scene: cannot be told, the condition applies", () => {
    stand(priest, here);
    sight.viewed = away;
    expect(both(by(priest))).toEqual([null, true]);
  });
});
