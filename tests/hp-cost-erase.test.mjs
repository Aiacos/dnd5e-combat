// #532, TRN-169…171: a use given up on a slow link. The user's client erases it in several writes while the GM's client may be taking its
// cost: whoever writes first on the card wins, and only that one goes on. Two clients, each with its own copy of the card, and a server
// that puts their writes in one order.
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";

const MODULE = "dnd5e-combat";
const COST = 3;
let routes;
let open = false;

vi.mock("../module/scripts/runtime/router.mjs", () => ({ route: (hook, handler) => routes.set(hook, handler) }));
vi.mock("../module/scripts/runtime/shared.mjs", () => ({ log: vi.fn(), loc: (key, data) => `${key} ${data?.name ?? ""}`.trim(),
  sleep: ms => new Promise(resolve => setTimeout(resolve, ms)), waitForDice: async () => {} }));
vi.mock("../module/scripts/adapter/content/content.mjs", () => ({ contentOf: () => ({ entry: { hpCost: { formula: String(COST) } } }) }));
vi.mock("../module/scripts/adapter/spells/concentration.mjs", () => ({ concentrationEffectOf: () => null }));
vi.mock("../module/scripts/runtime/spells/former-concentration.mjs", () => ({ askedAfterPayment: () => ({}), settleFormer: async () => {},
  stillOpen: () => open }));

/** What the server holds: the card's flags, whether it exists, what the creature lost and got back. */
let world;
/** A write takes `up` to reach the server, its result `down` to come back; the other client reads it after its own `down`. */
const LINKS = { author: { up: 0, down: 0 }, gm: { up: 0, down: 0 } };
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

function cardOf(client) {
  const flags = { hpCostHeld: true };
  const card = { id: "card", type: "usage", isAuthor: client === "author", timestamp: Date.now(), system: { deltas: {} }, rolls: [], flags, author: { active: true },
    getFlag: (scope, key) => flags[key], getAssociatedActivity: () => world.activity, getAssociatedItem: () => world.item, getAssociatedActor: () => world.actor };
  const write = async apply => {
    await wait(LINKS[client].up);
    if ( !world.exists ) throw new Error("the card does not exist");
    const own = apply(world.flags);
    for ( const other of ["author", "gm"].filter(c => c !== client) ) wait(LINKS[other].down).then(() => own(world.cards[other].flags));
    await wait(LINKS[client].down);
    own(flags);
  };
  const set = (key, value) => write(server => { server[key] = value; world.writes.push(`${client}: ${key} ${value}`); return copy => { copy[key] = value; }; });
  card.setFlag = async (_scope, key, value) => {
    await set(key, value);
    if ( (key === "hpCostHeld") && (value === false) && (client === "author") ) wait(LINKS.gm.down).then(() => world.gm.released());
  };
  card.unsetFlag = (_scope, key) => set(key, undefined);
  card.delete = () => write(() => { world.exists = false; return () => {}; });
  return card;
}

/** One client: its own copy of the two modules, its own copy of the card. */
async function client(name) {
  vi.resetModules();
  routes = new Map();
  const cost = await import("../module/scripts/runtime/health/hp-cost.mjs");
  const cancel = await import("../module/scripts/runtime/engine/cancel.mjs");
  cost.registerHpCost();
  const own = routes;
  const card = world.cards[name];
  return { cost, cancel, card, used: () => own.get("dnd5e.postUseActivity")(world.activity, {}, { message: card }),
    /** A die of the use, rolled by somebody else than its author, comes to the chat. */
    rolled: () => own.get("createChatMessage")({ type: "attack", rolls: [{}], author: {}, _source: { system: { origin: "card" } } }),
    released: () => own.get("updateChatMessage")(card, { flags: { [MODULE]: { hpCostHeld: false } } }) };
}

beforeEach(async () => {
  vi.useFakeTimers();
  open = false;
  Object.assign(LINKS.author, { up: 0, down: 0 });
  Object.assign(LINKS.gm, { up: 0, down: 0 });
  const actor = { name: "Mage", system: { attributes: { hp: { value: 20, temp: 0 } } }, getRollData: () => ({}),
    applyDamage: async ([{ value }]) => { actor.system.attributes.hp.value -= value; } };
  const item = { name: "Costly Bolt", uuid: "item", actor };
  world = { exists: true, flags: { hpCostHeld: true }, writes: [], costCards: 0, refunds: 0, told: [], actor, item };
  world.activity = { id: "attack", uuid: "activity", type: "attack", item, actor, getRollData: () => ({}), refund: async () => { await wait(LINKS.author.up); world.refunds++; } };
  world.cards = { author: null, gm: null };
  world.cards.author = cardOf("author");
  world.cards.gm = cardOf("gm");
  vi.stubGlobal("foundry", { utils: { getProperty: (o, path) => path.split(".").reduce((v, k) => v?.[k], o), setProperty: () => {} } });
  // Only the GM's client looks a card up by its id; the author's reads its own chat log.
  vi.stubGlobal("game", { messages: { has: () => world.exists, get: id => ((id === "card") && world.exists) ? world.cards.gm : undefined,
    contents: [world.cards.author] } });
  vi.stubGlobal("Hooks", { callAll: () => {} });
  vi.stubGlobal("fromUuidSync", () => actor);   // the cost is applied in the creature's turn (§892)
  vi.stubGlobal("ChatMessage", { implementation: { getSpeaker: () => ({}) } });
  vi.stubGlobal("Roll", class { evaluate() { this.total = COST; return Promise.resolve(this); } toMessage() { world.costCards++; return Promise.resolve({}); } });
  vi.stubGlobal("ui", { notifications: { info: text => world.told.push(text), warn: text => world.told.push(text) } });
  world.author = await client("author");
  world.gm = await client("gm");
});

afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

const lost = () => 20 - world.actor.system.attributes.hp.value;
const givenUp = () => ({ exists: world.exists, lost: lost(), costCards: world.costCards, refunds: world.refunds });
const NOTHING_SPENT = { exists: false, lost: 0, costCards: 0, refunds: 1 };
const STANDS = { exists: true, lost: COST, costCards: 1, refunds: 0 };

describe("a use with a cost in Hit Points given up on a slow link (#532)", () => {
  it("erase first: the watchdog does not take the cost while the card is on its way out", async () => {
    Object.assign(LINKS.author, { up: 6000, down: 200 });
    world.author.used();
    await vi.advanceTimersByTimeAsync(2100);   // one look of the watchdog with nothing open
    const erase = world.author.cancel.cancelUsage(world.author.card);
    await vi.advanceTimersByTimeAsync(60000);
    await erase;
    expect(givenUp()).toEqual(NOTHING_SPENT);
    expect(world.told).toEqual(["Annulation.Faite Costly Bolt"]);
  });

  it("erase first, a die rolled by the GM meanwhile: the GM reads the mark and takes nothing", async () => {
    Object.assign(LINKS.author, { up: 300, down: 300 });
    Object.assign(LINKS.gm, { up: 500, down: 300 });
    const erase = world.author.cancel.cancelUsage(world.author.card);
    world.gm.rolled();                         // the GM's client does not know yet
    await vi.advanceTimersByTimeAsync(60000);
    await erase;
    expect(world.writes[0]).toBe("author: cancelled true");
    expect(givenUp()).toEqual(NOTHING_SPENT);
  });

  it("pay first, the erase sent before the user's client could know: the use stands, nothing is given back, its user is told", async () => {
    Object.assign(LINKS.author, { up: 500, down: 300 });
    Object.assign(LINKS.gm, { up: 300, down: 300 });
    world.gm.rolled();
    const erase = world.author.cancel.cancelUsage(world.author.card);
    await vi.advanceTimersByTimeAsync(60000);
    await erase;
    expect(world.writes[0]).toBe("gm: hpCostHeld false");
    expect(givenUp()).toEqual(STANDS);
    expect(world.flags.cancelled).toBe(undefined);
    expect(world.told).toEqual(["CoutPV.DejaPaye Costly Bolt"]);
  });

  it("pay first by the watchdog, its write still on its way: the use can no longer be given up", async () => {
    Object.assign(LINKS.author, { up: 5000, down: 200 });
    world.author.used();
    await vi.advanceTimersByTimeAsync(4100);   // released, not written yet
    expect(world.flags.hpCostHeld).toBe(true);
    expect(world.author.cancel.pendingUsageOf(world.activity)).toBe(null);
    expect(world.author.cancel.paidUsageOf(world.activity)).toBe(world.author.card);
    const erase = world.author.cancel.cancelUsage(world.author.card);
    await vi.advanceTimersByTimeAsync(60000);
    await erase;
    expect(givenUp()).toEqual(STANDS);
    expect(world.told).toEqual(["CoutPV.DejaPaye Costly Bolt"]);
  });

  it("nobody gives it up: paid once, by the watchdog and a roll together", async () => {
    Object.assign(LINKS.author, { up: 700, down: 700 });
    world.author.used();
    await vi.advanceTimersByTimeAsync(4100);
    world.gm.rolled();
    await vi.advanceTimersByTimeAsync(60000);
    expect(givenUp()).toEqual(STANDS);
  });

  it("an erase the server refuses leaves the card as it was: nothing is taken, and its next roll pays", async () => {
    world.author.used();
    world.activity.refund = async () => { throw new Error("refused"); };
    const erase = expect(world.author.cancel.cancelUsage(world.author.card)).rejects.toThrow("refused");
    await vi.advanceTimersByTimeAsync(20000);
    await erase;
    expect(givenUp()).toEqual({ exists: true, lost: 0, costCards: 0, refunds: 0 });
    expect(world.flags.cancelled).toBe(undefined);
    world.gm.rolled();
    await vi.advanceTimersByTimeAsync(20000);
    expect(givenUp()).toEqual(STANDS);
  });
});
