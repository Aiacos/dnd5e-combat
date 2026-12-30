/** #525: the search of the settings window (spec `SETTINGS.md`, SET-43 to SET-46), on the real names, helps and ignored words. */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { parseQuery, searchScore, rankGroups } from "../module/scripts/core/support/settings-search.mjs";

const lang = l => JSON.parse(readFileSync(new URL(`../module/lang/${l}.json`, import.meta.url), "utf8"));
const T = { en: lang("en"), fr: lang("fr") };
const ignored = l => T[l]["DND5ECOMBAT.Reglages.RechercheIgnores"];
const setting = (l, key) => ({ names: [T[l][`DND5ECOMBAT.Reglage.${key}.Nom`]], help: T[l][`DND5ECOMBAT.Reglage.${key}.Aide`] });
const score = (l, query, key) => searchScore(parseQuery(query, ignored(l)), setting(l, key));
const one = (query, name, help="") => searchScore(parseQuery(query, ignored("en")), { names: [name], help });

describe("#525: a setting found from everyday words", () => {
  it("ignores case and accents; an empty query finds everything", () => {
    expect(one("lumiere", "Indicateur de lumière")).toBe(3);
    expect(one("FURTIV", "Règles de Furtivité")).toBe(2);
    expect(one("abri", "Cônes de vision")).toBe(0);
    expect(one("", "anything")).toBe(2);
  });
  it("SET-43: singular or plural, with or without an action word, finds the Dynamic stack by its name", () => {
    for ( const q of ["stack", "stacks", "turn off stacks", "disable the stack", "stack dynamic"] ) expect(score("en", q, "stackUnfold"), q).toBe(3);
    for ( const q of ["pile", "piles", "désactiver la pile", "pile dynamique"] ) expect(score("fr", q, "stackUnfold"), q).toBe(3);
  });
  it("SET-43: every word must be there, in the name and the help together", () => {
    expect(one("spell components", "Free hand", "Casting a spell with somatic components")).toBe(1);
    expect(one("spell banana", "Free hand", "Casting a spell with somatic components")).toBe(0);
  });
  it("SET-43: a word is looked for at the start of a word, the exact phrase anywhere", () => {
    expect(one("raw stacks", "Drawing", "Haystack")).toBe(0);
    expect(one("aystack", "Drawing", "Haystack")).toBe(1);
  });
  it("SET-43: a short word and a word in « ss » keep their letters", () => {
    expect(parseQuery("gas boss jeux").words).toEqual(["gas", "boss", "jeu"]);
  });
  it("SET-44: the ignored words are dropped, unless the query holds nothing else", () => {
    expect(parseQuery("Turn off the cover", ignored("en")).words).toEqual(["cover"]);
    expect(parseQuery("désactiver l'abri", ignored("fr")).words).toEqual(["abri"]);
    expect(parseQuery("turn off", ignored("en")).words).toEqual(["turn", "off"]);
    expect(parseQuery("the cover").words).toEqual(["the", "cover"]);
  });
  it("nothing the former search found is lost: the exact phrase of any name or help is still found", () => {
    for ( const l of ["en", "fr"] ) {
      for ( const [key, text] of Object.entries(T[l]) ) {
        const m = key.match(/^DND5ECOMBAT\.Reglage\.(\w+)\.(Nom|Aide)$/);
        if ( m ) expect(score(l, text.slice(3, 28), m[1]), `${l} ${key}`).toBeGreaterThan(0);
      }
    }
  });
  it("SET-45: a whole word of the name comes before the start of one", () => {
    expect(score("en", "turn off stacks", "menuPortraits")).toBe(2);
    expect(one("stacks", "Portraits of stacked elements")).toBe(2);
    expect(one("stacks", "Dynamic stack")).toBe(3);
  });
  it("SET-45: found by name first, within a group and between groups; ties keep the window's order", () => {
    const groups = [{ id: "a", found: [{ key: "a1", score: 1 }] }, { id: "empty", found: [] },
      { id: "b", found: [{ key: "b1", score: 1 }, { key: "b2", score: 2 }, { key: "b3", score: 2 }] }, { id: "c", found: [{ key: "c1", score: 1 }] }];
    const ranked = rankGroups(groups);
    expect(ranked.map(g => g.id)).toEqual(["b", "a", "c"]);
    expect(ranked[0].found.map(f => f.key)).toEqual(["b2", "b3", "b1"]);
  });
});
