/**
 * #455 step 1: the automatic roll table (core/engine/auto-roll.mjs, spec SETTINGS.md §3).
 */
import { describe, it, expect } from "vitest";
import { damageSwitches, withDamageSwitches, attackDefault, isCustom, builtSides, gmSaveWindow, AUTO_ROLL_ROWS, PRESET_SWITCHES, SAVE_SWITCHES }
  from "../module/scripts/core/engine/auto-roll.mjs";
import { DAMAGE_MODES } from "../module/scripts/core/engine/flow.mjs";
import { LEVELS } from "../module/scripts/core/engine/levels.mjs";

const pair = (players, npc) => ({ players, npc });

describe("automatic roll table (#455)", () => {
  it("the table is offered to a GM with Advanced on, five rows, two built", () => {
    expect(AUTO_ROLL_ROWS.map(r => r.id)).toEqual(["attack", "damage", "saves", "initiative", "engineChecks"]);
    expect(AUTO_ROLL_ROWS.filter(r => r.built).map(r => r.id)).toEqual(["attack", "damage"]);
  });

  it("the four switch pairs give the four click modes, validation kept", () => {
    expect(withDamageSwitches("auto", pair(true, true))).toBe("auto");
    expect(withDamageSwitches("auto", pair(false, false))).toBe("click");
    expect(withDamageSwitches("auto", pair(false, true))).toBe("clickPlayers");
    expect(withDamageSwitches("auto", pair(true, false))).toBe("clickNpc");
    expect(withDamageSwitches("validate", pair(true, true))).toBe("validate");
    expect(withDamageSwitches("clickValidate", pair(true, true))).toBe("validate");
    expect(withDamageSwitches("validate", pair(false, false))).toBe("clickValidate");
    expect(withDamageSwitches("clickPlayersValidate", pair(true, false))).toBe("clickNpcValidate");
    expect(withDamageSwitches("clickNpc", pair(false, true))).toBe("clickPlayers");
    expect(withDamageSwitches("level", pair(true, true))).toBe("level");
    expect(withDamageSwitches("level", pair(false, true))).toBe("clickPlayers");
  });

  it("the modes read back to their pair, « follow the level » as automatic", () => {
    expect(damageSwitches("level")).toEqual(pair(true, true));
    expect(damageSwitches("auto")).toEqual(pair(true, true));
    expect(damageSwitches("validate")).toEqual(pair(true, true));
    expect(damageSwitches("click")).toEqual(pair(false, false));
    expect(damageSwitches("clickValidate")).toEqual(pair(false, false));
    expect(damageSwitches("clickPlayers")).toEqual(pair(false, true));
    expect(damageSwitches("clickPlayersValidate")).toEqual(pair(false, true));
    expect(damageSwitches("clickNpc")).toEqual(pair(true, false));
    expect(damageSwitches("clickNpcValidate")).toEqual(pair(true, false));
    expect(damageSwitches("unknown")).toEqual(pair(true, true));
  });

  it("every mode round-trips through its pair with its validation", () => {
    for ( const mode of DAMAGE_MODES.filter(m => m !== "level") ) {
      expect(withDamageSwitches(mode, damageSwitches(mode)), mode).toBe(mode);
    }
  });

  it("the default of a client setting is the switch of the client's side", () => {
    expect(attackDefault(false, pair(false, true))).toBe(false);
    expect(attackDefault(true, pair(false, true))).toBe(true);
    expect(attackDefault(true, pair(true, false))).toBe(false);
    expect(attackDefault(false, pair(true, false))).toBe(true);
    expect(attackDefault(false, undefined)).toBe(true);
  });

  it("every level's preset is every switch on", () => {
    for ( const level of LEVELS ) expect(PRESET_SWITCHES[level], level).toEqual({ attack: pair(true, true), damage: pair(true, true) });
  });

  it("custom as soon as one switch is off, base the stored level", () => {
    const on = { attack: pair(true, true), damage: pair(true, true) };
    for ( const level of LEVELS ) expect(isCustom(level, on), level).toBe(false);
    expect(isCustom("full", { ...on, attack: pair(true, false) })).toBe(true);
    expect(isCustom("cinematic", { ...on, damage: pair(false, true) })).toBe(true);
    expect(isCustom("unknown", on)).toBe(false);
  });
});

describe("the NPC switch of the saving throws row (#363)", () => {
  const on = { attack: pair(true, true), damage: pair(true, true), saves: { npc: true } };

  it("the saving throws row has its NPC switch, the Players side and the two rows below are still to come", () => {
    expect(AUTO_ROLL_ROWS.map(r => [r.id, builtSides(r)])).toEqual([["attack", ["players", "npc"]], ["damage", ["players", "npc"]],
      ["saves", ["npc"]], ["initiative", []], ["engineChecks", []]]);
    expect(Object.keys(SAVE_SWITCHES)).toEqual(builtSides(AUTO_ROLL_ROWS.find(r => r.id === "saves")));
  });

  it("the level reads « Custom » when the switch is off, at every level", () => {
    for ( const level of LEVELS ) {
      expect(isCustom(level, on), level).toBe(false);
      expect(isCustom(level, { ...on, saves: { npc: false } }), level).toBe(true);
    }
  });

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

describe("the damage dialog and the attack switches (#455)", async () => {
  const { damageDialogSkipped } = await import("../module/scripts/core/engine/auto-roll.mjs");
  it("the damage dialog follows the setting's own choice, never the table's default", () => {
    expect(damageDialogSkipped({ quickRolls: true, stored: false })).toBe(true);
    expect(damageDialogSkipped({ quickRolls: true, stored: true })).toBe(true);
    expect(damageDialogSkipped({ quickRolls: false, stored: false })).toBe(true);   // off by the table's default: no damage dialog
    expect(damageDialogSkipped({ quickRolls: false, stored: true })).toBe(false);   // the person's own « off »: both dialogs, as before
  });
});
