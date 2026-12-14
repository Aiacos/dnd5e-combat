/** What the scenario runner leaves out of the GM's console: tools/lib/console-noise.mjs. */
import { describe, it, expect } from "vitest";
import { isConsoleNoise, withoutNoise } from "../tools/lib/console-noise.mjs";

const PLAY = "AbortError: The play() request was interrupted by a call to pause(). https://goo.gl/LdLk22";

describe("the scenario runner's console check", () => {
  it("a video paused before it started is left out, with or without its link", () => {
    expect(isConsoleNoise(PLAY)).toBe(true);
    expect(isConsoleNoise("The play() request was interrupted by a call to pause().")).toBe(true);
  });
  it("opposite: nothing wider — another interruption, another AbortError, the same words inside a longer error", () => {
    expect(isConsoleNoise("AbortError: The play() request was interrupted by a new load request. https://goo.gl/LdLk22")).toBe(false);
    expect(isConsoleNoise("AbortError: signal is aborted without reason")).toBe(false);
    expect(isConsoleNoise(`dnd5e-combat | animation failed: ${PLAY}`)).toBe(false);
    expect(isConsoleNoise(`${PLAY}\n at play (modules/dnd5e-combat/scripts/x.mjs:1:1)`)).toBe(false);
  });
  it("a « property of null » counts unless its stack is in an animation module", () => {
    const error = "TypeError: Cannot read properties of null (reading 'position')\n at ";
    expect(isConsoleNoise(`${error}f (modules/sequencer/dist/sequencer.js:1:1)`)).toBe(true);
    expect(isConsoleNoise(`${error}f (modules/dnd5e-combat/scripts/x.mjs:1:1)`)).toBe(false);
  });
  it("the engine's own errors count, « Dead » created twice included; `message` or `text`, anything but a list is empty", () => {
    const dead = { message: "Error: The _id [dnd5edead0000000] already exists within the parent collection: Actor [x] effects" };
    expect(withoutNoise([{ message: PLAY }, dead, { text: "Codec reclaimed due to inactivity" }])).toEqual([dead]);
    expect(withoutNoise({ count: 0 })).toEqual([]);
  });
});
