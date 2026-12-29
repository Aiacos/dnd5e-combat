/**
 * Issue #257: the release note of a version rendered as Markdown for its GitHub release page (tools/lib/release-markdown.mjs).
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { RELEASES } from "../module/scripts/content/releases.mjs";
import { countNames, DISPLAY_NAMES, findRelease, releaseMarkdown, describeWhen } from "../tools/lib/release-markdown.mjs";

const EN = JSON.parse(readFileSync(new URL("../module/lang/en.json", import.meta.url), "utf8"));
const MANIFEST = JSON.parse(readFileSync(new URL("../module/module.json", import.meta.url), "utf8"));

/** The names a shipped note counts, or null. */
const namesOf = note => note.names
  ? JSON.parse(readFileSync(new URL(`../docs/releases/${note.version}/names.json`, import.meta.url), "utf8")) : null;

const LANG = {
  "DND5ECOMBAT.Nouveautes.NouveautesTitre": "What's new",
  "DND5ECOMBAT.Nouveautes.DiagnosticConseille": "Recommended checks:",
  "DND5ECOMBAT.Nouveautes.Point.a": "Point A.",
  "DND5ECOMBAT.Nouveautes.Section.fonctions": "New features",
  "DND5ECOMBAT.Nouveautes.Section.corrections": "Fixes",
  "DND5ECOMBAT.Nouveautes.Section.changements": "Changes",
  "DND5ECOMBAT.Nouveautes.Fonction.f.Titre": "Feature F",
  "DND5ECOMBAT.Nouveautes.Fonction.f.Texte": "What F does.",
  "DND5ECOMBAT.Nouveautes.Point.b": "Point B for {who}.",
  "DND5ECOMBAT.Nouveautes.Risque.r.Titre": "Risk title.",
  "DND5ECOMBAT.Nouveautes.Risque.r.Texte": "Risk text.",
  "DND5ECOMBAT.Diagnostic.Verif.fix.Nom": "Fix things"
};
const NOTE = {
  version: "1.2.0",
  highlights: ["a", "b"],
  tested: { foundry: "14.370", system: "6.1.1", books: { "dnd-players-handbook": "3.0.0", "other-book": "1.0.0" },
    modules: { "darsh-loot": "0.22.6" } },
  risks: [{ id: "r", when: { module: "darsh-loot", below: "0.22.1" } }],
  checks: [{ id: "fix", when: { system: "6.1.0" } }]
};

describe("release note as Markdown", () => {
  it("renders highlights, risks, checks, tested versions and DAS modules", () => {
    const md = releaseMarkdown(NOTE, LANG);
    expect(md).toContain("## What's new\n\n- Point A.\n- Point B for {who}.");
    expect(md).toContain("- **Risk title** — Risk text. _Only when DAS · Loot & Trade is active (before 0.22.1)._");
    expect(md).toContain("- World Diagnostic: Fix things _Only when dnd5e is 6.1.0 or later._");
    expect(md).toContain("- Tested with Foundry VTT 14.370 and dnd5e 6.1.1\n- Premium content: Player's Handbook (2024) 3.0.0, other-book 1.0.0");
    expect(describeWhen({ module: "dnd-tomb-annihilation" })).toBe("Only when Tomb of Annihilation is active.");
    expect(describeWhen({ module: "unknown-module" })).toBe("Only when unknown-module is active.");
    expect(md).toContain("- Other DAS modules, this version or later: DAS · Loot & Trade 0.22.6");
  });

  it("renders the template's sections in order: features with screenshot, fixes, changes, compatibility, risks", () => {
    const note = { ...NOTE, highlights: undefined, features: [{ id: "f", refs: ["#7"], image: "docs/releases/1.2.0/f.webp" }],
      fixes: [{ id: "a", refs: ["#1", "#2"] }], changes: ["b"] };
    const md = releaseMarkdown(note, LANG);
    expect(md).toContain("## New features\n\n### Feature F\n\nWhat F does. (#7)\n\n"
      + "![Feature F](https://raw.githubusercontent.com/Darshyne/dnd5e-combat/v1.2.0/docs/releases/1.2.0/f.webp)");
    expect(md).toContain("## Fixes\n\n- Point A. (#1, #2)");
    const order = ["## New features", "## Fixes", "## Changes", "## Compatibility", "## Risks and recommended checks"].map(t => md.indexOf(t));
    expect(order.every((at, i) => at >= 0 && (!i || at > order[i - 1]))).toBe(true);
    expect(md).not.toMatch(/bench|scenario/i);
  });

  it("lists the spells and features by name, folded, before the compatibility; the map credits close the note", () => {
    const note = { ...NOTE, names: { added: { spells: 2, creatures: 3 } }, credits: [{ name: "Some Maps", url: "https://maps.example" }] };
    const byName = { added: { spells: { "dnd-players-handbook": ["Alpha", "Beta"] }, creatures: { "other-book": { Ogre: ["Hit", "Run"], Rat: ["Bite"] } } } };
    const lang = { ...LANG, ...Object.fromEntries(Object.entries(EN).filter(([k]) => /Nouveautes\.(Noms|Credits)/.test(k))) };
    const md = releaseMarkdown(note, lang, DISPLAY_NAMES, byName);
    expect(md).toContain("<details><summary>Added: 5 (Spells: 2, Creature features: 3)</summary>\n\n**Spells, Player's Handbook (2024)** — Alpha, Beta.");
    expect(md).toContain("**Creature features, other-book** — Ogre: Hit, Run; Rat: Bite.\n\n</details>");
    expect(md).not.toContain("Fixed:");
    expect(md.indexOf("<details>")).toBeLessThan(md.indexOf("## Compatibility"));
    expect(md.trimEnd().endsWith("Maps in the screenshots: Some Maps (https://maps.example).")).toBe(true);
    // Counts and names must agree.
    expect(() => releaseMarkdown({ ...note, names: { added: { spells: 3 } } }, lang, DISPLAY_NAMES, byName)).toThrow(/does not match/);
    expect(() => releaseMarkdown(note, lang)).toThrow(/does not match/);
  });

  it("every shipped note that counts names has its list, each name once, never both added and fixed", () => {
    for ( const note of RELEASES.filter(r => r.names) ) {
      const byName = namesOf(note);
      expect({ added: countNames(byName.added), fixed: countNames(byName.fixed) }, note.version).toEqual({ added: {}, fixed: {}, ...note.names });
      const flat = list => Object.entries(byName[list] ?? {}).flatMap(([kind, sources]) => Object.entries(sources).flatMap(([source, v]) =>
        (Array.isArray(v) ? v : Object.entries(v).flatMap(([who, what]) => what.map(f => `${who}: ${f}`))).map(n => `${kind} ${source} ${n}`)));
      const all = [...flat("added"), ...flat("fixed")];
      expect(all.filter((n, i) => all.indexOf(n) !== i), note.version).toEqual([]);
    }
  });

  it("leaves out empty sections", () => {
    const md = releaseMarkdown({ version: "1.0.0", highlights: ["a"], tested: { foundry: "14", system: "6" }, risks: [], checks: [] }, LANG);
    expect(md).not.toMatch(/Risks and recommended checks|Diagnostic|Other DAS modules/);
  });

  it("fails loudly on a missing text or a missing note", () => {
    expect(() => releaseMarkdown({ ...NOTE, highlights: ["absent"] }, LANG)).toThrow(/Point\.absent/);
    expect(() => releaseMarkdown(null, LANG)).toThrow();
    expect(findRelease(RELEASES, "99.0.0")).toBeNull();
  });

  it("describes conditions in plain words", () => {
    expect(describeWhen(null)).toBe("");
    expect(describeWhen({ module: "x", min: "1.0.0" })).toBe("Only when x is active (1.0.0 or later).");
    expect(describeWhen({ module: "x", min: "1", below: "2" })).toBe("Only when x is active (from 1, before 2).");
  });

  it("every shipped note renders, the current version included", () => {
    expect(findRelease(RELEASES, MANIFEST.version)).not.toBeNull();
    for ( const note of RELEASES ) expect(releaseMarkdown(note, EN, DISPLAY_NAMES, namesOf(note))).toMatch(/^## /);
  });
});
