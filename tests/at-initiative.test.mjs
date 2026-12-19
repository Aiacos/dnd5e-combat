import { describe, it, expect } from "vitest";
import { validateAtInitiative, atInitiativeRules, initiativeOfferDue, acceptedInitiativeAnswer } from "../module/scripts/core/turn/at-initiative.mjs";
import { CONTENT } from "../module/scripts/content/index.mjs";

const RULE = { offers: { x7pM3AZJgz3lZZBx: "picked" }, able: true, inspires: true };

describe("atInitiative: validation", () => {
  it("accepts the Rallying Cry shape", () => expect(validateAtInitiative(RULE)).toEqual([]));
  it("refuses an unknown target kind", () => expect(validateAtInitiative({ offers: { x7pM3AZJgz3lZZBx: "everyone" } }).length).toBeGreaterThan(0));
  it("refuses a rule that offers nothing", () => expect(validateAtInitiative({ able: true }).length).toBeGreaterThan(0));
  it("refuses an unknown key", () => expect(validateAtInitiative({ offers: { x7pM3AZJgz3lZZBx: "self" }, bogus: 1 }).length).toBeGreaterThan(0));
});

describe("atInitiative: when it is offered", () => {
  it("is offered to a creature that can act", () => expect(initiativeOfferDue(RULE, { statuses: [] })).toBe(true));
  it("is not offered to an Incapacitated one when `able` is set", () => {
    for ( const s of ["incapacitated", "stunned", "paralyzed", "unconscious"] ) expect(initiativeOfferDue(RULE, { statuses: [s] })).toBe(false);
  });
  it("is offered to an Incapacitated one when `able` is not set", () => expect(initiativeOfferDue({ offers: { x7pM3AZJgz3lZZBx: "self" } }, { statuses: ["stunned"] })).toBe(true));
  it("a status unrelated to acting does not stop it", () => expect(initiativeOfferDue(RULE, { statuses: ["prone", "poisoned"] })).toBe(true));
});

describe("atInitiative: the answer the GM accepts", () => {
  const ask = (tokens, others, limit) => acceptedInitiativeAnswer(RULE, { done: true, activity: "x7pM3AZJgz3lZZBx", tokens }, { others: new Set(others), limit });
  it("keeps only the creatures it allowed", () => expect(ask(["T.a", "T.b", "T.zz"], ["T.a", "T.b"], 2)?.tokens).toEqual(["T.a", "T.b"]));
  it("caps at the limit", () => expect(ask(["T.a", "T.b", "T.c"], ["T.a", "T.b", "T.c"], 2)?.tokens).toEqual(["T.a", "T.b"]));
  it("refuses an activity the rule does not offer", () => {
    expect(acceptedInitiativeAnswer(RULE, { done: true, activity: "other", tokens: ["T.a"] }, { others: new Set(["T.a"]), limit: 2 })).toBeNull();
  });
  it("refuses an answer that says the activity was not used", () => {
    expect(acceptedInitiativeAnswer(RULE, { done: false, activity: "x7pM3AZJgz3lZZBx", tokens: ["T.a"] }, { others: new Set(["T.a"]), limit: 2 })).toBeNull();
  });
  it("lists the rules of an entry", () => expect(atInitiativeRules(RULE).length).toBe(1));
});

describe("atInitiative: declaration of Rallying Cry", () => {
  const entry = CONTENT["purple-dragon-rook"];
  it("offers the activity as a list of creatures, for those who can act", () => {
    expect(entry.atInitiative).toEqual({ offers: { x7pM3AZJgz3lZZBx: "picked" }, able: true, inspires: true });
  });
  it("the list is what the bearer sees within 30 ft, capped at his proficiency, none preticked", () => {
    expect(entry.pickTargets).toMatchObject({ radius: 30, units: "ft", max: "@prof", sees: true });
    expect(entry.pickTargets.self).toBeUndefined();
    expect(entry.pickTargets.check).toBeUndefined();
  });
});
