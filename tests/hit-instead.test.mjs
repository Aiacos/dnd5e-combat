import { describe, expect, it } from "vitest";
import { hitInsteadChoice, hitInsteadRefusals, validateHitInstead } from "../module/scripts/core/attack/hit-instead.mjs";
import { ITEM_FIXES } from "../module/scripts/content/item-fixes.mjs";
import { ENCHANTMENT_SOURCES } from "../module/scripts/content/sources.mjs";
import { validateEntry } from "../module/scripts/core/content/content.mjs";
import { open, advance, wantsDamageRoll } from "../module/scripts/core/engine/action.mjs";
import { RESOLUTION_BASE } from "./helpers.mjs";

describe("hitInstead: a sibling save instead of an attack's damage, chosen before the roll (Energy Bow)", () => {
  const rule = ITEM_FIXES["energy-bow-enchanted"].hitInstead;

  it("the Energy Bow's enchantment declares its only save, and is recognised by the enchantment's id", () => {
    expect(rule).toEqual({ activity: "sole" });
    expect(ENCHANTMENT_SOURCES.jQnQ2ghbt7j3nWke).toBe("energy-bow");
  });

  it("the answer carried by a use is one of the two choices", () => {
    expect(hitInsteadChoice("instead")).toBe("instead");
    expect(hitInsteadChoice("damage")).toBe("damage");
    expect(hitInsteadChoice(true)).toBeNull();
    expect(hitInsteadChoice(undefined)).toBeNull();
  });

  it("a ranged attack at one creature: nothing stands in the way", () => {
    expect(hitInsteadRefusals({ targets: [{ creature: true }], ranged: true })).toEqual([]);
  });

  it("each case where the rule does not apply is a reason the author may force", () => {
    expect(hitInsteadRefusals({ targets: [{ creature: true }], ranged: false })).toEqual(["notRanged"]);
    expect(hitInsteadRefusals({ targets: [], ranged: true })).toEqual(["noSingleTarget"]);
    expect(hitInsteadRefusals({ targets: [{ creature: true }, { creature: true }], ranged: true })).toEqual(["noSingleTarget"]);
    expect(hitInsteadRefusals({ targets: [{ creature: false }], ranged: true })).toEqual(["notCreature"]);
    expect(hitInsteadRefusals({ targets: [{ creature: false }], ranged: false })).toEqual(["notRanged", "notCreature"]);
  });

  it("the key is validated", () => {
    const isId = v => (typeof v === "string") && /^[A-Za-z0-9]{16}$/.test(v);
    expect(validateHitInstead(rule, "", isId)).toEqual([]);
    expect(validateHitInstead({ activity: "oR4052opJWNiSVdQ" }, "", isId)).toEqual([]);
    expect(validateHitInstead({ activity: "short" }, "", isId)).toHaveLength(1);
    expect(validateHitInstead({ activity: "oR4052opJWNiSVdQ", always: true }, "", isId)).toHaveLength(1);
    expect(validateEntry({ hitInstead: rule })).toEqual([]);
  });
});

describe("hitInstead chosen: the plan of the attack (no damage, the sibling save chained to the hit)", () => {
  const plan = { attack: true, damage: null, variant: null, damageFrom: [], steps: [],
    save: { ability: "str", dc: 15, onSave: "none", activity: "Arrow", chained: true },
    effects: [{ id: "Restrained", activity: "Arrow", when: "failedSave" }] };
  const target = (ac=12) => ({ token: "T1", actor: "A1", name: "Target", ac });
  const types = commands => commands.map(c => (c.type === "echo") ? `echo:${c.on}` : c.type);
  const shoot = (total, ac) => {
    const opened = open({ ...RESOLUTION_BASE, plan, targets: [] });
    const step = advance(opened.resolution, { type: "attackRolled", roll: { total, isCritical: false, isFumble: false },
      messageId: "Atk", targets: [target(ac)] });
    return { resolution: step.resolution, commands: [...opened.commands, ...step.commands] };
  };

  it("on a hit: no damage roll is wanted, the save is requested from the target", () => {
    const { resolution, commands } = shoot(15);
    expect(wantsDamageRoll(resolution)).toBe(false);
    expect(types(commands)).toEqual(["echo:attack", "requestSaves"]);
    expect(commands.at(-1).targets.map(t => t.token)).toEqual(["T1"]);
  });

  it("a failed save applies the sibling's effect and no damage; a successful one applies nothing", () => {
    const failed = advance(shoot(15).resolution, { type: "saveRolled", actor: "A1", total: 4, messageId: "s1" });
    expect(failed.commands.at(-1).type).toBe("apply");
    expect(failed.commands.at(-1).entries).toEqual([{ token: "T1", actor: "A1", multiplier: 0,
      effects: [{ id: "Restrained", activity: "Arrow" }], steps: [] }]);
    const saved = advance(shoot(15).resolution, { type: "saveRolled", actor: "A1", total: 18, messageId: "s1" });
    expect(saved.commands.flatMap(c => c.entries ?? []).flatMap(e => e.effects)).toEqual([]);
  });

  it("on a miss: nothing — no save, no damage roll", () => {
    const { resolution, commands } = shoot(5, 18);
    expect(wantsDamageRoll(resolution)).toBe(false);
    expect(types(commands)).not.toContain("requestSaves");
  });
});
