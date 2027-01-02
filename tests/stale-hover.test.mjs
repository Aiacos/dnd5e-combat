import { beforeEach, describe, expect, it } from "vitest";
import { endDeafHover } from "../module/scripts/ui/stale-hover.mjs";

/**
 * Foundry's hover in small, as the core has it (14.370): PlaceableObject `_onHoverIn` / `_onHoverOut`, MouseInteractionManager's
 * pointerover / pointerout, and PIXI, which tells a non interactive object nothing (EventBoundary `notifyListeners`).
 */
const states = { NONE: 0, HOVER: 1, CLICKED: 2, DRAG: 4 };
class FakeToken {
  constructor(name, layer) {
    Object.assign(this, { name, layer, hover: false, eventMode: "static" });
    this.mouseInteractionManager = { states, state: 0, reset() { this.state = 0; } };
  }
  isInteractive() { return this.eventMode === "static"; }
  _onHoverIn() { if ( this.hover ) return; this.layer.hover = this; this.hover = true; }
  _onHoverOut() { if ( !this.hover ) return; this.layer.hover = null; this.hover = false; }
  over() { const m = this.mouseInteractionManager; if ( m.state === 0 ) { m.state = 1; this._onHoverIn(); } }
  out() { const m = this.mouseInteractionManager; if ( m.state >= 1 ) { m.state = 0; this._onHoverOut(); } }
}

let layer, caster, target, over, fixed;
/** The pointer goes to `to` (null: empty ground). */
const move = to => {
  if ( fixed ) endDeafHover(layer, {});
  const hit = to?.isInteractive() ? to : null;
  if ( hit === over ) return;
  if ( over?.isInteractive() ) over.out();
  over = hit;
  hit?.over();
};
const placement = open => { for ( const t of [caster, target] ) t.eventMode = open ? "passive" : "static"; };

beforeEach(() => {
  layer = { hover: null };
  caster = new FakeToken("caster", layer);
  target = new FakeToken("target", layer);
  over = null;
  fixed = true;
});

describe("the hover a placement leaves behind (#532)", () => {
  it("the core alone: the creature left during a placement stays hovered, then is lost when reached from another token", () => {
    fixed = false;
    move(target); placement(true); move(null); placement(false);
    expect(layer.hover).toBe(target);
    move(caster); move(target);
    expect(layer.hover).toBe(null);
  });

  it("no creature stays hovered on empty ground after the placement", () => {
    move(target); placement(true); move(null); placement(false); move(null);
    expect(layer.hover).toBe(null);
    expect(target.hover).toBe(false);
  });

  it("the creature is hovered when the pointer comes back to it from another token", () => {
    move(target); placement(true); move(null); placement(false);
    move(caster); move(target);
    expect(layer.hover).toBe(target);
  });

  it("the pointer that never left the creature hovers it again once the placement is over", () => {
    move(target); placement(true); move(target); placement(false); move(target);
    expect(layer.hover).toBe(target);
  });

  it("a token that hears the pointer keeps its hover, and so does one being dragged", () => {
    move(target);
    expect(endDeafHover(layer, {})).toBe(false);
    placement(true);
    target.mouseInteractionManager.state = states.DRAG;
    expect(endDeafHover(layer, {})).toBe(false);
    expect(layer.hover).toBe(target);
  });

  it("a layer whose token is no longer hovered: nothing ended, nothing said", () => {
    layer.hover = target;
    placement(true);
    expect(endDeafHover(layer, {})).toBe(false);
  });

  it("nothing hovered, or no layer: nothing to do", () => {
    expect(endDeafHover(layer, {})).toBe(false);
    expect(endDeafHover(null, {})).toBe(false);
  });
});
