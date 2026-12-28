/**
 * Spec MENU.md MNU-112, when the view changes under the open menu (GM, nothing selected, a creature 20 ft above another):
 *  1. the map panned and zoomed with the menu open: a right-click on a portrait, then on the other: both work, the column stays;
 *  2. the lower one is Blinded and Deafened (a creature heard is still shown): selected, it no longer sees the flyer; the flyer keeps its portrait, a right-click on it
 *     selects it, a left click puts the menu on it;
 *  3. the flyer moved to another level of the scene, shown from here: a right-click on its portrait selects it, Foundry views its level,
 *     and the menu is there again, its own.
 * Restored: the placed tokens, the level, the pause, the settings, the selection, the view.
 */
import { FREE_SQUARE, PICK, PICK_RIGHT, PLACE, PRESS, PROBE, READ, UNPROBE } from "../lib/menu-stack-page.mjs";

const SETTINGS = { menuPortraits: true, stackUnfold: false, actorMenuGesture: "right" };

export default {
  name: "menu — a right-click on a portrait after a pan, on a creature the selected one cannot see, on another level (MNU-112)",

  async run(ctx) {
    await ctx.scene();
    const script = async (code, args={}) => (await ctx.call("run-script", { code: `const A = ${JSON.stringify(args)};\n${code}`, waitMs: 30000 }))?.result;
    const me = await ctx.token("Guerrier");
    const actorId = await script(`return canvas.tokens.placeables.find(t => (t.actor?.type === "npc") && (t.document.disposition === -1) && game.actors.has(t.document.actorId))?.document.actorId ?? null;`);
    if ( !me || !actorId ) throw new Error("the scene needs the Fighter and a hostile creature of a world actor");
    const spot = await script(FREE_SQUARE, { near: me.id });
    if ( !spot ) throw new Error("no free square near the Fighter");
    const placed = [];
    const before = {};
    for ( const [key, value] of Object.entries(SETTINGS) ) before[key] = (await ctx.engine("setting", { key, value })).before;
    const paused = await script("const was = game.paused; if ( was ) game.togglePause(false, { broadcast: true }); return was;");
    const view = await script("return { x: canvas.stage.pivot.x, y: canvas.stage.pivot.y, scale: canvas.stage.scale.x, level: canvas.level.id, visible: canvas.level.toObject().visibility };");
    let levelId = null;
    ctx.restore(async () => {
      await script(UNPROBE);
      await script(`await canvas.scene.deleteEmbeddedDocuments("Token", A.ids.filter(id => canvas.scene.tokens.has(id)));
        if ( canvas.level.id !== A.view.level ) await canvas.scene.view({ level: A.view.level });
        await canvas.scene.levels.get(A.view.level).update({ visibility: A.view.visible });
        if ( A.level ) await canvas.scene.levels.get(A.level)?.delete();
        await new Promise(r => setTimeout(r, 2500));
        canvas.pan(A.view);
        return true;`, { ids: placed, level: levelId, view });
      for ( const [key, value] of Object.entries(before) ) await ctx.engine("setting", { key, value });
      if ( paused ) await script("game.togglePause(true, { broadcast: true }); return true;");
    });
    const labels = r => r.portraits.map(p => `${p.label}${p.pressed ? "*" : ""}`).join("|");
    const state = r => JSON.stringify([r.about, r.controlled, labels(r)]);
    await script(PROBE);
    const sight = { enabled: true, range: 60, angle: 360, visionMode: "basic" };
    const [low, high] = await script(PLACE, { actorId, tokens: [
      { x: spot.x, y: spot.y, elevation: 0, name: "Stack low", sight }, { x: spot.x, y: spot.y, elevation: 20, name: "Stack high", sight }] });
    placed.push(low.id, high.id);
    const isMenuOf = (r, t) => (r.controlled.join() === t.id) && (r.about === `${t.id}/${t.id}`);
    const both = r => (r.portraits.length === 2);

    // 1. The map moves under the menu.
    const first = await script(PRESS, { point: spot.center });
    ctx.expect(both(first) && !first.controlled.length, `two portraits, nothing selected (${state(first)})`);
    await script(`await canvas.animatePan({ x: canvas.stage.pivot.x + 320, y: canvas.stage.pivot.y + 180, scale: canvas.stage.scale.x * 0.7, duration: 0 }); await new Promise(r => setTimeout(r, 400)); return true;`);
    let r = await script(PICK_RIGHT, { pick: 1 });
    ctx.expect(isMenuOf(r, low) && both(r), `1. after a pan and a zoom, right-click on the lower one's: selected, two portraits (${state(r)})`);
    r = await script(PICK_RIGHT, { pick: 1 });
    ctx.expect(isMenuOf(r, high) && both(r), `1. then on the flyer's: selected, two portraits (${state(r)})`);

    // 2. The selected creature sees nothing.
    await script(`for ( const s of ["blinded", "deafened"] ) await canvas.scene.tokens.get(A.id).actor.toggleStatusEffect(s, { active: true }); await new Promise(r => setTimeout(r, 800)); return true;`, { id: low.id });
    await script(PRESS, { point: spot.center });
    r = await script(PICK_RIGHT, { pick: 1 });
    const shown = await script(`return { seen: canvas.tokens.get(A.id).visible, vision: canvas.scene.tokenVision };`, { id: high.id });
    ctx.log(`the Blinded one selected: the flyer is ${shown.seen ? "still shown" : "no longer shown"} (scene with token vision: ${shown.vision})`);
    ctx.expect(!shown.seen, "2. the case is real: the flyer is no longer shown on the scene");
    ctx.expect(isMenuOf(r, low) && both(r), `2. the Blinded one selected, two portraits (${state(r)})`);
    r = await script(PICK, { pick: 1 });
    ctx.expect((r.about === `${high.id}/${low.id}`) && both(r), `2. left click on the flyer's: the menu is about it (${state(r)})`);
    r = await script(PICK_RIGHT, { pick: r.portraits.findIndex(p => p.label === "Stack high") });
    ctx.expect(isMenuOf(r, high) && both(r), `2. right-click on the flyer's: it is selected (${state(r)})`);
    await script(`document.querySelector(".dnd5e-combat-menu")?.remove(); canvas.tokens.releaseAll(); for ( const s of ["blinded", "deafened"] ) await canvas.scene.tokens.get(A.id).actor.toggleStatusEffect(s, { active: false }); return true;`, { id: low.id });

    // 3. Another level.
    levelId = await script(`const base = canvas.level.id;
      const [made] = await canvas.scene.createEmbeddedDocuments("Level", [{ name: "DAS stack level", elevation: { bottom: 40, top: 60 }, visibility: { levels: [base] } }]);
      await canvas.scene.levels.get(base).update({ "visibility.levels": [...(canvas.level.toObject().visibility?.levels ?? []), made.id] });
      await new Promise(r => setTimeout(r, 2500));
      await canvas.scene.tokens.get(A.id).update({ level: made.id, elevation: 40 }, { animate: false });
      await new Promise(r => setTimeout(r, 1500));
      return made.id;`, { id: high.id });
    r = await script(PRESS, { point: spot.center });
    const other = r.portraits.findIndex(p => p.label === "Stack high");
    if ( !ctx.expect(both(r) && (other >= 0), `3. the flyer on another level shown from here: two portraits (${state(r)})`) ) return;
    await script(PICK_RIGHT, { pick: other });
    r = await script(`${READ} for ( let i = 0; (i < 40) && !((canvas.level.id === A.level) && canvas.ready); i++ ) await pause(250); await pause(1500); return { level: canvas.level.id, ...READ() };`, { level: levelId });
    ctx.expect((r.level === levelId) && isMenuOf(r, high) && both(r), `3. right-click on the flyer's: its level is viewed, it is selected, the menu is its own, two portraits (${state(r)}, level ${r.level === levelId})`);
  }
};
