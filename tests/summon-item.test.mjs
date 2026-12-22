/**
 * An object placed by the last scroll: dnd5e deletes the scroll (and the copy of the spell it cast) as it is read, the token's origin then
 * leads nowhere. The copy noted on the token at summon time keeps it a piloted object of its reader.
 */
import { describe, it, expect, beforeAll, beforeEach } from "vitest";

let keepSummonItem, summonItemOf, summonItemOfActor, placingItemOf, pilotOf, leashedObjectsOf, groupTokens, spellCommandOf, replacedSummons, built;
const docs = new Map();

const CACHED = ".Item.scroll0000000000.Activity.cast000000000000";
const itemData = (over={}) => ({ _id: "spell1", name: "Mage Hand", type: "spell", flags: { dnd5e: { cachedFor: CACHED } },
  system: { identifier: "mage-hand", level: 0, range: { value: 30, units: "ft", special: "" }, duration: { value: 1, units: "minute" },
    description: { value: "<p>text</p>" }, activities: { summon: { type: "summon" } }, materials: { value: "text" } }, effects: [{ name: "text" }], ...over });
class FakeItem {
  constructor(data, { parent }={}) {
    built++;
    Object.assign(this, structuredClone(data));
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
const summon = item => {
  const token = { id: `obj${scene.tokens.length}`, _stats: { createdTime: scene.tokens.length }, parent: scene, actorLink: false, flags: { "dnd5e-combat": { summonItem: kept(item) } },
    _source: { delta: { flags: { dnd5e: { summon: { origin: item.uuid } } } } },
    actor: { getFlag: (scope, key) => ((key === "summon.origin") ? item.uuid : undefined) } };
  scene.tokens.push(token);
  return token;
};
const consume = item => { actor.items.delete(item.id); docs.delete(item.uuid); };

beforeAll(async () => {
  globalThis.Hooks ??= { on() {}, once() {}, callAll() {}, call: () => true };
  globalThis.Item = { implementation: FakeItem };
  globalThis.foundry = { ...globalThis.foundry, utils: { ...globalThis.foundry?.utils, deepClone: structuredClone, isNewerVersion: () => false } };
  globalThis.fromUuidSync = uuid => docs.get(uuid) ?? null;
  globalThis.game = { settings: { get: () => undefined }, modules: { get: () => null }, actors: new Map(), scenes: [], user: { isGM: true }, i18n: { lang: "en", localize: k => k } };
  globalThis.CONFIG = { ...globalThis.CONFIG, DND5E: { sourceBooks: {} } };
  ({ keepSummonItem, summonItemOf, summonItemOfActor, placingItemOf } = await import("../module/scripts/adapter/summons/summon-item.mjs"));
  ({ pilotOf, leashedObjectsOf, groupTokens, spellCommandOf } = await import("../module/scripts/adapter/summons/pilot.mjs"));
  ({ replacedSummons } = await import("../module/scripts/adapter/summons/summons.mjs"));
}, 60000);

let spell;
beforeEach(() => {
  built = 0;
  docs.clear();
  scene = { tokens: [], grid: { units: "ft" } };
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
