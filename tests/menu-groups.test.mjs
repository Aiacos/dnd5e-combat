import { describe, it, expect } from "vitest";
import { LAST_GROUP, MENU_GROUPS, arrangeEntries, separatorsBefore, tagEntries } from "../module/scripts/core/table/menu-groups.mjs";

const e = (label, group) => (group === undefined ? { label } : { label, group });
/** The menu as text: labels in order, "|" where a separator is drawn. */
const shown = entries => {
  const arranged = arrangeEntries(entries);
  const lines = separatorsBefore(arranged);
  return arranged.map((x, i) => (lines[i] ? "| " : "") + x.label).join(" ");
};

describe("the categories of the context menu (MNU-80 to MNU-82)", () => {
  it("a separator between two groups, none first, last or doubled", () => {
    expect(shown([e("a1", "a"), e("a2", "a"), e("b1", "b"), e("c1", "c")])).toBe("a1 a2 | b1 | c1");
    expect(shown([e("a1", "a"), e("a2", "a")])).toBe("a1 a2");
    expect(shown([e("a1", "a")])).toBe("a1");
    expect(shown([])).toBe("");
  });
  it("entries of one group come together where the group started, in the order pushed", () => {
    expect(shown([e("a1", "a"), e("b1", "b"), e("a2", "a"), e("c1", "c"), e("b2", "b"), e("a3", "a")])).toBe("a1 a2 a3 | b1 b2 | c1");
  });
  it("with no group at all: the same order, no separator", () => {
    const entries = ["z", "y", "x", "w"].map(l => e(l));
    expect(arrangeEntries(entries)).toEqual(entries);
    expect(separatorsBefore(entries)).toEqual([false, false, false, false]);
  });
  it("an entry without a group draws no separator and stays after everything pushed before it", () => {
    expect(shown([e("old1"), e("old2"), e("m1", "move"), e("m2", "move")])).toBe("old1 old2 m1 m2");
    expect(shown([e("v", "view"), e("g", "gm"), e("z", "z"), e("old1"), e("old2")])).toBe("v | g | z old1 old2");
    // A later entry that joins an earlier group does not take the ungrouped one with it.
    expect(shown([e("v", "view"), e("z", "z"), e("v2", "view"), e("old")])).toBe("v v2 | z old");
    expect(shown([e("d", "door"), e("old"), e("lock", "gm")])).toBe("d old | lock");
  });
  it("an entry without a group never splits a category", () => {
    expect(shown([e("t1", "t"), e("old"), e("t2", "t")])).toBe("t1 t2 old");
    expect(shown([e("a", "a"), e("t1", "t"), e("old"), e("t2", "t"), e("z", "z")])).toBe("a | t1 t2 old | z");
  });
  it("ungrouped entries keep their order among themselves, whatever the groups around them", () => {
    const entries = [e("u1"), e("a1", "a"), e("u2"), e("b1", "b"), e("a2", "a"), e("u3"), e("b2", "b"), e("u4")];
    expect(arrangeEntries(entries).filter(x => !x.group).map(x => x.label)).toEqual(["u1", "u2", "u3", "u4"]);
  });
  it("a group that is not a non-empty string counts as none", () => {
    for ( const bad of ["", null, 3, {}] ) expect(shown([e("a", "a"), e("x", bad), e("b", "b")])).toBe("a x | b");
  });
  it("the report category comes after every other entry, grouped or not, whenever it was pushed (MNU-84)", () => {
    expect(LAST_GROUP).toBe("report");
    expect(shown([e("hud", "report"), e("v", "view"), e("bug", "report"), e("old"), e("n", "neighbour")])).toBe("v old | n | hud bug");
    expect(shown([e("bug", "report"), e("old")])).toBe("old bug");
    expect(shown([e("bug", "report"), { hint: true, label: "hint" }, e("a", "a")])).toBe("a | bug hint");
    expect(shown([e("bug", "report")])).toBe("bug");
  });
  it("the hint line stays last, with no separator before it", () => {
    const hint = { hint: true, label: "hint", group: "z" };
    expect(shown([e("a", "a"), e("b", "b"), hint, e("a2", "a")])).toBe("a a2 | b hint");
  });
  it("tagEntries gives a group only to the entries that have none", () => {
    expect(tagEntries([e("x"), e("y", "own")], MENU_GROUPS.GM).map(x => x.group)).toEqual(["gm", "own"]);
  });
  it("the input list is not changed", () => {
    const entries = [e("a1", "a"), e("b1", "b"), e("a2", "a")];
    arrangeEntries(entries);
    expect(entries.map(x => x.label)).toEqual(["a1", "b1", "a2"]);
  });
});
