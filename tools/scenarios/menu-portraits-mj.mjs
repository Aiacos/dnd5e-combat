/**
 * Spec MENU.md MNU-101 to MNU-108: several elements under the pointer, one portrait each on the left of the context menu — the GM's side.
 * Real pointer events on the board; the creatures and the door are placed for the scenario; a probe neighbour adds to every menu an entry
 * that says what it is about and who acts.
 *  1. nothing selected, a creature 20 ft above another: the press is taken, two portraits with the token's image and an accessible name,
 *     the hovered one first and framed, the menu's first line names it; the second portrait turns the same menu, at the same place, to the
 *     other creature: nothing selected, no Token HUD; back to the first;
 *  2. a token in hand: the same, the acting token stays the one in hand and the only one selected;
 *  3. one creature alone: no portrait, no first line;
 *  4. the setting off: the menu of the creature on top, no portrait, the same entries;
 *  5. close to the window's left edge: the portraits stay in the window; nine creatures: the column scrolls instead of growing;
 *  6. a creature deleted while the menu is open: its portrait does nothing but leave, the menu stays on the other one;
 *  7. a door's icon over a creature: the door first, then the creature, whose portrait opens its menu; an open door, with nothing to
 *     offer the GM: the press opens the creature's menu; that same door with the setting off: Foundry's click;
 *  8. one's own token with nothing to offer over a creature: the press opens the creature's menu; with the setting off, no menu.
 * Restored: the placed tokens and door, the setting, the gesture, the probe, the selection.
 */
import { FREE_SQUARE, PICK, PLACE, PRESS, PROBE, UNPROBE } from "../lib/menu-stack-page.mjs";

const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  name: "menu — stacked elements, one portrait each: the GM's side (MNU-101 to MNU-108)",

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
    for ( const [key, value] of [["menuPortraits", true], ["stackUnfold", false], ["actorMenuGesture", "right"]] ) before[key] = (await ctx.engine("setting", { key, value })).before;
    ctx.restore(async () => {
      await script(UNPROBE);
      await script(`await canvas.scene.deleteEmbeddedDocuments("Token", A.ids.filter(id => canvas.scene.tokens.has(id))); return true;`, { ids: placed });
      for ( const [key, value] of Object.entries(before) ) await ctx.engine("setting", { key, value });
    });
    const place = async tokens => {
      const made = await script(PLACE, { actorId, tokens });
      placed.push(...made.map(t => t.id));
      return made;
    };
    const remove = ids => script(`await canvas.scene.deleteEmbeddedDocuments("Token", A.ids); return true;`, { ids });
    const press = (args={}) => script(PRESS, { point: spot.center, ...args });
    const pick = n => script(PICK, { pick: n });
    const setting = value => ctx.engine("setting", { key: "menuPortraits", value });
    const names = r => JSON.stringify(r.portraits.map(p => `${p.label}${p.pressed ? "*" : ""}`));
    await script(PROBE);

    // 1. Nothing selected, a flyer over a creature.
    const [low, high] = await place([{ x: spot.x, y: spot.y, elevation: 0, name: "Stack low" }, { x: spot.x, y: spot.y, elevation: 20, name: "Stack high" }]);
    ctx.expect((low.elevation === 0) && (high.elevation === 20), `two creatures on one square, 0 and 20 ft (${low.elevation}, ${high.elevation})`);
    let r = await press();
    const first = r;
    ctx.expect(r.taken && (r.hover === high.id) && r.menu && (r.about === `${high.id}/none`), `the press is taken, the menu is the hovered creature's (${JSON.stringify({ taken: r.taken, hover: r.hover, about: r.about })})`);
    ctx.expect((names(r) === '["Stack high*","Stack low"]') && (r.name === "Stack high") && !!r.group, `two portraits, the hovered one first and framed, named by the first line (${names(r)}, ${r.name})`);
    ctx.expect(r.portraits.every(p => (p.kind === "token") && (p.img === high.img)), `the portraits show the token's image (${JSON.stringify(r.portraits.map(p => p.img))})`);
    ctx.expect(r.strip.right <= r.left, `the column is on the left of the menu (${r.strip.right} ≤ ${r.left})`);
    r = await pick(1);
    ctx.expect((r.about === `${low.id}/none`) && (r.name === "Stack low") && (names(r) === '["Stack high","Stack low*"]'), `the second portrait: the menu of the creature below (${r.about}, ${names(r)})`);
    ctx.expect((r.left === first.left) && (r.top === first.top), `... at the same place (${first.left},${first.top} → ${r.left},${r.top})`);
    ctx.expect(!r.controlled.length && !r.hud, `... nothing selected, no Token HUD (${JSON.stringify([r.controlled, r.hud])})`);
    r = await pick(0);
    ctx.expect(r.about === `${high.id}/none`, `back to the first (${r.about})`);

    // 2. A token in hand.
    r = await press({ hold: [me.id] });
    ctx.expect((r.about === `${high.id}/${me.id}`) && (r.portraits.length === 2), `the Fighter in hand: the menu on the creature on top, two portraits (${r.about})`);
    r = await pick(1);
    ctx.expect((r.about === `${low.id}/${me.id}`) && (r.controlled.join() === me.id), `the second portrait: the Fighter still acts, alone selected (${r.about}, ${r.controlled})`);

    // 4. The setting off (before 3, both creatures still there).
    await setting(false);
    r = await press();
    ctx.expect(r.menu && !r.portraits.length && (r.name === null) && (JSON.stringify(r.labels) === JSON.stringify(first.labels)), `setting off: the top creature's menu, same entries, no portrait (${JSON.stringify(r.labels)})`);
    await setting(true);

    // 5. The window's left edge, a tall stack.
    r = await press({ edge: true });
    ctx.expect((r.at.x < 40) && r.strip && (r.strip.left >= 0) && (r.strip.right <= r.left), `click at ${Math.round(r.at.x)} px: the column stays in the window (${JSON.stringify(r.strip)})`);
    const many = await place(Array.from({ length: 7 }, (_, i) => ({ x: spot.x, y: spot.y, elevation: 0, sort: -10 - i, name: `Stack ${i}` })));
    r = await press();
    ctx.expect((r.portraits.length === 9) && r.strip.scrolls && (r.strip.height <= 290), `nine creatures: nine portraits, the column scrolls (${JSON.stringify(r.strip)})`);
    ctx.expect(names(r) === '["Stack high*","Stack low","Stack 0","Stack 1","Stack 2","Stack 3","Stack 4","Stack 5","Stack 6"]', `the hovered one, then by elevation, then by sort (${names(r)})`);
    await remove(many.map(t => t.id));

    // 6. Gone while the menu is open; 3. one creature alone.
    r = await press();
    await remove([low.id]);
    await pause(400);
    r = await pick(1);
    ctx.expect(r.menu && (r.about === `${high.id}/none`) && !r.portraits.length, `the creature below deleted meanwhile: its portrait leaves, the menu stays (${r.about}, ${names(r)})`);
    r = await press();
    ctx.expect(r.menu && !r.portraits.length && (r.name === null) && (r.about === `${high.id}/none`), `one creature alone: no portrait, no first line (${names(r)}, ${r.name})`);

    // 7. A door's icon over the creature.
    const c = spot.center;
    const created = await ctx.call("create-walls", { walls: [{ c: [c.x, c.y - (spot.size / 2), c.x, c.y + (spot.size / 2)], preset: "door" }] });
    const wallId = created?.walls?.[0]?.id ?? created?.walls?.[0]?._id ?? null;
    if ( !wallId ) throw new Error(`door not created (${JSON.stringify(created).slice(0, 200)})`);
    ctx.restore(() => ctx.call("delete-scene-object", { type: "Wall", objectId: wallId }));
    await pause(800);
    r = await press();
    ctx.expect((r.door === wallId) && r.taken && (r.about === `${wallId}/none`) && (r.portraits.map(p => p.kind).join() === "door,token"), `a door's icon over the creature: the door, then the creature (${JSON.stringify([r.door, r.about, r.portraits.map(p => p.kind)])})`);
    ctx.expect(/door-closed/.test(r.portraits[0]?.icon ?? "") && (r.name === r.portraits[0]?.label), `the door's portrait is a closed door's icon (${r.portraits[0]?.icon}, ${r.name})`);
    r = await pick(1);
    ctx.expect((r.about === `${high.id}/none`) && !r.controlled.length, `the creature's portrait: its menu (${r.about})`);
    r = await press({ hold: [me.id] });
    ctx.expect((r.about === `${wallId}/${me.id}`) && (r.portraits.map(p => p.kind).join() === "door,token"), `the Fighter in hand: the same two (${r.about})`);
    // The open door, no probe on doors: nothing to offer the GM.
    await ctx.call("update-scene-object", { type: "Wall", objectId: wallId, data: { ds: 1 } });
    await script(`const id = window.dasStackHooks.pop()[1]; Hooks.off("dnd5e-combat.doorMenu", id);
      window.dasStackHooks.push(["dnd5e-combat.doorMenu", Hooks.on("dnd5e-combat.doorMenu", entries => { entries.length = 0; })]); return true;`);
    await pause(400);
    r = await press();
    ctx.expect(r.taken && (r.door === wallId) && (r.about === `${high.id}/none`), `an open door with nothing to offer: the menu of the creature below (${JSON.stringify([r.taken, r.door, r.about])})`);
    await setting(false);
    r = await press();
    ctx.expect(!r.taken && !r.menu, `the same with the setting off: Foundry's click (${JSON.stringify([r.taken, r.menu])})`);
    await setting(true);
    await ctx.call("update-scene-object", { type: "Wall", objectId: wallId, data: { ds: 0 } });

    // 8. One's own token, with nothing to offer, over the creature.
    const own = await script(`const t = canvas.tokens.get(A.id); return { x: t.document.x, y: t.document.y, sort: t.document.sort, elevation: t.document.elevation, center: { x: t.center.x, y: t.center.y } };`, { id: me.id });
    const [under] = await place([{ x: own.x, y: own.y, elevation: own.elevation, sort: own.sort - 5, name: "Stack under" }]);
    await script(PROBE, { quiet: me.id });
    r = await press({ point: own.center, hold: [me.id] });
    ctx.expect((r.hover === me.id) && r.taken && (r.about === `${under.id}/${me.id}`) && (r.controlled.join() === me.id) && !r.hud, `one's own token with no entry over a creature: the creature's menu (${JSON.stringify([r.hover === me.id, r.taken, r.about, r.hud])})`);
    await setting(false);
    r = await press({ point: own.center, hold: [me.id] });
    ctx.expect(!r.menu && !r.taken, `the same with the setting off: no menu, Foundry's click (${JSON.stringify([r.menu, r.taken, r.hud])})`);
  }
};
