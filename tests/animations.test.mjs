import { describe, it, expect } from "vitest";
import { relevantAnimations } from "../module/scripts/core/engine/animations.mjs";

describe("§112: the animations to wait for before applying", () => {
  const now = 10000;
  const fx = (id, more) => ({ id, source: null, target: null, persist: false, started: now - 500, ended: false, ...more });
  it("those that start from the author or arrive on a target", () => {
    const effects = [fx("a", { source: "T.mage" }), fx("b", { target: "T.zombi" }), fx("c", { source: "T.autre", target: "T.autre2" })];
    expect(relevantAnimations(effects, ["T.mage", "T.zombi"], now)).toEqual(["a", "b"]);
  });
  it("neither persistent, nor finished, nor old", () => {
    const effects = [fx("p", { source: "T.mage", persist: true }), fx("f", { source: "T.mage", ended: true }),
      fx("v", { source: "T.mage", started: now - 5000 })];
    expect(relevantAnimations(effects, ["T.mage"], now)).toEqual([]);
  });
  it("no known token: nothing", () => expect(relevantAnimations([fx("a", { source: "T.mage" })], [null, undefined], now)).toEqual([]));
});
