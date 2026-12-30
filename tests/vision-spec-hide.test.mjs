/**
 * Vision spec (prive/specs/VISION.md), section 5: hiding as the engine plays it — runtime/vision/hide.mjs (`attemptHide`, `toggleHidden`,
 * under the three `stealthRules` modes), the Alt+C shortcut of ui/stealth.mjs, and the "bg3" detection of runtime/vision/stealth.mjs.
 * Synthetic actors and tokens; dice, sight and light are mocked (`roll`, `locates`, `light`), the rules and the effect are real.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { forgetSettings } from "../module/scripts/adapter/settings.mjs";

const routes = new Map();
vi.mock("../module/scripts/runtime/router.mjs", () => ({ route: (hook, handler) => routes.set(hook, [...(routes.get(hook) ?? []), handler]) }));
const notices = [];
const said = [];
/** ROL-190: what the player answers to the windows after a check: `null`, nothing asked; otherwise (rolls) => rolls, awaited. */
let afterRoll = null;
vi.mock("../module/scripts/runtime/shared.mjs", () => ({
  log: () => {}, loc: k => k, esc: s => s, isExecutor: () => true, rolledAndShown: async fn => { const rolls = await fn(); return afterRoll ? afterRoll(rolls) : rolls; },
  notice: (token, text, kind, opts) => notices.push({ text, kind, ...opts }),
  say: async (speaker, content, flags, { whisper }={}) => { said.push({ content, whisper }); }
}));
vi.mock("../module/scripts/runtime/queue.mjs", () => ({ enqueue: (k, fn) => fn() }));
vi.mock("../module/scripts/runtime/table/theater-state.mjs", () => ({ theaterActive: () => false }));
vi.mock("../module/scripts/adapter/turn/basics.mjs", async orig => ({ ...await orig(), takesBasicAction: () => false }));
vi.mock("../module/scripts/adapter/attack/cover.mjs", async orig => ({ ...await orig(), coverFor: () => null, coverBodies: () => [], rectOf: () => null, bodySpaceOf: () => ({}), lineHeights: () => [] }));
vi.mock("../module/scripts/adapter/damage/defenses.mjs", async orig => ({ ...await orig(), hardToPerceive: () => false }));
let locates = () => true;
vi.mock("../module/scripts/adapter/vision/vision.mjs", async orig => ({ ...await orig(), canLocate: (o, t) => locates(o, t), isVisionAvailable: () => true }));
let light = 1;
vi.mock("../module/scripts/adapter/vision/illumination.mjs", async orig => ({ ...await orig(), lightAt: () => ({ level: light }), tokenPoint: () => ({ x: 0, y: 0 }) }));

await import("../module/scripts/adapter/content/content.mjs");   // import order of the adapters' circular imports
const { attemptHide, toggleHidden } = await import("../module/scripts/runtime/vision/hide.mjs");
const { check, registerStealthMode } = await import("../module/scripts/runtime/vision/stealth.mjs");
const { registerStealthUI } = await import("../module/scripts/ui/stealth.mjs");

let rules, now, info, keybinding;
beforeEach(() => {
  rules = "2024"; forgetSettings(); now = 1_000_000; locates = () => true; light = 1;
  afterRoll = null; notices.length = 0; said.length = 0; routes.clear(); info = [];
  vi.spyOn(Date, "now").mockImplementation(() => now);
  globalThis.game = {
    combats: [], users: [{ id: "gm", isGM: true }, { id: "p1", isGM: false }, { id: "p2", isGM: false }],
    settings: { register: () => {}, get: (scope, key) => { if ( key === "stealthRules" ) return rules; throw new Error("not registered"); } },
    keybindings: { register: (scope, name, data) => { keybinding = data; } }
  };
  globalThis.ui = { notifications: { info: m => info.push(m) } };
  globalThis.Hooks = { callAll: () => {} };
  globalThis.CONST = { ACTIVE_EFFECT_SHOW_ICON: { ALWAYS: 2 } };
  globalThis.CONFIG = { specialStatusEffects: { DEFEATED: "defeated" } };
  globalThis.foundry = { utils: { mergeObject: (a, b) => ({ ...a, ...b }) } };
});
afterEach(() => { vi.restoreAllMocks(); for ( const k of ["game", "ui", "Hooks", "CONST", "CONFIG", "foundry", "canvas"] ) delete globalThis[k]; });

let n = 0;
/** A token and its actor; `roll` is the Stealth (or Perception) total its rolls give; `owner` the player who owns it. */
function creature(scene, { disposition=1, roll=20, passive=14, owner=null }={}) {
  const flags = {};
  const actor = { name: `c${++n}`, uuid: `Actor.c${n}`, isOwner: true, items: [], effects: [], statuses: new Set(),
    system: { attributes: { hp: { value: 10 } }, skills: { ste: { passive, total: 4 }, prc: { passive } } },
    rollSkill: vi.fn(async () => [{ total: roll }]),
    testUserPermission: user => user.id === owner,
    deleteEmbeddedDocuments: async (type, ids) => { actor.effects = actor.effects.filter(e => !ids.includes(e.id)); },
    createEmbeddedDocuments: vi.fn(async (type, data) => {
      for ( const d of data ) actor.effects.push({ ...d, id: `e${++n}`, disabled: false, getFlag: (s, k) => d.flags?.[s]?.[k] });
    }),
    getFlag: () => undefined, setFlag: async () => {}, unsetFlag: async () => {} };
  const token = { id: `t${n}`, uuid: `Token.t${n}`, name: actor.name, isOwner: true, parent: scene, disposition, hidden: false, actor, flags,
    getFlag: (s, k) => flags[s]?.[k], setFlag: async (s, k, v) => { (flags[s] ??= {})[k] = v; },
    unsetFlag: async (s, k) => { delete flags[s]?.[k]; },
    update: async changes => { for ( const [k, v] of Object.entries(changes) ) { const [, s, f] = k.split("."); (flags[s] ??= {})[f] = v; } } };
  actor.getActiveTokens = () => [token];
  scene.tokens.push(token);
  return token;
}
const sceneOf = () => ({ tokens: [] });
const fightingWith = (...tokens) => { game.combats = [{ started: true, combatants: tokens.map(t => ({ tokenId: t.id })) }]; };
const hiddenDc = token => token.actor.effects.find(e => e.getFlag("dnd5e-combat", "hidden"))?.getFlag("dnd5e-combat", "hidden")?.dc ?? null;

describe("VIS-74 — 2024 rules, out of combat: after a failed check, a new try waits 10 seconds", () => {
  it("a failed check out of combat: a try at once is turned down without a roll; 10 seconds later it rolls", async () => {
    const me = creature(sceneOf(), { roll: 5 });
    expect((await attemptHide(me.actor, me)).reason).toBe("failed");
    expect((await attemptHide(me.actor, me)).reason).toBe("cooldown");
    expect(me.actor.rollSkill).toHaveBeenCalledTimes(1);
    now += 9_000;
    expect((await attemptHide(me.actor, me)).reason).toBe("cooldown");
    now += 1_001;
    expect((await attemptHide(me.actor, me)).reason).toBe("failed");
    expect(me.actor.rollSkill).toHaveBeenCalledTimes(2);
  });

  it("in combat there is no wait: a failed check can be tried again at once", async () => {
    const me = creature(sceneOf(), { roll: 5 });
    fightingWith(me);
    await attemptHide(me.actor, me);
    expect((await attemptHide(me.actor, me)).reason).toBe("failed");
    expect(me.actor.rollSkill).toHaveBeenCalledTimes(2);
  });
});

describe("VIS-82 — the Hide shortcut (Alt+C): out of combat free and refused when seen; in combat the Hide action is to be taken", () => {
  it("out of combat, seen by an enemy: refused, no roll", async () => {
    const scene = sceneOf();
    const me = creature(scene);
    creature(scene, { disposition: -1 });
    expect((await toggleHidden(me)).reason).toBe("seen");
    expect(me.actor.rollSkill).not.toHaveBeenCalled();
  });

  it("out of combat, seen by no enemy: the check is rolled at once and the creature hides, with no turn involved", async () => {
    const scene = sceneOf();
    const me = creature(scene, { roll: 18 });
    creature(scene, { disposition: -1 });
    locates = () => false;
    expect(await toggleHidden(me)).toEqual({ hidden: true, total: 18 });
    expect(hiddenDc(me)).toBe(18);
  });

  it("in combat, the shortcut does not hide: it answers that the Hide action is to be taken", async () => {
    const me = creature(sceneOf());
    fightingWith(me);
    locates = () => false;
    expect((await toggleHidden(me)).reason).toBe("inCombat");
    expect(me.actor.rollSkill).not.toHaveBeenCalled();
  });

  it("Alt+C is the default key; in combat it tells the player to take the Hide action", async () => {
    const me = creature(sceneOf());
    fightingWith(me);
    registerStealthUI();
    expect(keybinding.editable).toEqual([{ key: "KeyC", modifiers: ["Alt"] }]);
    globalThis.canvas = { tokens: { controlled: [{ document: me }] } };
    expect(keybinding.onDown()).toBe(true);
    await new Promise(r => setTimeout(r, 0));
    expect(info).toContain("Furtif.EnCombat");
  });
});

describe("VIS-83 — \"bg3\" mode: no roll to hide; the DC to find the creature is its passive Stealth", () => {
  it("bg3: hidden without a roll, the DC is the passive Stealth", async () => {
    rules = "bg3"; forgetSettings();
    const me = creature(sceneOf(), { passive: 13 });
    expect(await attemptHide(me.actor, me)).toEqual({ hidden: true, total: 13 });
    expect(me.actor.rollSkill).not.toHaveBeenCalled();
    expect(hiddenDc(me)).toBe(13);
  });

  it("2024: a roll, and the DC is its total", async () => {
    const me = creature(sceneOf(), { roll: 17, passive: 13 });
    await attemptHide(me.actor, me);
    expect(me.actor.rollSkill).toHaveBeenCalledTimes(1);
    expect(hiddenDc(me)).toBe(17);
  });
});

describe("VIS-90 — \"off\" mode: no roll and no effect, a notice says the GM decides", () => {
  it("off: no roll, no effect, a notice to all and a message that the GM decides", async () => {
    rules = "off"; forgetSettings();
    const me = creature(sceneOf());
    expect(await attemptHide(me.actor, me)).toEqual({ hidden: false, reason: "off" });
    expect(me.actor.rollSkill).not.toHaveBeenCalled();
    expect(me.actor.createEmbeddedDocuments).not.toHaveBeenCalled();
    expect(notices).toEqual([expect.objectContaining({ text: { key: "Retour.Action.CacheMJ" }, all: true })]);
    expect(info).toContain("Furtivite.MJ");
  });
});

describe("\"bg3\" detection (runtime/vision/stealth.mjs)", () => {
  /** A hidden creature (owned by p1) and an enemy watching; `roll` its Stealth, the enemy's passive Perception 14. */
  async function watched({ roll=5 }={}) {
    rules = "bg3"; forgetSettings();
    const scene = sceneOf();
    const sneak = creature(scene, { roll, owner: "p1" });
    const enemy = creature(scene, { disposition: -1, passive: 14 });
    locates = () => false;
    await attemptHide(sneak.actor, sneak);
    return { scene, sneak, enemy };
  }
  const enter = async scene => { locates = () => false; await check(scene); locates = () => true; await check(scene); };
  const spotted = (sneak, enemy) => (sneak.flags["dnd5e-combat"]?.stealth?.spottedBy ?? []).includes(enemy.id);

  describe("VIS-86 — a doubt whispers the GM; being spotted whispers the GM and the creature's owners", () => {
    it("a first failure: a doubt, whispered to the GM alone; a second: spotted, whispered to the GM and the owner", async () => {
      const { scene, sneak, enemy } = await watched();
      await enter(scene);
      expect(spotted(sneak, enemy)).toBe(false);
      expect(said.at(-1)).toEqual({ content: "Furtif.Doute", whisper: ["gm"] });
      await enter(scene);
      expect(spotted(sneak, enemy)).toBe(true);
      expect(said.at(-1)).toEqual({ content: "Furtif.Repere", whisper: ["gm", "p1"] });
    });

    it("a success says nothing; bright light at its square: spotted at once, whispered to the GM and the owner", async () => {
      const { scene, sneak, enemy } = await watched({ roll: 20 });
      await enter(scene);
      expect(said).toEqual([]);
      light = 2;
      await enter(scene);
      expect(spotted(sneak, enemy)).toBe(true);
      expect(said.at(-1)).toEqual({ content: "Furtif.ReperePleineLumiere", whisper: ["gm", "p1"] });
    });
  });

  describe("ROL-190 — the Stealth check is judged once the windows after it are answered", () => {
    /** The windows of each check, answered by hand: `answer(i, total)` gives the total that is kept. */
    const held = () => {
      const open = [];
      afterRoll = () => new Promise(resolve => open.push(total => resolve([{ total }])));
      return { open, answer: (i, total) => open[i](total) };
    };
    const settle = () => new Promise(resolve => setTimeout(resolve, 5));

    it("a failed die rerolled into a success: nothing said while the window is open, then unseen", async () => {
      const { scene, sneak, enemy } = await watched({ roll: 5 });
      const { open, answer } = held();
      const done = enter(scene);
      await settle();
      expect(open).toHaveLength(1);
      expect(said).toEqual([]);
      answer(0, 20);
      await done;
      expect(said).toEqual([]);
      expect(spotted(sneak, enemy)).toBe(false);
    });

    it("the failed die kept: the doubt comes after the answer", async () => {
      const { scene } = await watched({ roll: 5 });
      const { answer } = held();
      const done = enter(scene);
      await settle();
      expect(said).toEqual([]);
      answer(0, 5);
      await done;
      expect(said.at(-1)).toEqual({ content: "Furtif.Doute", whisper: ["gm"] });
    });

    it("while the window of one is open, another hidden creature is detected; one shown meanwhile is not judged", async () => {
      const { scene, sneak, enemy } = await watched({ roll: 5 });
      const other = creature(scene, { roll: 5, owner: "p2" });
      await attemptHide(other.actor, other);
      const { open, answer } = held();
      locates = (o, t) => t === sneak;
      const first = check(scene);
      await settle();
      locates = () => true;
      light = 2;
      const second = check(scene);
      await settle();
      expect(spotted(other, enemy)).toBe(true);
      expect(open).toHaveLength(1);
      said.length = 0;
      sneak.actor.effects = [];
      answer(0, 5);
      await Promise.all([first, second]);
      expect(said).toEqual([]);
    });
  });

  describe("VIS-87 — \"bg3\" mode applies in and out of combat", () => {
    for ( const inCombat of [false, true] ) {
      it(`${inCombat ? "in" : "out of"} combat: two failures as it enters the enemy's view, and it is spotted`, async () => {
        const { scene, sneak, enemy } = await watched();
        if ( inCombat ) fightingWith(sneak, enemy);
        await enter(scene);
        await enter(scene);
        expect(spotted(sneak, enemy)).toBe(true);
      });
    }

    it("2024 rules: no such detection, in or out of combat", async () => {
      const { scene, sneak, enemy } = await watched();
      rules = "2024"; forgetSettings();
      await enter(scene);
      await enter(scene);
      expect(spotted(sneak, enemy)).toBe(false);
      expect(said).toEqual([]);
    });
  });

  describe("VIS-88 — \"bg3\" mode: the hidden creature's token moves at half speed on screen", () => {
    const moveOf = token => { const options = {}; for ( const h of routes.get("preMoveToken") ) h(token, {}, options); return options.animation?.speedMultiplier; };

    it("bg3 and hidden: half speed; bg3 not hidden, or hidden under the 2024 rules: the usual speed", async () => {
      registerStealthMode();
      const { sneak, enemy } = await watched();
      expect(moveOf(sneak)).toBe(0.5);
      expect(moveOf(enemy)).toBeUndefined();
      rules = "2024"; forgetSettings();
      expect(moveOf(sneak)).toBeUndefined();
    });
  });
});
