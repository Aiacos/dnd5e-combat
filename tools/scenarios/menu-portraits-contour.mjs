/**
 * Spec MENU.md MNU-120 to MNU-122: the frame on the scene around what a menu with portraits is about, and the keyboard in the column.
 * Real pointer events; the creatures are placed for the scenario, one on a square and one above it.
 *  1. the menu opens: the frame is on the hovered creature, in the theme's accent; one's Foundry targets and selection do not change;
 *     the pointer on the other portrait moves the frame there, away it comes back; the portrait chosen, the frame stays on it;
 *  2. the framed creature moves: the frame follows; the menu closed: no frame; one creature alone: no frame;
 *  3. the keyboard, a token in hand: Down goes to the next portrait and frames it, the menu does not change and the token does not walk;
 *     Enter chooses it, the keyboard stays on it; Up comes back; Down on the last goes round; Escape closes;
 *  4. a player: the creature framed is hidden by the GM while the menu is open — the frame goes at once, and does not follow it.
 * Restored: the placed tokens, the settings, the selection.
 */
import { FREE_SQUARE, PICK, PLACE, PRESS, PROBE, READ, UNPROBE } from "../lib/menu-stack-page.mjs";

const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

/** The frame now, the targets, the acting token's place; `A.over`: puts the pointer on (true) or off (false) the portrait `A.n`. */
const FRAME = `${READ}
const { menuOutlineNow } = await import("/modules/dnd5e-combat/scripts/ui/menu-outline.mjs");
if ( A.over !== undefined ) {
  document.querySelectorAll(".dnd5e-combat-menu-portraits button")[A.n]?.dispatchEvent(new PointerEvent(A.over ? "pointerenter" : "pointerleave"));
  await pause(100);
}
if ( A.key ) {
  (document.activeElement ?? document.body).dispatchEvent(new KeyboardEvent("keydown", { key: A.key, code: A.key, bubbles: true, cancelable: true }));
  await pause(300);
}
const frame = menuOutlineNow();
const me = canvas.tokens.get(A.me);
return { frame: frame && { ...frame, about: frame.about.split(".").at(-1) }, targets: game.user.targets.size,
  me: me ? [me.document.x, me.document.y] : null, ...READ() };`;

const ACCENT = `const { accentColor } = await import("/modules/dnd5e-combat/scripts/ui/timers.mjs"); return accentColor();`;

export default {
  name: "menu — stacked elements: the frame on the scene and the keyboard in the column (MNU-120 to MNU-122)",
  players: true,

  async run(ctx) {
    const { sceneId } = await ctx.scene();
    const script = async (code, args={}) => (await ctx.call("run-script", { code: `const A = ${JSON.stringify(args)};\n${code}`, waitMs: 30000 }))?.result;
    const player = (code, args={}) => ctx.asPlayer(`const A = args;\n${code}`, args);
    const mage = await ctx.token("Magicien");
    const actorId = await script(`return canvas.tokens.placeables.find(t => (t.actor?.type === "npc") && (t.document.disposition === -1) && game.actors.has(t.document.actorId))?.document.actorId ?? null;`);
    if ( !mage || !actorId ) throw new Error("the scene needs the Wizard and a hostile creature of a world actor");
    const spot = await script(FREE_SQUARE, { near: mage.id });
    if ( !spot ) throw new Error("no free square near the Wizard");
    const before = {};
    for ( const [key, value] of [["menuPortraits", true], ["stackUnfold", false], ["actorMenuGesture", "right"]] ) before[key] = (await ctx.engine("setting", { key, value })).before;
    const placed = [];
    ctx.restore(async () => {
      await script(UNPROBE);
      await script(`await canvas.scene.deleteEmbeddedDocuments("Token", A.ids.filter(id => canvas.scene.tokens.has(id))); return true;`, { ids: placed });
      for ( const [key, value] of Object.entries(before) ) await ctx.engine("setting", { key, value });
    });
    const [low, high] = await script(PLACE, { actorId, tokens: [{ x: spot.x, y: spot.y, elevation: 0, name: "Stack low" }, { x: spot.x, y: spot.y, elevation: 20, name: "Stack high" }] });
    placed.push(low.id, high.id);
    await script(PROBE);
    const press = (args={}) => script(PRESS, { point: spot.center, ...args });
    const frame = (args={}) => script(FRAME, { me: mage.id, ...args });
    const accent = await script(ACCENT);

    // 1. The frame.
    await press();
    let r = await frame();
    ctx.expect((r.frame?.about === high.id) && (r.frame.color === accent) && (r.frame.x === spot.x) && (r.frame.y === spot.y), `the frame is on the hovered creature, in the accent ${accent} (${JSON.stringify(r.frame)})`);
    r = await frame({ over: true, n: 1 });
    ctx.expect((r.frame?.about === low.id) && (r.about === `${high.id}/none`), `the pointer on the second portrait: the frame is on that creature, the menu unchanged (${JSON.stringify([r.frame?.about, r.about])})`);
    r = await frame({ over: false, n: 1 });
    ctx.expect(r.frame?.about === high.id, `away from it: back on what the menu is about (${r.frame?.about})`);
    ctx.expect(!r.targets && !r.controlled.length, `no target, nothing selected (${r.targets}, ${r.controlled.length})`);
    await script(PICK, { pick: 1 });
    r = await frame();
    ctx.expect((r.frame?.about === low.id) && (r.about === `${low.id}/none`), `chosen: the frame stays on it (${r.frame?.about})`);

    // 2. It follows, and goes.
    await script(`await canvas.scene.tokens.get(A.id).update({ x: A.x }, { animate: false }); return true;`, { id: low.id, x: spot.x + spot.size });
    await pause(600);
    r = await frame();
    ctx.expect(r.frame?.x === spot.x + spot.size, `the creature moves, the frame follows (${spot.x} → ${r.frame?.x})`);
    await script(`await canvas.scene.tokens.get(A.id).update({ x: A.x }, { animate: false }); return true;`, { id: low.id, x: spot.x });
    r = await frame({ key: "Escape" });
    ctx.expect(!r.menu && !r.frame, `Escape: no menu, no frame (${JSON.stringify([r.menu, r.frame])})`);

    // 3. The keyboard, the Wizard in hand.
    await press({ hold: [mage.id] });
    const start = await frame();
    r = await frame({ key: "ArrowDown" });
    ctx.expect(r.portraits[1]?.focused && (r.frame?.about === low.id) && (r.about === `${high.id}/${mage.id}`), `Down: the next portrait is framed, the menu unchanged (${JSON.stringify([r.portraits.map(p => p.focused), r.frame?.about, r.about])})`);
    ctx.expect(r.me.join() === start.me.join(), `the Wizard in hand did not walk (${start.me} → ${r.me})`);
    r = await frame({ key: "Enter" });
    ctx.expect((r.about === `${low.id}/${mage.id}`) && r.portraits[1]?.pressed && r.portraits[1].focused, `Enter: the menu is that creature's, the keyboard stays on its portrait (${JSON.stringify([r.about, r.portraits.map(p => [p.pressed, p.focused])])})`);
    r = await frame({ key: "ArrowDown" });
    ctx.expect(r.portraits[0]?.focused && (r.frame?.about === high.id), `Down on the last: round to the first (${JSON.stringify(r.portraits.map(p => p.focused))})`);
    r = await frame({ key: "ArrowUp" });
    ctx.expect(r.portraits[1]?.focused, `Up: back (${JSON.stringify(r.portraits.map(p => p.focused))})`);
    r = await frame({ key: "Escape" });
    ctx.expect(!r.menu && !r.frame && (r.me.join() === start.me.join()), `Escape closes (${JSON.stringify([r.menu, r.frame])})`);

    // 4. A player.
    const paused = await script("const was = game.paused; if ( was ) game.togglePause(false, { broadcast: true }); return was;");
    if ( paused ) ctx.restore(() => script("game.togglePause(true, { broadcast: true }); return true;"));
    const set = await player(`if ( canvas.scene?.id !== A.scene ) { await game.scenes.get(A.scene)?.view(); await new Promise(r => setTimeout(r, 3000)); }
      const before = {};
      for ( const [key, value] of [["menuPortraits", true], ["stackUnfold", false], ["actorMenuGesture", "right"]] ) {
        before[key] = game.settings.get("dnd5e-combat", key); await game.settings.set("dnd5e-combat", key, value);
      }
      return before;`, { scene: sceneId });
    ctx.restorePlayer(`document.querySelector(".dnd5e-combat-menu")?.remove(); canvas.tokens.releaseAll();
      for ( const [key, value] of Object.entries(args.before) ) await game.settings.set("dnd5e-combat", key, value); return true;`, { before: set });
    await player(PRESS, { point: spot.center, hold: [mage.id] });
    await player(PICK, { pick: 1 });
    r = await player(FRAME, { me: mage.id });
    ctx.expect(r.frame?.about === low.id, `a player: the frame is on the creature they chose (${JSON.stringify(r.frame)})`);
    await script(`await canvas.scene.tokens.get(A.id).update({ hidden: true }); return true;`, { id: low.id });
    await pause(1200);
    r = await player(FRAME, { me: mage.id });
    ctx.expect(!r.frame, `the GM hides it while the menu is open: no frame any more (${JSON.stringify(r.frame)})`);

    // One creature alone: no frame.
    await script(`await canvas.scene.deleteEmbeddedDocuments("Token", [A.id]); return true;`, { id: low.id });
    await press();
    r = await frame();
    ctx.expect(r.menu && !r.portraits.length && !r.frame, `one creature alone: no frame (${JSON.stringify([r.menu, r.frame])})`);
  }
};
