/**
 * Spec MENU.md MNU-101 to MNU-109: the portraits of stacked elements never tell a player more than their scene does. On a real player
 * client (« claude player », the Wizard in hand), real pointer events; the GM places two creatures on one square in the Wizard's sight.
 *  1. both seen: two portraits; the one whose name Foundry shows is named, the other is « Creature »; the second portrait turns the menu
 *     to the other creature, the Wizard still in hand;
 *  2. the one below hidden, then invisible, then on another level: no portrait at all, the menu of a creature alone;
 *  3. a door's icon over a creature: two portraits; the same door made secret: none, and no door;
 *  4. the player's own setting off: no portrait.
 * Restored: the placed tokens, door and level, the pause, the player's settings and selection.
 */
import { FREE_SQUARE, PICK, PLACE, PRESS, PROBE, UNPROBE } from "../lib/menu-stack-page.mjs";

const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

/** Player page: views the scene, sets this user's settings, returns the previous ones. */
const SETUP = `
if ( canvas.scene?.id !== A.scene ) { await game.scenes.get(A.scene)?.view(); await new Promise(r => setTimeout(r, 3000)); }
const before = {};
for ( const [key, value] of Object.entries(A.settings) ) {
  before[key] = game.settings.get("dnd5e-combat", key);
  await game.settings.set("dnd5e-combat", key, value);
}
return { gm: game.user.isGM, own: !!canvas.tokens.get(A.mage)?.isOwner, before, creature: game.i18n.localize("DND5ECOMBAT.Menu.Creature") };`;

export default {
  name: "menu — stacked elements, one portrait each: a player sees only what the scene shows them (MNU-101 to MNU-109)",
  players: true,

  async run(ctx) {
    const { sceneId } = await ctx.scene();
    const script = async (code, args={}) => (await ctx.call("run-script", { code: `const A = ${JSON.stringify(args)};\n${code}`, waitMs: 30000 }))?.result;
    const player = (code, args={}) => ctx.asPlayer(`const A = args;\n${code}`, { scene: sceneId, ...args });
    const mage = await ctx.token("Magicien");
    const actorId = await script(`return canvas.tokens.placeables.find(t => (t.actor?.type === "npc") && (t.document.disposition === -1) && game.actors.has(t.document.actorId))?.document.actorId ?? null;`);
    if ( !mage || !actorId ) throw new Error("the scene needs the Wizard and a hostile creature of a world actor");
    const spot = await script(FREE_SQUARE, { near: mage.id });
    if ( !spot ) throw new Error("no free square near the Wizard");
    const placed = [];
    const paused = await script("const was = game.paused; if ( was ) game.togglePause(false, { broadcast: true }); return was;");
    ctx.restore(async () => {
      await script(`await canvas.scene.deleteEmbeddedDocuments("Token", A.ids.filter(id => canvas.scene.tokens.has(id))); return true;`, { ids: placed });
      if ( paused ) await script("game.togglePause(true, { broadcast: true }); return true;");
    });
    const setup = await player(SETUP, { mage: mage.id, settings: { menuPortraits: true, actorMenuGesture: "right" } });
    ctx.restorePlayer(`const A = args; ${UNPROBE.replace("return true;", "")}
      for ( const [key, value] of Object.entries(A.before) ) await game.settings.set("dnd5e-combat", key, value); return true;`, { before: setup.before });
    if ( !ctx.expect(!setup.gm && setup.own, "a player who owns the Wizard") ) return;
    await player(PROBE);

    const [low, high] = await script(PLACE, { actorId, tokens: [
      { x: spot.x, y: spot.y, elevation: 0, name: "Secret name", displayName: 0 },
      { x: spot.x, y: spot.y, elevation: 20, name: "Known name", displayName: 30 }] });
    placed.push(low.id, high.id);
    await pause(800);
    const press = (args={}) => player(PRESS, { point: spot.center, hold: [mage.id], watch: [low.id, high.id], ...args });
    const update = async (id, data) => { await script("await canvas.scene.tokens.get(A.id).update(A.data); return true;", { id, data }); await pause(1200); };
    const alone = (r, what) => ctx.expect((r.shown.join() === high.id) && r.menu && !r.portraits.length && (r.name === null) && (r.about === `${high.id}/${mage.id}`),
      `${what}: no portrait, the menu of the creature alone (${JSON.stringify({ shown: r.shown.length, portraits: r.portraits, about: r.about })})`);

    // 1. Both seen.
    let r = await press();
    ctx.expect((r.shown.length === 2) && (r.hover === high.id) && (r.about === `${high.id}/${mage.id}`), `both seen, the menu on the one on top (${JSON.stringify({ shown: r.shown.length, about: r.about })})`);
    ctx.expect((r.portraits.map(p => p.label).join("|") === `Known name|${setup.creature}`) && r.portraits.every(p => p.img === high.img), `two portraits, the hidden name is « ${setup.creature} » (${JSON.stringify(r.portraits)})`);
    r = await player(PICK, { pick: 1 });
    ctx.expect((r.about === `${low.id}/${mage.id}`) && (r.name === setup.creature) && (r.controlled.join() === mage.id), `the second portrait: the other creature's menu, the Wizard still in hand (${JSON.stringify([r.about, r.name, r.controlled])})`);

    // 2. The one below out of the player's sight.
    await update(low.id, { hidden: true });
    alone(await press(), "the one below hidden by the GM");
    await update(low.id, { hidden: false });
    r = await press();
    ctx.expect(r.portraits.length === 2, `shown again: two portraits (${r.portraits.length})`);
    const invisible = active => script(`await canvas.scene.tokens.get(A.id).actor.toggleStatusEffect("invisible", { active: A.active }); return true;`, { id: low.id, active });
    await invisible(true);
    await pause(1200);
    alone(await press(), "the one below invisible");
    await invisible(false);
    await pause(1200);
    const level = await script(`const [made] = await canvas.scene.createEmbeddedDocuments("Level", [{ name: "DAS stack level", elevation: { bottom: 500, top: 520 } }]);
      await new Promise(r => setTimeout(r, 2500)); return { id: made.id, was: canvas.scene.tokens.get(A.id)._source.level };`, { id: low.id });
    ctx.restore(() => script(`await canvas.scene.levels.get(A.id)?.delete(); await new Promise(r => setTimeout(r, 2500)); return true;`, { id: level.id }));
    await update(low.id, { level: level.id });
    await pause(1500);
    alone(await press(), "the one below on another level");
    await script("await canvas.scene.deleteEmbeddedDocuments(\"Token\", [A.id]); return true;", { id: low.id });

    // 3. A door's icon over the creature left, then the same door secret.
    const c = spot.center;
    const created = await ctx.call("create-walls", { walls: [{ c: [c.x, c.y - (spot.size / 2), c.x, c.y + (spot.size / 2)], preset: "door" }] });
    const wallId = created?.walls?.[0]?.id ?? created?.walls?.[0]?._id ?? null;
    if ( !wallId ) throw new Error(`door not created (${JSON.stringify(created).slice(0, 200)})`);
    ctx.restore(() => ctx.call("delete-scene-object", { type: "Wall", objectId: wallId }));
    await pause(1200);
    r = await press();
    ctx.expect((r.door === wallId) && (r.shown.join() === high.id) && (r.portraits.map(p => p.kind).join() === "door,token"), `a door's icon over the creature: both (${JSON.stringify([r.door, r.shown.length, r.portraits.map(p => p.kind), r.about])})`);
    await ctx.call("update-scene-object", { type: "Wall", objectId: wallId, data: { door: 2 } });
    await pause(1200);
    alone(await press(), "the same door made secret");
    await ctx.call("update-scene-object", { type: "Wall", objectId: wallId, data: { door: 1 } });
    await pause(1200);

    // 4. The player's own setting.
    await player(SETUP, { mage: mage.id, settings: { menuPortraits: false } });
    r = await press();
    ctx.expect((r.about === `${wallId}/${mage.id}`) && !r.portraits.length && (r.name === null), `the player's setting off: the door's menu as before (${r.about}, ${r.portraits.length})`);
  }
};
