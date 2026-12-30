/**
 * #455: the automatic roll table (core/engine/auto-roll.mjs, spec SETTINGS.md §3).
 */
import { describe, it, expect } from "vitest";
import { damageSwitches, withDamageSwitches, applySwitches, withApplySwitches, attackAlone, isCustom, rowActive, gmSaveWindow, AUTO_ROLL_ROWS,
  ATTACK_SWITCHES, SAVE_SWITCHES, LUCKY_WINDOW, DAMAGE_KEY, TABLE_SETTINGS } from "../module/scripts/core/engine/auto-roll.mjs";
import { DAMAGE_MODES } from "../module/scripts/core/engine/flow.mjs";
import { LEVELS } from "../module/scripts/core/engine/levels.mjs";
import { SETTINGS_TABS } from "../module/scripts/core/support/settings-layout.mjs";
import { CORE_PORTABLE } from "../module/scripts/runtime/support/settings-transfer.mjs";

const pair = (players, npc) => ({ players, npc });
const PAIRS = [pair(true, true), pair(false, true), pair(true, false), pair(false, false)];
const rowOf = id => AUTO_ROLL_ROWS.find(row => row.id === id);

describe("automatic roll table (#455)", () => {
  it("six rows; attack, damage and application have both switches, the saves the GM's, the last two none yet", () => {
    expect(AUTO_ROLL_ROWS.map(r => [r.id, [...r.sides]])).toEqual([["attack", ["players", "npc"]], ["damage", ["players", "npc"]],
      ["apply", ["players", "npc"]], ["saves", ["npc"]], ["initiative", []], ["engineChecks", []]]);
    expect(Object.keys(ATTACK_SWITCHES)).toEqual([...rowOf("attack").sides]);
    expect(Object.keys(SAVE_SWITCHES)).toEqual([...rowOf("saves").sides]);
  });

  it("the application and the saves have an effect from the Assisted level only", () => {
    const active = level => AUTO_ROLL_ROWS.filter(r => r.sides.length && rowActive(r, level)).map(r => r.id);
    expect(active("essentials")).toEqual(["attack", "damage"]);
    for ( const level of ["assisted", "full", "cinematic"] ) expect(active(level), level).toEqual(["attack", "damage", "apply", "saves"]);
  });

  it("each switch pair of the damage roll and of the application gives a mode that reads back to both", () => {
    const seen = new Set();
    for ( const roll of PAIRS ) for ( const apply of PAIRS ) {
      const mode = withApplySwitches(withDamageSwitches("auto", roll), apply);
      expect(DAMAGE_MODES, mode).toContain(mode);
      expect(damageSwitches(mode), mode).toEqual(roll);
      expect(applySwitches(mode), mode).toEqual(apply);
      seen.add(mode);
    }
    expect(seen.size).toBe(16);
  });

  it("the modes stored before the application row keep their name and their meaning", () => {
    const old = { level: [pair(true, true), true], auto: [pair(true, true), true], click: [pair(false, false), true], validate: [pair(true, true), false],
      clickValidate: [pair(false, false), false], clickPlayers: [pair(false, true), true], clickPlayersValidate: [pair(false, true), false],
      clickNpc: [pair(true, false), true], clickNpcValidate: [pair(true, false), false] };
    for ( const [mode, [roll, applied]] of Object.entries(old) ) {
      expect(damageSwitches(mode), mode).toEqual(roll);
      expect(applySwitches(mode), mode).toEqual(pair(applied, applied));
      expect(DAMAGE_MODES).toContain(mode);
    }
    expect(damageSwitches("unknown")).toEqual(pair(true, true));
    expect(applySwitches("unknown")).toEqual(pair(true, true));
  });

  it("changing one row keeps the other", () => {
    expect(withDamageSwitches("clickValidate", pair(true, true))).toBe("validate");
    expect(withDamageSwitches("validatePlayers", pair(false, false))).toBe("clickValidatePlayers");
    expect(withApplySwitches("clickPlayersValidate", pair(true, true))).toBe("clickPlayers");
    expect(withApplySwitches("clickNpc", pair(true, false))).toBe("clickNpcValidateNpc");
    expect(withDamageSwitches("level", pair(true, true))).toBe("level");
    expect(withApplySwitches("level", pair(true, true))).toBe("level");
    expect(withApplySwitches("level", pair(false, true))).toBe("validatePlayers");
    for ( const mode of DAMAGE_MODES ) {
      expect(withDamageSwitches(mode, damageSwitches(mode)), mode).toBe(mode);
      expect(withApplySwitches(mode, applySwitches(mode)), mode).toBe(mode);
    }
  });

  it("the attack goes alone by the switch of the side that rolls", () => {
    expect(attackAlone({ isGM: false, switches: pair(false, true) })).toBe(false);
    expect(attackAlone({ isGM: true, switches: pair(false, true) })).toBe(true);
    expect(attackAlone({ isGM: true, switches: pair(true, false) })).toBe(false);
    expect(attackAlone({ isGM: false, switches: pair(true, false) })).toBe(true);
    expect(attackAlone({ isGM: false, switches: undefined })).toBe(true);
  });

  it("the Lucky box opens the window for a character with a point left, from the Full level", () => {
    const roll = { isGM: false, switches: pair(true, true), level: "full" };
    expect(attackAlone({ ...roll, luckyBox: true, luckyPoint: true })).toBe(false);
    expect(attackAlone({ ...roll, luckyBox: true, luckyPoint: true, level: "cinematic" })).toBe(false);
    expect(attackAlone({ ...roll, luckyBox: true, luckyPoint: false })).toBe(true);
    expect(attackAlone({ ...roll, luckyBox: false, luckyPoint: true })).toBe(true);
    for ( const level of ["essentials", "assisted"] ) expect(attackAlone({ ...roll, luckyBox: true, luckyPoint: true, level }), level).toBe(true);
    expect(attackAlone({ ...roll, switches: pair(false, true), luckyBox: false })).toBe(false);
  });

  const on = { attack: pair(true, true), lucky: false, damage: pair(true, true), apply: pair(true, true), saves: { npc: true } };

  it("custom as soon as one switch is off; the Lucky box never counts", () => {
    for ( const level of LEVELS ) {
      expect(isCustom(level, on), level).toBe(false);
      expect(isCustom(level, { ...on, lucky: true }), level).toBe(false);
      expect(isCustom(level, { ...on, attack: pair(true, false) }), level).toBe(true);
      expect(isCustom(level, { ...on, damage: pair(false, true) }), level).toBe(true);
    }
    for ( const level of ["assisted", "full", "cinematic"] ) {
      expect(isCustom(level, { ...on, apply: pair(false, true) }), level).toBe(true);
      expect(isCustom(level, { ...on, saves: { npc: false } }), level).toBe(true);
    }
  });

  it("a switch off on a row with no effect at the level does not make it custom", () => {
    expect(isCustom("essentials", { ...on, apply: pair(false, false), saves: { npc: false } })).toBe(false);
  });

  it("the table's settings are nowhere else in the window, and all travel in the settings file", () => {
    expect([...TABLE_SETTINGS].sort()).toEqual([...Object.values(ATTACK_SWITCHES), ...Object.values(SAVE_SWITCHES), LUCKY_WINDOW, DAMAGE_KEY].sort());
    const shown = new Set(SETTINGS_TABS.flatMap(t => t.keys ?? []));
    for ( const key of TABLE_SETTINGS ) {
      expect(shown.has(key), key).toBe(false);
      expect(CORE_PORTABLE, key).toContain(key);
    }
  });
});

describe("the GM switch of the saving throws row (#363)", () => {
  it("the GM's roll window opens only when the switch is off", () => {
    expect(gmSaveWindow({ ask: false })).toBe(false);
    expect(gmSaveWindow({ ask: true })).toBe(true);
    expect(gmSaveWindow({ ask: undefined })).toBe(false);
  });

  it("never for a use made by a scenario tool, nor on a foretold die", () => {
    expect(gmSaveWindow({ ask: true, scripted: true })).toBe(false);
    expect(gmSaveWindow({ ask: true, foretold: 3 })).toBe(false);
    expect(gmSaveWindow({ ask: false, scripted: true, foretold: 3 })).toBe(false);
  });
});
