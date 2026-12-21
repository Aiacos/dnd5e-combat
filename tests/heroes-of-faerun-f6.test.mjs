import { describe, it, expect } from "vitest";
import { validateEntry } from "../module/scripts/core/content/content.mjs";
import { validateAfterCast, afterCastAction, castMatches } from "../module/scripts/core/spells/after-cast.mjs";
import { grantedStrikeMark, grantedStrikeRequest, serveGrantedStrike } from "../module/scripts/core/turn/granted-strike.mjs";
import { freshBudget, checkUse, spendUse, refundUse } from "../module/scripts/core/turn/turn.mjs";
import { CONTENT } from "../module/scripts/content/index.mjs";
import { HEROES_OF_FAERUN_F6 } from "../module/scripts/content/heroes-of-faerun-f6.mjs";

const TURN = "c1.2.0";
const problems = entry => validateEntry(entry, { facts: {} });

// Lot F6 of Heroes of Faerun, brick C: a weapon attack allowed for the Bonus Action after a spell (`afterCast.strike`).

describe("F6 C: afterCast.strike, validation", () => {
  const rule = (extra = {}) => ({ castTime: "action", ownTurn: true, strike: "bonus", ...extra });
  it("accepts a rule with strike alone, with its filters", () => {
    expect(validateAfterCast(rule())).toEqual([]);
    expect(problems({ afterCast: rule() })).toEqual([]);
  });
  it("accepts strike with the other filters and in a list of rules", () => {
    expect(validateAfterCast([rule({ school: "evo", slot: true, minLevel: 1 })])).toEqual([]);
  });
  it("refuses any value other than bonus", () => {
    expect(validateAfterCast(rule({ strike: "action" })).join()).toMatch(/strike/);
    expect(validateAfterCast(rule({ strike: true })).join()).toMatch(/strike/);
  });
  it("refuses strike with an activity, regain, ask, target, creatureTypes, scaling or healBonus", () => {
    for ( const extra of [{ activity: "abcdefghijklmnop" }, { regain: true }, { ask: false }, { target: "creature" }, { creatureTypes: ["undead"] }, { scaling: "slot" }, { healBonus: "slot" }] ) {
      expect(validateAfterCast(rule(extra)).join(), JSON.stringify(extra)).toMatch(/strike takes no/);
    }
  });
  it("still wants an activity, regain or strike", () => {
    expect(validateAfterCast({ castTime: "action" }).join()).toMatch(/activity to offer or play, or regain: true, or strike/);
  });
});

describe("F6 C: afterCast.strike, which casts count", () => {
  const rule = { castTime: "action", ownTurn: true, strike: "bonus" };
  const cast = (extra = {}) => ({ isSpell: true, school: "evo", level: 1, slot: true, castTime: "action", does: [], ownTurn: true, ...extra });
  it("is a strike for a spell of one action cast on the bearer's turn", () => {
    expect(afterCastAction(rule, cast())).toBe("strike");
    expect(afterCastAction(rule, cast({ level: 0, slot: false }))).toBe("strike");   // a cantrip counts
  });
  it("is nothing for another casting time (a Quickened spell reads as a Bonus Action)", () => {
    expect(afterCastAction(rule, cast({ castTime: "bonus" }))).toBeNull();
    expect(afterCastAction(rule, cast({ castTime: "reaction" }))).toBeNull();
    expect(afterCastAction(rule, cast({ castTime: null }))).toBeNull();
  });
  it("is nothing off the bearer's own turn, nor for a use that is not a spell", () => {
    expect(afterCastAction(rule, cast({ ownTurn: false }))).toBeNull();
    expect(castMatches(rule, { ...cast(), isSpell: false })).toBe(false);
  });
});

describe("F6 C: the weapon attack paid by the Bonus Action", () => {
  const mark = grantedStrikeMark(TURN, "song-of-victory");
  const spentAction = (extra = {}) => ({ ...freshBudget(), action: 0, grantedStrike: mark, ...extra });
  const request = (extra = {}) => ({ cost: "action", weaponAttack: true, ...extra });
  const ctx = (extra = {}) => ({ weapon: true, turnKey: TURN, ...extra });

  it("with the Action spent and a Bonus Action left, the attack costs the Bonus Action", () => {
    const r = grantedStrikeRequest(request(), spentAction(), ctx());
    expect(r).toMatchObject({ cost: "bonus", weaponAttack: false, grantedStrike: true });
    expect(checkUse(spentAction(), r, { isOwnTurn: true, turnKey: TURN })).toEqual([]);
  });
  it("without the mark the request is refused as before", () => {
    const budget = spentAction({ grantedStrike: null });
    const r = grantedStrikeRequest(request(), budget, ctx());
    expect(r).toEqual(request());
    expect(checkUse(budget, r, { isOwnTurn: true, turnKey: TURN })).toContain("noAction");
  });
  it("the mark of another turn is ignored", () => {
    expect(grantedStrikeRequest(request(), spentAction(), ctx({ turnKey: "c1.2.1" }))).toEqual(request());
    expect(grantedStrikeRequest(request(), spentAction(), ctx({ turnKey: null }))).toEqual(request());
  });
  it("with the Bonus Action already spent the attack stays refused (forceable)", () => {
    const budget = spentAction({ bonus: 0 });
    const r = grantedStrikeRequest(request(), budget, ctx());
    expect(r).toEqual(request());
    expect(checkUse(budget, r, { isOwnTurn: true, turnKey: TURN })).toContain("noAction");
  });
  it("with the Action still there (Action Surge, a free attack of the Attack action) the Action pays first and the mark stays", () => {
    const withAction = spentAction({ action: 1 });
    expect(grantedStrikeRequest(request(), withAction, ctx())).toEqual(request());
    const left = spentAction({ attacks: { granted: 2, used: 1 } });
    expect(grantedStrikeRequest(request(), left, ctx())).toEqual(request());
    const after = spendUse(withAction, request(), { isOwnTurn: true, attacksPerAction: 1, turnKey: TURN });
    expect(after.grantedStrike).toEqual(mark);
    expect(after.action).toBe(0);
  });
  it("only a weapon attack: not an unarmed strike nor a spell attack (the caller says so), not a request that costs something else", () => {
    expect(grantedStrikeRequest(request(), spentAction(), ctx({ weapon: false }))).toEqual(request());
    expect(grantedStrikeRequest(request({ cost: "bonus" }), spentAction(), ctx())).toEqual(request({ cost: "bonus" }));
    expect(grantedStrikeRequest(null, spentAction(), ctx())).toBeNull();
  });
  it("one attack only: the attack that used the mark clears it, the next one is refused", () => {
    const budget = spentAction();
    const r = grantedStrikeRequest(request(), budget, ctx());
    const spent = serveGrantedStrike(spendUse(budget, r, { isOwnTurn: true, attacksPerAction: 1, turnKey: TURN }), r);
    expect(spent.bonus).toBe(0);
    expect(spent.action).toBe(0);
    expect(spent.grantedStrike).toBeNull();
    const second = grantedStrikeRequest(request(), spent, ctx());
    expect(second).toEqual(request());
    expect(checkUse(spent, second, { isOwnTurn: true, turnKey: TURN })).toContain("noAction");
  });
  it("a request that did not use the mark leaves it", () => {
    const budget = spentAction();
    expect(serveGrantedStrike(budget, request())).toBe(budget);
  });
  it("a cancelled attack gives back the Bonus Action and the permission", () => {
    const before = spentAction();
    const r = grantedStrikeRequest(request(), before, ctx());
    const after = serveGrantedStrike(spendUse(before, r, { isOwnTurn: true, attacksPerAction: 1, turnKey: TURN }), r);
    const back = refundUse(after, before, after);
    expect(back.bonus).toBe(1);
    expect(back.grantedStrike).toEqual(mark);
  });
});

describe("F6 C: Song of Victory", () => {
  it("is declared in the content, valid, with the filters of the sheet", () => {
    const entry = HEROES_OF_FAERUN_F6["song-of-victory"];
    expect(problems(entry)).toEqual([]);
    expect(CONTENT["song-of-victory"].afterCast).toEqual({ castTime: "action", ownTurn: true, strike: "bonus" });
  });
});

describe("Song of Victory: the mark follows the cast's card", () => {
  const mark = { turn: "c.1.0", item: "song-of-victory" };
  it("a cast cancelled before any roll takes the mark it laid back with the Action", () => {
    const before = { ...freshBudget() };
    const after = { ...freshBudget(), action: 0, grantedStrike: mark };   // the card's record once the mark is joined to it
    const current = { ...after };
    const back = refundUse(current, before, after);
    expect(back.action).toBe(1);
    expect(back.grantedStrike ?? null).toBeNull();
  });
  it("a second cast that laid the same mark leaves the first one's mark alone when cancelled", () => {
    const before = { ...freshBudget(), grantedStrike: mark };
    const after = { ...freshBudget(), action: 0, grantedStrike: mark };
    expect(refundUse({ ...after }, before, after).grantedStrike).toEqual(mark);
  });
  it("an attack that served the mark gives it back when cancelled", () => {
    const before = { ...freshBudget(), action: 0, grantedStrike: mark };
    const after = { ...before, bonus: 0, grantedStrike: null };
    expect(refundUse({ ...after }, before, after).grantedStrike).toEqual(mark);
  });
});
