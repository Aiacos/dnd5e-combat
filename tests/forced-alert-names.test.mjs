/** MNU-109: a rule forced by a player who reads « Creature »: the GM's alert has the real name (runtime/engine/forced.mjs). */
import { describe, it, expect, beforeEach, vi } from "vitest";

const alerts = [];
vi.mock("../module/scripts/runtime/table/gm-alert.mjs", () => ({ gmAlertsOn: () => true, alertGM: async ({ text }) => alerts.push(text) }));
vi.mock("../module/scripts/runtime/shared.mjs", () => ({ log: () => {}, notice: () => {},
  loc: (key, data) => `${key} | ${data?.actor ?? ""} | ${data?.targets ?? ""} | ${data?.reasons ?? ""}` }));
const { reportForced } = await import("../module/scripts/runtime/engine/forced.mjs");

describe("the GM's alert of a forced rule", () => {
  beforeEach(() => {
    alerts.length = 0;
    globalThis.Hooks = { call: () => true };
    globalThis.game = { user: { name: "p", isGM: false }, settings: { get: () => undefined } };
  });
  const actor = { name: "Hero" };

  it("no item: the names the reasons lack are given", async () => {
    await reportForced({ actor, reasons: ["Creature is out of reach."], targets: ["Dragon"] });
    expect(alerts).toEqual(["Force.AlerteSansObjet | Hero (Dragon) | Dragon | Creature is out of reach."]);
  });
  it("opposite: a name already in the reasons is not said twice, and no target changes nothing", async () => {
    await reportForced({ actor, reasons: ["Dragon is out of reach."], targets: ["Dragon"] });
    await reportForced({ actor, reasons: ["Grappled."] });
    expect(alerts).toEqual(["Force.AlerteSansObjet | Hero |  | Dragon is out of reach.", "Force.AlerteSansObjet | Hero |  | Grappled."]);
  });
  it("with an item, as before", async () => {
    await reportForced({ actor, item: "Bow", reasons: ["Dragon: too far."], targets: ["Dragon"] });
    await reportForced({ actor, item: "Bow", reasons: ["Silence."] });
    expect(alerts).toEqual(["Force.AlerteCibles | Hero | Dragon | Dragon: too far.", "Force.Alerte | Hero |  | Silence."]);
  });
});
