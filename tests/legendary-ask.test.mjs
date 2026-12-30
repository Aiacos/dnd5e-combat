import { describe, expect, it } from "vitest";
import { STEPS } from "../module/scripts/core/engine/action.mjs";
import { SETTLE_MS, NO_CARD_MS, BEGIN_MS, holdKey, stillAt, holdable, askedAbout, offered, changesNow, startOutcome, settleState, asksAgain,
  actionTaken, concernsGM, waitsForPress, pressPasses } from "../module/scripts/core/turn/legendary-ask.mjs";

describe("legendary actions between turns: which turn ends are held", () => {
  const next = { ask: true, gm: true, direction: 1 };

  it("\"next turn\" and \"next round\" are held", () => {
    expect(holdable(next)).toBe(true);
  });

  it("\"previous turn\" and a turn set by hand always go through", () => {
    expect(holdable({ ...next, direction: -1 })).toBe(false);
    expect(holdable({ ...next, direction: undefined })).toBe(false);
  });

  it("the end of an event's turn or of a piloted object's asks nothing", () => {
    expect(holdable({ ...next, event: true })).toBe(false);
    expect(holdable({ ...next, piloted: true })).toBe(false);
  });

  it("nothing is held on the default setting, nor without an active GM", () => {
    expect(holdable({ ...next, ask: false })).toBe(false);
    expect(holdable({ ...next, gm: false })).toBe(false);
  });

  it("the update written once the question is answered is not held again", () => {
    expect(holdable({ ...next, answered: true })).toBe(false);
  });
});

describe("legendary actions between turns: is the fight still at that turn", () => {
  const asked = { combatId: "c1", round: 2, combatantId: "goblin", turn: 2, changes: { round: 2, turn: 3 } };

  it("by the combatant, whatever its rank became", () => {
    expect(stillAt({ started: true, round: 2, combatantId: "goblin" }, asked)).toBe(true);
    expect(holdKey(asked)).toBe(holdKey({ ...asked, turn: 1 }));
  });

  it("not once the next combatant plays, in another round, or when the fight is over", () => {
    expect(stillAt({ started: true, round: 2, combatantId: "mage" }, asked)).toBe(false);
    expect(stillAt({ started: true, round: 3, combatantId: "goblin" }, asked)).toBe(false);
    expect(stillAt({ started: false, round: 2, combatantId: "goblin" }, asked)).toBe(false);
    expect(stillAt(null, asked)).toBe(false);
  });

  it("the turn that passes is the next one, also when a combatant left or joined the tracker meanwhile", () => {
    expect(changesNow(asked, { turn: 2, count: 5 })).toEqual({ round: 2, turn: 3 });
    expect(changesNow(asked, { turn: 1, count: 4 })).toEqual({ round: 2, turn: 2 });
    expect(changesNow(asked, { turn: 3, count: 6 })).toEqual({ round: 2, turn: 4 });
  });

  it("the round goes up when nobody is left after it", () => {
    expect(changesNow(asked, { turn: 2, count: 3 })).toEqual({ round: 3, turn: 0 });
    expect(changesNow({ ...asked, changes: { round: 3, turn: 0 } }, { turn: 4, count: 5 })).toEqual({ round: 3, turn: 0 });
  });

  it("a request never writes more than the next round, nor goes back", () => {
    expect(changesNow({ ...asked, changes: { round: 9, turn: 0 } }, { turn: 2, count: 5 })).toEqual({ round: 3, turn: 0 });
    expect(changesNow({ ...asked, changes: { round: 1, turn: 0 } }, { turn: 2, count: 5 })).toEqual({ round: 2, turn: 3 });
  });
});

describe("legendary actions between turns: who is asked about", () => {
  const dragon = { id: "dragon", npc: true, hp: 256, statuses: [], options: 3 };
  const lich = { ...dragon, id: "lich", options: 1 };

  it("every creature that can, in the tracker's order", () => {
    expect(askedAbout([lich, { ...dragon, id: "goblin", options: 0 }, dragon])).toEqual(["lich", "dragon"]);
  });

  it("not the creature whose turn ends, a defeated one, one at 0 HP", () => {
    expect(askedAbout([{ ...dragon, ends: true }, lich])).toEqual(["lich"]);
    expect(askedAbout([{ ...dragon, defeated: true }])).toEqual([]);
    expect(askedAbout([{ ...dragon, hp: 0 }])).toEqual([]);
  });

  it("not one that is Incapacitated, by whatever condition", () => {
    for ( const status of ["incapacitated", "stunned", "paralyzed", "unconscious", "petrified"] ) {
      expect(askedAbout([{ ...dragon, statuses: new Set([status]) }]), status).toEqual([]);
    }
    expect(askedAbout([{ ...dragon, statuses: ["prone", "frightened"] }])).toEqual(["dragon"]);
  });

  it("not a character, an event, or a creature a connected player plays", () => {
    expect(askedAbout([{ ...dragon, npc: false }, { ...dragon, event: true }, { ...dragon, player: true }])).toEqual([]);
  });

  it("not one with nothing it may take", () => {
    expect(askedAbout([{ ...dragon, options: 0 }])).toEqual([]);
  });
});

describe("legendary actions between turns: the actions listed", () => {
  it("those whose cost fits what is left", () => {
    const listed = left => [1, 2].filter(cost => offered({ type: "legendary", cost }, left));
    expect(listed(3)).toEqual([1, 2]);
    expect(listed(1)).toEqual([1]);
    expect(listed(0)).toEqual([]);
  });

  it("not another kind of action, the spell copy of a \"cast\" activity, nor one its legality refuses", () => {
    expect(offered({ type: "action", cost: 1 }, 3)).toBe(false);
    expect(offered({ type: "legendary", cost: 1, copy: true }, 3)).toBe(false);
    expect(offered({ type: "legendary", cost: 1, refused: true }, 3)).toBe(false);
  });
});

describe("legendary actions between turns: when the action is over", () => {
  const clock = { sinceUse: 10000, sinceStep: 5000, sinceQuiet: SETTLE_MS, followMs: 30000 };

  it("each thing still under way keeps the turn held", () => {
    for ( const state of [{ openUses: 1 }, { steps: [STEPS.DONE, STEPS.AWAITING_ROLLS] }, { windows: 1 }, { questions: 1 }, { teleport: true }] ) {
      expect(settleState(state, clock), JSON.stringify(state)).toBe("busy");
    }
  });

  it("nothing left and a moment of quiet: settled", () => {
    expect(settleState({ steps: [STEPS.DONE, STEPS.MISSED, STEPS.UNDONE] }, { ...clock, sinceQuiet: 0 })).toBe("quiet");
    expect(settleState({ steps: [STEPS.DONE, STEPS.MISSED, STEPS.UNDONE] }, clock)).toBe("settled");
  });

  it("a use without a resolution is given the time for one to come", () => {
    expect(settleState({}, { ...clock, sinceUse: NO_CARD_MS - 1 })).toBe("busy");
    expect(settleState({}, clock)).toBe("settled");
  });

  it("the attack the action announced is waited for, not for ever", () => {
    expect(settleState({ attacksLeft: 1 }, clock)).toBe("follow");
    expect(settleState({ attacksLeft: 1 }, { ...clock, sinceStep: clock.followMs + 1 })).toBe("settled");
    expect(settleState({ attacksLeft: 1, windows: 1 }, { ...clock, sinceStep: clock.followMs + 1 })).toBe("busy");
  });

  it("a use given up before it left did not start; one wasted is over", () => {
    const use = { begun: 1, ended: null, openUses: 1, returned: false, elapsed: 500 };
    expect(startOutcome(use)).toBe(null);
    expect(startOutcome({ ...use, ended: "cancelled" })).toBe(null);
    expect(startOutcome({ ...use, ended: "cancelled", openUses: 0 })).toBe("not started");
    expect(startOutcome({ ...use, ended: "wasted", openUses: 0 })).toBe("settled");
    expect(startOutcome({ begun: 0, ended: null, openUses: 0, returned: true, elapsed: BEGIN_MS + 1 })).toBe("not started");
  });

  it("the question comes back once after a use that never started, not twice", () => {
    expect(asksAgain("not started", 1)).toBe(true);
    expect(asksAgain("not started", 2)).toBe(false);
    expect(asksAgain("settled", 1)).toBe(false);
    expect(asksAgain("released", 1)).toBe(false);
  });
});

describe("legendary actions between turns: whose press passes the turn", () => {
  const taken = { outcome: "settled", pressed: false };
  const givenUp = { outcome: "not started", pressed: false };
  const enough = { outcome: "released", pressed: true };

  it("an action settled, let go of or waited for too long was taken; one given up, or whose turn is gone, was not", () => {
    expect(["settled", "released", "long"].map(actionTaken)).toEqual([true, true, true]);
    expect(["not started", "moved", null].map(actionTaken)).toEqual([false, false, false]);
  });

  it("a player's press goes through the GM's client while an action may be under way there, also when nobody is left to ask about", () => {
    const press = { asked: false, candidates: 0, acted: false, byGM: false };
    expect(concernsGM(press)).toBe(false);
    expect(concernsGM({ ...press, asked: true })).toBe(true);
    expect(concernsGM({ ...press, candidates: 1 })).toBe(true);
    expect(concernsGM({ ...press, acted: true })).toBe(true);
    expect(concernsGM({ ...press, acted: true, byGM: true })).toBe(false);
  });

  it("nobody took an action: the turn passes at once", () => {
    expect(waitsForPress([])).toBe(false);
    expect(waitsForPress([givenUp, givenUp])).toBe(false);
  });

  it("after an action the turn waits for the GM, whoever said \"None\" or gave up besides", () => {
    expect(waitsForPress([taken])).toBe(true);
    expect(waitsForPress([{ ...taken, outcome: "long" }])).toBe(true);
    expect(waitsForPress([givenUp, taken])).toBe(true);
    expect(waitsForPress([taken, givenUp])).toBe(true);
  });

  it("a press during the action is the GM's press: no second one", () => {
    expect(waitsForPress([enough])).toBe(false);
    expect(waitsForPress([taken, enough])).toBe(false);
    expect(waitsForPress([enough, givenUp])).toBe(false);
  });

  it("another action taken after that press needs its own", () => {
    expect(waitsForPress([enough, taken])).toBe(true);
  });

  it("during the wait the GM's press passes; a player's only when no GM is there", () => {
    expect(pressPasses({ byGM: true, gm: true })).toBe(true);
    expect(pressPasses({ byGM: false, gm: true })).toBe(false);
    expect(pressPasses({ byGM: false, gm: false })).toBe(true);
  });
});
