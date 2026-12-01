/**
 * Combat UI §81 (user's request, 2026-12-01): the same object may sit in several weapon sets (the spear in set 1 and set 3);
 * inside one set it is in one hand only. Played only when Combat UI is active, on the « Arène de test », the Guerrier's Bar (his
 * token controlled by the GM), through the weapon sets window (`api.bar.openWeaponConfig`).
 *  1. The spear dragged from the pool onto set 3: it is in set 2 AND set 3 (a copy); the pool tells « 2 3 ».
 *  2. A slot dragged onto a slot of another set moves: the flail from set 3's off hand to set 2's off hand empties set 3's off hand.
 *  3. A refused move (off hand behind the two-handed greatsword) leaves the object where it was.
 *  4. Switching from set 2 to set 3, which share the spear: the spear stays equipped and is never sent to the server.
 *  5. A slot dropped on the pool empties that slot only: the spear stays in the other set.
 * Drag events are dispatched in the GM page with one shared DataTransfer, on the elements under the slots' centres (the bench has
 * no real mouse). Restored: the Guerrier's layout flag, his equipped weapons, the client setting `weaponSets`, the token's control.
 */
const UI_ID = "darsh-dnd-ui";

export default {
  name: "Combat UI weapon sets: the same object in several sets, slot-to-slot moves, shared objects stay equipped (Combat UI §81)",

  async run(ctx) {
    const { tokens } = await ctx.scene();
    if ( !tokens.some(t => t.name === "Guerrier") ) { ctx.log("Guerrier missing: not applicable"); return; }
    const script = async (code, args={}) => (await ctx.call("run-script", { code: `const A = ${JSON.stringify(args)};\n${code}` }))?.result;
    if ( !(await script(`return !!game.modules.get("${UI_ID}")?.active;`)) ) { ctx.log("Combat UI not active: not applicable"); return; }
    const fighter = await ctx.token("Guerrier");

    // What is restored: the layout flag, the equipped state of every item, the client's number of sets.
    const saved = await script(`
      const actor = canvas.tokens.get(A.id)?.actor;
      return { actorId: actor.id, layout: actor.getFlag("${UI_ID}", "layout") ?? null, sets: game.settings.get("${UI_ID}", "weaponSets"),
        equipped: actor.items.filter(i => "equipped" in (i.system ?? {})).map(i => ({ _id: i.id, "system.equipped": !!i.system.equipped })) };`,
    { id: fighter.id });
    ctx.restore(() => script(`
      const actor = game.actors.get(A.saved.actorId);
      await foundry.applications.instances.get("ddu-weapon-sets")?.close();
      if ( A.saved.layout ) await actor.setFlag("${UI_ID}", "layout", A.saved.layout);
      await actor.updateEmbeddedDocuments("Item", A.saved.equipped);
      await game.settings.set("${UI_ID}", "weaponSets", A.saved.sets);
      canvas.tokens.releaseAll();
      return true;`, { saved }));

    // The Guerrier's Bar, three sets, a known start: set 1 the greatsword (two-handed), set 2 the spear, set 3 empty.
    const ready = await script(`
      const pause = ms => new Promise(r => setTimeout(r, ms));
      await game.settings.set("${UI_ID}", "weaponSets", 3);
      canvas.tokens.releaseAll();
      canvas.tokens.get(A.id)?.control({ releaseOthers: true });
      const actor = canvas.tokens.get(A.id).actor;
      const bar = game.modules.get("${UI_ID}").api.bar;
      for ( const end = Date.now() + 10000; Date.now() < end; await pause(200) ) if ( bar?.actor?.id === actor.id && bar.layout ) break;
      if ( bar?.actor?.id !== actor.id ) return null;
      const id = n => actor.items.getName(n)?.id;
      const need = ["Épée à deux mains", "Lance", "Fléau d'armes"].map(id);
      if ( need.some(x => !x) ) return { missing: true };
      for ( const [s, h] of [[0, 1], [0, 0], [1, 1], [1, 0], [2, 1], [2, 0]] ) await bar.setWeaponSlot(s, h, null);
      await bar.setWeaponSlot(0, 0, "Item." + need[0]);
      await bar.setWeaponSlot(1, 0, "Item." + need[1]);
      await bar.selectWeaponSet(1);
      bar.openWeaponConfig();
      for ( const end = Date.now() + 5000; Date.now() < end; await pause(100) ) if ( document.getElementById("ddu-weapon-sets") ) break;
      const app = foundry.applications.instances.get("ddu-weapon-sets");
      app?.setPosition({ left: 20, top: 20 });
      await pause(400);
      return { ok: !!app, ids: need };`, { id: fighter.id });
    ctx.expect(!!ready?.ok, `the Guerrier's Bar and the weapon sets window are open (${JSON.stringify(ready)})`);
    if ( !ready?.ok ) return;
    const [greatsword, spear, flail] = ready.ids;

    /** Drags `from` (selector in the window) onto `to`, then returns the sets (item ids), the set in hand and what is equipped. */
    const drag = (from, to, extra={}) => script(`
      const pause = ms => new Promise(r => setTimeout(r, ms));
      const win = () => document.getElementById("ddu-weapon-sets");
      const src = win().querySelector(A.from), dst = win().querySelector(A.to);
      if ( !src || !dst ) return { error: "element missing", src: !!src, dst: !!dst };
      const dt = new DataTransfer();
      const o = { bubbles: true, cancelable: true, dataTransfer: dt };
      const rs = src.getBoundingClientRect(), rd = dst.getBoundingClientRect();
      src.dispatchEvent(new DragEvent("dragstart", { ...o, clientX: rs.x + 4, clientY: rs.y + 4 }));
      const at = document.elementFromPoint(rd.x + rd.width / 2, rd.y + rd.height / 2) ?? dst;
      at.dispatchEvent(new DragEvent("dragover", { ...o, clientX: rd.x + 4, clientY: rd.y + 4 }));
      at.dispatchEvent(new DragEvent("drop", { ...o, clientX: rd.x + 4, clientY: rd.y + 4 }));
      if ( src.isConnected ) src.dispatchEvent(new DragEvent("dragend", { ...o, clientX: rd.x + 4, clientY: rd.y + 4 }));
      await pause(900);
      const bar = game.modules.get("${UI_ID}").api.bar;
      const actor = bar.actor;
      const short = r => (r ? r.split(".")[1] : null);
      return { sets: bar.layout.weapons.sets.slice(0, 3).map(s => s.map(short)), active: bar.layout.weapons.active,
        equipped: actor.items.filter(i => i.system?.equipped).map(i => i.id),
        badge: win().querySelector('.ddu-weapon-sets__item[data-item="' + A.spear + '"] .ddu-weapon-sets__in-sets')?.textContent ?? null };`,
    { from, to, spear, ...extra });
    const slot = (s, h) => `.ddu-weapon-sets__slot[data-set="${s}"][data-hand="${h}"]`;
    const item = id => `.ddu-weapon-sets__item[data-item="${id}"]`;

    // 1. Copy from the pool.
    let r = await drag(item(spear), slot(2, 0));
    ctx.log(`1. ${JSON.stringify(r)}`);
    ctx.expect((r?.sets?.[1]?.[0] === spear) && (r.sets[2][0] === spear), `1. the spear is in set 2 and set 3 (${JSON.stringify(r?.sets)})`);
    ctx.expect(r?.badge === "23", `1. the pool says which sets hold it (« ${r?.badge} »)`);

    // 2. Slot to slot across sets moves.
    r = await drag(item(flail), slot(2, 1));
    ctx.expect(r?.sets?.[2]?.[1] === flail, `2. the flail was copied into set 3's off hand (${JSON.stringify(r?.sets)})`);
    r = await drag(slot(2, 1), slot(1, 1));
    ctx.log(`2. ${JSON.stringify(r)}`);
    ctx.expect((r?.sets?.[1]?.[1] === flail) && (r.sets[2][1] === null), `2. moved to set 2's off hand, set 3's off hand emptied (${JSON.stringify(r?.sets)})`);

    // 3. Refused move: set 1's off hand is behind the two-handed greatsword. The window's blocked slot takes no drop, so the move is
    //    asked the way the Bar asks it (`setWeaponSlot` with its origin): refused, the flail stays in set 2.
    const refused = await script(`
      const bar = game.modules.get("${UI_ID}").api.bar;
      await bar.setWeaponSlot(0, 1, "Item." + A.flail, { set: 1, hand: 1 });
      await new Promise(r => setTimeout(r, 600));
      return bar.layout.weapons.sets.slice(0, 2).map(s => s.map(x => (x ? x.split(".")[1] : null)));`, { flail });
    ctx.log(`3. ${JSON.stringify(refused)}`);
    ctx.expect((refused?.[0]?.[0] === greatsword) && (refused[0][1] === null) && (refused[1][1] === flail),
      `3. the move behind the greatsword is refused and the flail stays in set 2 (${JSON.stringify(refused)})`);

    // 4. Set 2 in hand (spear); switching to set 3 (spear too): the spear stays equipped and is never sent.
    const switched = await script(`
      const pause = ms => new Promise(r => setTimeout(r, ms));
      const bar = game.modules.get("${UI_ID}").api.bar;
      const actor = bar.actor;
      await bar.selectWeaponSet(1);
      await pause(600);
      const sent = [];
      const hook = Hooks.on("updateItem", (doc, change) => { if ( (doc.parent === actor) && ("equipped" in (change.system ?? {})) ) sent.push(doc.id); });
      await bar.selectWeaponSet(2);
      await pause(800);
      Hooks.off("updateItem", hook);
      return { sent, equipped: !!actor.items.get(A.spear).system.equipped, active: bar.layout.weapons.active };`, { spear });
    ctx.log(`4. ${JSON.stringify(switched)}`);
    ctx.expect(switched?.active === 2, `4. set 3 in hand (${switched?.active})`);
    ctx.expect(switched?.equipped === true, `4. the shared spear stays equipped`);
    ctx.expect(Array.isArray(switched?.sent) && !switched.sent.includes(spear), `4. the spear is not sent to the server (${JSON.stringify(switched?.sent)})`);

    // 5. Set 3's spear dropped on the pool: emptied there only.
    r = await drag(slot(2, 0), "[data-part=pool]");
    ctx.log(`5. ${JSON.stringify(r)}`);
    ctx.expect((r?.sets?.[2]?.[0] === null) && (r.sets[1][0] === spear), `5. set 3 emptied, the spear still in set 2 (${JSON.stringify(r?.sets)})`);
    ctx.expect(r?.badge === "2", `5. the pool now says set 2 only (« ${r?.badge} »)`);
  }
};
