/**
 * §881: the import window names every setting it can list (ui/settings-transfer.mjs, `settingName`): the hidden ones of the automatic
 * roll table in the table's words, and the retired ones an older file still holds — never a raw key.
 */
import { readFileSync } from "node:fs";
import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";
import { DAMAGE_MODES } from "../module/scripts/core/engine/flow.mjs";
import { TABLE_SETTINGS } from "../module/scripts/core/engine/auto-roll.mjs";

const lang = code => JSON.parse(readFileSync(new URL(`../module/lang/${code}.json`, import.meta.url), "utf8"));
const RETIRED = ["quickRolls", "fastAttack"];
let words = {};
let settingName, damageModeText, CORE_PORTABLE;

beforeAll(async () => {
  const i18n = { lang: "en", has: key => key in words, localize: key => words[key] ?? key,
    format: (key, data={}) => Object.entries(data).reduce((s, [k, v]) => s.replaceAll(`{${k}}`, v), words[key] ?? key) };
  vi.stubGlobal("game", { i18n, settings: { settings: new Map() }, modules: new Map() });
  ({ settingName } = await import("../module/scripts/ui/settings-transfer.mjs"));
  ({ damageModeText } = await import("../module/scripts/ui/settings-autoroll.mjs"));
  ({ CORE_PORTABLE } = await import("../module/scripts/runtime/support/settings-transfer.mjs"));
});
afterAll(() => vi.unstubAllGlobals());

describe.each(["en", "fr"])("the import window's names (%s)", code => {
  beforeAll(() => { words = lang(code); });

  it("no hidden setting that travels, and no retired one, reads as its key", () => {
    for ( const key of [...CORE_PORTABLE, ...RETIRED] ) {
      const name = settingName("dnd5e-combat", key);
      expect(name, key).not.toBe(key);
      expect(name, key).not.toContain("DND5ECOMBAT");
    }
  });

  it("two settings of the table never share a name", () => {
    const names = TABLE_SETTINGS.map(key => settingName("dnd5e-combat", key));
    expect(new Set(names).size).toBe(TABLE_SETTINGS.length);
  });

  it("a damage mode reads as the table's two rows, never as its key", () => {
    for ( const mode of DAMAGE_MODES ) {
      const text = damageModeText(mode);
      expect(text.split("\n"), mode).toHaveLength(2);
      expect(text, mode).not.toContain("DND5ECOMBAT");
    }
    // « level » and « auto » mean the same; every other mode has a text of its own.
    expect(new Set(DAMAGE_MODES.map(damageModeText)).size).toBe(DAMAGE_MODES.length - 1);
  });
});

it("words of the table, on an example", () => {
  words = lang("en");
  expect(settingName("dnd5e-combat", "autoRollAttackNpc")).toBe("Automatic roll › Attack roll, GM");
  expect(damageModeText("clickPlayersValidateNpc"))
    .toBe("Damage and healing roll — Players off, GM on\nDamage and healing applied — Players on, GM off");
  expect(settingName("dnd5e-combat", "notARealSetting")).toBe("notARealSetting");
});
