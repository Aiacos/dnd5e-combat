/**
 * Role selectors against shared fixtures (issue #315, points 4-5): `tests/fixtures/selectors/<origin>.json`, written by Lorenzo
 * (Aiacos) in das-rulepack, hold the same items as two tools bring them into a world — ids, types and the data a selector
 * discriminates on, nothing else — and, for each item, what every selector must resolve to there (`null`: must not resolve).
 * Each item is turned into the shape `adapter/content/content.mjs` (`shapeOf`) builds from a real item, then every expectation is checked
 * with the pure selector code, without Foundry. The files are copied as they are: never edit them here, ask upstream.
 */
import { readdirSync, readFileSync } from "node:fs";
import { describe, it, expect } from "vitest";
import { locateSelector } from "../module/scripts/core/content/selectors.mjs";

const dir = new URL("./fixtures/selectors/", import.meta.url);
const files = readdirSync(dir).filter(f => f.endsWith(".json")).sort();
const read = f => JSON.parse(readFileSync(new URL(f, dir), "utf8"));

/**
 * The ItemShape of a fixture item, built as `shapeOf` builds it: sheet order (`sort`, then data order), activity tags = save
 * abilities, check ability, damage/healing types, attack type and classification; effect tags = statuses. No names: the fixtures
 * carry none, so every word must be matched by the data. One difference with a world: the fixtures hold stored data, while
 * `shapeOf` reads the prepared activity, where dnd5e fills an empty attack classification from the item (`spell` for a spell).
 * The official `produce-flame` expects `@attack:spell` to be null for that reason; in game it resolves (raised on #315).
 */
function shapeOfFixture(item) {
  const bySort = (a, b) => (a.sort ?? 0) - (b.sort ?? 0);
  const tagsOf = a => [...new Set([...(a.save?.abilities ?? []), ...(a.check?.ability ? [a.check.ability] : []), ...(a.damage ?? []),
    a.attack?.type, a.attack?.classification].filter(t => typeof t === "string" && t))];
  return {
    activities: [...item.activities].sort(bySort).map(a => ({ id: a.id, type: a.type, tags: tagsOf(a), effects: a.effects ?? [] })),
    effects: [...item.effects].sort(bySort).map(e => ({ id: e.id, tags: e.statuses ?? [] }))
  };
}

describe("selector fixtures (das-rulepack, issue #315)", () => {
  it("there is at least one origin file", () => {
    expect(files.length).toBeGreaterThan(0);
  });

  for ( const f of files ) {
    const file = read(f);
    describe(`${file.origin} ${file.originVersion}`, () => {
      for ( const [identifier, item] of Object.entries(file.items) ) {
        it(identifier, () => {
          const shape = shapeOfFixture(item);
          const wrong = Object.entries(item.expects)
            .map(([selector, id]) => ({ selector, expected: id, got: locateSelector(selector, shape) }))
            .filter(r => r.got.id !== r.expected)
            .map(r => `${r.selector}: expected ${r.expected}, got ${r.got.id} (${r.got.reason})`);
          expect(wrong).toEqual([]);
        });
      }
    });
  }
});
