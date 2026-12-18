import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { CURSOR_KINDS, cursorKinds } from "../module/scripts/ui/cursor-kinds.mjs";

// #417 (step B1): the list published by api.ui.cursorKinds() and the stylesheet's rules must not drift apart.
const CSS = readFileSync(new URL("../module/styles/dnd5e-combat.css", import.meta.url), "utf8");
const RULE = /body\[data-dnd5e-combat-cursor="(\w+)"\] #board \{ cursor: var\((--[\w-]+), url\("\.\.\/([\w/.-]+)"\) (\d+) (\d+)\), ([\w-]+) !important; \}/g;
const rules = [...CSS.matchAll(RULE)].map(([, kind, variable, file, x, y, fallback]) =>
  ({ kind, variable, image: `modules/dnd5e-combat/${file}`, hotspot: [Number(x), Number(y)], fallback }));

describe("situational cursors (#417)", () => {
  it("the seven kinds of today, in the list", () => {
    expect(CURSOR_KINDS.map(k => k.kind)).toEqual(["move", "stairs", "melee", "ranged", "spell", "outOfRange", "invalid"]);
  });

  it("every cursor rule of the stylesheet reads its kind's variable, with the list's file, hotspot and keyword", () => {
    expect(rules).toEqual(cursorKinds());
    expect(CSS.match(/data-dnd5e-combat-cursor="/g)).toHaveLength(CURSOR_KINDS.length);   // no rule outside the checked shape
  });

  it("every default image exists in the module", () => {
    for ( const k of CURSOR_KINDS ) expect(() => readFileSync(new URL(`../module/${k.image.slice("modules/dnd5e-combat/".length)}`, import.meta.url))).not.toThrow();
  });

  it("the published copy cannot change the list", () => {
    const copy = cursorKinds();
    copy[0].hotspot[0] = 99;
    copy[0].image = "x";
    expect(CURSOR_KINDS[0]).toMatchObject({ image: "modules/dnd5e-combat/assets/cursors/move.svg", hotspot: [2, 2] });
  });
});
