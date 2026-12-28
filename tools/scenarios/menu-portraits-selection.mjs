/**
 * Spec MENU.md MNU-112: a right-click on a portrait of the context menu selects its creature. Real pointer events, on both clients.
 *  GM: 1. nothing selected, a creature 20 ft above another: a right-click on the lower one's portrait selects it alone, the menu stays at
 *         the same place and becomes its own; the flyer keeps its portrait; a right-click there selects the flyer instead;
 *      2. the Fighter in hand: he is no longer selected, the creature acts; the left click still selects nothing;
 *      3. a door's portrait: nothing changes.
 *  Player (the Wizard in hand, over a creature): 4. on the creature's portrait, not theirs: nothing changes, the tooltip is its name
 *         alone; 5. on the Wizard's: the Wizard is selected, the menu is the Wizard's own.
 * Restored: the placed tokens and door, the pause, the settings, the selection.
 */
import { FREE_SQUARE, PICK, PICK_RIGHT, PLACE, PRESS, PROBE, UNPROBE } from "../lib/menu-stack-page.mjs";

const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const SETTINGS = { menuPortraits: true, stackUnfold: false, actorMenuGesture: "right" };

/** Player page: views the scene, sets this user's settings, returns the previous ones. */
const SETUP = `
if ( canvas.scene?.id !== A.scene ) { await game.scenes.get(A.scene)?.view(); await new Promise(r => setTimeout(r, 3000)); }
const before = {};
for ( const [key, value] of Object.entries(A.settings) ) {
  before[key] = game.settings.get("dnd5e-combat", key);
  await game.settings.set("dnd5e-combat", key, value);
}
return { gm: game.user.isGM, own: !!canvas.tokens.get(A.mage)?.isOwner, before };`;

export default {
  name: "menu — a right-click on a portrait selects its creature (MNU-112)",
  players: true,

  async run(ctx) {
    const { sceneId } = await ctx.scene();
    const script = async (code, args={}) => (await ctx.call("run-script", { code: `const A = ${JSON.stringify(args)};\n${code}`, waitMs: 30000 }))?.result;
    const player = (code, args={}) => ctx.asPlayer(`const A = args;\n${code}`, { scene: sceneId, ...args });
    const me = await ctx.token("Guerrier");
    const mage = await ctx.token("Magicien");
    const actorId = await script(`return canvas.tokens.placeables.find(t => (t.actor?.type === "npc") && (t.document.disposition === -1) && game.actors.has(t.document.actorId))?.document.actorId ?? null;`);
    if ( !me || !mage || !actorId ) throw new Error("the scene needs the Fighter, the Wizard and a hostile creature of a world actor");
    const spot = await script(FREE_SQUARE, { near: me.id });
    if ( !spot ) throw new Error("no free square near the Fighter");
    const placed = [];
    const before = {};
    for ( const [key, value] of Object.entries(SETTINGS) ) before[key] = (await ctx.engine("setting", { key, value })).before;
    const paused = await script("const was = game.paused; if ( was ) game.togglePause(false, { broadcast: true }); return was;");
    ctx.restore(async () => {
      await script(UNPROBE);
      await script(`await canvas.scene.deleteEmbeddedDocuments("Token", A.ids.filter(id => canvas.scene.tokens.has(id))); return true;`, { ids: placed });
      for ( const [key, value] of Object.entries(before) ) await ctx.engine("setting", { key, value });
      if ( paused ) await script("game.togglePause(true, { broadcast: true }); return true;");
    });
    const labels = r => r.portraits.map(p => `${p.label}${p.pressed ? "*" : ""}`).join("|");
    const state = r => JSON.stringify([r.about, r.controlled, labels(r)]);
    await script(PROBE);

    // 1. The GM, nothing selected.
    const [low, high] = await script(PLACE, { actorId, tokens: [
      { x: spot.x, y: spot.y, elevation: 0, name: "Stack low" }, { x: spot.x, y: spot.y, elevation: 20, name: "Stack high" }] });
    placed.push(low.id, high.id);
    const first = await script(PRESS, { point: spot.center });
    ctx.expect((labels(first) === "Stack high*|Stack low") && !first.controlled.length, `the flyer's menu, two portraits, nothing selected (${state(first)})`);
    let r = await script(PICK_RIGHT, { pick: 1 });
    ctx.expect(r.controlled.join() === low.id, `right-click on the lower one's portrait: it is the only one selected (${state(r)})`);
    ctx.expect((r.about === `${low.id}/${low.id}`) && (r.name === "Stack low") && (labels(r) === "Stack low*|Stack high"), `... the menu is its own, the flyer keeps its portrait (${state(r)}, ${r.name})`);
    ctx.expect((r.left === first.left) && (r.top === first.top), `... at the same place (${first.left},${first.top} → ${r.left},${r.top})`);
    ctx.expect(r.stopped && !r.hud, `... no menu of the browser, no Token HUD (${JSON.stringify([r.stopped, r.hud])})`);
    ctx.expect(/^Stack low<br>./.test(r.tooltip ?? ""), `... the tooltip had a second line (${r.tooltip})`);
    r = await script(PICK_RIGHT, { pick: 1 });
    ctx.expect((r.controlled.join() === high.id) && (r.about === `${high.id}/${high.id}`), `right-click on the flyer's: the flyer replaces it (${state(r)})`);

    // 2. The Fighter in hand.
    await script(PRESS, { point: spot.center, hold: [me.id] });
    r = await script(PICK, { pick: 1 });
    ctx.expect((r.controlled.join() === me.id) && (r.about === `${low.id}/${me.id}`), `the Fighter in hand, left click: he stays the one selected (${state(r)})`);
    r = await script(PICK_RIGHT, { pick: 1 });
    ctx.expect((r.controlled.join() === low.id) && (r.about === `${low.id}/${low.id}`), `right-click on the portrait already chosen: that creature replaces the Fighter (${state(r)})`);

    // 3. A door's portrait.
    const c = spot.center;
    const created = await ctx.call("create-walls", { walls: [{ c: [c.x, c.y - (spot.size / 2), c.x, c.y + (spot.size / 2)], preset: "door" }] });
    const wallId = created?.walls?.[0]?.id ?? created?.walls?.[0]?._id ?? null;
    if ( !wallId ) throw new Error(`door not created (${JSON.stringify(created).slice(0, 200)})`);
    const dropDoor = () => script(`await canvas.scene.walls.get(A.id)?.delete(); return true;`, { id: wallId });
    ctx.restore(dropDoor);
    await pause(800);
    const held = await script(PRESS, { point: spot.center, hold: [me.id] });
    const n = held.portraits.findIndex(p => p.kind === "door");
    r = await script(PICK_RIGHT, { pick: n });
    ctx.expect((n >= 0) && r.stopped && (state(r) === state(held)), `right-click on a door's portrait: nothing changes (${state(held)} → ${state(r)})`);
    await dropDoor();
    await script(`document.querySelector(".dnd5e-combat-menu")?.remove(); canvas.tokens.releaseAll(); return true;`);

    // 4 and 5. A player.
    const setup = await player(SETUP, { mage: mage.id, settings: SETTINGS });
    ctx.restorePlayer(`const A = args; ${UNPROBE.replace("return true;", "")}
      for ( const [key, value] of Object.entries(A.before) ) await game.settings.set("dnd5e-combat", key, value); return true;`, { before: setup.before });
    if ( !ctx.expect(!setup.gm && setup.own, "a player who owns the Wizard") ) return;
    await player(PROBE);
    const own = await script(`const t = canvas.tokens.get(A.id); return { x: t.document.x, y: t.document.y, elevation: t.document.elevation, center: { x: t.center.x, y: t.center.y } };`, { id: mage.id });
    const [above] = await script(PLACE, { actorId, tokens: [{ x: own.x, y: own.y, elevation: own.elevation + 10, name: "Stack above", displayName: 50 }] });
    placed.push(above.id);
    await pause(800);
    const seen = await player(PRESS, { point: own.center, hold: [mage.id], watch: [above.id] });
    const theirs = seen.portraits.findIndex(p => p.label === "Stack above");
    ctx.expect((seen.portraits.length === 2) && (theirs >= 0), `the player sees two portraits (${state(seen)}, shown ${seen.shown.length})`);
    r = await player(PICK_RIGHT, { pick: theirs });
    ctx.expect(r.stopped && (state(r) === state(seen)) && (r.tooltip === "Stack above"), `right-click on a creature that is not theirs: nothing changes, nothing said (${state(seen)} → ${state(r)}, « ${r.tooltip} »)`);
    r = await player(PICK_RIGHT, { pick: 1 - theirs });
    ctx.expect((r.controlled.join() === mage.id) && (!r.menu || (r.about === `${mage.id}/${mage.id}`)), `right-click on the Wizard's: selected, the menu is the Wizard's own (${state(r)})`);
  }
};
