/** The launcher's order of play, grouped by scene: tools/lib/scenario-order.mjs. */
import { describe, it, expect } from "vitest";
import { byScene, sceneGroup } from "../tools/lib/scenario-order.mjs";

const ARENA = "Arène de test";
const ids = entries => entries.map(e => e.id);

describe("scenario launcher: order of play", () => {
  it("the default arena is one group, declared or not", () => {
    expect(sceneGroup(undefined, ARENA)).toBe("");
    expect(sceneGroup("", ARENA)).toBe("");
    expect(sceneGroup(ARENA, ARENA)).toBe("");
    expect(sceneGroup("keep", ARENA)).toBe("keep");
    expect(sceneGroup("Arène des sorts", ARENA)).toBe("Arène des sorts");
  });

  it("a `scene` that is not a text goes with the default arena instead of throwing", () => {
    expect(sceneGroup({ name: "x" }, ARENA)).toBe("");
    expect(sceneGroup(null, ARENA)).toBe("");
  });

  it("the default arena first, then each scene; the given order inside a group", () => {
    const entries = [
      { id: "a", scene: "Arène des sorts" },
      { id: "b" },
      { id: "c", scene: "keep" },
      { id: "d", scene: "Arène des refus" },
      { id: "e", scene: "Arène des sorts" },
      { id: "f", scene: ARENA },
      { id: "g", scene: "keep" }
    ];
    expect(ids(byScene(entries, ARENA))).toEqual(["b", "f", "d", "a", "e", "c", "g"]);
  });

  it("one change of scene per scene played", () => {
    const scenes = ["keep", "", "Arène des sorts", "", "keep", "Arène des sorts", "", "metres"];
    const ordered = byScene(scenes.map((scene, i) => ({ id: `s${i}`, scene })), ARENA).map(e => sceneGroup(e.scene, ARENA));
    const changes = ordered.filter((g, i) => i && (g !== ordered[i - 1])).length;
    expect(changes).toBe(new Set(scenes).size - 1);
  });

  it("does not change the list it is given", () => {
    const entries = [{ id: "a", scene: "keep" }, { id: "b" }];
    byScene(entries, ARENA);
    expect(ids(entries)).toEqual(["a", "b"]);
  });
});
