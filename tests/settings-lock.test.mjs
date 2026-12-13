/**
 * #424 A2: the padlock of a level-dependent settings row (core/support/settings-lock.mjs) and what Save does after each gesture
 * (core/support/settings-view.mjs saveSteps, with the « keep » set).
 */
import { describe, it, expect } from "vitest";
import { lockState } from "../module/scripts/core/support/settings-lock.mjs";
import { saveSteps } from "../module/scripts/core/support/settings-view.mjs";
import { CORE_LEVEL_DEFAULTS } from "../module/scripts/core/engine/level-defaults.mjs";

const row = (o={}) => ({ dependent: true, stored: false, pending: false, marked: false, kept: false, ...o });

describe("padlock state (#424 A2)", () => {
  it("only on rows whose default depends on the level", () => {
    expect(lockState(row({ dependent: false, stored: true }))).toBeNull();
    expect(lockState(row())).toBe("open");
    // The three « by level » flow settings have their own choice: never in the table, so never a padlock.
    for ( const key of ["refusalMode", "reactionPrompts", "damageFlow"] ) expect(CORE_LEVEL_DEFAULTS).not.toHaveProperty(key);
  });

  it("open when nothing is stored, closed when a value is", () => {
    expect(lockState(row({ stored: false }))).toBe("open");
    expect(lockState(row({ stored: true }))).toBe("closed");
  });

  it("a pending value or a closing closes it; a mark (opened padlock, tab defaults) opens it, whatever is stored", () => {
    expect(lockState(row({ pending: true }))).toBe("closed");
    expect(lockState(row({ pending: true, kept: true }))).toBe("closed");
    expect(lockState(row({ stored: true, pending: true, marked: true }))).toBe("open");
  });
});

describe("Save after each padlock gesture (#424 A2)", () => {
  const io = (stored, values) => ({ stored: id => stored.includes(id), read: id => values[id], equals: (a, b) => a === b });
  const read = { "m.a": "ask", "m.b": "always" };

  it("closing an open row on the value shown stores it, even equal to the default", () => {
    expect(saveSteps([["m.a", "ask"]], new Set(), io([], read), new Set(["m.a"]))).toEqual([{ id: "m.a", action: "write", value: "ask" }]);
  });

  it("closing (or re-choosing) a row already stored with the same value writes nothing", () => {
    expect(saveSteps([["m.a", "ask"]], new Set(), io(["m.a"], read), new Set(["m.a"]))).toEqual([]);
  });

  it("opening a closed row removes its stored value and writes nothing", () => {
    expect(saveSteps([["m.b", "combat"]], new Set(["m.b"]), io(["m.b"], read), new Set())).toEqual([{ id: "m.b", action: "remove" }]);
  });

  it("without the keep set, a value equal to the one read is still not written (rows without a padlock, A1)", () => {
    expect(saveSteps([["m.a", "ask"]], new Set(), io([], read))).toEqual([]);
  });
});
