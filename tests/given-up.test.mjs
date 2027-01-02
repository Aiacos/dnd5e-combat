import { describe, it, expect } from "vitest";
import { summonOutcome, teleportOutcome, closedRollWindow, appliedOnceUsed, nothingRolledYet } from "../module/scripts/core/engine/given-up.mjs";

describe("a paid use given up where dnd5e only asks after the payment (issue #532, owner 2026-12-30)", () => {
  it("a summon whose creature was placed nowhere is erased; placed, it is applied", () => {
    expect(summonOutcome({ summons: true, placed: 0, card: true })).toBe("erase");
    expect(summonOutcome({ summons: true, placed: 1, card: true })).toBe("applied");
    expect(summonOutcome({ summons: true, placed: 3, card: true })).toBe("applied");
  });

  it("a summon by challenge rating whose creature was not chosen in dnd5e's browser is erased", () => {
    expect(summonOutcome({ summons: true, placed: null, notChosen: true, card: true })).toBe("erase");
    expect(summonOutcome({ summons: true, placed: 1, notChosen: true, card: true })).toBe("applied");
  });

  it("opposite: a placement handed over to another listener, or a use with no card, is not given up", () => {
    expect(summonOutcome({ summons: true, placed: null, card: true })).toBe("applied");
    expect(summonOutcome({ summons: true, placed: 0, card: false })).toBe("applied");
    expect(summonOutcome({ summons: false, placed: 0, card: true })).toBe("ignore");
  });

  it("a teleportation that was the whole use, its arrival not chosen: erased", () => {
    expect(teleportOutcome({ done: false, onScene: true, card: true, type: "utility" })).toBe("erase");
    expect(teleportOutcome({ done: false, onScene: true, card: true, type: "teleport" })).toBe("erase");
    expect(teleportOutcome({ done: true, onScene: true, card: true, type: "utility" })).toBe("applied");
  });

  it("§884: a use that teleports first, the save after (Fey Step, Mirthful): its arrival not chosen, erased", () => {
    expect(teleportOutcome({ done: false, onScene: true, card: true, type: "save", first: true })).toBe("erase");
    expect(teleportOutcome({ done: true, onScene: true, card: true, type: "save", first: true })).toBe("applied");
  });

  it("opposite: a teleportation attached to a use that also rolls keeps its use", () => {
    expect(teleportOutcome({ done: false, onScene: true, card: true, type: "attack" })).toBe("applied");
    expect(teleportOutcome({ done: false, onScene: true, card: true, type: "save" })).toBe("applied");
    expect(teleportOutcome({ done: false, onScene: false, card: true, type: "utility" })).toBe("applied");
    expect(teleportOutcome({ done: false, onScene: true, card: false, type: "utility" })).toBe("applied");
  });

  it("the roll window of a fresh use closed by its user before any roll: erased", () => {
    expect(closedRollWindow({ action: true, pending: true })).toBe("erase");
  });

  it("opposite: a roll window the table's delay closes — the roll is made, the use stands", () => {
    expect(closedRollWindow({ action: true, pending: true, byDelay: true })).toBe("applied");
  });

  it("opposite: the damage window the engine opens after a hit or a failed save is never given up", () => {
    expect(closedRollWindow({ action: true, pending: true, engine: true })).toBe("ignore");
  });

  it("opposite: a window that rolled, an ability check, a use with nothing pending", () => {
    expect(closedRollWindow({ action: true, pending: true, rolled: true })).toBe("ignore");
    expect(closedRollWindow({ action: false, pending: true })).toBe("ignore");
    expect(closedRollWindow({ action: true, pending: false })).toBe("applied");
  });

  it("opposite: the window of a ray the engine chained for a spell already cast erases nothing", () => {
    expect(closedRollWindow({ action: true, pending: true, chained: true })).toBe("applied");
  });

  it("a window closed on a use whose cost in Hit Points is already due: nothing is erased, and its user is told", () => {
    expect(closedRollWindow({ action: true, paid: true })).toBe("paid");
  });

  it("opposite: nobody gave anything up there — the table's delay, a chained ray, a roll made, an engine window", () => {
    expect(closedRollWindow({ action: true, paid: true, byDelay: true })).toBe("applied");
    expect(closedRollWindow({ action: true, paid: true, chained: true })).toBe("applied");
    expect(closedRollWindow({ action: true, paid: true, rolled: true })).toBe("ignore");
    expect(closedRollWindow({ action: true, paid: true, engine: true })).toBe("ignore");
  });

  it("opposite: a use made without DAS is dnd5e's alone", () => {
    expect(closedRollWindow({ action: true, pending: true, vanilla: true })).toBe("ignore");
  });

  it("a use with no die rolled and no record of the engine is still before any roll", () => {
    expect(nothingRolledYet()).toBe(true);
    expect(nothingRolledYet({ resolution: { targets: [{ save: { total: null } }] } })).toBe(true);
  });

  it("opposite: a die rolled on this screen, a roll in the chat or the engine's record — the use is past « before any roll »", () => {
    expect(nothingRolledYet({ noted: true })).toBe(false);
    expect(nothingRolledYet({ rollInChat: true })).toBe(false);
    expect(nothingRolledYet({ resolution: { attack: { total: 12 } } })).toBe(false);
    expect(nothingRolledYet({ resolution: { damageRoll: {} } })).toBe(false);
    expect(nothingRolledYet({ resolution: { targets: [{ save: { total: 9 } }] } })).toBe(false);
  });

  it("opposite: a cost in Hit Points due or paid — the use stands", () => {
    expect(nothingRolledYet({ costPaid: true })).toBe(false);
  });

  it("a use whose area is on the scene is applied as soon as it has its card", () => {
    expect(appliedOnceUsed({ placed: 1 })).toBe(true);
    expect(appliedOnceUsed({ templates: 2 })).toBe(true);
    expect(appliedOnceUsed({ placed: 0, templates: 0 })).toBe(false);
    // The engine's own areas, placed as the use is made: a Cone or a Line aimed before the use, an area on its user.
    expect(appliedOnceUsed({ aimed: true })).toBe(true);
    expect(appliedOnceUsed({ onSelf: true })).toBe(true);
    expect(appliedOnceUsed({ aimed: false, onSelf: false })).toBe(false);
    expect(appliedOnceUsed()).toBe(false);
  });
});
