import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { basicsGrantFor, NPC_BASICS_MODES, BASICS_MOMENTS } from "../module/scripts/core/turn/npc-basics.mjs";

/**
 * Issue #420 (draft rows TRN-N01 to TRN-N04): who gets the base action items in each mode of `npcBasicActions`.
 */
const routes = new Map();
vi.mock("../module/scripts/runtime/router.mjs", () => ({ route: (hook, handler) => routes.set(hook, handler) }));
vi.mock("../module/scripts/adapter/turn/basics.mjs", () => ({
  basicActionData: kind => ({ name: kind }),
  missingBasicActions: (actor, { familiar }={}) => (familiar ? ["dodge"] : ["dash", "dodge", "unarmed"]).filter(k => !actor.items.includes(k))
}));
vi.mock("../module/scripts/adapter/summons/familiar.mjs", () => ({ isFamiliarActor: a => !!a.familiar, isFamiliarToken: t => !!t?.actor?.familiar }));
vi.mock("../module/scripts/adapter/effects/conditions.mjs", () => ({ rangedFeatsOf: () => ({}) }));

const { registerBasics } = await import("../module/scripts/runtime/turn/basics.mjs");

const base = { enabled: true, npcMode: "combat", type: "npc", familiar: false, onToken: true, moment: "combat" };

describe("#420: who gets the base actions (pure)", () => {
  it("the modes, the default first", () => {
    expect(NPC_BASICS_MODES).toEqual(["never", "request", "combat"]);
  });

  it("an NPC on a token, in combat: all of them in the mode \"combat\" only", () => {
    expect(basicsGrantFor(base)).toBe("all");
    expect(basicsGrantFor({ ...base, npcMode: "never" })).toBeNull();
    expect(basicsGrantFor({ ...base, npcMode: "request" })).toBeNull();
  });

  it("an NPC outside a combat or request moment gets nothing, whatever the mode", () => {
    for ( const moment of BASICS_MOMENTS.filter(m => !["combat", "request"].includes(m)) ) expect(basicsGrantFor({ ...base, moment })).toBeNull();
  });

  it("N2: on request, an NPC gets them in the modes \"request\" and \"combat\", never in \"never\"", () => {
    expect(basicsGrantFor({ ...base, moment: "request", npcMode: "request" })).toBe("all");
    expect(basicsGrantFor({ ...base, moment: "request", npcMode: "combat" })).toBe("all");
    expect(basicsGrantFor({ ...base, moment: "request", npcMode: "never" })).toBeNull();
    expect(basicsGrantFor({ ...base, moment: "request", npcMode: "request", onToken: false })).toBeNull();
  });

  it("the base actor of an unlinked token (directory) is never changed", () => {
    expect(basicsGrantFor({ ...base, onToken: false })).toBeNull();
  });

  it("provideBasicActions off: nobody", () => {
    expect(basicsGrantFor({ ...base, enabled: false })).toBeNull();
    expect(basicsGrantFor({ ...base, enabled: false, type: "character" })).toBeNull();
    expect(basicsGrantFor({ ...base, enabled: false, familiar: true })).toBeNull();
  });

  it("a character: all of them at every moment, in every mode (unchanged)", () => {
    for ( const npcMode of NPC_BASICS_MODES ) for ( const moment of BASICS_MOMENTS ) {
      expect(basicsGrantFor({ ...base, type: "character", npcMode, moment, onToken: false })).toBe("all");
    }
  });

  it("a familiar keeps its own rule (no attacks), even in the mode \"combat\"", () => {
    for ( const npcMode of NPC_BASICS_MODES ) for ( const moment of BASICS_MOMENTS ) {
      expect(basicsGrantFor({ ...base, familiar: true, npcMode, moment })).toBe("familiar");
    }
    expect(basicsGrantFor({ ...base, familiar: true, onToken: false })).toBeNull();
  });

  it("other actor types (vehicle, group) get nothing", () => {
    expect(basicsGrantFor({ ...base, type: "vehicle" })).toBeNull();
    expect(basicsGrantFor({ ...base, type: "group" })).toBeNull();
  });
});

/** A fake actor; `isToken` for an unlinked token's actor, `linked` for a linked one. */
function actor(name, { type="npc", isToken=false, linked=false, familiar=false }={}) {
  const a = { name, uuid: `Actor.${name}`, type, isToken, familiar, prototypeToken: { actorLink: linked }, items: [], created: [] };
  a.createEmbeddedDocuments = async (_t, data) => { a.created.push(data.map(d => d.name)); a.items.push(...data.map(d => d.name)); };
  return a;
}

let mode = "never";
let enabled = true;
beforeEach(() => {
  routes.clear();
  mode = "never";
  enabled = true;
  globalThis.game = { settings: { register: () => {}, get: (_m, key) => (key === "npcBasicActions" ? mode : enabled) },
    user: { isGM: true }, i18n: { localize: k => k, format: k => k } };
  globalThis.ui = { notifications: { warn: vi.fn() } };
  registerBasics();
});
afterEach(() => { delete globalThis.game; delete globalThis.ui; });

describe("#420: the hooks", () => {
  it("mode \"combat\": a combat starts with an unlinked token and a linked NPC — both get them", async () => {
    mode = "combat";
    const goblin = actor("Goblin", { isToken: true });
    const captain = actor("Captain", { linked: true });
    const directory = actor("Goblin base");
    await routes.get("combatStart")({ combatants: [{ actor: goblin }, { actor: captain }, { actor: directory }] });
    expect(goblin.created).toEqual([["dash", "dodge", "unarmed"]]);
    expect(captain.created).toEqual([["dash", "dodge", "unarmed"]]);
    expect(directory.created).toEqual([]);
  });

  it("mode \"combat\": an NPC that joins a running combat gets them; added before the start, it waits for the start", async () => {
    mode = "combat";
    const late = actor("Late", { isToken: true });
    await routes.get("createCombatant")({ actor: late, combat: { started: false } });
    expect(late.created).toEqual([]);
    await routes.get("createCombatant")({ actor: late, combat: { started: true } });
    expect(late.created).toEqual([["dash", "dodge", "unarmed"]]);
  });

  it("modes \"never\" and \"request\": no NPC gets any, a character still does", async () => {
    for ( const m of ["never", "request"] ) {
      mode = m;
      const goblin = actor("Goblin", { isToken: true });
      const hero = actor("Hero", { type: "character", linked: true });
      await routes.get("combatStart")({ combatants: [{ actor: goblin }, { actor: hero }] });
      await routes.get("createCombatant")({ actor: goblin, combat: { started: true } });
      expect(goblin.created).toEqual([]);
      expect(hero.created).toEqual([["dash", "dodge", "unarmed"]]);
    }
  });

  it("mode \"combat\": world load and actor creation give nothing to an NPC", async () => {
    mode = "combat";
    const npc = actor("Ogre", { linked: true });
    globalThis.game.actors = [npc];
    globalThis.game.scenes = [];
    await routes.get("ready")();
    await routes.get("createActor")(npc);
    expect(npc.created).toEqual([]);
  });

  it("provideBasicActions off: mode \"combat\" gives nothing", async () => {
    mode = "combat";
    enabled = false;
    const goblin = actor("Goblin", { isToken: true });
    await routes.get("combatStart")({ combatants: [{ actor: goblin }] });
    expect(goblin.created).toEqual([]);
  });

  it("a familiar in combat keeps the familiar's list in mode \"combat\"", async () => {
    mode = "combat";
    const owl = actor("Owl", { isToken: true, familiar: true });
    await routes.get("combatStart")({ combatants: [{ actor: owl }] });
    expect(owl.created).toEqual([["dodge"]]);
  });
});

describe("#420 N2: the GM's token-menu entry and api.basics.give", () => {
  const menu = target => { const entries = []; routes.get("dnd5e-combat.tokenMenu")(entries, { token: target, target }); return entries; };
  const tokenOf = a => ({ actor: a });

  it("the entry is offered on an NPC token that lacks some, in the modes \"request\" and \"combat\"", async () => {
    for ( const m of ["request", "combat"] ) {
      mode = m;
      const goblin = actor("Goblin", { isToken: true });
      const entries = menu(tokenOf(goblin));
      expect(entries.map(e => e.label)).toEqual(["DND5ECOMBAT.Menu.DonnerActionsBase"]);
      await entries[0].run();
      expect(goblin.created).toEqual([["dash", "dodge", "unarmed"]]);
      expect(menu(tokenOf(goblin))).toEqual([]);   // nothing missing any more
    }
  });

  it("opposites: mode \"never\", a character's token, a familiar, a player's menu", () => {
    mode = "never";
    expect(menu(tokenOf(actor("Goblin", { isToken: true })))).toEqual([]);
    mode = "request";
    expect(menu(tokenOf(actor("Hero", { type: "character", linked: true })))).toEqual([]);
    expect(menu(tokenOf(actor("Owl", { isToken: true, familiar: true })))).toEqual([]);
    globalThis.game.user.isGM = false;
    expect(menu(tokenOf(actor("Goblin", { isToken: true })))).toEqual([]);
  });

  it("api.basics.give from a player's client: refused with a warning, nothing given", async () => {
    mode = "request";
    globalThis.game.user.isGM = false;
    const { giveBasics } = await import("../module/scripts/runtime/turn/basics.mjs");
    const goblin = actor("Goblin", { isToken: true });
    expect(await giveBasics(tokenOf(goblin))).toBe(false);
    expect(goblin.created).toEqual([]);
    expect(globalThis.ui.notifications.warn).toHaveBeenCalled();
  });
});
