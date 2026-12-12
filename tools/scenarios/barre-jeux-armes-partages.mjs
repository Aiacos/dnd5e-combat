/**
 * Combat UI §81 (user's request, 2026-12-01): the same object may sit in several weapon sets (the spear in set 1 and set 3);
 * inside one set it is in one hand only. Played only when Combat UI is active, on the « Arène de test », the Guerrier's Bar (his
 * token controlled by the GM), through the weapon sets window (`api.bar.openWeaponConfig`).
 *  1. The spear dragged from the pool onto set 3: it is in set 2 AND set 3 (a copy); the pool tells « 2 3 ».
 *  2. A slot dragged onto a slot of another set moves: the flail from set 3's off hand to set 2's off hand empties set 3's off hand.
 *  3. A refused move (off hand behind the two-handed greatsword) leaves the object where it was.
 *  4. Switching from set 2 to set 3, which share the spear: the spear stays equipped and is never sent to the server.
 *  5. A slot dropped on the pool empties that slot only: the spear stays in the other set.
 *  6. §82 (user's decision, 2026-12-01): a stack of two (a temporary « Paire de dagues », quantity 2) fills both hands of set 2; down to
 *     quantity 1, the off-hand copy goes and the main hand keeps it. A single object (the spear) still leaves the other hand.
 *  7. Engine §592: the stack back to two, held in both hands of the set in hand, takes two hands — a somatic spell (a temporary copy
 *     without material component) is refused for lack of a free hand; with the off hand emptied, it passes again. Other weapons and
 *     shields equipped outside the sets are put down first.
 * Drag events are dispatched in the GM page with one shared DataTransfer, on the elements under the slots' centres (the bench has
 * no real mouse). Restored (the temporary stack and spell deleted): the Guerrier's layout flag, his equipped weapons, the client setting `weaponSets`, the token's control.
 */
const UI_ID = "darsh-dnd-ui";

export default {
  name: "Combat UI weapon sets: the same object in several sets, slot-to-slot moves, shared objects stay equipped, a stack of two in both hands (Combat UI §81, §82)",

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

    // 6. A stack of two in both hands of set 2; one fewer and the off hand lets it go.
    const pairId = await script(`
      const actor = game.modules.get("${UI_ID}").api.bar.actor;
      const [item] = await actor.createEmbeddedDocuments("Item", [{ name: "Paire de dagues", type: "weapon",
        system: { type: { value: "simpleM" }, quantity: 2, damage: { base: { number: 1, denomination: 4, types: ["piercing"] } },
          properties: ["fin", "lgt", "thr"] } }]);
      return item?.id ?? null;`);
    ctx.expect(!!pairId, `6. the temporary stack of two daggers exists`);
    if ( !pairId ) return;
    ctx.restore(() => script(`await game.actors.get(A.actorId)?.items.get(A.pairId)?.delete(); return true;`, { actorId: saved.actorId, pairId }));
    const paired = await script(`
      const pause = ms => new Promise(r => setTimeout(r, ms));
      const bar = game.modules.get("${UI_ID}").api.bar;
      const ref = "Item." + A.pairId;
      const short = r => (r ? r.split(".")[1] : null);
      await bar.setWeaponSlot(1, 0, ref);
      await pause(500);
      await bar.setWeaponSlot(1, 1, ref);
      await pause(800);
      const both = bar.layout.weapons.sets[1].map(short);
      await bar.actor.items.get(A.pairId).update({ "system.quantity": 1 });
      await pause(1200);
      const one = bar.layout.weapons.sets[1].map(short);
      const flag = bar.actor.getFlag("${UI_ID}", "layout")?.weapons?.sets?.[1]?.map(short) ?? null;
      await bar.setWeaponSlot(1, 0, "Item." + A.spear);
      await pause(500);
      await bar.setWeaponSlot(1, 1, "Item." + A.spear);
      await pause(800);
      return { both, one, flag, single: bar.layout.weapons.sets[1].map(short) };`, { pairId, spear });
    ctx.log(`6. ${JSON.stringify(paired)}`);
    ctx.expect((paired?.both?.[0] === pairId) && (paired.both[1] === pairId), `6. the stack of two fills both hands of set 2 (${JSON.stringify(paired?.both)})`);
    ctx.expect((paired?.one?.[0] === pairId) && (paired.one[1] === null), `6. down to one, the off hand lets it go (${JSON.stringify(paired?.one)})`);
    ctx.expect((paired?.flag?.[0] === pairId) && (paired.flag[1] === null), `6. and that is saved (${JSON.stringify(paired?.flag)})`);
    ctx.expect((paired?.single?.[0] === spear) && (paired.single[1] === null),
      `6. a single object (the spear) is never in both hands (${JSON.stringify(paired?.single)})`);

    // 7. The engine counts the stack in both hands as two hands (§592): no free hand for a somatic spell.
    const spellId = await script(`
      const actor = game.modules.get("${UI_ID}").api.bar.actor;
      const [spell] = await actor.createEmbeddedDocuments("Item", [{ name: "Geste d'essai", type: "spell",
        system: { level: 0, properties: ["vocal", "somatic"], activities: { essai0000000000a: { _id: "essai0000000000a", type: "utility" } } } }]);
      return spell?.id ?? null;`);
    if ( spellId ) ctx.restore(() => script(`await game.actors.get(A.actorId)?.items.get(A.spellId)?.delete(); return true;`, { actorId: saved.actorId, spellId }));
    const hands = await script(`
      const pause = ms => new Promise(r => setTimeout(r, ms));
      const H = await import("/modules/dnd5e-combat/scripts/adapter/spells/hands.mjs");
      const bar = game.modules.get("${UI_ID}").api.bar;
      const actor = bar.actor;
      const ref = "Item." + A.pairId;
      // Nothing else in hand (the Guerrier keeps other weapons equipped outside his sets; restored at the end).
      const others = actor.items.filter(i => (i.id !== A.pairId) && i.system?.equipped && ["weapon", "equipment"].includes(i.type)
        && ((i.type === "weapon") || (i.system.type?.value === "shield")));
      await actor.updateEmbeddedDocuments("Item", others.map(i => ({ _id: i.id, "system.equipped": false })));
      await actor.items.get(A.pairId).update({ "system.quantity": 2 });
      await pause(600);
      await bar.setWeaponSlot(1, 0, ref);
      await pause(400);
      await bar.setWeaponSlot(1, 1, ref);
      await bar.selectWeaponSet(1);
      await pause(1000);
      const activity = actor.items.get(A.spellId)?.system.activities.contents[0];
      const read = () => ({ ui: game.modules.get("${UI_ID}").api.heldHands(actor), equipped: !!actor.items.get(A.pairId).system.equipped,
        held: H.castingHands(actor).map(h => h.name + "/" + h.hands), block: H.somaticBlockOf(activity) });
      const both = read();
      await bar.setWeaponSlot(1, 1, null);
      await pause(900);
      return { both, one: read() };`, { pairId, spellId });
    ctx.log(`7. ${JSON.stringify(hands)}`);
    ctx.expect(!!spellId && (hands?.both?.ui?.[0] === pairId) && (hands.both.ui[1] === pairId) && hands.both.equipped,
      `7. Combat UI says the stack is in both hands of the set in hand (${JSON.stringify(hands?.both?.ui)})`);
    ctx.expect(!!hands?.both?.block?.items?.includes("Paire de dagues"), `7. the somatic spell finds no free hand (${JSON.stringify(hands?.both)})`);
    ctx.expect(hands?.one?.block === null, `7. off hand emptied: the spell passes again (${JSON.stringify(hands?.one)})`);
  }
};
