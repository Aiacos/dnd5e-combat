/**
 * The order of play of the launcher (`tools/scenario.mjs`): scenarios grouped by scene. Each change of scene costs the GM's client
 * about 3.2 s (`useScene`: the scene is activated, then its canvas is drawn), and the alphabetical order changed scene 239 times in
 * the full pass of 2026-12-23. Grouped, a pass changes scene once per scene it plays.
 */

/**
 * The group of a scenario: "" for the default arena (no `scene`, or the arena named by its own name), else the scene it declares
 * ("keep", a scene name or id).
 * @param {unknown} scene        the scenario's `scene`
 * @param {string} [arenaName]   the name of the default arena
 */
export function sceneGroup(scene, arenaName="") {
  const name = (typeof scene === "string") ? scene : "";
  return (!name || (name === arenaName)) ? "" : name;
}

/**
 * The entries in the order of play: the default arena first, then each other scene in the order of its name; inside a group the
 * entries keep the order they came in (the launcher lists its files in alphabetical order).
 * @template {{ scene?: unknown }} T
 * @param {T[]} entries
 * @param {string} [arenaName]
 * @returns {T[]}
 */
export function byScene(entries, arenaName="") {
  const ranked = entries.map((entry, index) => ({ entry, index, group: sceneGroup(entry.scene, arenaName) }));
  ranked.sort((a, b) => ((a.group < b.group) ? -1 : (a.group > b.group) ? 1 : (a.index - b.index)));
  return ranked.map(r => r.entry);
}
