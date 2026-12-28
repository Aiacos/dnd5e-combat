import { describe, it, expect } from "vitest";
import { tokenLightChanges, ownLightChanges, recolored, lightFromChanges, changesLight } from "../module/scripts/core/vision/light.mjs";
import { lightChangesFor, itemLightOf, isDisabledLight, unplacedLightsOf } from "../module/scripts/adapter/vision/carried-lights.mjs";

const change = (key, value, type="override") => ({ key: `token.light.${key}`, type, value: String(value), phase: "initial", priority: undefined });
const DAS = tokenLightChanges({ bright: 20, dim: 40, animation: { type: "torch", speed: 2, intensity: 2 } });
const GM = [change("bright", 10), change("dim", 15), change("color", "#3366ff"), change("animation.type", "pulse")];
const effect = (changes, { transfer=false, disabled=false, type="base" }={}) => ({ type, transfer, disabled, system: { changes } });
const light = changes => Object.fromEntries(changes.map(c => [c.key.slice(12), c.value]));

describe("an item's own light effect wins over DAS's light", () => {
  it("no light effect on the item: DAS's light, as before", () => {
    expect(lightChangesFor({ effects: [] }, DAS)).toBe(DAS);
    expect(lightChangesFor({ effects: [effect([{ key: "system.attributes.ac.bonus", type: "add", value: "1" }])] }, DAS)).toBe(DAS);
  });
  it("the item's light replaces DAS's entirely, nothing of the torch is left", () => {
    expect(light(lightChangesFor({ effects: [effect(GM)] }, DAS))).toEqual({ bright: "10", dim: "15", color: "#3366ff", "animation.type": "pulse" });
  });
  it("its radii are upgrades: next to a brighter source, the brighter one counts", () => {
    expect(ownLightChanges(GM, DAS).map(c => c.type)).toEqual(["upgrade", "upgrade", "override", "override"]);
  });
  it("a colour and an animation only: DAS supplies the radii and the cone, not its own animation", () => {
    const cone = tokenLightChanges({ bright: 60, dim: 120, angle: 53, animation: { type: "torch" } });
    expect(light(ownLightChanges(GM.slice(2), cone))).toEqual({ bright: "60", dim: "120", angle: "53", color: "#3366ff", "animation.type": "pulse" });
  });
  it("an effect that already applies to the bearer is not added twice", () => {
    const adding = [change("bright", 10, "add"), change("dim", 15, "add"), change("color", "#3366ff")];
    expect(light(lightChangesFor({ effects: [effect(adding, { transfer: true })] }, DAS))).toEqual({ color: "#3366ff" });
    expect(light(lightChangesFor({ effects: [effect(adding)] }, DAS))).toEqual({ bright: "10", dim: "15", color: "#3366ff" });
  });
  it("a lowered hood: the hood's radii, the GM's look; without an effect of its own, DAS's hood", () => {
    const hood = tokenLightChanges({ bright: 0, dim: 5 });
    expect(light(lightChangesFor({ effects: [effect(GM)] }, DAS, { radii: hood }))).toEqual({ dim: "5", color: "#3366ff", "animation.type": "pulse" });
    expect(lightChangesFor({ effects: [] }, DAS, { radii: hood })).toBe(hood);
  });
  it("an enabled effect only; an enchantment is not a light of the bearer", () => {
    const off = effect(GM, { disabled: true }), on = effect(GM);
    expect(itemLightOf({ effects: [off, on] })).toBe(on);
    expect(itemLightOf({ effects: [off] })).toBeNull();
    expect(itemLightOf({ effects: [effect(GM, { type: "enchantment" })] })).toBeNull();
  });
  it("a disabled effect gives DAS's light back, hood included; enabled again, the GM's light", () => {
    const hood = tokenLightChanges({ bright: 0, dim: 5 });
    const mine = effect(GM, { disabled: true });
    expect(lightChangesFor({ effects: [mine] }, DAS)).toBe(DAS);
    expect(lightChangesFor({ effects: [mine] }, DAS, { radii: hood })).toBe(hood);
    expect(lightChangesFor({ effects: [effect(GM, { disabled: true, transfer: true })] }, DAS)).toBe(DAS);
    mine.disabled = false;
    expect(light(lightChangesFor({ effects: [mine] }, DAS))).toEqual({ bright: "10", dim: "15", color: "#3366ff", "animation.type": "pulse" });
  });
  it("an effect offered by an activity: dnd5e shows it enabled in memory, its saved data tells", () => {
    const linked = off => ({ ...effect(GM), _source: { disabled: off } });
    expect(lightChangesFor({ effects: [linked(true)] }, DAS)).toBe(DAS);
    expect(itemLightOf({ effects: [linked(false)] })).not.toBeNull();
    expect(isDisabledLight(linked(true))).toBe(true);
    expect(isDisabledLight(linked(false))).toBe(false);
    expect(isDisabledLight({ ...effect([{ key: "system.x" }]), _source: { disabled: true } })).toBe(false);
  });
  it("a carried light's activity places neither the light that counts nor a disabled one; its other effects stay", () => {
    globalThis.game ??= { user: { isGM: true }, users: {}, modules: { get: () => null }, settings: { register() {}, get: () => undefined } };
    const named = (id, e) => ({ ...e, id });
    const other = named("other", effect([{ key: "system.x" }]));
    const lamp = effects => ({ type: "consumable", system: { identifier: "lamp" }, effects });
    expect(unplacedLightsOf(lamp([named("on", effect(GM)), named("off", effect(GM, { disabled: true })), other]))).toEqual(["on", "off"]);
    expect(unplacedLightsOf({ type: "loot", system: { identifier: "nothing" }, effects: [named("on", effect(GM))] })).toEqual([]);
  });
  it("a colour picked at the cast replaces the effect's; none picked, nothing changes", () => {
    expect(light(recolored(GM, "#00ff00")).color).toBe("#00ff00");
    expect(recolored(GM, null)).toBe(GM);
  });
  it("the light of an object on the ground", () => {
    expect(lightFromChanges(GM)).toEqual({ bright: "10", dim: "15", color: "#3366ff", "animation.type": "pulse" });
    expect(lightFromChanges([change("bright", "@prof * 5")])).toEqual({});
    expect(changesLight([{ key: "system.x" }])).toBe(false);
  });
});
