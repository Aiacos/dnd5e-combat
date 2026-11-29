// §572: the Heroic Inspiration window shows every die as a tile, never the dropdown other questions get past six options.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

const read = path => readFileSync(new URL(`../module/scripts/${path}`, import.meta.url), "utf8");

describe("Heroic Inspiration window: dice as tiles", () => {
  it("the heroic question asks for tiles", () => {
    expect(read("adapter/heroic.mjs")).toMatch(/handleChoiceQuery\(\{[^}]*tiles: true/);
  });
  it("tiles turn the dropdown off whatever the number of options", () => {
    expect(read("adapter/choices.mjs")).toMatch(/const many = !tiles && \(options\.length > LIST_ABOVE\)/);
  });
  it("« Keep the roll » stays the first option, the one a timed-out window picks", () => {
    const src = read("runtime/heroic.mjs");
    expect(src.match(/options: \[keepOption\(\)/g)?.length).toBe(2);
    expect(read("adapter/choices.mjs")).toMatch(/fallback: "pick0"/);
  });
});
