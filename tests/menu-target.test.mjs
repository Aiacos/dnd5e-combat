import { describe, it, expect, vi, beforeEach } from "vitest";

/**
 * Spec MNU-100: one function from a target to its menu's entries. The entry builders are stubs: what is checked is which one answers
 * for which target, and what a creature that is not hostile hides (§16.44).
 */
const state = { hostile: false, fired: [] };
vi.mock("../module/scripts/runtime/engine/actions.mjs", () => ({ hostileTo: () => state.hostile }));
vi.mock("../module/scripts/ui/menu-entries-place.mjs", () => ({
  doorEntries: (token, wall) => [{ icon: "d", label: `door ${wall.id} by ${token?.id ?? "nobody"}` }],
  groundEntries: (token, point) => [{ icon: "g", label: `square ${point.x},${point.y} by ${token?.id ?? "nobody"}` }]
}));
vi.mock("../module/scripts/ui/menu-entries-self.mjs", () => ({ selfEntries: token => [{ icon: "s", label: `self ${token.id}` }] }));
vi.mock("../module/scripts/ui/menu-entries-token.mjs", () => ({
  handlessTokenEntries: target => [{ icon: "h", label: `handless ${target.id}` }],
  tokenEntries: (token, target, { aggressive }) => [...(aggressive ? [{ icon: "a", label: "attack" }] : []), { icon: "o", label: "observe" }]
}));
vi.mock("../module/scripts/ui/menu-neighbours.mjs", () => ({
  withNeighbourEntries: (entries, token, target, aggressive) => { state.fired.push(aggressive); return entries; }
}));
const { doorTarget, entriesOf, menuOf, squareTarget, tokenTarget } = await import("../module/scripts/ui/menu-target.mjs");

const me = { id: "me" };
const other = { id: "other" };
const wall = { id: "w", document: { id: "w" } };
const labels = entries => entries.map(e => e.label);
beforeEach(() => { state.hostile = false; state.fired.length = 0; });

describe("MNU-100: a target's menu", () => {
  it("each kind of target has its own entries, for the acting token or for nobody", () => {
    expect(labels(entriesOf(doorTarget(wall, me)))).toEqual(["door w by me"]);
    expect(labels(entriesOf(doorTarget(wall, null)))).toEqual(["door w by nobody"]);
    expect(labels(entriesOf(squareTarget({ x: 1, y: 2 }, me)))).toEqual(["square 1,2 by me"]);
    expect(labels(entriesOf(tokenTarget(me, me)))).toEqual(["self me"]);
    expect(labels(entriesOf(tokenTarget(other, null)))).toEqual(["handless other"]);
    expect(labels(entriesOf(tokenTarget(other, me)))).toEqual(["observe"]);
  });
  it("a creature that is not hostile hides its offensive entries, and the menu knows it", () => {
    const { entries, hidden } = menuOf(tokenTarget(other, me));
    expect(labels(entries)).toEqual(["observe"]);
    expect(hidden).toBe(true);
    const shown = entriesOf(tokenTarget(other, me), { aggressive: true });
    expect(shown.map(e => [e.label, e.offensive])).toEqual([["attack", true], ["observe", false]]);
  });
  it("a hostile creature hides nothing, and the neighbours are told", () => {
    state.hostile = true;
    const { entries, hidden } = menuOf(tokenTarget(other, me));
    expect(labels(entries)).toEqual(["attack", "observe"]);
    expect(hidden).toBe(false);
    expect(state.fired).toEqual([true]);
  });
  it("nothing is hidden on one's own token, with no token in hand, on a door or a square", () => {
    for ( const target of [tokenTarget(me, me), tokenTarget(other, null), doorTarget(wall, me), squareTarget({ x: 0, y: 0 }, me)] ) {
      expect(menuOf(target).hidden).toBe(false);
    }
  });
});
