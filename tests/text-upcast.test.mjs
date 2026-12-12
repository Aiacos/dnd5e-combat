/**
 * Scaling with the spell slot, every wording the reader turns into data (core/text/statements.mjs `readUpcast`): the 2024 sentence,
 * the 2014 one ("When you cast this spell using a spell slot of 2nd level or higher, …"), with or without its heading, and the
 * families — dice of damage or healing, one more projectile or target, a bigger area, a longer duration. Texts: SRD 5.1 (CC-BY-4.0)
 * for Magic Missile, otherwise invented.
 */
import { describe, expect, it } from "vitest";
import { readUpcast, readCantripScaling } from "../module/scripts/core/text/statements.mjs";
import { readText } from "../module/scripts/core/text/spell-text.mjs";

const value = text => { const { fragment, start, end, ...v } = readUpcast(text) ?? {}; return v; };

describe("readUpcast: the 2014 wording", () => {
  it("Magic Missile (SRD 5.1): one more dart per slot level above 1st, from three darts", () => {
    const text = "You create three glowing darts of magical force. Each dart hits a creature of your choice that you can see within range. "
      + "A dart deals 1d4 + 1 force damage to its target.\nAt Higher Levels. When you cast this spell using a spell slot of 2nd level or higher, "
      + "the spell creates one more dart for each slot level above 1st.";
    const r = readUpcast(text);
    expect(value(text)).toEqual({ what: "count", noun: "projectile", step: 1, base: 3, above: 1 });
    expect(text.slice(r.start, r.end)).toBe(r.fragment);
    expect(r.fragment).toBe("one more dart for each slot level above 1st");
  });

  it("the paragraph alone, without its heading", () => {
    expect(value("A gale strikes. When you cast this spell using a spell slot of 3rd level or higher, the damage increases by 1d6 for each slot level above 2nd."))
      .toEqual({ what: "damage", formula: "1d6", above: 2 });
  });

  it("damage every two slot levels, healing, both damages", () => {
    expect(value("At Higher Levels. When you cast this spell using a spell slot of 4th level or higher, the damage increases by 1d6 for every two slot levels above 2nd."))
      .toEqual({ what: "damage", formula: "1d6", above: 2, every: 2 });
    expect(value("At Higher Levels. When you cast this spell using a spell slot of 2nd level or higher, the healing increases by 1d8 for each slot level above 1st."))
      .toEqual({ what: "healing", formula: "1d8", above: 1 });
    expect(value("At Higher Levels. When you cast this spell using a spell slot of 3rd level or higher, both types of damage increase by 1d4 for each slot level above 2nd."))
      .toEqual({ what: "damage", formula: "1d4", all: true, above: 2 });
    expect(value("At Higher Levels. The spell deals an extra 1d6 of thunder damage for each slot level above 3rd."))
      .toEqual({ what: "damage", formula: "1d6", above: 3 });
    expect(value("At Higher Levels. The amount of healing increases by 10 for each slot level above 6th."))
      .toEqual({ what: "healing", formula: "10", above: 6 });
  });

  it("one more target, the step first or after", () => {
    const body = "Up to three creatures of your choice within range glow faintly.\n";
    expect(value(`${body}At Higher Levels. When you cast this spell using a spell slot of 2nd level or higher, you can target one additional creature for each slot level above 1st.`))
      .toEqual({ what: "count", noun: "target", step: 1, base: 3, above: 1 });
    expect(value(`${body}At Higher Levels. For each slot level above 4th, you affect one additional target that is within 30 feet of the others.`))
      .toMatchObject({ what: "count", noun: "target", step: 1, above: 4 });
    expect(value(`${body}At Higher Levels. When you cast this spell using a spell slot of 6th level or higher, you can animate two additional objects for each slot level above 5th.`))
      .toMatchObject({ what: "count", step: 2, above: 5 });
  });

  it("a bigger area, a longer duration, two kinds at once", () => {
    expect(value("At Higher Levels. When you cast this spell using a spell slot of 3rd level or higher, the radius of the sphere increases by 5 feet for each slot level above 2nd."))
      .toEqual({ what: "area", size: 5, units: "ft", above: 2 });
    expect(value("At Higher Levels. When you cast this spell using a spell slot of 4th level or higher, the duration increases by 1 hour for each slot level above 3rd."))
      .toEqual({ what: "duration", value: 1, units: "hour", above: 3 });
    expect(value("At Higher Levels. When you cast this spell using a spell slot of 3rd level or higher, the duration increases by 1 minute and the radius increases by 10 feet for each slot level above 2nd."))
      .toEqual({ what: "duration", value: 1, units: "minute", above: 2, also: [{ what: "area", size: 10, units: "ft" }] });
  });

  it("French", () => {
    expect(value("Aux niveaux supérieurs. Lorsque vous lancez ce sort avec un emplacement de niveau 2 ou supérieur, vous pouvez cibler une créature supplémentaire par niveau d'emplacement au-delà du niveau 1."))
      .toMatchObject({ what: "count", noun: "target", step: 1, above: 1 });
    expect(value("Emplacement de niveau supérieur. Les dégâts augmentent de 1d6 par niveau d'emplacement au-delà du niveau 3."))
      .toEqual({ what: "damage", formula: "1d6", above: 3 });
  });
});

describe("readUpcast: kept as text", () => {
  it("tiers instead of a step, two damages of the same kind, a growth no data holds", () => {
    expect(readUpcast("At Higher Levels. When you cast this spell with a 5th-level spell slot, the duration is concentration, up to 10 minutes.").what).toBe("other");
    expect(readUpcast("At Higher Levels. The damage of the hammer increases by 2d8 and the damage of the anvil increases by 2d6 for each slot level above 5th.").what).toBe("other");
    expect(readUpcast("At Higher Levels. When you cast this spell using a spell slot of 6th level or higher, the challenge rating increases by 1 for each slot level above 5th.").what).toBe("other");
  });

  it("something else grows in the paragraph: read, and said partial", () => {
    expect(value("At Higher Levels. The damage increases by 1d8 and the distance moved increases by 5 feet for each slot level above 3rd.")).toMatchObject({ what: "damage", partial: true });
    expect(value("At Higher Levels. Mental shield targets one additional creature for each slot level above 5th, and the burst's damage increases by 1d8 for each slot level above 5th."))
      .toMatchObject({ what: "count", partial: true });
  });
});

describe("cantrips, the 2014 wording", () => {
  it("The spell's damage increases by 1d8 when you reach 5th level", () => {
    expect(readCantripScaling("At Higher Levels. The spell's damage increases by 1d8 when you reach 5th level (2d8), 11th level (3d8), and 17th level (4d8).")).toMatchObject({ formula: "1d8" });
  });

  it("a cantrip's paragraph under « At Higher Levels » is its upgrade, not a slot scaling left unread", () => {
    const r = readText({ text: "Frost Needle\nlevel 0 - evocation\nCasting Time: 1 action\nRange: 60 feet\nComponents: V, S\nDuration: Instantaneous\n"
      + "Make a ranged spell attack against a creature within range. On a hit, it takes 1d8 cold damage.\n"
      + "At Higher Levels. The spell's damage increases by 1d8 when you reach 5th level (2d8), 11th level (3d8), and 17th level (4d8)." });
    expect(r.mechanics.map(m => m.kind)).toContain("cantripScaling");
    expect(r.mechanics.map(m => m.kind)).not.toContain("upcastOther");
  });
});

describe("readText: a 2014 page", () => {
  it("Magic Missile (SRD 5.1) as a page prints it: the scaling is data, the darts are not damage of the spell's scaling part", () => {
    const r = readText({ text: "Magic Missile\nlevel 1 - evocation\nCasting Time: 1 action\nRange: 120 feet\nComponents: V, S\nDuration: Instantaneous\n"
      + "You create three glowing darts of magical force. Each dart hits a creature of your choice that you can see within range. A dart deals 1d4 + 1 force damage to its target. "
      + "The darts all strike simultaneously, and you can direct them to hit one creature or several.\n"
      + "At Higher Levels. When you cast this spell using a spell slot of 2nd level or higher, the spell creates one more dart for each slot level above 1st." });
    const up = r.mechanics.find(m => m.kind === "upcast");
    expect(up).toMatchObject({ values: { what: "count", noun: "projectile", step: 1, base: 3, above: 1 }, confidence: "exact", support: "native" });
    expect(r.mechanics.map(m => m.kind)).not.toContain("upcastOther");
  });
});
