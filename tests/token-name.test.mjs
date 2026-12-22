import { readFileSync } from "node:fs";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

/** Spec MNU-105 and MNU-109: the name the context menu writes for a token, the same in the portraits and in the entries. */
const veiled = new Set();
vi.mock("../module/scripts/ui/perception.mjs", () => ({ identityVeiled: token => veiled.has(token) }));
vi.mock("../module/scripts/runtime/shared.mjs", () => ({ loc: key => key }));
const { shownName } = await import("../module/scripts/ui/token-name.mjs");

const doc = (more={}) => ({ name: "Strange one", displayName: 0, isOwner: false, object: {}, ...more });
const before = globalThis.game;
beforeEach(() => { veiled.clear(); globalThis.game = { user: { isGM: false } }; });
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
    veiled.add(heard.object);
    expect(shownName({ document: heard })).toBe("Menu.Creature");
  });
  it("no entry of the menu writes a token's raw name", () => {
    for ( const file of ["menu-entries-self", "menu-entries-token"] ) {
      const code = readFileSync(new URL(`../module/scripts/ui/${file}.mjs`, import.meta.url), "utf8");
      expect(code.match(/name: \(?(target|token|leader|other|mount)\.name/g)).toBeNull();
    }
  });
});
