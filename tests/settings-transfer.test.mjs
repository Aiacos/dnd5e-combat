import { describe, expect, test } from "vitest";
import { portableKeys, sameValue, checkValue, buildSettingsFile, readSettingsFile, planImport, settingsFileName, scopeGroup,
  importNeedsReload, SETTINGS_FILE_FORMAT, SETTINGS_FILE_VERSION } from "../module/scripts/core/support/settings-transfer.mjs";
import { validateWindow } from "../module/scripts/core/support/settings-layout.mjs";

const header = { now: "2026-12-04T10:00:00.000Z", world: { id: "dev-world", title: "Dev world" }, coreVersion: "14.371",
  system: { id: "dnd5e", version: "6.1.2" } };

describe("§630 settings transfer — what travels", () => {
  test("shown and declared keys travel, if registered and not secret-looking", () => {
    expect(portableKeys({ shown: ["b", "a"], portable: ["theme", "missing"], registered: ["a", "b", "theme", "seenMarker"] }))
      .toEqual(["a", "b", "theme"]);
    expect(portableKeys({ shown: ["apiKey", "authToken", "password", "tokenArt"], registered: ["apiKey", "authToken", "password", "tokenArt"] }))
      .toEqual(["tokenArt"]);
    expect(portableKeys({ registered: ["internalState"] })).toEqual([]);
  });

  test("scope groups: world is the table's, client and user are « my own »", () => {
    expect(scopeGroup("world")).toBe("world");
    expect(scopeGroup("client")).toBe("client");
    expect(scopeGroup("user")).toBe("client");
  });

  test("registerWindow accepts a portable list of keys, refuses anything else", () => {
    const tabs = [{ id: "t", keys: [] }];
    expect(validateWindow({ namespace: "m", tabs, portable: ["x"] })).toEqual([]);
    expect(validateWindow({ namespace: "m", tabs, portable: "x" })).toContain("portable: array of setting keys expected");
    expect(validateWindow({ namespace: "m", tabs, portable: [1] })).toContain("portable: array of setting keys expected");
  });
});

describe("§630 settings transfer — values", () => {
  test("deep equality ignores key order", () => {
    expect(sameValue({ a: 1, b: [1, { c: 2 }] }, { b: [1, { c: 2 }], a: 1 })).toBe(true);
    expect(sameValue({ a: 1 }, { a: 1, b: undefined })).toBe(false);
    expect(sameValue([1, 2], [2, 1])).toBe(false);
    expect(sameValue(null, {})).toBe(false);
  });

  test("checkValue by kind, choices and range", () => {
    expect(checkValue({ kind: "Boolean" }, true)).toBe(null);
    expect(checkValue({ kind: "Boolean" }, "true")).toBe("type");
    expect(checkValue({ kind: "Number", range: { min: 0, max: 10 } }, 5)).toBe(null);
    expect(checkValue({ kind: "Number", range: { min: 0, max: 10 } }, 11)).toBe("range");
    expect(checkValue({ kind: "Number" }, Number.NaN)).toBe("type");
    expect(checkValue({ kind: "String", choices: ["a", "b"] }, "b")).toBe(null);
    expect(checkValue({ kind: "String", choices: ["a", "b"] }, "c")).toBe("choice");
    expect(checkValue({ kind: "Number", choices: ["1", "2"] }, 2)).toBe(null);
    expect(checkValue({ kind: "Color" }, "#a0b1c2")).toBe(null);
    expect(checkValue({ kind: "Color" }, "red")).toBe("type");
    expect(checkValue({ kind: "Object" }, { x: 1 })).toBe(null);
    expect(checkValue({ kind: "Object" }, [1])).toBe("type");
    expect(checkValue({ kind: "Array" }, [1])).toBe(null);
    expect(checkValue({ kind: "Mystery", default: 3 }, "3")).toBe("type");
    expect(checkValue({ kind: "Mystery", default: 3 }, 4)).toBe(null);
    expect(checkValue({ kind: "String" }, undefined)).toBe("type");
  });
});

describe("§630 settings transfer — the file", () => {
  const modules = [
    { id: "core", title: "DAS · Core", version: "0.299.0", settings: [
      { key: "level", scope: "world", value: "full" }, { key: "theme", scope: "world", value: { hit: { color: "#ff0000" } } },
      { key: "mine", scope: "client", value: true }, { key: "own", scope: "user", value: "dark" }] },
    { id: "neighbour", title: "DAS · Neighbour", version: "1.0.0", settings: [] }
  ];

  test("world only by default, client and user settings with the box", () => {
    const file = buildSettingsFile({ ...header, modules });
    expect(file.format).toBe(SETTINGS_FILE_FORMAT);
    expect(file.version).toBe(SETTINGS_FILE_VERSION);
    expect(file.world).toEqual({ id: "dev-world", title: "Dev world" });
    expect(file.foundry).toBe("14.371");
    expect(file.system).toEqual({ id: "dnd5e", version: "6.1.2" });
    expect(file.modules).toEqual([{ id: "core", title: "DAS · Core", version: "0.299.0" }, { id: "neighbour", title: "DAS · Neighbour", version: "1.0.0" }]);
    expect(file.includesClient).toBe(false);
    expect(file.settings).toEqual({ world: { core: { level: "full", theme: { hit: { color: "#ff0000" } } } }, client: {} });
    const withMine = buildSettingsFile({ ...header, modules, includeClient: true });
    expect(withMine.settings.client).toEqual({ core: { mine: true, own: "dark" } });
    expect(withMine.includesClient).toBe(true);
  });

  test("file name from the world id and the date", () => {
    expect(settingsFileName("dev-world", header.now)).toBe("das-settings-dev-world-2026-12-04.json");
    expect(settingsFileName("a b/c", header.now)).toBe("das-settings-a-b-c-2026-12-04.json");
  });

  test("reading: JSON, format, version, shape", () => {
    const good = buildSettingsFile({ ...header, modules });
    expect(readSettingsFile(JSON.stringify(good)).file).toEqual(good);
    expect(readSettingsFile(good).file).toBe(good);
    expect(readSettingsFile("{nope").error).toBe("json");
    expect(readSettingsFile(JSON.stringify({ format: "other", version: 1, settings: {} })).error).toBe("format");
    expect(readSettingsFile({ ...good, version: 0 }).error).toBe("format");
    expect(readSettingsFile({ ...good, version: SETTINGS_FILE_VERSION + 1 }).error).toBe("version");
    expect(readSettingsFile({ ...good, settings: [] }).error).toBe("shape");
    expect(readSettingsFile({ ...good, settings: { world: { core: 3 } } }).error).toBe("shape");
  });
});

describe("§630 settings transfer — import plan", () => {
  const here = {
    core: { version: "0.299.0", settings: {
      level: { scope: "world", kind: "String", choices: ["essentials", "assisted", "full"], value: "full", requiresReload: true },
      seconds: { scope: "world", kind: "Number", range: { min: 0, max: 60 }, value: 10 },
      flag: { scope: "world", kind: "Boolean", value: false },
      theme: { scope: "world", kind: "Object", value: {} },
      mine: { scope: "client", kind: "Boolean", value: true }
    } },
    neighbour: { version: "2.0.0", settings: { colour: { scope: "world", kind: "Color", value: "#000000" } } }
  };
  const file = {
    format: SETTINGS_FILE_FORMAT, version: 1,
    modules: [{ id: "core", version: "0.299.0" }, { id: "neighbour", version: "1.0.0" }, { id: "absent", version: "3.0.0" }],
    settings: {
      world: {
        core: { level: "assisted", seconds: 99, flag: "yes", theme: { hit: { color: "#ff0000" } }, gone: 1 },
        neighbour: { colour: "#000000" },
        absent: { anything: true }
      },
      client: { core: { mine: false } }
    }
  };

  test("changes, same, ignored with their reasons, version warnings", () => {
    const plan = planImport(file, here);
    expect(plan.changes).toEqual([
      { ns: "core", key: "level", scope: "world", from: "full", to: "assisted", requiresReload: true, action: "write" },
      { ns: "core", key: "theme", scope: "world", from: {}, to: { hit: { color: "#ff0000" } }, requiresReload: false, action: "write" }
    ]);
    expect(plan.same).toBe(1);
    expect(plan.ignored.map(i => [i.ns, i.key, i.reason])).toEqual([
      ["absent", null, "module"],
      ["core", "flag", "type"],
      ["core", "gone", "unknown"],
      ["core", "mine", "client"],
      ["core", "seconds", "range"]
    ]);
    expect(plan.versions).toEqual([{ ns: "neighbour", file: "1.0.0", here: "2.0.0" }]);
    expect(importNeedsReload(plan.changes)).toBe(true);
  });

  test("with the box, my own settings are planned too", () => {
    const plan = planImport(file, here, { includeClient: true });
    expect(plan.changes.map(c => c.key)).toEqual(["level", "mine", "theme"]);
    expect(plan.ignored.some(i => i.reason === "client")).toBe(false);
  });

  test("an import never plans a key that is not a known setting here", () => {
    const plan = planImport({ settings: { world: { core: { constructor: 1, __proto__x: 2, toString: "x" } } } }, here);
    expect(plan.changes).toEqual([]);
    expect(plan.ignored.every(i => i.reason === "unknown")).toBe(true);
  });

  test("an empty file plans nothing", () => {
    expect(planImport({ settings: {} }, here)).toEqual({ changes: [], same: 0, ignored: [], versions: [] });
  });
});

describe("#424 A3 settings transfer — stored or not", () => {
  const mod = (settings) => ({ core: { version: "1", settings } });
  const string = (value, stored, def="ask") => ({ scope: "world", kind: "String", choices: ["ask", "best"], default: def, value, stored });
  const v2 = (values, unset=[]) => ({ format: SETTINGS_FILE_FORMAT, version: SETTINGS_FILE_VERSION, settings: { world: { core: values } },
    unset: { world: unset.length ? { core: unset } : {} } });

  test("the file lists the keys whose value was only the default read; every value stays in settings", () => {
    const file = buildSettingsFile({ now: "2026-12-13", world: {}, modules: [{ id: "core", settings: [
      { key: "a", scope: "world", value: "ask", stored: false }, { key: "b", scope: "world", value: "best", stored: true },
      { key: "c", scope: "world", value: "ask" }] }] });
    expect(file.version).toBe(2);
    expect(file.settings.world.core).toEqual({ a: "ask", b: "best", c: "ask" });
    expect(file.unset).toEqual({ world: { core: ["a"] }, client: {} });
  });

  test("round trip on the same world: nothing to change, padlocks included", () => {
    const here = mod({ a: string("ask", false), b: string("best", true), c: string("ask", true) });
    const plan = planImport(v2({ a: "ask", b: "best", c: "ask" }, ["a"]), here);
    expect(plan.changes).toEqual([]);
    expect(plan.same).toBe(3);
  });

  test("stored in the file: written here even when equal to the value read but not stored (closed on the default)", () => {
    const plan = planImport(v2({ c: "ask" }), mod({ c: string("ask", false) }));
    expect(plan.changes).toEqual([{ ns: "core", key: "c", scope: "world", from: "ask", to: "ask", requiresReload: false, action: "write" }]);
  });

  test("unset in the file, stored here: the stored value is removed (the row follows the level again)", () => {
    const plan = planImport(v2({ a: "ask" }, ["a"]), mod({ a: string("best", true, "ask") }));
    expect(plan.changes).toEqual([{ ns: "core", key: "a", scope: "world", from: "best", to: "ask", requiresReload: false, action: "remove" }]);
  });

  test("unset in the file, unset here: nothing, even when the two defaults differ (each world follows its own level)", () => {
    const plan = planImport(v2({ a: "best" }, ["a"]), mod({ a: string("ask", false) }));
    expect(plan.changes).toEqual([]);
    expect(plan.same).toBe(1);
  });

  test("a version 1 file has no marks: every differing value is written, an equal one is left as today", () => {
    const old = { format: SETTINGS_FILE_FORMAT, version: 1, settings: { world: { core: { a: "best", c: "ask" } } } };
    const plan = planImport(old, mod({ a: string("ask", false), c: string("ask", false) }));
    expect(plan.changes.map(c => [c.key, c.action])).toEqual([["a", "write"]]);
    expect(readSettingsFile(old).file).toBeTruthy();
  });

  test("a setting absent from the file is left alone", () => {
    const plan = planImport(v2({}), mod({ a: string("best", true) }));
    expect(plan).toEqual({ changes: [], same: 0, ignored: [], versions: [] });
  });

  test("an unset list that is not a list of keys is a damaged file; client keys without the box are ignored, never removed", () => {
    expect(readSettingsFile({ ...v2({}), unset: { world: { core: "a" } } }).error).toBe("shape");
    const file = { format: SETTINGS_FILE_FORMAT, version: 2, settings: { client: { core: { m: "ask" } } }, unset: { client: { core: ["m"] } } };
    const plan = planImport(file, mod({ m: { ...string("best", true), scope: "client" } }));
    expect(plan.changes).toEqual([]);
    expect(plan.ignored.map(i => i.reason)).toEqual(["client"]);
  });
});
