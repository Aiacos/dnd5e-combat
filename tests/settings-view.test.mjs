/**
 * #386: the simple view of the DAS settings window — every shown setting has one class (simple, advanced, house rule), the two
 * switches reveal the advanced and the house-rule ones, and the Core's lists follow the rules of the study
 * (`tri-demandes/REGLAGES-386-ETUDE.md`, validated 2026-12-13).
 */
import { describe, it, expect } from "vitest";
import { SETTINGS_TABS, validateWindow } from "../module/scripts/core/support/settings-layout.mjs";
import { CORE_ADVANCED, CORE_HOUSE_RULES, classOf, shownWith, classProblems, optionProblems, hiddenChanged, saveSteps }
  from "../module/scripts/core/support/settings-view.mjs";
import { registeredSettings } from "../tools/lib/reference.mjs";

const CORE = { advanced: CORE_ADVANCED, houseRules: CORE_HOUSE_RULES };
// Classed ahead of the branch that adds them to the plan; remove a key here when its branch is merged (the test then fails).
const PENDING = [];
// The book's rule for the house rules that are not a plain on/off (any other house rule defaults to false, "" or 0).
const BOOK_VALUE = { flanking: "off", criticalMode: "standard", fumbleMode: "off", climbRules: "2024", lockFailure: "free" };
// The Core's simple settings per tab: a new simple setting is a reviewed decision (the simple view must stay short).
const SIMPLE_BUDGET = { general: 8, automation: 1, combat: 5, movement: 3, vision: 2, mouse: 4, menu: 7, chat: 2, float: 4, advanced: 0 };

describe("class of a setting (#386)", () => {
  it("house rule, advanced, or simple when its module does not list it", () => {
    expect(classOf("flanking", CORE)).toBe("house");
    expect(classOf("chatLight", CORE)).toBe("advanced");
    expect(classOf("cover", CORE)).toBe("simple");
    expect(classOf("anything", {})).toBe("simple");
  });
  it("simple always shows; each switch reveals its own class only", () => {
    expect(shownWith("simple", {})).toBe(true);
    expect(shownWith("advanced", {})).toBe(false);
    expect(shownWith("house", {})).toBe(false);
    expect(shownWith("advanced", { advanced: true })).toBe(true);
    expect(shownWith("house", { advanced: true })).toBe(false);
    expect(shownWith("house", { house: true })).toBe(true);
    expect(shownWith("advanced", { house: true })).toBe(false);
  });
  it("counts the hidden settings that differ from their default, pending values included", () => {
    const rows = [{ cls: "simple", value: 1, default: 0 }, { cls: "advanced", value: 1, default: 0 }, { cls: "advanced", value: 0, default: 0 },
      { cls: "house", value: true, default: false }];
    const eq = (a, b) => a === b;
    expect(hiddenChanged(rows, {}, eq).length).toBe(2);
    expect(hiddenChanged(rows, { advanced: true }, eq).length).toBe(1);
    expect(hiddenChanged(rows, { advanced: true, house: true }, eq).length).toBe(0);
  });
});

describe("a neighbour's declaration (#386)", () => {
  const base = { namespace: "m", tabs: [{ id: "a", keys: ["k", "l"] }] };
  it("two optional lists of setting keys", () => {
    expect(validateWindow(base)).toEqual([]);
    expect(validateWindow({ ...base, advanced: ["k"], houseRules: ["l"] })).toEqual([]);
  });
  it("refuses a list that is not an array of keys, a key listed twice, a key in both lists", () => {
    expect(classProblems({ advanced: "k" }).length).toBe(1);
    expect(classProblems({ houseRules: ["k", 3] }).length).toBe(1);
    expect(classProblems({ advanced: ["k", "k"] }).length).toBe(1);
    expect(classProblems({ advanced: ["k"], houseRules: ["k"] }).length).toBe(1);
    expect(validateWindow({ ...base, advanced: ["k"], houseRules: ["k"] }).length).toBe(1);
  });
  it("an option is never simpler than its rule", () => {
    const tabs = [{ groups: [{ sub: { opt: { parent: "rule", off: [false] } } }] }];
    expect(optionProblems(tabs, {})).toEqual([]);
    expect(optionProblems(tabs, { advanced: ["opt"] })).toEqual([]);
    expect(optionProblems(tabs, { advanced: ["rule"] })).toEqual(["opt → rule"]);
    expect(optionProblems(tabs, { advanced: ["rule"], houseRules: ["opt"] })).toEqual(["opt → rule"]);
    expect(optionProblems(tabs, { houseRules: ["rule", "opt"] })).toEqual([]);
  });
});

describe("the Core's classes (#386)", () => {
  const placed = SETTINGS_TABS.flatMap(t => t.keys);
  it("its lists are valid and every listed key is in the window's plan", () => {
    expect(classProblems(CORE)).toEqual([]);
    const unknown = [...CORE_ADVANCED, ...CORE_HOUSE_RULES].filter(k => !placed.includes(k));
    expect(unknown, "listed but not placed in a tab (update PENDING when a branch is merged)").toEqual(PENDING);
  });
  it("no option of its plan is simpler than its rule", () => {
    expect(optionProblems(SETTINGS_TABS, CORE)).toEqual([]);
  });
  it("the simple view stays short: simple settings per tab", () => {
    const simple = Object.fromEntries(SETTINGS_TABS.map(t => [t.id, t.keys.filter(k => classOf(k, CORE) === "simple").length]));
    expect(simple).toEqual(SIMPLE_BUDGET);
  });
  it("every house rule defaults to the book's rule (its options excepted)", async () => {
    const settings = new Map((await registeredSettings()).filter(s => s.namespace === "dnd5e-combat").map(s => [s.key, s.data]));
    const options = new Set(SETTINGS_TABS.flatMap(t => (t.groups ?? []).flatMap(g => Object.keys(g.sub ?? {}))));
    const wrong = CORE_HOUSE_RULES.filter(k => !options.has(k)).filter(k => {
      const value = settings.get(k)?.default;
      return (k in BOOK_VALUE) ? (value !== BOOK_VALUE[k]) : ![false, "", 0].includes(value);
    });
    expect(wrong).toEqual([]);
  }, 60000);
});

describe("saveSteps (#424 A1)", () => {
  const io = (stored, values) => ({ stored: id => stored.includes(id), read: id => values[id], equals: (a, b) => a === b });

  it("removes a marked row's stored value and never writes it", () => {
    const steps = saveSteps([["m.a", 5], ["m.b", 3]], new Set(["m.a", "m.b"]), io(["m.a"], { "m.a": 9, "m.b": 3 }));
    expect(steps).toEqual([{ id: "m.a", action: "remove" }]);
  });

  it("removes even when the stored value equals the default", () => {
    expect(saveSteps([["m.a", 5]], new Set(["m.a"]), io(["m.a"], { "m.a": 5 }))).toEqual([{ id: "m.a", action: "remove" }]);
  });

  it("writes an unmarked row only when it differs from the value read", () => {
    const steps = saveSteps([["m.a", 1], ["m.b", 2]], new Set(), io([], { "m.a": 1, "m.b": 7 }));
    expect(steps).toEqual([{ id: "m.b", action: "write", value: 2 }]);
  });

  it("leaves untouched what is not pending (hidden rows)", () => {
    expect(saveSteps([], new Set(["m.hidden"]), io(["m.hidden"], { "m.hidden": 4 }))).toEqual([]);
  });
});
