/**
 * Core#358 step 2b (DAMAGE.md DAM-11): bonus damage for one target only — rolled with the rest, read apart from the damage message,
 * added to the chosen target alone.
 */
import { describe, it, expect } from "vitest";
import { open, advance, damageFor, pickOneTarget } from "../module/scripts/core/engine/action.mjs";
import { validateEntry } from "../module/scripts/core/content/content.mjs";
import { RESOLUTION_BASE } from "./helpers.mjs";

const T = (n, extra={}) => ({ token: `T${n}`, actor: `A${n}`, name: `Target ${n}`, ac: 12, ...extra });
const play = (first, ...events) => events.reduce((acc, e) => advance(acc.resolution, e), first);
const FIRE = [{ type: "fire", value: 20, properties: [] }];
const SOUL = [{ type: "fire", value: 4, properties: [] }];

describe("one-target bonus damage: the chosen target alone takes it", () => {
  const plan = { attack: true, damage: "author", save: null, effects: [], choice: null };

  it("the damage roll keeps the one-target part apart; only its target gets it", () => {
    const { resolution } = play(open({ ...RESOLUTION_BASE, plan, targets: [] }),
      { type: "attackRolled", roll: { total: 15, isCritical: false, isFumble: false }, messageId: "Atk", targets: [T(1), T(2)] },
      { type: "damageRolled", messageId: "Dmg", damages: FIRE, oneTarget: [{ token: "T2", damages: SOUL }] });
    expect(resolution.damageRoll).toEqual({ messageId: "Dmg", damages: FIRE, oneTarget: [{ token: "T2", damages: SOUL }] });
    expect(damageFor(resolution, "T1")).toEqual(FIRE);
    expect(damageFor(resolution, "T2")).toEqual([...FIRE, ...SOUL]);
  });

  it("no one-target part: the roll is unchanged", () => {
    const { resolution } = play(open({ ...RESOLUTION_BASE, plan, targets: [] }),
      { type: "attackRolled", roll: { total: 15, isCritical: false, isFumble: false }, messageId: "Atk", targets: [T(1)] },
      { type: "damageRolled", messageId: "Dmg", damages: FIRE, oneTarget: [] });
    expect(resolution.damageRoll).toEqual({ messageId: "Dmg", damages: FIRE });
    expect(damageFor(resolution, "T1")).toEqual(FIRE);
  });
});

describe("pickOneTarget: which target a one-target part goes to", () => {
  it("the author's choice, when it is one of the offered targets", () => {
    expect(pickOneTarget("T2", ["T1", "T2"])).toBe("T2");
  });
  it("no answer, or a choice not offered: the first target of the list", () => {
    expect(pickOneTarget(null, ["T1", "T2"])).toBe("T1");
    expect(pickOneTarget("T9", ["T1", "T2"])).toBe("T1");
  });
  it("nobody offered: nobody", () => {
    expect(pickOneTarget("T1", [])).toBe(null);
  });
});

describe("Core#358 (DAM-11): the oneTarget key of a trigger", () => {
  const part = [{ type: "damage", formula: "@prof", damageType: "radiant" }];
  it("is accepted as true on a preDamageRoll bonus", () => {
    expect(validateEntry({ triggers: [{ on: "preDamageRoll", ask: true, oneTarget: true, do: part }] })).toEqual([]);
  });
  it("is refused with another value or on another moment", () => {
    expect(validateEntry({ triggers: [{ on: "preDamageRoll", oneTarget: "yes", do: part }] }))
      .toEqual(["triggers[0].oneTarget: true, with preDamageRoll as the only moment"]);
    expect(validateEntry({ triggers: [{ on: "hit", oneTarget: true, do: [{ type: "status", status: "prone" }] }] }))
      .toEqual(["triggers[0].oneTarget: true, with preDamageRoll as the only moment"]);
  });
});
