import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";

vi.mock("../module/scripts/adapter/health/death.mjs", () => ({ isDeadActor: vi.fn(actor => actor.dead) }));
vi.mock("../module/scripts/runtime/shared.mjs", () => ({ log: vi.fn() }));
vi.mock("../module/scripts/runtime/router.mjs", () => ({ route: vi.fn() }));

import { removeDead } from "../module/scripts/runtime/turn/combat-events.mjs";
import { isDeadActor } from "../module/scripts/adapter/health/death.mjs";

describe("public combat cleanup delegates death judgement and document deletion", () => {
  let combat, dead, unconscious;
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal("game", { user: { isGM: true } });
    dead = { id: "dead", actor: { dead: true }, getFlag: () => null };
    unconscious = { id: "pc", actor: { dead: false, type: "npc", system: { attributes: { hp: { value: 0 } } } }, getFlag: () => null };
    combat = {
      id: "combat", combatants: [dead, unconscious],
      deleteEmbeddedDocuments: vi.fn(async (type, ids) => {
        const removed = combat.combatants.filter(c => ids.includes(c.id));
        combat.combatants = combat.combatants.filter(c => !ids.includes(c.id));
        return removed;
      })
    };
  });
  afterEach(() => vi.unstubAllGlobals());

  it("removes only creatures judged dead by the Core, leaving a living creature at 0 HP", async () => {
    expect(await removeDead(combat)).toBe(1);
    expect(isDeadActor).toHaveBeenCalledWith(unconscious.actor);
    expect(combat.deleteEmbeddedDocuments).toHaveBeenCalledWith("Combatant", ["dead"]);
    expect(combat.combatants).toEqual([unconscious]);
  });
  it("never removes the players' party, even dead: a PC or a player-owned creature", async () => {
    combat.combatants = [
      dead,
      { id: "deadPc", actor: { dead: true, type: "character" }, getFlag: () => null },
      { id: "deadFamiliar", actor: { dead: true, type: "npc", hasPlayerOwner: true }, getFlag: () => null }
    ];
    expect(await removeDead(combat)).toBe(1);
    expect(combat.deleteEmbeddedDocuments).toHaveBeenCalledWith("Combatant", ["dead"]);
  });
  it("does not remove initiative events or actorless entries even when marked defeated", async () => {
    combat.combatants = [
      { id: "event", actor: { dead: true }, getFlag: () => ({ key: "lair" }) },
      { id: "missing", defeated: true, getFlag: () => null }
    ];
    expect(await removeDead(combat)).toBe(0);
    expect(combat.deleteEmbeddedDocuments).not.toHaveBeenCalled();
  });
  it("refuses player writes", async () => {
    game.user.isGM = false;
    await expect(removeDead(combat)).rejects.toThrow("Only a GM");
    expect(combat.deleteEmbeddedDocuments).not.toHaveBeenCalled();
  });
  it("coalesces concurrent cleanup requests instead of deleting the same combatant twice", async () => {
    let finish;
    combat.deleteEmbeddedDocuments.mockImplementation(() => new Promise(resolve => { finish = resolve; }));
    const first = removeDead(combat), second = removeDead(combat);
    await Promise.resolve();
    expect(combat.deleteEmbeddedDocuments).toHaveBeenCalledTimes(1);
    finish([dead]);
    expect(await Promise.all([first, second])).toEqual([1, 1]);
  });
  it("surfaces deletion failures and permits a later retry", async () => {
    combat.deleteEmbeddedDocuments.mockRejectedValueOnce(new Error("Permission changed"));
    await expect(removeDead(combat)).rejects.toThrow("Permission changed");
    expect(await removeDead(combat)).toBe(1);
  });
});
