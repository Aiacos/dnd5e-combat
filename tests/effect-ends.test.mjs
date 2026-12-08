/**
 * `effectEnds` : quand un effet posé par un item tombe à un changement de tour. Vu en jeu avec l'entrée `searing-vengeance` du
 * contenu livré : un effet qui doit tenir jusqu'à la fin du tour en cours, déclaré `casterTurnEnd` et posé au tour du lanceur au
 * round 1, tenait un round entier et ne tombait qu'à la fin de son tour du round 2.
 */
import { describe, it, expect } from "vitest";
import { effectEndsNow, removalWaits } from "../module/scripts/core/effects/effect-ends.mjs";
import { EFFECT_ENDS } from "../module/scripts/core/content/enums.mjs";
import { validateEntry } from "../module/scripts/core/content/content.mjs";
import { CONTENT } from "../module/scripts/content/index.mjs";

describe("effectEndsNow", () => {
  it("currentTurnEnd : à la fin du tour où l'effet a été posé, à qui que soit ce tour", () => {
    expect(effectEndsNow("currentTurnEnd", { casterEnded: true, placedInEnded: true })).toBe(true);
    expect(effectEndsNow("currentTurnEnd", { casterEnded: false, bearerEnded: false, placedInEnded: true })).toBe(true);
    // Posé à un autre tour (hors combat, puis le combat commence) : rien à ce changement de tour.
    expect(effectEndsNow("currentTurnEnd", { casterEnded: true, bearerEnded: true, placedInEnded: false })).toBe(false);
  });

  it("casterTurnEnd / bearerTurnEnd : pas la fin du tour où l'effet a été posé, la suivante", () => {
    expect(effectEndsNow("casterTurnEnd", { casterEnded: true, placedInEnded: true })).toBe(false);
    expect(effectEndsNow("casterTurnEnd", { casterEnded: true, placedInEnded: false })).toBe(true);
    expect(effectEndsNow("casterTurnEnd", { bearerEnded: true, placedInEnded: false })).toBe(false);
    expect(effectEndsNow("bearerTurnEnd", { bearerEnded: true, placedInEnded: true })).toBe(false);
    expect(effectEndsNow("bearerTurnEnd", { bearerEnded: true, placedInEnded: false })).toBe(true);
    expect(effectEndsNow("bearerTurnEnd", { casterEnded: true, placedInEnded: false })).toBe(false);
  });

  it("casterTurnStart / bearerTurnStart : au début du tour de l'un, de l'autre", () => {
    expect(effectEndsNow("casterTurnStart", { casterStarts: true })).toBe(true);
    expect(effectEndsNow("casterTurnStart", { bearerStarts: true })).toBe(false);
    expect(effectEndsNow("bearerTurnStart", { bearerStarts: true })).toBe(true);
    expect(effectEndsNow("bearerTurnStart", { casterStarts: true })).toBe(false);
  });

  it("un mode inconnu, ou rien du tour : l'effet reste", () => {
    expect(effectEndsNow("whenever", { casterEnded: true, bearerEnded: true, placedInEnded: true })).toBe(false);
    for ( const when of EFFECT_ENDS ) expect(effectEndsNow(when), when).toBe(false);
  });
});

describe("le contenu", () => {
  it("`currentTurnEnd` est un mode du schéma", () => {
    expect(EFFECT_ENDS).toContain("currentTurnEnd");
    expect(validateEntry({ effectEnds: { KOXCayzftTFF9Kam: "currentTurnEnd" } })).toEqual([]);
    expect(validateEntry({ effectEnds: { KOXCayzftTFF9Kam: "thisTurnEnd" } })).not.toEqual([]);
  });
  it("`searing-vengeance` : ses effets tombent à la fin du tour en cours", () => {
    const ends = CONTENT["searing-vengeance"].effectEnds;
    expect(ends).toEqual({ KOXCayzftTFF9Kam: "currentTurnEnd", "4odkdDU1wBQrCMJ1": "currentTurnEnd" });
  });
});

// #351: Steady Aim unused — "Advantage on your next attack roll on the current turn". Its trace waited for the end of the Rogue's NEXT
// turn (the rule of Melf's Acid Arrow) and gave Advantage to the first attack of that turn.
describe("removalWaits (#351)", () => {
  it("an effect placed during the ending turn waits for the next one, unless the remove says currentTurn", () => {
    expect(removalWaits({ turnKey: "c1-r1-t0", placedOn: "c1-r1-t0" })).toBe(true);
    expect(removalWaits({ turnKey: "c1-r1-t0", placedOn: "c1-r1-t0", currentTurn: true })).toBe(false);
  });
  it("placed in an earlier turn, or not an end of turn: no wait", () => {
    expect(removalWaits({ turnKey: "c1-r2-t0", placedOn: "c1-r1-t0" })).toBe(false);
    expect(removalWaits({ turnKey: null, placedOn: "c1-r1-t0" })).toBe(false);
    expect(removalWaits({ turnKey: "c1-r1-t0", placedOn: null })).toBe(false);
  });
  it("Steady Aim and Moonlight Step end with the current turn; Melf's Acid Arrow still waits", () => {
    const removeOf = id => CONTENT[id].triggers.filter(t => t.on === "endOfTurn").flatMap(t => t.do).find(s => s.type === "remove");
    expect(removeOf("steady-aim").currentTurn).toBe(true);
    expect(removeOf("moonlight-step").currentTurn).toBe(true);
    expect(removeOf("melfs-acid-arrow").currentTurn).toBeUndefined();
  });
  it("the schema: currentTurn is true, at endOfTurn only", () => {
    const entry = (on, step) => ({ triggers: [{ on, via: "effect", do: [step] }] });
    expect(validateEntry(entry("endOfTurn", { type: "remove", currentTurn: true }))).toEqual([]);
    expect(validateEntry(entry("startOfTurn", { type: "remove", currentTurn: true }))).not.toEqual([]);
    expect(validateEntry(entry("endOfTurn", { type: "remove", currentTurn: "yes" }))).not.toEqual([]);
  });
});
