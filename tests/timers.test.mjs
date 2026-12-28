/** §272 : minuteries au-dessus des tokens — ce qui se calcule sans Foundry. */
import { describe, it, expect, vi, afterEach } from "vitest";
import { existsSync } from "node:fs";
import { TIMER_FALLBACK_COLOR, TIMER_ICONS, cssColorNumber, timerIconFrame, timerSecondsText, timerState } from "../module/scripts/core/table/timers.mjs";

describe("minuteries", () => {
  it("avance, secondes restantes arrondies au-dessus, fin", () => {
    expect(timerState({ startedAt: 1000, seconds: 5 }, 1000)).toEqual({ pct: 0, left: 5, done: false });
    expect(timerState({ startedAt: 1000, seconds: 5 }, 3600)).toEqual({ pct: 0.52, left: 3, done: false });
    expect(timerState({ startedAt: 1000, seconds: 5 }, 9000)).toEqual({ pct: 1, left: 0, done: true });
    expect(timerState({ startedAt: 1000, seconds: 0 }, 1000).done).toBe(true);
  });
  it("les secondes s'écrivent, sauf si la table les masque", () => {
    expect(timerSecondsText(4)).toBe("4 s");
    expect(timerSecondsText(4, { hideSeconds: true })).toBe("");
  });
  it("a blinking picture opens frame by frame, stays open, closes frame by frame and starts again", () => {
    const eye = { frames: 4, step: 100 };
    const seen = Array.from({ length: 13 }, (_, i) => timerIconFrame(eye, i * 100));
    expect(seen).toEqual([0, 1, 2, 3, 3, 3, 3, 3, 3, 3, 2, 1, 0]);
    expect(timerIconFrame(eye, -50)).toBe(0);
    expect(timerIconFrame({ frames: 1, step: 100 }, 250)).toBe(0);
  });
  it("every timer picture ships with the module", () => {
    for ( const icon of Object.values(TIMER_ICONS) ) expect(existsSync(new URL(`../module/${icon.file}`, import.meta.url))).toBe(true);
  });
  it("a computed CSS colour becomes the number PIXI draws with; unreadable, dnd5e's gold", () => {
    expect(cssColorNumber("rgb(159, 146, 117)")).toBe(0x9f9275);
    expect(cssColorNumber("rgba(201, 164, 92, 0.5)")).toBe(0xc9a45c);
    for ( const bad of ["", null, undefined, "gold"] ) expect(cssColorNumber(bad)).toBe(TIMER_FALLBACK_COLOR);
  });
});

/** Le strict nécessaire de Foundry et de PIXI pour faire tourner `ui/timers.mjs` : un token, un ticker, des dessins inertes. */
function fakeCanvas() {
  const state = { tick: null, present: true };
  const scene = {};
  const document = { id: "tok1", uuid: "Scene.s.Token.tok1", parent: scene };
  const token = { destroyed: false, document, isVisible: true, center: { x: 0, y: 0 }, y: 0 };
  class Node {
    position = { set() {} }; anchor = { set() {} }; width = 10; height = 10; rotation = 0;
    addChild(...children) { return children[0]; }
    destroy() {}
    beginFill() { return this; }
    endFill() { return this; }
    drawRoundedRect() { return this; }
    lineStyle() { return this; }
  }
  class Texture { constructor(base, frame) { this.base = base; this.frame = frame; } static WHITE = {}; static EMPTY = {}; }
  class Rectangle { constructor(x, y, w, h) { Object.assign(this, { x, y, w, h }); } }
  vi.stubGlobal("PIXI", { Container: Node, Graphics: Node, Text: Node, Sprite: Node, Texture, Rectangle });
  const theme = { accent: "rgb(159, 146, 117)", probes: 0 };
  vi.stubGlobal("HTMLElement", class {});
  vi.stubGlobal("document", { createElement: () => ({ style: {}, remove: () => { theme.probes--; } }), body: { append: () => { theme.probes++; } } });
  vi.stubGlobal("getComputedStyle", () => ({ color: theme.accent }));
  const canvas = { ready: true, scene, grid: { size: 100 },
    app: { ticker: { add: fn => { state.tick = fn; }, remove: () => { state.tick = null; } } },
    tokens: { get: id => ((state.present && (id === "tok1")) ? token : null) } };
  canvas.interface = { addChild: child => { child.parent = canvas.interface; return child; } };
  vi.stubGlobal("canvas", canvas);
  vi.stubGlobal("game", { users: [], settings: { get: () => false }, i18n: { localize: k => k, format: k => k } });
  vi.stubGlobal("CONFIG", { queries: {} });
  vi.stubGlobal("foundry", { utils: { randomID: () => "id1" }, canvas: { loadTexture: async src => { state.loaded = src; return { baseTexture: { width: 768, height: 192 } }; } } });
  vi.stubGlobal("fromUuidSync", uuid => ((uuid === document.uuid) ? document : null));
  return { state, theme, uuid: document.uuid };
}

describe("minuterie dessinée (ui)", () => {
  afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

  it("se termine à l'heure même si son token n'est plus là", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const { state, uuid } = fakeCanvas();
    const { startTimer } = await import("../module/scripts/ui/timers.mjs");
    const timer = startTimer({ token: uuid, seconds: 2 });
    let done = false;
    timer.done.then(() => { done = true; });
    state.tick({ deltaTime: 1 });
    state.present = false;                 // le token est supprimé (ou ce client change de scène)
    vi.advanceTimersByTime(60_000);
    state.tick?.({ deltaTime: 1 });
    await Promise.resolve();
    expect(done).toBe(true);
    expect(state.tick).toBe(null);         // plus rien à animer : le ticker est rendu
  });

  it("a timer asked with the eye blinks instead of turning; the gear still turns", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const { state, uuid } = fakeCanvas();
    const { startTimer, timerReadings } = await import("../module/scripts/ui/timers.mjs");
    const eye = startTimer({ token: uuid, seconds: 60, id: "eye", icon: "eye" });
    const gear = startTimer({ token: uuid, seconds: 60, id: "gear" });
    state.tick({ deltaTime: 1 });
    await Promise.resolve(); await Promise.resolve(); await Promise.resolve();   // the strip is loaded
    expect(state.loaded).toBe("modules/dnd5e-combat/assets/timers/search-eye.png");
    const frames = [];
    for ( let i = 0; i < 4; i++ ) { state.tick({ deltaTime: 1 }); frames.push(timerReadings().find(t => t.id === "eye").frame); vi.advanceTimersByTime(TIMER_ICONS.eye.step); }
    expect(frames).toEqual([0, 1, 2, 3]);
    expect(timerReadings().find(t => t.id === "gear")).toMatchObject({ icon: "gear", frame: null });
    eye.stop(); gear.stop();
    state.tick({ deltaTime: 1 });          // nothing left to animate: the ticker is given back
    expect(state.tick).toBe(null);
  });

  it("the bar is drawn in the theme's accent, read again at each new bar, and leaves nothing on the page", async () => {
    const { state, theme, uuid } = fakeCanvas();
    const { startTimer, timerReadings } = await import("../module/scripts/ui/timers.mjs");
    const first = startTimer({ token: uuid, seconds: 60, id: "a" });
    state.tick({ deltaTime: 1 });
    theme.accent = "rgb(201, 164, 92)";
    const second = startTimer({ token: uuid, seconds: 60, id: "b" });
    state.tick({ deltaTime: 1 });
    expect(timerReadings().map(t => [t.id, t.tint])).toEqual([["a", 0x9f9275], ["b", 0xc9a45c]]);
    expect(theme.probes).toBe(0);
    first.stop();
    second.stop();
    expect(timerReadings()).toEqual([]);
  });
});
