/**
 * Arcana Unleashed bench campaign C6: the Core fixes the bench found (combat moments, saves, Exhaustion, damage). Each one was seen on
 * the bench (scenarios `arcana-c6-*`) and is held here by reading the runtime source, as `arcana-lot9-fin` does for its runtime.
 */
import { describe, it, expect } from "vitest";
import fs from "node:fs";

const read = path => fs.readFileSync(new URL(`../module/scripts/${path}`, import.meta.url), "utf8");

describe("reaction answers: every field the runtime reads is answered", () => {
  it("Curving Shot: `retarget` is in the answer (the Bonus Action was spent, the attack never made again)", () => {
    const runtime = read("runtime/engine/reactions.mjs");
    const adapter = read("adapter/engine/reactions.mjs");
    const start = adapter.indexOf("return results ? {");
    const block = adapter.slice(start, adapter.indexOf("} : null;", start));
    expect(start).toBeGreaterThan(0);
    // `id` is an askChoice answer; `formulaOnly` and `free` come with the formula-only answers (no activity used).
    const elsewhere = new Set(["id", "formulaOnly", "free"]);
    const read_ = [...new Set([...runtime.matchAll(/answer\??\.(\w+)/g)].map(m => m[1]))].filter(f => !elsewhere.has(f));
    expect(read_).toContain("retarget");
    // A key (`retarget:`) or a shorthand property (`reduce,`).
    const missing = read_.filter(f => !new RegExp(`\\b${f}\\s*[:,]`).test(block));
    expect(missing).toEqual([]);
  });
});

describe("Exhaustion: Iron Body against Waves of Exhaustion", () => {
  it("a level kept by the lock is not counted, so the end of the spell takes back none", () => {
    const cure = read("runtime/effects/cure.mjs");
    expect(cure).toMatch(/import \{ exhaustionLockOf \} from "\.{1,2}\/(?:health\/)?hp-moments\.mjs";/);
    expect(cure).toMatch(/const real = exhaustionLockOf\(actor\) \? 0 : gained;/);
    expect(cure).toMatch(/if \( rule && real \)/);
    expect(cure).not.toMatch(/row\.levels \+= gained/);
    expect(read("runtime/health/hp-moments.mjs")).toMatch(/export function exhaustionLockOf\(actor\)/);
  });
});

describe("hit-point moments of a linked actor (a player character)", () => {
  it("the token is the TokenDocument `getActiveTokens(false, true)` gives — Harvest Undead's Bloodied window opens", () => {
    const moments = read("runtime/health/hp-moments.mjs");
    expect(moments).toMatch(/const tokenOfActor = actor => actor\?\.token \?\? actor\?\.getActiveTokens\?\.\(false, true\)\?\.\[0\] \?\? null;/);
    expect(moments).not.toMatch(/getActiveTokens\?\.\(false, true\)\?\.\[0\]\?\.document/);
  });
});

describe("Spirit Lantern: lit only while the cast's effect is on the caster", () => {
  it("the spell item's own effect (never applied, `disabled: false`) no longer counts", () => {
    const felled = read("runtime/characters/felled.mjs");
    expect(felled).not.toMatch(/item\.effects\?\.get\?\.\(id\)\?\.disabled === false/);
    expect(felled).toMatch(/appliedEffects \?\? actor\?\.effects \?\? \[\]\)\.some\(e => !e\.disabled && !e\.isSuppressed && comesFromItemEffect\(e, id\)\)/);
  });
});

describe("legendary lock of a feature that casts a spell (Baelnorn, Frightening Glance → Fear)", () => {
  it("the text read and the lock's key are the feature's, not the cached spell copy's", () => {
    const turn = read("runtime/turn/turn.mjs");
    expect(turn).toMatch(/const legendaryOwnerOf = activity => castItemOf\(activity\?\.item\) \?\? activity\?\.item;/);
    expect(turn).toMatch(/import \{ castItemOf, contentOf, identifierOf \} from "(?:\.\.\/)+adapter\/content\/content\.mjs";/);
    expect([...turn.matchAll(/legendaryLocked\.\$\{owner\.id\}/g)].length).toBe(2);
    expect(turn).not.toMatch(/legendaryLocked\.\$\{activity\.item\.id\}/);
    expect(turn).toMatch(/const text = String\(owner\?\.flags\?\.babele\?\.originalPayload\?\.description \?\? owner\?\.system\?\.description\?\.value/);
  });
});
