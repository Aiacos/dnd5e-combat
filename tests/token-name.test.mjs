import { readFileSync } from "node:fs";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

/** Spec MNU-105 and MNU-109: the name the context menu writes for a token, the same in the portraits and in the entries. */
vi.mock("../module/scripts/runtime/shared.mjs", () => ({ loc: key => key }));
const { publicName, shownName, veiledTokens } = await import("../module/scripts/runtime/table/shown-name.mjs");

const doc = (more={}) => ({ id: "t", name: "Strange one", displayName: 0, isOwner: false, ...more });
const before = globalThis.game;
beforeEach(() => { veiledTokens.clear(); globalThis.game = { user: { isGM: false } }; });
afterAll(() => { globalThis.game = before; });

describe("MNU-109: the name written in the menu", () => {
  it("hidden from a player, read when Foundry shows it to all, by its owner and by the GM", () => {
    expect(shownName(doc())).toBe("Menu.Creature");
    expect(shownName(doc({ displayName: 30 }))).toBe("Strange one");
    expect(shownName(doc({ isOwner: true }))).toBe("Strange one");
    game.user.isGM = true;
    expect(shownName(doc())).toBe("Strange one");
  });
  it("a creature heard but not seen stays « Creature »; a token on the canvas reads as its document", () => {
    const heard = doc({ displayName: 50 });
    expect(shownName({ document: heard })).toBe("Strange one");
    veiledTokens.add("t");
    expect(shownName({ document: heard })).toBe("Menu.Creature");
  });
  it("an actor reads as its token, nobody as nothing; what goes to the whole table has the name only when everybody may read it", () => {
    const actor = { documentName: "Actor", name: "Actor name", isOwner: false, prototypeToken: { displayName: 0 }, getActiveTokens: () => [doc({ displayName: 30 })] };
    expect(shownName(actor)).toBe("Strange one");
    expect(shownName({ ...actor, getActiveTokens: () => [] })).toBe("Menu.Creature");
    expect(shownName(null)).toBe("");
    game.user.isGM = true;
    expect(publicName(doc())).toBe("Menu.Creature");
    expect(publicName(doc({ displayName: 50 }))).toBe("Strange one");
  });
  it("no entry of the menu writes a token's raw name", () => {
    for ( const file of ["menu-entries-self", "menu-entries-token"] ) {
      const code = readFileSync(new URL(`../module/scripts/ui/${file}.mjs`, import.meta.url), "utf8");
      expect(code.match(/name: \(?(target|token|leader|other|mount)\.name/g)).toBeNull();
    }
  });
});
