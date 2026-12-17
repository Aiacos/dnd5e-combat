/**
 * A timed effect template on an item (an effect its activities apply) is not marked expired by V14's registry; the rule is pure.
 */
import { describe, it, expect } from "vitest";
import { refusesTemplateExpiry } from "../module/scripts/core/effects/template-expiry.mjs";

const template = { marksExpired: true, onItem: true, type: "base", appliedEnchantment: false, transfer: false, byActivity: true, profileOn: false };

describe("refusesTemplateExpiry", () => {
  it("refuses the expiry of a template an activity of the item applies", () => {
    expect(refusesTemplateExpiry(template)).toBe(true);
  });

  it("lets every other update through", () => {
    expect(refusesTemplateExpiry({ ...template, marksExpired: false })).toBe(false);
    expect(refusesTemplateExpiry(undefined)).toBe(false);
  });

  it("only concerns effects whose parent is an item and that one of its activities applies", () => {
    expect(refusesTemplateExpiry({ ...template, onItem: false })).toBe(false);
    expect(refusesTemplateExpiry({ ...template, byActivity: false })).toBe(false);
  });

  it("leaves what really is in force on the item: transferred effects, applied enchantments, switched-on profiles", () => {
    expect(refusesTemplateExpiry({ ...template, transfer: true })).toBe(false);
    expect(refusesTemplateExpiry({ ...template, appliedEnchantment: true })).toBe(false);
    expect(refusesTemplateExpiry({ ...template, type: "enchantment" })).toBe(false);
    expect(refusesTemplateExpiry({ ...template, profileOn: true })).toBe(false);
  });
});
