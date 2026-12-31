import { describe, expect, it } from "vitest";
import { pauseFactor, withPauseFactor } from "../tools/lib/pause-factor.mjs";

/** A host whose timers fire at once and note the time asked for. */
const fakeHost = () => {
  const asked = [];
  return { asked, setTimeout: (callback, ms) => { asked.push(ms); callback(); } };
};
const pauseOn = host => ms => new Promise(resolve => host.setTimeout(resolve, ms));

describe("pause factor of the bench scenarios (trial)", () => {
  it("is 1 without the variable, and refuses anything outside ]0, 1]", () => {
    expect(pauseFactor(undefined)).toBe(1);
    expect(pauseFactor("0.5")).toBe(0.5);
    for ( const bad of ["0", "-1", "2", "half"] ) expect(() => pauseFactor(bad)).toThrow(/DAS_PAUSE_FACTOR/);
  });

  it("shortens the pauses between 0.8 and 4 s, not the polling steps nor the ceilings", async () => {
    const host = fakeHost(), pause = pauseOn(host);
    await withPauseFactor(0.5, async () => { for ( const ms of [400, 800, 2500, 4000, 12000] ) await pause(ms); }, host);
    expect(host.asked).toEqual([400, 400, 1250, 2000, 12000]);
  });

  it("leaves a timer that is not a pause alone", async () => {
    const host = fakeHost();
    await withPauseFactor(0.5, () => host.setTimeout(() => {}, 2000), host);
    expect(host.asked).toEqual([2000]);
  });

  it("puts the timer back after an error, and touches nothing at factor 1", async () => {
    const host = fakeHost(), real = host.setTimeout;
    await expect(withPauseFactor(0.5, () => { throw new Error("stop"); }, host)).rejects.toThrow("stop");
    expect(host.setTimeout).toBe(real);
    await withPauseFactor(1, () => expect(host.setTimeout).toBe(real), host);
  });
});
