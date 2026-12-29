/**
 * What the engine adds to a saving throw it requests (core/rolls/save-part.mjs), and what dnd5e's roll window then opens on when the
 * sheet has the opposite mode. `merged`, `modeOf` and `defaultButton` copy dnd5e 6.1.2: `D20Roll.mergeConfigs` / `mergeOptions`,
 * `D20Roll.applyKeybindings` and `D20RollConfigurationDialog#_prepareButtonsContext`.
 */
import { describe, it, expect } from "vitest";
import { saveRollPart } from "../module/scripts/core/rolls/save-part.mjs";

const none = { parts: [], data: { mod: 3, prof: 3 } };   // the roll data of the activity's author, without a bonus
const cover = { parts: ["@cover"], data: { cover: 2 } };

const merged = (sheet, part) => ({
  parts: [...(part?.parts ?? []), "@mod"],
  data: { mod: -1, ...part?.data },
  options: { ...sheet, ...part?.options,
    advantage: sheet.advantage || part?.options?.advantage, disadvantage: sheet.disadvantage || part?.options?.disadvantage }
});
const modeOf = (options, config={}) => {
  const advantage = options.advantage || config.advantage;
  const disadvantage = options.disadvantage || config.disadvantage;
  return (advantage && !disadvantage) ? 1 : (!advantage && disadvantage) ? -1 : 0;
};
const defaultButton = (options, mode) => {
  if ( (mode === 1) || ((mode === 0) && options.advantage && !options.disadvantage) ) return "advantage";
  if ( (mode === -1) || ((mode === 0) && !options.advantage && options.disadvantage) ) return "disadvantage";
  return "normal";
};
const opensOn = (sheet, rule) => {
  const { options } = merged(sheet, saveRollPart(none, rule));
  return defaultButton(options, modeOf(options));
};

describe("what the engine adds to a requested saving throw", () => {
  it("nothing to add: no entry", () => {
    expect(saveRollPart(none)).toBeNull();
    expect(saveRollPart(none, { advantage: false, disadvantage: false, foretold: null })).toBeNull();
  });

  it("a bonus alone goes as it is", () => {
    expect(saveRollPart(cover)).toEqual(cover);
  });

  it("only the modes that are true are written, in the options of the roll", () => {
    expect(saveRollPart(none, { advantage: true })).toEqual({ options: { advantage: true } });
    expect(saveRollPart(none, { disadvantage: true })).toEqual({ options: { disadvantage: true } });
    expect(saveRollPart(none, { advantage: true, disadvantage: true })).toEqual({ options: { advantage: true, disadvantage: true } });
    expect(saveRollPart(cover, { disadvantage: true })).toEqual({ ...cover, options: { disadvantage: true } });
  });

  it("a foretold d20 keeps its bounds, with or without a mode", () => {
    expect(saveRollPart(none, { foretold: 7 })).toEqual({ options: { minimum: 7, maximum: 7 } });
    expect(saveRollPart(cover, { foretold: 7, disadvantage: true })).toEqual({ ...cover,
      options: { minimum: 7, maximum: 7, disadvantage: true } });
  });

  it("without a bonus, the creature keeps its own modifier", () => {
    for ( const rule of [{ advantage: true }, { disadvantage: true }, { foretold: 7 }] ) {
      expect(merged({}, saveRollPart(none, rule)).data.mod).toBe(-1);
    }
  });
});

describe("the button dnd5e's window opens on", () => {
  it("Advantage from the sheet and Disadvantage from the engine: Normal", () => {
    expect(opensOn({ advantage: true, disadvantage: false }, { disadvantage: true })).toBe("normal");
  });

  it("Disadvantage from the sheet and Advantage from the engine: Normal", () => {
    expect(opensOn({ advantage: false, disadvantage: true }, { advantage: true })).toBe("normal");
  });

  it("a mode from one side only is kept", () => {
    const sheet = { advantage: false, disadvantage: false };
    expect(opensOn({ advantage: true, disadvantage: false }, {})).toBe("advantage");
    expect(opensOn(sheet, { advantage: true })).toBe("advantage");
    expect(opensOn(sheet, { disadvantage: true })).toBe("disadvantage");
    expect(opensOn(sheet, {})).toBe("normal");
  });

  it("why not on the process configuration: the mode is right there, the button is not", () => {
    const sheet = { advantage: true, disadvantage: false };
    const mode = modeOf(sheet, { disadvantage: true });
    expect(mode).toBe(0);
    expect(defaultButton(sheet, mode)).toBe("advantage");
  });
});
