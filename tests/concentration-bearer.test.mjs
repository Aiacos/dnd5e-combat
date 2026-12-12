/**
 * §616: the caster's concentration effect is not "bearing" the spell in the `*.hasEffect` facts. dnd5e writes it with
 * `origin: item.uuid` (active-effect.mjs `createConcentrationEffectData`), so `originItemOf` resolves it to the spell, and a rule
 * carried by the spell's effect (Advantage against the bearer, Disadvantage to the bearer's attacks) also held for the caster.
 * The concentration effect still counts when the spell has no effect of its own (a self buff read through the caster's
 * concentration), and `carriesEffectFrom` (whileActive users: "the spell is up") is unchanged. Synthetic examples only.
 */
import { describe, it, expect, beforeAll } from "vitest";

let factsFor, carriesEffectFrom;
const docs = new Map();

beforeAll(async () => {
  globalThis.Hooks ??= { on() {}, once() {}, callAll() {}, call: () => true };
  globalThis.game ??= { user: { isGM: true }, users: {}, modules: { get: () => null }, settings: { register() {}, get: () => undefined },
    i18n: { localize: k => k, format: k => k, lang: "en" }, messages: { get: () => null } };
  globalThis.foundry ??= { utils: { throttle: fn => fn, debounce: fn => fn, isNewerVersion: () => false } };
  globalThis.CONFIG ??= { DND5E: { movementUnits: { ft: { conversion: 1 } } }, specialStatusEffects: {}, queries: {} };
  globalThis.canvas = null;
  globalThis.fromUuidSync = uuid => docs.get(uuid) ?? null;
  await import("../module/scripts/adapter/monsters/running-water.mjs");   // same load order as armor-facts.test.mjs (facts <-> content cycle)
  ({ factsFor, carriesEffectFrom } = await import("../module/scripts/adapter/engine/facts.mjs"));
});

let n = 0;
/** An actor; `effects` are filled by `bear`. */
function actor(name) {
  return { id: name, uuid: `Actor.${name}`, name, appliedEffects: [], effects: [], items: [] };
}
/** A spell owned by `owner`, with `own` embedded effects (0: none of its own, like a self buff read through concentration). */
function spell(owner, identifier, own=1) {
  const item = { documentName: "Item", id: `it${++n}`, uuid: `${owner.uuid}.Item.it${n}`, type: "spell", name: identifier, actor: owner,
    system: { identifier }, flags: {}, effects: new Map(Array.from({ length: own }, (_, i) => [`ef${i}`, { id: `ef${i}` }])) };
  docs.set(item.uuid, item);
  owner.items.push(item);
  return item;
}
/** `bearer` gets an effect of `item`: the spell's own effect, or the caster's concentration effect (dnd5e's shape). */
function bear(bearer, item, { concentration=false }={}) {
  const effect = concentration
    ? { id: `c${++n}`, name: `Concentrating: ${item.name}`, origin: item.uuid, statuses: new Set(["concentrating"]), system: { type: "concentrating" },
      disabled: false, isSuppressed: false, _stats: {}, getFlag: () => undefined }
    : { id: `e${++n}`, name: item.name, origin: item.uuid, statuses: new Set(), system: { origin: { item: item.uuid } },
      disabled: false, isSuppressed: false, _stats: {}, getFlag: () => undefined };
  bearer.appliedEffects.push(effect);
  bearer.effects.push(effect);
  return effect;
}

describe("§616: the caster's concentration effect in the hasEffect facts", () => {
  it("an outlining spell: the outlined creature bears it, the concentrating caster does not", () => {
    const caster = actor("caster"); const foe = actor("foe");
    const outline = spell(caster, "outline");
    bear(caster, outline, { concentration: true });
    bear(foe, outline);
    expect(factsFor({ source: caster, target: foe })["target.hasEffect"]("outline")).toBe(true);
    expect(factsFor({ source: foe, target: caster })["target.hasEffect"]("outline")).toBe(false);
    expect(factsFor({ source: caster, target: foe })["source.hasEffect"]("outline")).toBe(false);
    expect(factsFor({ source: foe, target: caster })["source.hasEffect"]("outline")).toBe(true);
    expect(factsFor({ self: caster })["self.hasEffect"]("outline")).toBe(false);
  });

  it("a duel spell: `source.hasEffectFromTarget` / `target.hasEffectFrom` keep the bearer's link to the caster, without the caster", () => {
    const caster = actor("caster"); const foe = actor("foe"); const other = actor("other");
    const duel = spell(caster, "duel");
    bear(caster, duel, { concentration: true });
    bear(foe, duel);
    expect(factsFor({ source: foe, target: caster })["source.hasEffectFromTarget"]("duel")).toBe(true);
    expect(factsFor({ source: foe, target: other })["source.hasEffectFromTarget"]("duel")).toBe(false);
    expect(factsFor({ source: caster, target: foe })["target.hasEffectFrom"]("duel")).toBe(true);
    // The caster attacking his own dueled foe: he does not bear the duel.
    expect(factsFor({ source: caster, target: foe })["source.hasEffect"]("duel")).toBe(false);
    expect(factsFor({ source: other, target: caster })["target.hasEffectFrom"]("duel")).toBe(false);
  });

  it("a caster who is also a real target of his own spell still bears it", () => {
    const caster = actor("caster"); const foe = actor("foe");
    const shroud = spell(caster, "blurring");
    bear(caster, shroud, { concentration: true });
    bear(caster, shroud);
    expect(factsFor({ source: foe, target: caster })["target.hasEffect"]("blurring")).toBe(true);
  });

  it("a spell with no effect of its own: the concentration effect still says it is up on the caster", () => {
    const caster = actor("caster"); const foe = actor("foe");
    const aura = spell(caster, "spectral-veil", 0);
    bear(caster, aura, { concentration: true });
    expect(factsFor({ source: caster, target: foe })["source.hasEffect"]("spectral-veil")).toBe(true);
  });

  it("`carriesEffectFrom` is unchanged: the concentration effect says the spell is up", () => {
    const caster = actor("caster");
    const aura = spell(caster, "warding-aura");
    bear(caster, aura, { concentration: true });
    expect(carriesEffectFrom(caster, "warding-aura")).toBe(true);
  });

  it("an `{ item, effect }` spec is untouched (the concentration effect never matches an effect id)", () => {
    const caster = actor("caster"); const foe = actor("foe");
    const dance = spell(caster, "dance");
    bear(caster, dance, { concentration: true });
    expect(factsFor({ source: foe, target: caster })["target.hasEffect"]({ item: "dance", effect: "ef0" })).toBe(false);
  });
});
