/**
 * An object placed by the last scroll: dnd5e deletes the scroll (and the copy of the spell it cast) as it is read, the token's origin then
 * leads nowhere. The copy noted on the token at summon time keeps it a piloted object of its reader.
 */
import { describe, it, expect, beforeAll, beforeEach } from "vitest";

let keepSummonItem, summonItemOf, summonItemOfActor, placingItemOf, pilotOf, leashedObjectsOf, groupTokens, spellCommandOf, replacedSummons, noteSummonExpiry, beyondSpellRange, summonTokenFor, summonsOfWith, built;
const docs = new Map();

const CACHED = ".Item.scroll0000000000.Activity.cast000000000000";
const itemData = (over={}) => ({ _id: "spell1", name: "Mage Hand", type: "spell", flags: { dnd5e: { cachedFor: CACHED } },
  system: { identifier: "mage-hand", level: 0, range: { value: 30, units: "ft", special: "" }, duration: { value: 1, units: "minute" },
    description: { value: "<p>text</p>" }, activities: { summon: { type: "summon" } }, materials: { value: "text" } }, effects: [{ name: "text" }], ...over });
class FakeItem {
  constructor(data, { parent }={}) {
    built++;
    Object.assign(this, structuredClone(data));
    // dnd5e's ConsumableData has no level, range nor duration: a data model drops what its schema does not know.
    if ( data.type === "consumable" ) for ( const key of ["level", "range", "duration"] ) delete this.system[key];
    if ( this.system.properties ) this.system.properties = new Set(this.system.properties);
    this.source = data; this.parent = this.actor = parent; this.id = data._id; this.uuid = `${parent.uuid}.Item.${this.id}`; this.effects = [];
  }
  getFlag(scope, key) { return this.flags?.[scope]?.[key]; }
  toObject() { return structuredClone(this.source); }
}

let actor, scene;
const kept = (item, activity={}) => {
  const config = { tokenUpdates: {} };
  keepSummonItem({ item, ...activity }, config);
  return config.tokenUpdates["flags.dnd5e-combat.summonItem"];
};
const summon = (item, activity={}) => {
  const token = { id: `obj${scene.tokens.length}`, _stats: { createdTime: scene.tokens.length }, parent: scene, actorLink: false, flags: { "dnd5e-combat": { summonItem: kept(item, activity) } },
    _source: { delta: { flags: { dnd5e: { summon: { origin: item.uuid } } } } },
    getFlag(scope, key) { return this.flags[scope]?.[key]; }, async setFlag(scope, key, value) { this.flags[scope][key] = value; },
    actor: { getFlag: (scope, key) => ({ "summon.origin": item.uuid, "summon.activity": activity.id, summon: { origin: item.uuid } })[key] } };
  scene.tokens.push(token);
  return token;
};
/** Stands the token at `x` pixels (100 = 5 ft). */
const stand = (token, x) => Object.assign(token, { _source: { ...token._source, x, y: 0, elevation: 0, width: 1, height: 1 } });
const consume = item => { actor.items.delete(item.id); docs.delete(item.uuid); };

beforeAll(async () => {
  globalThis.Hooks ??= { on() {}, once() {}, callAll() {}, call: () => true };
  globalThis.Item = { implementation: FakeItem };
  globalThis.foundry = { ...globalThis.foundry, utils: { ...globalThis.foundry?.utils, deepClone: structuredClone, isNewerVersion: () => false } };
  globalThis.fromUuidSync = uuid => docs.get(uuid) ?? null;
  globalThis.game = { settings: { get: () => undefined }, modules: { get: () => null }, actors: new Map(), scenes: [], user: { isGM: true }, i18n: { lang: "en", localize: k => k } };
  globalThis.CONFIG = { ...globalThis.CONFIG, DND5E: { sourceBooks: {}, timeUnits: { minute: { conversion: 1 }, hour: { conversion: 60 } } } };
  ({ keepSummonItem, summonItemOf, summonItemOfActor, placingItemOf } = await import("../module/scripts/adapter/summons/summon-item.mjs"));
  ({ pilotOf, leashedObjectsOf, groupTokens, spellCommandOf, beyondSpellRange, summonTokenFor, summonsOfWith } = await import("../module/scripts/adapter/summons/pilot.mjs"));
  ({ replacedSummons, noteSummonExpiry } = await import("../module/scripts/adapter/summons/summons.mjs"));
}, 60000);

let spell;
beforeEach(() => {
  built = 0;
  docs.clear();
  scene = { tokens: [], grid: { units: "ft", distance: 5, sizeX: 100, sizeY: 100, isGridless: true,
    measurePath: ([p, q]) => ({ distance: Math.abs(p.x - q.x) / 20 }) } };
  game.scenes = [scene];
  actor = { uuid: "Actor.mage", id: "mage", getFlag: () => undefined, items: new Map([["scroll0000000000", { type: "consumable", system: { uses: { autoDestroy: true } } }]]) };
  docs.set(actor.uuid, actor);
  spell = new FakeItem(itemData(), { parent: actor });
  actor.items.set(spell.id, spell);
  docs.set(spell.uuid, spell);
  built = 0;
});

describe("the item a summoned object comes from", () => {
  it("the last scroll consumed: still a piloted object of its reader, its item rebuilt once, with the same uuid and range", () => {
    const token = summon(spell);
    expect(pilotOf(token)?.item).toBe(spell);
    consume(spell);
    const pilot = pilotOf(token);
    expect(pilot?.summoner).toBe(actor);
    expect([pilot.item.uuid, pilot.item.system.range.value, pilot.rule.leash]).toEqual([spell.uuid, 30, true]);
    pilotOf(token);
    expect(built).toBe(1);
  });

  it("its reader's own move finds it, to hold it to the spell's range", () => {
    const token = summon(spell);
    consume(spell);
    expect(leashedObjectsOf({ actor, actorLink: true }).map(o => o.token)).toEqual([token]);
  });

  it("opposite: a spell of the sheet is not copied; once deleted, nothing is read from the token", () => {
    const own = new FakeItem(itemData({ _id: "own", flags: {} }), { parent: actor });
    actor.items.set("own", own);
    docs.set(own.uuid, own);
    const token = summon(own);
    expect(token.flags["dnd5e-combat"].summonItem).toBeUndefined();
    consume(own);
    expect(summonItemOf(token)).toBeNull();
  });

  it("SUI-83: placed by a cast without DAS, no rule of DAS is read for it, though what it is stays known", () => {
    const token = summon(spell);
    token.flags["dnd5e-combat"].vanilla = true;
    expect([pilotOf(token), summonItemOf(token), leashedObjectsOf({ actor, actorLink: true })]).toEqual([null, null, []]);
    expect(placingItemOf(token)).toBe(spell);
  });

  it("read from the summoned actor: the same answer as from its token, marked or from the last scroll", () => {
    const token = summon(spell);
    token.actor.token = token;
    expect(summonItemOfActor(token.actor)).toBe(spell);
    consume(spell);
    expect(summonItemOfActor(token.actor)?.uuid).toBe(spell.uuid);
    token.flags["dnd5e-combat"].vanilla = true;
    expect(summonItemOfActor(token.actor)).toBeNull();
    expect(summonItemOfActor(actor)).toBeNull();
  });

  it("opposite: the reader's sheet gone, there is nobody to command it", () => {
    const token = summon(spell);
    consume(spell);
    docs.delete(actor.uuid);
    expect(pilotOf(token)).toBeNull();
  });
});

describe("two casts of the same spell, by the same caster", () => {
  const plain = token => { token.flags["dnd5e-combat"].vanilla = true; return token; };
  /** A spell of the sheet, beside the one the last scroll cast. */
  const sheet = (over={}) => {
    const item = new FakeItem(itemData({ _id: "own", flags: {}, ...over }), { parent: actor });
    actor.items.set("own", item);
    docs.set(item.uuid, item);
    return item;
  };

  it("SUM-130: a new Mage Hand replaces the one of the last scroll, and the one of the last scroll replaces the sheet's", () => {
    const own = sheet();
    const first = summon(spell);
    consume(spell);
    const second = summon(own);
    expect(replacedSummons(second)).toEqual([first]);
    expect(replacedSummons(first)).toEqual([]);
    scene.tokens = [];
    const older = summon(own);
    expect(replacedSummons(summon(spell))).toEqual([older]);
  });

  it("SUI-83: a hand cast without DAS is not replaced, and replaces nothing", () => {
    const own = sheet();
    const marked = plain(summon(own));
    const usual = summon(own);
    expect(replacedSummons(usual)).toEqual([]);
    plain(usual);
    delete marked.flags["dnd5e-combat"].vanilla;
    expect(replacedSummons(usual)).toEqual([]);
  });

  it("Dancing Lights cast without DAS, then as usual: the command goes to the usual ones, and only they are its group", () => {
    const lights = sheet({ name: "Dancing Lights", system: { identifier: "dancing-lights", range: { value: 120, units: "ft" } } });
    const command = { type: "utility", activation: { type: "bonus" }, item: lights };
    const marked = plain(summon(lights));
    expect(spellCommandOf(command)).toBeNull();
    const usual = [summon(lights), summon(lights)];
    expect(spellCommandOf(command)?.token).toBe(usual[0]);
    expect(groupTokens(pilotOf(usual[1]))).toEqual(usual);
    expect(groupTokens(pilotOf(usual[1]))).not.toContain(marked);
  });
});

describe("what is copied on the token", () => {
  it("only what the rules read: no text, no activity, no effect", () => {
    expect(kept(spell)).toEqual({ _id: "spell1", name: "Mage Hand", type: "spell", system: { identifier: "mage-hand", level: 0,
      range: { value: 30, units: "ft" }, duration: { value: 1, units: "minute" }, properties: [] } });
  });

  it("the summoning activity's own duration, its concentration, and the item's own rule set by the GM", () => {
    spell.flags["dnd5e-combat"] = { summon: { initiative: "own" }, other: "text" };
    const copy = kept(spell, { duration: { value: 1, units: "hour", concentration: true, special: "text" } });
    expect([copy.system.duration, copy.system.properties, copy.flags]).toEqual([{ value: 1, units: "hour" }, ["concentration"], { "dnd5e-combat": { summon: { initiative: "own" } } }]);
  });

  it("opposite: nothing without a summon rule, nor when dnd5e keeps the item once used (a wand)", () => {
    spell.system.identifier = "no-rule-here";
    expect(kept(spell)).toBeUndefined();
    spell.system.identifier = "mage-hand";
    actor.items.get("scroll0000000000").system.uses.autoDestroy = false;
    expect(kept(spell)).toBeUndefined();
  });
});

describe("the last of a consumable that summons by itself (its type has no level, range nor duration)", () => {
  const HOUR = { value: 1, units: "hour" };
  const consumable = (identifier, activities={}) => {
    const item = new FakeItem({ _id: "gem", name: identifier, type: "consumable", flags: {}, system: { identifier, uses: { autoDestroy: true }, properties: [], activities } }, { parent: actor });
    actor.items.set("gem", item);
    docs.set(item.uuid, item);
    return item;
  };

  it("an elemental gem, one hour: its elemental still has its end time once the gem is gone", async () => {
    const gem = consumable("elemental-gem");
    const token = summon(gem, { id: "act", duration: HOUR });
    consume(gem);
    expect(await noteSummonExpiry(token, 1000)).toBe(4600);
    expect(token.flags["dnd5e-combat"].expiresAt).toBe(4600);
  });

  it("opposite: a gem whose activity asks for concentration has no end time of its own", async () => {
    const gem = consumable("elemental-gem");
    const token = summon(gem, { id: "act", duration: { ...HOUR, concentration: true } });
    consume(gem);
    expect(await noteSummonExpiry(token, 1000)).toBeNull();
  });

  it("a scroll made by dnd5e carries the spell's range on its activity: the hand is held to it, scroll left or not", () => {
    const activity = { id: "act", range: { value: 30, units: "ft" }, duration: { value: 1, units: "minute" } };
    const scroll = consumable("mage-hand");
    scroll.system.activities = new Map([["act", activity]]);
    const token = stand(summon(scroll, activity), 1000);
    scene.tokens.push(stand({ parent: scene, actorId: "mage", actorLink: true }, 0));
    expect(beyondSpellRange(pilotOf(token))).toBe(true);
    consume(scroll);
    expect(beyondSpellRange(pilotOf(token))).toBe(true);
    stand(token, 100);
    expect(beyondSpellRange(pilotOf(token))).toBe(false);
  });
});

describe("the copy of a spell, its scroll already deleted", () => {
  it("kept: dnd5e deletes that copy too, a moment later", () => {
    actor.items.delete("scroll0000000000");
    expect(kept(spell)?.system.identifier).toBe("mage-hand");
  });
});

describe("SUI-83: a token placed without DAS is not its summoner's in DAS's rules", () => {
  const pair = () => {
    const [marked, usual] = [summon(spell), summon(spell)];
    marked.flags["dnd5e-combat"].vanilla = true;
    for ( const t of [marked, usual] ) t.actor.token = t;
    return [marked, usual];
  };

  it("nothing is pulled towards it, and it holds no grapple: the usual one is taken, or none", () => {
    const [marked, usual] = pair();
    expect(summonTokenFor(actor, spell, scene)).toBe(usual);
    scene.tokens = [marked];
    expect(summonTokenFor(actor, spell, scene)).toBeNull();
  });

  it("Invoke Duplicity cast without DAS gives none of DAS's Advantage; cast as usual, it does", async () => {
    globalThis.canvas = {};   // no canvas ready: sight unknown, taken as seen
    const { factsFor } = await import("../module/scripts/adapter/engine/facts.mjs");
    const [marked, usual] = pair();
    const targetToken = stand({ id: "goblin", parent: scene, actor: { uuid: "Actor.goblin", items: [], getFlag: () => undefined } }, 0);
    const near = () => factsFor({ source: actor, target: targetToken.actor, targetToken })["source.summonNearTarget"]({ item: "mage-hand", distance: 5, units: "ft" });
    for ( const token of [marked, usual] ) stand(token, 100);
    scene.tokens = [marked];
    expect(near()).toBe(false);
    scene.tokens = [marked, usual];
    expect(near()).toBe(true);
  });

  it("the rules that ask who summoned a creature: nobody for the marked one", async () => {
    const { summonerOf } = await import("../module/scripts/adapter/engine/facts.mjs");
    const { summonInfoOf } = await import("../module/scripts/adapter/engine/triggers.mjs");
    const [marked, usual] = pair();
    expect([summonerOf(marked.actor), summonInfoOf(marked.actor)]).toEqual([null, null]);
    expect([summonerOf(usual.actor), summonInfoOf(usual.actor)?.summoner]).toEqual([actor, actor]);
    consume(spell);
    expect([summonerOf(usual.actor), summonInfoOf(usual.actor)?.summoner]).toEqual([actor, actor]);
  });
});

describe("the mark of a summon, read without building the actors of the unlinked tokens", () => {
  /** An unlinked token whose actor is not built, as core leaves it until `actor` is read (`isLazyDelta`, documents/token.mjs). */
  let read;
  const lazyToken = ({ delta = null, actorId = "wolf", origin = null, on = scene }={}) => {
    const token = { id: `lazy${on.tokens.length}`, parent: on, actorLink: false, actorId, flags: {}, isLazyDelta: true, _source: { delta },
      getFlag(scope, key) { return this.flags[scope]?.[key]; },
      get actor() { if ( token.isLazyDelta ) read.push(token); token.isLazyDelta = false; return { getFlag: (_scope, key) => (key === "summon.origin" ? origin : undefined) }; } };
    on.tokens.push(token);
    return token;
  };
  const marked = origin => ({ flags: { dnd5e: { summon: { origin } } } });
  let steed;
  beforeEach(() => {
    read = [];
    game.actors.set("wolf", { flags: {} });
    steed = new FakeItem(itemData({ _id: "steed", flags: {}, system: { identifier: "find-steed" } }), { parent: actor });
    actor.items.set("steed", steed);
    docs.set(steed.uuid, steed);
  });

  it("no mark on the token nor on its base actor: not a summon, nothing built", () => {
    expect([lazyToken(), lazyToken({ delta: { system: {} } }), lazyToken({ actorId: "gone" })].map(placingItemOf)).toEqual([null, null, null]);
    expect(read).toEqual([]);
  });

  it("opposite: the mark stored on the token, or on the actor it is made from: its actor is built and gives the item", () => {
    const own = lazyToken({ delta: marked(steed.uuid), origin: steed.uuid });
    game.actors.set("summoned", { flags: { dnd5e: { summon: { origin: steed.uuid } } } });
    const inherited = lazyToken({ actorId: "summoned", origin: steed.uuid });
    expect([placingItemOf(own), placingItemOf(inherited)]).toEqual([steed, steed]);
    expect(read).toEqual([own, inherited]);
  });

  it("the actor decides: a mark of the base actor taken off the token is no mark", () => {
    game.actors.set("summoned", { flags: { dnd5e: { summon: { origin: steed.uuid } } } });
    expect(placingItemOf(lazyToken({ actorId: "summoned", origin: null }))).toBeNull();
  });

  it("the summons of a caster: every scene is searched, only the summons are built; one scene, only its own", () => {
    const other = { tokens: [], grid: scene.grid };
    game.scenes = [scene, other];
    lazyToken(); lazyToken({ on: other });
    const here = lazyToken({ delta: marked(steed.uuid), origin: steed.uuid });
    const there = lazyToken({ delta: marked(steed.uuid), origin: steed.uuid, on: other });
    expect(summonsOfWith(actor, "vanishesWithCaster", { scene })).toEqual([here]);
    expect(read).toEqual([here]);
    expect(summonsOfWith(actor, "vanishesWithCaster")).toEqual([here, there]);
    expect(summonsOfWith(actor, "castFrom")).toEqual([]);
    expect(summonsOfWith(actor, "vanishesWithCaster", { scene: null })).toEqual([]);
    expect(read).toEqual([here, there]);
  });

  it("a spell that commands its objects looks for them without building the others", () => {
    lazyToken();
    expect(spellCommandOf({ item: { ...steed, uuid: steed.uuid, system: { identifier: "dancing-lights" } }, type: "utility", activation: { type: "bonus" } })).toBeNull();
    expect(read).toEqual([]);
  });
});
