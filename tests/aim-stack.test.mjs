import { readFileSync } from "node:fs";
import { describe, it, expect } from "vitest";
import { aimKeyTaken, aimOrder, aimPile, aimRank, aimStep } from "../module/scripts/core/table/aim-stack.mjs";

const read = path => readFileSync(new URL(`../module/scripts/${path}`, import.meta.url), "utf8");
const ids = list => list.map(t => t.id);

describe("aiming at a token in a pile: which tokens, in what order (MNU-142 to MNU-144)", () => {
  const flier = { id: "flier", elevation: 10, sort: 0 };
  const ground = { id: "ground", elevation: 0, sort: 3 };
  const low = { id: "low", elevation: 0, sort: 0 };

  it("the order of the menu's portraits: the token Foundry highlights first, then by elevation, then by sort", () => {
    expect(ids(aimOrder([low, ground, flier], "flier"))).toEqual(["flier", "ground", "low"]);
    expect(ids(aimOrder([flier, low, ground], "low"))).toEqual(["low", "flier", "ground"]);
    expect(ids(aimOrder([low, ground, flier], null))).toEqual(["flier", "ground", "low"]);
  });
  it("a dead creature comes after the living ones, and stays in the pile", () => {
    const corpse = { id: "corpse", elevation: 10, sort: 9, dead: true };
    expect(ids(aimOrder([corpse, low, ground], null))).toEqual(["ground", "low", "corpse"]);
    expect(ids(aimOrder([{ ...corpse, id: "other", sort: 1 }, corpse, low], null))).toEqual(["low", "corpse", "other"]);
  });
  it("opposite: the dead creature Foundry highlights is still the first choice", () => {
    const corpse = { id: "corpse", elevation: 0, sort: 9, dead: true };
    expect(ids(aimOrder([low, corpse, ground], "corpse"))).toEqual(["corpse", "ground", "low"]);
  });
  it("the token that acts is in the pile only when what it uses may take itself", () => {
    const tokens = [{ id: "me" }, { id: "a" }, { id: "b" }];
    expect(ids(aimPile(tokens, { actor: "me", self: false }))).toEqual(["a", "b"]);
    expect(ids(aimPile(tokens, { actor: "me", self: true }))).toEqual(["me", "a", "b"]);
    expect(ids(aimPile(tokens, { actor: null, self: false }))).toEqual(["me", "a", "b"]);
  });
});

describe("aiming at a token in a pile: the key (MNU-146, MNU-147, MNU-149)", () => {
  const tab = { key: "Tab", count: 2, topInPile: true };
  it("Tab is taken over a pile of two tokens or more", () => {
    expect(aimKeyTaken(tab)).toBe(true);
    expect(aimKeyTaken({ ...tab, shift: true, count: 5 })).toBe(true);
  });
  it("opposite: one token or none under the pointer, Tab stays Foundry's", () => {
    expect(aimKeyTaken({ ...tab, count: 1 })).toBe(false);
    expect(aimKeyTaken({ ...tab, count: 0 })).toBe(false);
  });
  it("opposite: with Ctrl, Alt or Meta held, or another key, nothing is taken", () => {
    for ( const held of ["ctrl", "alt", "meta"] ) expect(aimKeyTaken({ ...tab, [held]: true })).toBe(false);
    expect(aimKeyTaken({ ...tab, key: "t" })).toBe(false);
    expect(aimKeyTaken({ ...tab, key: "Escape" })).toBe(false);
  });
  it("the acting token on top of one other creature: the key reaches that creature", () => {
    expect(aimKeyTaken({ ...tab, count: 1, topInPile: false })).toBe(true);
    expect(aimKeyTaken({ ...tab, count: 0, topInPile: false })).toBe(false);
  });
  it("Tab goes to the next token, Shift + Tab to the previous one, round the ends", () => {
    const pile = ["a", "b", "c"];
    expect(aimStep(pile, "a")).toBe("b");
    expect(aimStep(pile, "c")).toBe("a");
    expect(aimStep(pile, "a", true)).toBe("c");
    expect(aimStep(pile, "b", true)).toBe("a");
  });
  it("with no token of the pile current (the acting token on top), the first press takes the first, or the last with Shift", () => {
    expect(aimStep(["a", "b"], null)).toBe("a");
    expect(aimStep(["a", "b"], "gone", true)).toBe("b");
    expect(aimStep([], "a")).toBeNull();
  });
  it("the rank the banner shows: « 2/3 »", () => {
    expect(aimRank(["a", "b", "c"], "b")).toEqual({ rank: 2, count: 3 });
    expect(aimRank(["a", "b", "c"], "z")).toBeNull();
  });
});

describe("aiming at a token in a pile: how it is wired", () => {
  const mouse = read("ui/pointer-mouse.mjs");
  const stack = read("ui/menu-stack.mjs");
  const aim = read("ui/aim-stack.mjs");

  it("every click and every preview of an aim reads the chosen token: the mouse's one reader goes through the aim's pile", () => {
    const at = mouse.indexOf("function hoveredToken()");
    expect(mouse.slice(at, mouse.indexOf("\n}\n", at))).toContain("aimedToken(canvas.tokens.hover?.document ?? null)");
  });
  it("the pile is read by the menu's own reader, shared, not copied (MNU-140)", () => {
    expect(stack).toMatch(/export function tokensAt\(/);
    const at = stack.indexOf("function targetsAt(");
    expect(stack.slice(at, stack.indexOf("\n}\n", at))).toContain("tokensAt(point, kept)");
    expect(aim).toMatch(/import \{[^}]*tokensAt[^}]*\} from "\.\/menu-stack\.mjs"/);
    expect(aim).not.toContain("quadtree");
  });
  it("the name follows the menu's rule (MNU-155) and the frame is the menu's (MNU-152)", () => {
    expect(aim).toMatch(/import \{ shownName \} from "\.\.\/runtime\/table\/shown-name\.mjs"/);
    expect(aim).toMatch(/import \{[^}]*outlineTarget[^}]*\} from "\.\/menu-outline\.mjs"/);
  });
  it("nothing of the choice leaves this client (MNU-156): no target set, no socket, no document written", () => {
    for ( const word of ["setTarget", "socket", ".update(", "setFlag", "Hooks.call", "emit("] ) expect(aim).not.toContain(word);
  });
  it("only the aims that take a token have a pile: never an area, a dash nor a recall (MNU-149)", () => {
    expect(aim).toMatch(/import \{ picking, targetTypeRefusal, targeting \} from "\.\/pointer\.mjs"/);
    expect(aim).toContain("const aim = () => picking ?? targeting ?? null;");
    for ( const other of ["placing", "dashing", "recalling"] ) expect(aim).not.toContain(other);
  });
  it("the key is taken before Foundry reads it, and never from a field being typed in (MNU-148, MNU-149)", () => {
    expect(aim).toContain("stopImmediatePropagation()");
    expect(aim).toContain("preventDefault()");
    expect(aim).toContain("typingIn(event.target)");
  });
});
