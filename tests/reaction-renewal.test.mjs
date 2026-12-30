import { describe, it, expect } from "vitest";
import { freshBudget, spendUse, reactionAvailable } from "../module/scripts/core/turn/turn.mjs";
import { turnEndMark, renewBudget, undoRenewal, reactionAvailableAt, spendAtTurnEnd, refundAcrossRenewal } from "../module/scripts/core/turn/reaction-renewal.mjs";

// R (the reactor) and F (its enemy); the turn of F, second in the order, has just ended in round 1.
const turn = "c.1.1";
const mark = turnEndMark(turn, "F");
const spend = (budget, moment, { own = true, slot = false } = {}) => spendAtTurnEnd(budget,
  spendUse(budget, { cost: "reaction", usesSpellSlot: slot }, { isOwnTurn: own, attacksPerAction: 1, turnKey: "c.2.0" }), moment);

describe("issue #531: a Reaction at the end of an enemy's turn, the reactor acting next", () => {
  it("is spent on what the creature had before its turn; the new turn keeps its own", () => {
    const old = freshBudget();
    const moment = { turn, mark, stamp: old.renewedAfter };
    expect(reactionAvailableAt(old, moment)).toBe(true);   // the window opens before the renewal is written
    const renewed = renewBudget(old, freshBudget(), mark);
    expect(reactionAvailableAt(renewed, moment)).toBe(true);   // or after
    const after = spend(renewed, moment);
    expect(after.reaction).toBe(1);
    expect(reactionAvailable(after, "c.2.0")).toBe(true);
    expect(after.former).toMatchObject({ reaction: 0, reactedAt: turn });
    expect(reactionAvailableAt(after, moment)).toBe(false);   // not twice at the same turn end
  });

  it("opposite: already spent before, the renewed budget offers nothing", () => {
    const old = { ...freshBudget(), reaction: 0 };
    const moment = { turn, mark, stamp: old.renewedAfter };
    expect(reactionAvailableAt(old, moment)).toBe(false);
    expect(reactionAvailableAt(renewBudget(old, freshBudget(), mark), moment)).toBe(false);
  });

  it("someone else acts next: the Reaction is spent as ever, noted for the turn that ended", () => {
    const budget = freshBudget();
    const after = spend(budget, { turn, mark, stamp: null }, { own: false });
    expect(after.reaction).toBe(0);
    expect(after.reactedAt).toBe(turn);
  });

  it("answered after another creature's turn, the reactor's having begun: the new turn keeps its Reaction", () => {
    const old = freshBudget();
    const moment = { turn, mark, stamp: old.renewedAfter };
    const renewed = renewBudget(old, freshBudget(), turnEndMark("c.1.2", "T"));
    const after = spend(renewed, moment);
    expect(after.reaction).toBe(1);
    expect(after.former.reaction).toBe(0);
  });

  it("a spell with a slot cast there is not the new turn's (TRN-22)", () => {
    const renewed = renewBudget(freshBudget(), freshBudget(), mark);
    expect(spend(renewed, { turn, mark, stamp: null }, { slot: true }).slotCast).toBe(false);
  });

  it("several Reactions per round: one taken during the turn that ended forbids another at its end, not one taken earlier", () => {
    const fresh = () => freshBudget({ reactions: 3 });
    const moment = { turn, mark, stamp: null };
    const during = { ...fresh(), reaction: 2, reactedAt: turn };
    const earlier = { ...fresh(), reaction: 2, reactedAt: "c.1.0" };
    for ( const [budget, expected] of [[during, false], [earlier, true]] ) {
      expect(reactionAvailableAt(budget, moment)).toBe(expected);
      expect(reactionAvailableAt(renewBudget(budget, fresh(), mark), moment)).toBe(expected);
    }
    const after = spend(renewBudget(earlier, fresh(), mark), moment);
    expect([after.reaction, after.former.reaction]).toEqual([3, 1]);
  });
});

describe("issue #531: the change of turn", () => {
  it("announced twice, the second announcement does not lose what the Reaction was", () => {
    const once = renewBudget({ ...freshBudget(), reaction: 0 }, freshBudget(), mark);
    expect(renewBudget(once, freshBudget(), mark)).toEqual(once);
  });

  it("start of combat: nothing before", () => {
    const b = renewBudget({ ...freshBudget(), reaction: 0 }, freshBudget(), null);
    expect(b).toEqual({ ...freshBudget(), former: null, renewedAfter: null });
  });

  it("going back: the creature whose turn had begun finds its Reaction as it was, then the turn ends again", () => {
    const renewed = renewBudget({ ...freshBudget(), reaction: 0, reactedAt: turn }, freshBudget(), mark);
    const back = undoRenewal(renewed, mark);
    expect([back.reaction, back.reactedAt, back.former, back.renewedAfter]).toEqual([0, turn, null, null]);
    const again = renewBudget(back, freshBudget(), mark);
    expect(again.reaction).toBe(1);
    expect(reactionAvailableAt(again, { turn, mark, stamp: null })).toBe(false);
  });

  it("opposite: going back to another turn than the one it followed changes nothing", () => {
    expect(undoRenewal(renewBudget(freshBudget(), freshBudget(), mark), turnEndMark("c.1.2", "T"))).toBe(null);
    expect(undoRenewal(freshBudget(), mark)).toBe(null);
  });

  it("going back to a creature's turn makes it whole again without noting a turn end", () => {
    const b = renewBudget(freshBudget(), freshBudget(), mark);
    const back = renewBudget({ ...b, action: 0 }, freshBudget(), turnEndMark("c.2.0", "R"), { back: true });
    expect(back).toEqual(b);
  });

  it("the mark: none before the first turn", () => {
    expect(turnEndMark("c.0.null", null)).toBe(null);
    expect(turnEndMark(null, "F")).toBe(null);
  });
});

describe("issue #531: a cancelled use gives back what it took, where it took it", () => {
  it("taken at the turn end on the Reaction of before: back there, the new turn's stays one", () => {
    const before = renewBudget(freshBudget(), freshBudget(), mark);
    const after = spend(before, { turn, mark, stamp: null });
    const back = refundAcrossRenewal(after, before, after);
    expect(back).toEqual(before);
  });

  it("taken before the renewal, cancelled after: never two Reactions", () => {
    const before = freshBudget();
    const after = spend(before, { turn, mark, stamp: null }, { own: false });
    const renewed = renewBudget(after, freshBudget(), turnEndMark("c.1.2", "T"));
    expect(refundAcrossRenewal(renewed, before, after)).toEqual(renewed);
  });

  it("gone back before the reactor's turn, a Reaction of its former turn cancelled comes back", () => {
    const before = renewBudget(freshBudget(), freshBudget(), "c.0.1@F");
    const spent = spendUse(before, { cost: "reaction" }, { isOwnTurn: false, attacksPerAction: 1, turnKey: turn });
    const back = undoRenewal(renewBudget(spent, freshBudget(), mark), mark);
    expect([back.reaction, refundAcrossRenewal(back, before, spent).reaction]).toEqual([0, 1]);
  });

  it("opposite: same turn, the ordinary refund", () => {
    const before = freshBudget();
    const after = spendUse(before, { cost: "action", weaponAttack: true }, { isOwnTurn: true, attacksPerAction: 2 });
    expect(refundAcrossRenewal(after, before, after)).toEqual(before);
  });
});
