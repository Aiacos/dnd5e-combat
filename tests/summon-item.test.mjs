/**
 * An object placed by the last scroll: dnd5e deletes the scroll (and the copy of the spell it cast) as it is read, the token's origin then
 * leads nowhere. The copy noted on the token at summon time keeps it a piloted object of its reader.
 */
import { describe, it, expect, beforeAll, beforeEach } from "vitest";

let keepSummonItem, summonItemOf, placingItemOf, pilotOf, leashedObjectsOf, built;
const docs = new Map();

const itemData = (over={}) => ({ _id: "spell1", name: "Mage Hand", type: "spell", flags: { dnd5e: { cachedFor: ".Item.scroll.Activity.a" } },
  system: { identifier: "mage-hand", range: { value: 30, units: "ft" } }, ...over });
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
const summon = item => {
  const config = { tokenUpdates: {} };
  keepSummonItem({ item }, config);
  const token = { id: "obj", parent: scene, actorLink: false, flags: { "dnd5e-combat": { summonItem: config.tokenUpdates["flags.dnd5e-combat.summonItem"] } },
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
  ({ keepSummonItem, summonItemOf, placingItemOf } = await import("../module/scripts/adapter/summons/summon-item.mjs"));
  ({ pilotOf, leashedObjectsOf } = await import("../module/scripts/adapter/summons/pilot.mjs"));
}, 60000);

let spell;
beforeEach(() => {
  built = 0;
  docs.clear();
  scene = { tokens: [], grid: { units: "ft" } };
  game.scenes = [scene];
  actor = { uuid: "Actor.mage", id: "mage", items: new Map([["staff", {}]]) };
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

  it("opposite: the reader's sheet gone, there is nobody to command it", () => {
    const token = summon(spell);
    consume(spell);
    docs.delete(actor.uuid);
    expect(pilotOf(token)).toBeNull();
  });
});
