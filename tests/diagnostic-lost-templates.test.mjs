/** The pure rules of the "lost-templates" diagnostic check: templates V14's expiry marked or deleted. Synthetic data only. */
import { describe, it, expect } from "vitest";
import { appliedEffectIds, expiredTemplates, goneTemplates, hasTemplateSignature, itemInCreature, missingEffectIds, packOf, unreachableReason }
  from "../module/scripts/core/diagnostic/lost-templates.mjs";

const START = { combat: null, round: null, time: 0, turn: null, combatant: null, initiative: null };
const effect = (id, over={}) => ({ _id: id, name: `Effect ${id}`, type: "base", transfer: false, disabled: false, start: { ...START },
  duration: { value: 60, units: "seconds", expiry: "turnStart", expired: false }, ...over });
const item = (effects, refs, over={}) => ({ _id: "item000000000001", name: "Breath", type: "feat", system: { identifier: "breath",
  activities: { act000000000001: { type: "save", effects: refs.map(r => (typeof r === "string" ? { _id: r } : r)) } } }, effects, ...over });

describe("hasTemplateSignature", () => {
  it("is a timed, enabled, non-transferred, non-enchantment effect with a start", () => {
    expect(hasTemplateSignature(effect("a"))).toBe(true);
    expect(hasTemplateSignature(effect("a", { duration: { value: null, units: "seconds", expiry: "turnStart" } }))).toBe(true);
    expect(hasTemplateSignature(effect("a", { duration: { value: 60, units: "seconds", expiry: null } }))).toBe(true);
  });
  it("is not one without the marks", () => {
    expect(hasTemplateSignature(effect("a", { start: null }))).toBe(false);
    expect(hasTemplateSignature(effect("a", { transfer: true }))).toBe(false);
    expect(hasTemplateSignature(effect("a", { disabled: true }))).toBe(false);
    expect(hasTemplateSignature(effect("a", { type: "enchantment" }))).toBe(false);
    expect(hasTemplateSignature(effect("a", { duration: { value: null, units: "seconds", expiry: null } }))).toBe(false);
    expect(hasTemplateSignature(null)).toBe(false);
  });
});

describe("appliedEffectIds", () => {
  it("reads the ids the activities name and ignores references to effects elsewhere", () => {
    const i = item([], ["a", { _id: "b", uuid: "Compendium.x.effects.ActiveEffect.y" }]);
    expect([...appliedEffectIds(i)]).toEqual(["a"]);
    expect(appliedEffectIds({}).size).toBe(0);
  });
});

describe("expiredTemplates (case 1)", () => {
  const expired = over => effect("a", { duration: { value: 60, units: "seconds", expiry: "turnStart", expired: true }, ...over });
  it("finds a template an activity applies, saved as expired", () => {
    expect(expiredTemplates(item([expired()], ["a"]))).toEqual([{ id: "a", name: "Effect a" }]);
  });
  it("leaves a healthy item alone", () => {
    expect(expiredTemplates(item([effect("a")], ["a"]))).toEqual([]);
  });
  it("leaves an effect no activity applies, a transfer effect, an enchantment and a start-less effect", () => {
    expect(expiredTemplates(item([expired()], []))).toEqual([]);
    expect(expiredTemplates(item([expired({ transfer: true })], ["a"]))).toEqual([]);
    expect(expiredTemplates(item([expired({ type: "enchantment" })], ["a"]))).toEqual([]);
    expect(expiredTemplates(item([expired({ start: null })], ["a"]))).toEqual([]);
  });
});

describe("goneTemplates (case 2)", () => {
  const original = item([effect("a"), effect("b", { start: null })], ["a", "b"]);
  it("copies back what an activity names, the item lacks, and the original holds with the signature", () => {
    const lost = item([], ["a"]);
    const back = goneTemplates(lost, original);
    expect(back.map(e => e._id)).toEqual(["a"]);
    expect(back[0].duration.expired).toBe(false);
    expect(back[0].start).toBeNull();
    expect(original.effects[0].start).not.toBeNull();
  });
  it("clears an expired mark on the copy without touching the original", () => {
    const marked = item([effect("a", { duration: { value: 60, units: "seconds", expiry: "turnStart", expired: true } })], ["a"]);
    const back = goneTemplates(item([], ["a"]), marked);
    expect(back[0].duration.expired).toBe(false);
    expect(back[0].start).toBeNull();
    expect(marked.effects[0].duration.expired).toBe(true);
    expect(marked.effects[0].start).not.toBeNull();
  });
  it("leaves a healthy item alone", () => {
    expect(goneTemplates(item([effect("a")], ["a"]), original)).toEqual([]);
  });
  it("leaves an id the original has without the signature (not this defect)", () => {
    expect(goneTemplates(item([], ["b"]), original)).toEqual([]);
  });
  it("leaves transfer effects and enchantments of the original", () => {
    const o = item([effect("t", { transfer: true }), effect("e", { type: "enchantment" })], ["t", "e"]);
    expect(goneTemplates(item([], ["t", "e"]), o)).toEqual([]);
  });
  it("leaves an id the original does not have, a reference to an effect elsewhere, and an effect no activity of the original applies", () => {
    expect(goneTemplates(item([], ["zzz"]), original)).toEqual([]);
    expect(goneTemplates(item([], [{ _id: "a", uuid: "Compendium.x.y.ActiveEffect.z" }]), original)).toEqual([]);
    expect(goneTemplates(item([], ["a"]), item([effect("a")], []))).toEqual([]);
  });
  it("does nothing without an original", () => {
    expect(goneTemplates(item([], ["a"]), null)).toEqual([]);
  });
  it("is idempotent: once the effect is back, nothing is left", () => {
    const lost = item([], ["a"]);
    const fixed = { ...lost, effects: goneTemplates(lost, original) };
    expect(goneTemplates(fixed, original)).toEqual([]);
    expect(missingEffectIds(fixed)).toEqual([]);
  });
});

describe("itemInCreature", () => {
  const creature = [{ _id: "x1", type: "feat", system: { identifier: "gaze" } }, { _id: "x2", type: "feat", system: { identifier: "bite" } },
    { _id: "x3", type: "feat", system: { identifier: "bite" } }, { _id: "x4", type: "weapon", system: { identifier: "gaze" } }];
  it("finds the item of the same id first", () => {
    expect(itemInCreature({ _id: "x2", type: "feat", system: { identifier: "gaze" } }, creature)._id).toBe("x2");
  });
  it("then the only one of the same type and identifier", () => {
    expect(itemInCreature({ _id: "new", type: "feat", system: { identifier: "gaze" } }, creature)._id).toBe("x1");
  });
  it("gives no answer for an ambiguous or unknown identifier", () => {
    expect(itemInCreature({ _id: "new", type: "feat", system: { identifier: "bite" } }, creature)).toBeNull();
    expect(itemInCreature({ _id: "new", type: "feat", system: { identifier: "nope" } }, creature)).toBeNull();
    expect(itemInCreature({ _id: "new", type: "feat", system: {} }, creature)).toBeNull();
    expect(itemInCreature({ _id: "new" }, null)).toBeNull();
  });
});

describe("packOf and unreachableReason", () => {
  it("reads the pack of a compendium UUID", () => {
    expect(packOf("Compendium.some-module.features.Item.abc")).toBe("some-module.features");
    expect(packOf("Compendium.some-module.actors.Actor.abc.Item.def")).toBe("some-module.actors");
    expect(packOf("Actor.abc.Item.def")).toBeNull();
    expect(packOf(null)).toBeNull();
  });
  it("tells why an original cannot be found", () => {
    const hasPack = id => id === "here.features";
    expect(unreachableReason({ sources: [null, null], hasPack })).toEqual({ reason: "noLink", pack: null });
    expect(unreachableReason({ sources: ["Compendium.gone.features.Item.a"], hasPack })).toEqual({ reason: "missingPack", pack: "gone.features" });
    expect(unreachableReason({ sources: ["Compendium.here.features.Item.a"], hasPack })).toEqual({ reason: "gone", pack: "here.features" });
  });
});
