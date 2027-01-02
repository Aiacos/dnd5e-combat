/**
 * Two damage applications reaching one creature at the same instant must both count.
 *
 * dnd5e's `Actor5e#applyDamage` (dnd5e.mjs, 6.1.2: 44191-44237) reads the Hit Points, builds ABSOLUTE values
 * (`hp.value - delta`) and only then awaits `update`. A Foundry client changes its copy of the sheet when the server's answer
 * comes back, so a second application started meanwhile reads the Hit Points of before the first one and writes the same value:
 * one of the two is lost. The fake sheet below is that method and that delay, nothing else.
 */
import { describe, it, expect, beforeAll, beforeEach } from "vitest";
import { hpOrder } from "../module/scripts/core/health/hp-order.mjs";

const wait = ms => new Promise(r => setTimeout(r, ms));

/** A sheet as dnd5e and a Foundry client behave: a read now, a write that lands `delay` ms later. */
function fakeActor({ uuid="Actor.target", value=20, temp=0, max=20, delay=5 }={}) {
  const hp = { value, temp, max, tempmax: 0 };
  const actor = {
    uuid, name: "Target", items: [], effects: [], writes: [],
    system: { attributes: { hp, death: {} }, _source: { attributes: { hp } } },
    async update(changes) {
      await wait(delay);   // the round trip to the server
      for ( const [key, v] of Object.entries(changes) ) hp[key.split(".").pop()] = v;
      actor.writes.push({ value: hp.value, temp: hp.temp });
      return actor;
    },
    // dnd5e.mjs 44191-44237, without Resistances and hooks: the same reads, the same absolute values, the same await.
    async applyDamage(damages, options={}) {
      const list = (typeof damages === "number") ? [{ value: damages }] : damages;
      const amount = list.reduce((n, d) => n + (((d.type === "healing") ? -1 : 1) * d.value * (options.multiplier ?? 1)), 0);
      const tempGain = list.filter(d => d.type === "temphp").reduce((n, d) => n + d.value, 0);
      const hurt = amount - tempGain;
      const deltaTemp = hurt > 0 ? Math.min(hp.temp, hurt) : 0;
      const deltaHP = Math.min(Math.max(hurt - deltaTemp, hp.value - hp.max), hp.value);
      const updates = { "system.attributes.hp.temp": Math.max(hp.temp - deltaTemp, tempGain), "system.attributes.hp.value": hp.value - deltaHP };
      await actor.update(updates);
      return actor;
    }
  };
  return actor;
}

describe("one Hit Point change at a time per creature (core/health/hp-order.mjs)", () => {
  /** A world of sheets by uuid, and the order that reads them. */
  function world(...actors) {
    const sheets = new Map(actors.map(a => [a.uuid, a]));
    return { sheets, inTurn: hpOrder({ find: uuid => sheets.get(uuid) ?? null }) };
  }
  const damage = n => sheet => sheet.applyDamage([{ type: "fire", value: n }]);
  const healing = n => sheet => sheet.applyDamage([{ type: "healing", value: n }]);

  it("without the order, two applications started together count once (the defect)", async () => {
    const actor = fakeActor();
    await Promise.all([damage(5)(actor), damage(5)(actor)]);
    expect(actor.system.attributes.hp.value).toBe(15);
  });

  it("two applications started together both count: 20 HP, 5 + 5, 10 HP", async () => {
    const actor = fakeActor();
    const { inTurn } = world(actor);
    await Promise.all([inTurn(actor.uuid, damage(5)), inTurn(actor.uuid, damage(5))]);
    expect(actor.system.attributes.hp.value).toBe(10);
    expect(actor.writes.map(w => w.value)).toEqual([15, 10]);
  });

  it("three applications, in the order they were asked: 20 HP, 5 + 4 + 3, 8 HP", async () => {
    const actor = fakeActor();
    const { inTurn } = world(actor);
    await Promise.all([5, 4, 3].map(n => inTurn(actor.uuid, damage(n))));
    expect(actor.writes.map(w => w.value)).toEqual([15, 11, 8]);
  });

  it("healing between two damages: 20 HP of 30, 8 damage, 5 healed, 6 damage, 11 HP", async () => {
    const actor = fakeActor({ value: 20, max: 30 });
    const { inTurn } = world(actor);
    await Promise.all([inTurn(actor.uuid, damage(8)), inTurn(actor.uuid, healing(5)), inTurn(actor.uuid, damage(6))]);
    expect(actor.writes.map(w => w.value)).toEqual([12, 17, 11]);
  });

  it("an application that fails gives its error to whoever awaits it, and the next one is applied", async () => {
    const actor = fakeActor();
    const { inTurn } = world(actor);
    const failed = inTurn(actor.uuid, async () => { throw new Error("write refused"); });
    const next = inTurn(actor.uuid, damage(5));
    await expect(failed).rejects.toThrow("write refused");
    await next;
    expect(actor.system.attributes.hp.value).toBe(15);
  });

  it("a creature deleted meanwhile: its waiting application is not run, the result is null", async () => {
    const actor = fakeActor();
    const { sheets, inTurn } = world(actor);
    let ran = 0;
    const first = inTurn(actor.uuid, async sheet => { await damage(5)(sheet); sheets.delete(actor.uuid); });
    const second = inTurn(actor.uuid, sheet => { ran += 1; return damage(5)(sheet); });
    await first;
    expect(await second).toBeNull();
    expect(ran).toBe(0);
    expect(actor.system.attributes.hp.value).toBe(15);
  });

  it("each application reads the sheet of its moment, not the one of when it was asked", async () => {
    const old = fakeActor();
    const { sheets, inTurn } = world(old);
    const fresh = fakeActor({ value: 15 });
    const first = inTurn(old.uuid, async sheet => { await damage(5)(sheet); sheets.set(old.uuid, fresh); });
    const second = inTurn(old.uuid, damage(5));
    await Promise.all([first, second]);
    expect(fresh.system.attributes.hp.value).toBe(10);
    expect(old.system.attributes.hp.value).toBe(15);
  });

  it("two creatures do not wait for each other", async () => {
    const slow = fakeActor({ uuid: "Actor.slow", delay: 30 });
    const quick = fakeActor({ uuid: "Actor.quick", delay: 1 });
    const { inTurn } = world(slow, quick);
    const done = [];
    await Promise.all([inTurn(slow.uuid, damage(5)).then(() => done.push("slow")), inTurn(quick.uuid, damage(5)).then(() => done.push("quick"))]);
    expect(done).toEqual(["quick", "slow"]);
  });

  it("an application alone starts after one resolved promise, with no other delay", async () => {
    const actor = fakeActor();
    const { inTurn } = world(actor);
    let started = false;
    inTurn(actor.uuid, async () => { started = true; });
    expect(started).toBe(false);
    await Promise.resolve();
    expect(started).toBe(true);
  });

  it("whoever awaits its application resumes before the next one of the same creature starts", async () => {
    const actor = fakeActor();
    const { inTurn } = world(actor);
    const seen = [];
    const first = inTurn(actor.uuid, async () => { seen.push("first"); });
    const second = inTurn(actor.uuid, async () => { seen.push("second"); });
    await first;
    seen.push("after the first");
    await second;
    expect(seen).toEqual(["first", "after the first", "second"]);
  });
});

const documents = new Map();
let applyDamageToToken, applyDamageInOrder;

beforeAll(async () => {
  globalThis.Hooks ??= { on() {}, once() {}, callAll() {}, call: () => true };
  globalThis.game ??= { user: { isGM: true }, users: {}, modules: { get: () => null }, settings: { register() {}, get: () => undefined },
    i18n: { localize: k => k, format: k => k } };
  globalThis.foundry ??= { utils: { throttle: fn => fn, debounce: fn => fn, isNewerVersion: () => false } };
  globalThis.CONFIG ??= { DND5E: { movementUnits: { ft: { conversion: 1 } } }, specialStatusEffects: {}, queries: {} };
  globalThis.canvas ??= null;
  globalThis.fromUuid = async uuid => documents.get(uuid) ?? null;
  globalThis.fromUuidSync = uuid => documents.get(uuid) ?? null;
  ({ applyDamageToToken } = await import("../module/scripts/adapter/engine/messages.mjs"));
  ({ applyDamageInOrder } = await import("../module/scripts/adapter/health/hp-order.mjs"));
});

beforeEach(() => documents.clear());

/** A token on the scene and its sheet, both reachable by uuid as the engine reaches them. */
function onScene(options) {
  const actor = fakeActor(options);
  documents.set("Scene.s.Token.t", { uuid: "Scene.s.Token.t", actor });
  documents.set(actor.uuid, actor);
  return actor;
}
const hit = (value, type="fire") => [{ type, value, properties: new Set() }];

describe("damage applied to one creature at the same instant (the engine's path, `applyDamageToToken`)", () => {
  it("one application alone: 20 HP, 5 damage, 15 HP", async () => {
    const actor = onScene();
    const entry = await applyDamageToToken("Scene.s.Token.t", hit(5), null);
    expect(actor.system.attributes.hp.value).toBe(15);
    expect(entry.before.value).toBe(20);
    expect(entry.after.value).toBe(15);
  });

  it("two applications started together: 20 HP, 5 + 5 damage, 10 HP", async () => {
    const actor = onScene();
    await Promise.all([applyDamageToToken("Scene.s.Token.t", hit(5), null), applyDamageToToken("Scene.s.Token.t", hit(5), null)]);
    expect(actor.system.attributes.hp.value).toBe(10);
  });

  it("three applications started together: 20 HP, 5 + 4 + 3 damage, 8 HP — and each log entry tells its own before and after", async () => {
    const actor = onScene();
    const entries = await Promise.all([5, 4, 3].map(n => applyDamageToToken("Scene.s.Token.t", hit(n), null)));
    expect(actor.system.attributes.hp.value).toBe(8);
    expect(entries.map(e => [e.before.value, e.after.value])).toEqual([[20, 15], [15, 11], [11, 8]]);
  });

  it("healing between two damages: 20 HP of 30, 8 damage, 5 healed, 6 damage, 11 HP", async () => {
    const actor = onScene({ value: 20, max: 30 });
    await Promise.all([applyDamageToToken("Scene.s.Token.t", hit(8), null), applyDamageToToken("Scene.s.Token.t", hit(5, "healing"), null),
      applyDamageToToken("Scene.s.Token.t", hit(6), null)]);
    expect(actor.system.attributes.hp.value).toBe(11);
  });

  it("Temporary Hit Points are spent once: 20 HP and 5 temporary, 4 + 4 damage, 17 HP and none left", async () => {
    const actor = onScene({ temp: 5 });
    await Promise.all([applyDamageToToken("Scene.s.Token.t", hit(4), null), applyDamageToToken("Scene.s.Token.t", hit(4), null)]);
    expect(actor.system.attributes.hp).toMatchObject({ value: 17, temp: 0 });
  });
});

describe("a rule's own application and the engine's, on one creature at the same instant (`applyDamageInOrder`)", () => {
  it("an area's damage and the share of a protector's bond: 20 HP, 6 + 3, 11 HP", async () => {
    const actor = onScene();
    await Promise.all([applyDamageToToken("Scene.s.Token.t", hit(6), null), applyDamageInOrder(actor, 3)]);
    expect(actor.system.attributes.hp.value).toBe(11);
  });

  it("a creature deleted while its application waited: nothing is written, null", async () => {
    const actor = onScene({ delay: 10 });
    const first = applyDamageInOrder(actor, hit(5));
    const second = applyDamageInOrder(actor, hit(5));
    await Promise.resolve();        // the first one has read the sheet and its write is in flight
    documents.delete(actor.uuid);   // the second has not read the sheet yet
    await first;
    expect(await second).toBeNull();
    expect(actor.writes).toHaveLength(1);
  });
});
