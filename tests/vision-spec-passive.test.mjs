/**
 * Vision spec (prive/specs/VISION.md), section 6: passive Perception against Hide, as runtime/vision/passive.mjs plays it on the active
 * GM — its world setting, when it is judged, and what "auto" and "gm" do. Who the observers are and what each perceives
 * (adapter/vision/search.mjs `passiveObservers`) is mocked: `observers`; the comparison itself (core `passiveNotice`) is real.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { forgetSettings } from "../module/scripts/adapter/settings.mjs";

const routes = new Map();
vi.mock("../module/scripts/runtime/router.mjs", () => ({ route: (hook, handler) => routes.set(hook, [...(routes.get(hook) ?? []), handler]) }));
const notices = [];
const said = [];
vi.mock("../module/scripts/runtime/shared.mjs", () => ({
  log: () => {}, loc: k => k, locEsc: k => k,
  notice: (token, text, kind) => notices.push({ token: token.id, text, kind }),
  say: async (speaker, content, flags, { whisper }={}) => { said.push({ content, whisper }); }
}));
let observers = [];
vi.mock("../module/scripts/adapter/vision/search.mjs", async orig => ({ ...await orig(), passiveObservers: () => observers }));

await import("../module/scripts/adapter/content/content.mjs");   // import order of the adapters' circular imports
const { registerPassivePerception } = await import("../module/scripts/runtime/vision/passive.mjs");

class Actor {}
let settings, registered;
beforeEach(() => {
  routes.clear(); notices.length = 0; said.length = 0; observers = []; registered = null;
  settings = { passivePerception: "auto", stealthRules: "2024" };
  forgetSettings();
  globalThis.Actor = Actor;
  globalThis.game = { users: [{ id: "gm", isGM: true }, { id: "p1", isGM: false }, { id: "p2", isGM: false }],
    settings: { register: (scope, key, data) => { if ( key === "passivePerception" ) registered = data; }, get: (scope, key) => settings[key] } };
  registerPassivePerception();
});
afterEach(() => { for ( const k of ["Actor", "game", "canvas"] ) delete globalThis[k]; });

let n = 0;
/** A creature hidden with this DC (owned by p1), its token on `scene`. */
function hiddenCreature(scene, dc=15) {
  const actor = Object.assign(new Actor(), { name: "sneak", uuid: `Actor.h${++n}`, effects: [],
    testUserPermission: user => user.id === "p1",
    deleteEmbeddedDocuments: vi.fn(async (type, ids) => { actor.effects = actor.effects.filter(e => !ids.includes(e.id)); }) });
  const effect = { id: `e${n}`, uuid: `Actor.h${n}.ActiveEffect.e${n}`, parent: actor, disabled: false,
    getFlag: (s, k) => ((s === "dnd5e-combat") && (k === "hidden")) ? { dc } : undefined };
  actor.effects.push(effect);
  const token = { id: `t${n}`, uuid: `Token.t${n}`, name: "sneak", parent: scene, actor };
  actor.getActiveTokens = () => [token];
  scene.tokens.push(token);
  return { token, actor, effect };
}
const watcher = (passive, extra={}) => ({ token: { id: `w${++n}`, uuid: `Token.w${n}`, name: `watcher ${n}` }, passive, sensed: false, seeable: true, disadvantage: false, ...extra });
const settle = () => new Promise(r => setTimeout(r, 0));
const fire = async (hook, ...args) => { for ( const h of routes.get(hook) ) h(...args); await settle(); };

describe("VIS-100 — passive Perception against Hide is set by `passivePerception`: auto (default), gm or off; 2024 rules only", () => {
  it("a world setting with three choices, \"auto\" by default", () => {
    expect(registered).toMatchObject({ scope: "world", type: String, default: "auto" });
    expect(Object.keys(registered.choices)).toEqual(["auto", "gm", "off"]);
  });

  for ( const [label, change] of [["\"off\"", { passivePerception: "off" }], ["the \"bg3\" rules", { stealthRules: "bg3" }],
    ["the \"off\" stealth rules", { stealthRules: "off" }]] ) {
    it(`${label}: nothing is judged; \"auto\" with the 2024 rules: judged`, async () => {
      const scene = { tokens: [] };
      globalThis.canvas = { scene };
      const { effect, actor } = hiddenCreature(scene, 12);
      observers = [watcher(15)];
      Object.assign(settings, change); forgetSettings();
      await fire("createActiveEffect", effect);
      expect(said).toEqual([]);
      Object.assign(settings, { passivePerception: "auto", stealthRules: "2024" }); forgetSettings();
      await fire("createActiveEffect", effect);
      expect(actor.deleteEmbeddedDocuments).toHaveBeenCalled();
    });
  }
});

describe("VIS-101 — passive Perception is judged when the Hide effect is created and at every token move on the GM's scene", () => {
  it("the Hide effect created: judged; another effect: not", async () => {
    const scene = { tokens: [] };
    globalThis.canvas = { scene };
    const { effect } = hiddenCreature(scene, 12);
    observers = [watcher(15)];
    await fire("createActiveEffect", { ...effect, getFlag: () => undefined });
    expect(said).toEqual([]);
    await fire("createActiveEffect", effect);
    expect(said).toHaveLength(1);
  });

  it("the hidden creature or an enemy moves on the GM's scene: judged; a change that is not a move: not", async () => {
    const scene = { tokens: [] };
    globalThis.canvas = { scene };
    const { token } = hiddenCreature(scene, 12);
    const enemy = { id: "en", parent: scene, actor: { effects: [] } };
    scene.tokens.push(enemy);
    settings.passivePerception = "gm";
    observers = [watcher(15)];
    await fire("updateToken", token, { name: "renamed" });
    expect(said).toEqual([]);
    await fire("updateToken", enemy, { x: 200 });
    expect(said).toHaveLength(1);
    observers = [watcher(15)];
    await fire("updateToken", token, { elevation: 5 });
    expect(said).toHaveLength(2);
  });

  it("a move on a scene the GM is not showing: not judged", async () => {
    const scene = { tokens: [] };
    globalThis.canvas = { scene: { tokens: [] } };
    const { token } = hiddenCreature(scene, 12);
    observers = [watcher(15)];
    await fire("updateToken", token, { x: 100 });
    expect(said).toEqual([]);
  });
});

describe("VIS-104 / VIS-78 — \"auto\": noticed, Hidden ends and the GM and owners are whispered; \"gm\": the GM alone, once, decides", () => {
  it("auto: an enemy whose passive Perception reaches the DC removes Hidden; the GM and the owner are whispered", async () => {
    const scene = { tokens: [] };
    globalThis.canvas = { scene };
    const { effect, actor } = hiddenCreature(scene, 14);
    observers = [watcher(14)];
    await fire("createActiveEffect", effect);
    expect(actor.deleteEmbeddedDocuments).toHaveBeenCalledWith("ActiveEffect", [effect.id]);
    expect(actor.effects).toEqual([]);
    expect(said).toEqual([{ content: "PerceptionPassive.Repere", whisper: ["gm", "p1"] }]);
  });

  it("auto: below the DC (or −5 in dim light it perceives), nothing happens", async () => {
    const scene = { tokens: [] };
    globalThis.canvas = { scene };
    const { effect, actor } = hiddenCreature(scene, 14);
    observers = [watcher(13), watcher(18, { disadvantage: true })];
    await fire("createActiveEffect", effect);
    expect(actor.deleteEmbeddedDocuments).not.toHaveBeenCalled();
    expect(said).toEqual([]);
  });

  it("gm: Hidden stays, the GM alone is whispered, once per hiding spot and observer", async () => {
    settings.passivePerception = "gm";
    const scene = { tokens: [] };
    globalThis.canvas = { scene };
    const { token, effect, actor } = hiddenCreature(scene, 14);
    const seer = watcher(16);
    observers = [seer];
    await fire("createActiveEffect", effect);
    expect(actor.deleteEmbeddedDocuments).not.toHaveBeenCalled();
    expect(said).toEqual([{ content: "PerceptionPassive.RepereMJ", whisper: ["gm"] }]);
    await fire("updateToken", token, { x: 300 });
    expect(said).toHaveLength(1);
    const other = watcher(16);
    observers = [seer, other];
    await fire("updateToken", token, { x: 400 });
    expect(said).toHaveLength(2);
  });

  it("gm: once the hiding spot ends, the same observer is told again about the next one", async () => {
    settings.passivePerception = "gm";
    const scene = { tokens: [] };
    globalThis.canvas = { scene };
    const { token, effect } = hiddenCreature(scene, 14);
    const seer = watcher(16);
    observers = [seer];
    await fire("createActiveEffect", effect);
    await fire("deleteActiveEffect", effect);
    await fire("updateToken", token, { x: 300 });
    expect(said).toHaveLength(2);
  });
});
