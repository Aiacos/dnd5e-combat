import { describe, it, expect, vi, afterAll, beforeEach } from "vitest";

/** Spec STACK.md STK-100, STK-101: the state badge a module gives to an object's chip (hook `stackBadge`), asked and drawn on this client. */
const saved = Object.fromEntries(["Hooks", "PIXI", "foundry"].map(k => [k, globalThis[k]]));
class Part {
  children = []; visible = true; destroyed = false; tint = 0xffffff;
  position = { set: (x, y) => { this.at = [x, y]; } }; scale = { set: k => { this.size = k; } }; anchor = { set() {} };
  addChild(child) { this.children.push(child); return child; }
  destroy() { this.destroyed = true; }
  lineStyle() { return this; } beginFill() { return this; } drawCircle() { return this; } endFill() { return this; }
}
let listener = null, asked, loading;
globalThis.Hooks = { callAll: (hook, badges, context) => { if ( hook !== "dnd5e-combat.stackBadge" ) return; asked.push(context); listener?.(badges, context); } };
globalThis.PIXI = { Container: Part, Graphics: Part, Sprite: Part };
globalThis.foundry = { canvas: { loadTexture: img => { loading.push(img); return Promise.resolve((img === "missing.svg") ? null : { valid: true, orig: { width: 32, height: 64 } }); } } };
const { badgeOf, placeBadge, wearBadge } = await import("../module/scripts/ui/stack-badge.mjs");
afterAll(() => { for ( const [k, v] of Object.entries(saved) ) { if ( v === undefined ) delete globalThis[k]; else globalThis[k] = v; } });
beforeEach(() => { listener = null; asked = []; loading = []; });

const spikes = { document: { id: "spikes" } };
const badge = { img: "disarmed.svg", label: "Disarmed" };

describe("asking for the badge", () => {
  it("the modules get the token's document and answer on this client; none answers: none", () => {
    expect(badgeOf(spikes)).toBeNull();
    expect(asked).toEqual([{ token: spikes.document }]);
    listener = badges => badges.push(badge);
    expect(badgeOf(spikes)).toEqual(badge);
  });
  it("opposite: no token (a creature's chip, a door's), nobody is asked", () => {
    expect(badgeOf(null)).toBeNull();
    expect(asked).toEqual([]);
  });
});

describe("wearing it", () => {
  const chip = () => ({ view: new Part(), badge: null });
  it("nothing shows before the image is there; then it follows the chip's size and light", async () => {
    const c = chip();
    wearBadge(c, badge);
    expect(c.badge.view.visible).toBe(false);
    await vi.waitFor(() => expect(c.badge.view.visible).toBe(true));
    placeBadge(c, 100, 60, 0x808080);
    expect(c.badge.view.at[0]).toBeGreaterThan(0);
    expect(c.badge.view.at[1]).toBeGreaterThan(0);
    expect(c.badge.view.children.map(p => p.tint)).toEqual([0x808080, 0x808080]);
  });
  it("an image that does not load draws nothing: no empty disc", async () => {
    const c = chip();
    wearBadge(c, { ...badge, img: "missing.svg" });
    await Promise.resolve(); await Promise.resolve();
    expect(c.badge.view.visible).toBe(false);
    expect(c.badge.view.children).toEqual([]);
  });
  it("another state replaces it, none takes it off", () => {
    const c = chip();
    wearBadge(c, badge);
    const first = c.badge.view;
    wearBadge(c, { img: "armed.svg", label: "Armed" });
    expect(first.destroyed).toBe(true);
    expect(c.badge.label).toBe("Armed");
    wearBadge(c, null);
    expect(c.badge).toBeNull();
    expect(() => placeBadge(c, 100, 60, 0)).not.toThrow();
  });
});
