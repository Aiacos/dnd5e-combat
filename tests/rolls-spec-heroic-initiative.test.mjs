/**
 * ROLLS spec proof ROL-111: Heroic Inspiration on an Initiative roll corrects the combatant's Initiative, and each correction is added to
 * the value in force (not to the roll's own total). The runtime's Initiative listener runs with its router, question and dice faked.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

const routes = [];
let asked = 0;
vi.mock("../module/scripts/runtime/router.mjs", () => ({ route: (hook, fn, opts) => routes.push({ hook, fn, opts }) }));
vi.mock("../module/scripts/runtime/shared.mjs", () => ({
  loc: key => key, log: () => {}, notice: vi.fn(), tokenOfActor: () => null, waitForDice: async () => {}
}));
vi.mock("../module/scripts/adapter/rolls/heroic.mjs", async orig => ({
  ...(await orig()),
  hasHeroic: actor => actor?.heroic === true,
  askHeroic: async () => { asked++; return { id: "0" }; },
  spendHeroic: async actor => { actor.heroic = false; return true; }
}));
vi.mock("../module/scripts/adapter/content/content.mjs", () => ({ contentOf: () => ({ entry: null }) }));
vi.mock("../module/scripts/adapter/turn/turn.mjs", () => ({ speakerTokenOf: () => null }));

let nextDie = 15;
globalThis.Roll = class { constructor(formula) { this.formula = formula; } async evaluate() { this.total = nextDie; return this; }
  async toMessage() { return null; } };
globalThis.ChatMessage = { implementation: { getSpeaker: () => ({}) } };
globalThis.CONFIG = { queries: {} };

const { registerHeroic } = await import("../module/scripts/runtime/rolls/heroic.mjs");

function combatWith(combatant) {
  globalThis.game = {
    i18n: { localize: key => key },
    settings: { register: () => {} },
    combats: { contents: [{ combatants: combatant ? [combatant] : [] }] }
  };
}
const initiativeCard = (total, d20) => ({ id: `msg-${total}-${d20}`, speaker: { token: "tok1" },
  getFlag: (scope, key) => (scope === "core") && (key === "initiativeRoll"),
  rolls: [{ total, dice: [{ faces: 20, results: [{ result: d20 }], modifiers: [], options: {} }] }] });

beforeEach(() => { routes.length = 0; combatWith(null); registerHeroic(); });
const initiativeListener = () => routes.filter(r => r.hook === "createChatMessage").at(-1).fn;

describe("ROL-111 — Heroic Inspiration on Initiative corrects the combatant's Initiative on the value in force", () => {
  it("the rerolled d20 (5 → 15) adds its difference to the combatant's Initiative (12 → 22)", async () => {
    const actor = { heroic: true, name: "Hero", uuid: "Actor.hero" };
    const combatant = { tokenId: "tok1", initiative: 12, actor, update: vi.fn(async data => Object.assign(combatant, data)) };
    combatWith(combatant);
    nextDie = 15;
    await initiativeListener()(initiativeCard(12, 5));
    expect(combatant.update).toHaveBeenCalledWith({ initiative: 22 });
  });

  it("a second correction stacks on the current value, not on the roll's total", async () => {
    const actor = { heroic: true, name: "Hero", uuid: "Actor.hero" };
    // A first correction already moved the Initiative to 22; the card of that value is read again with a new Inspiration.
    const combatant = { tokenId: "tok1", initiative: 22, actor, update: vi.fn(async data => Object.assign(combatant, data)) };
    combatWith(combatant);
    nextDie = 9;
    await initiativeListener()(initiativeCard(22, 6));
    expect(combatant.update).toHaveBeenCalledWith({ initiative: 25 });
  });

  it("opposite: no Heroic Inspiration, or a message that is not an Initiative roll: the Initiative is untouched", async () => {
    const combatant = { tokenId: "tok1", initiative: 12, actor: { heroic: false }, update: vi.fn() };
    combatWith(combatant);
    await initiativeListener()(initiativeCard(12, 5));
    combatant.actor.heroic = true;
    await initiativeListener()({ ...initiativeCard(12, 5), getFlag: () => false });
    expect(combatant.update).not.toHaveBeenCalled();
  });
});

describe("VIS-175 / VIS-176 — Heroic Inspiration is not offered on a roll hidden from the players (its window shows the total)", () => {
  const check = options => {
    asked = 0;
    const roll = { total: 12, options, dice: [{ faces: 20, results: [{ result: 5 }], modifiers: [], options: {} }] };
    return routes.find(r => r.hook === "dnd5e.rollSkill").fn([roll], { skill: "prc", subject: { heroic: true, isOwner: true, name: "Hero", uuid: "Actor.hero" } });
  };

  it("the Search roll: no window; a Perception check asked any other way: the window", async () => {
    globalThis.CONFIG.DND5E = { skills: { prc: { label: "Perception" } } };
    await check({ "dnd5e-combat": { hidden: true } });
    expect(asked).toBe(0);
    await check({});
    expect(asked).toBe(1);
  });
});
