/**
 * #386 step 3: the two view switches and the one-time note's memory are the user's own: never in the window's rows (so never reached
 * by « defaults »), never in the settings file (not shown, not portable).
 */
import { describe, it, expect } from "vitest";
import { registeredSettings } from "../tools/lib/reference.mjs";
import { CORE_PORTABLE } from "../module/scripts/runtime/support/settings-transfer.mjs";

const OWN = ["viewAdvanced", "viewHouseRules", "viewNoteSeen"];

describe("view memory stays the user's own (#386 step 3)", () => {
  it("each is a user setting, out of Foundry's list (so never adopted by the window), and not portable", async () => {
    const settings = new Map((await registeredSettings()).filter(s => s.namespace === "dnd5e-combat").map(s => [s.key, s.data]));
    for ( const key of OWN ) {
      expect(settings.get(key)?.scope, key).toBe("user");
      expect(settings.get(key)?.config, key).toBe(false);
      expect(CORE_PORTABLE, key).not.toContain(key);
    }
  }, 60000);
});
