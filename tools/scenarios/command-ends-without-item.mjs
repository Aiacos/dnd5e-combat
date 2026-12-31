/**
 * An order (Command) ends at the end of the target's next turn whatever became of the item it was cast from (prive/specs/EFFECTS.md, journal
 * §888). GM's client, the Mage (20) casts at the Guerrier (10), in combat, the save forced.
 *  1. from the sheet, the spell kept (the witness); the 2014 spell too, removed;
 *  2. the spell removed while the order window is open, then after the order is placed (the five orders);
 *  3. from the last scroll of its stack (dnd5e deletes it), its card then deleted too;
 *  4. a successful save: no order;
 *  5. cast on the target's own turn: kept at the end of that turn, gone at the end of the next one;
 *  6. an order placed before this fix, with nothing stored on it: gone too;
 *  7. another spell whose end is a rule of the engine (Vicious Mockery): gone at the end of the target's next turn;
 *  8. all along: the Mage's concentration and another effect of the target are left alone.
 * Put back: positions, Hit Points, effects, lent items, the fight.
 */
import { COMMAND, PHB, orderTools, pause } from "../lib/order-end.mjs";

const MODULE_ID = "dnd5e-combat";

export default {
  name: "command — the order ends at the end of the target's next turn, its spell or scroll gone or not",

  async run(ctx) {
    const { tokens } = await ctx.scene();
    if ( !["Mage", "Guerrier"].every(n => tokens.some(t => t.name === n)) ) { ctx.log("Mage, Guerrier required: not applicable"); return; }
    const mage = await ctx.token("Mage");
    const fighter = await ctx.token("Guerrier");
    const t = orderTools(ctx, mage, fighter);
    const homes = [[mage, await ctx.position(mage)], [fighter, await ctx.position(fighter)]];
    const goHome = async () => { for ( const [x, h] of homes ) await ctx.call("move-token", { tokenId: x.id, x: h.x, y: h.y, elevation: h.elevation }).catch(() => {}); };
    ctx.restore(goHome);
    for ( const x of [mage, fighter] ) { const hp = await ctx.hp(x); ctx.restore(() => ctx.setHp(x, hp).catch(() => {})); }
    ctx.restore(t.clear);
    // What « Drop » takes out of the hands is put back.
    const held = await t.page(`return canvas.scene.tokens.get(args.t).actor.items.filter(i => i.system.equipped === true).map(i => i.toObject());`, { t: fighter.id });
    ctx.restore(async () => {
      await t.page(`const a = canvas.scene.tokens.get(args.t).actor;
        const missing = args.held.filter(h => !a.items.has(h._id));
        if ( missing.length ) await a.createEmbeddedDocuments("Item", missing, { keepId: true });
        await a.updateEmbeddedDocuments("Item", args.held.map(h => ({ _id: h._id, "system.equipped": true })));
        return missing.length;`, { t: fighter.id, held });
      for ( const type of ["Region", "Tile"] ) {
        const now = (await ctx.call("list-scene-objects", { types: [type] })).objects?.[type] ?? [];
        for ( const o of now ) if ( !ground.has(o.id) ) await ctx.call("delete-scene-object", { type, objectId: o.id }).catch(() => {});
      }
    });
    const objects = (await ctx.call("list-scene-objects", { types: ["Region", "Tile"] })).objects ?? {};
    const ground = new Set([...(objects.Region ?? []), ...(objects.Tile ?? [])].map(o => o.id));

    // 8. The Mage concentrates, and the Guerrier bears an effect of its own.
    const bless = await ctx.ensureItem(mage, `${PHB}phbsplBless00000`, { byUuid: true });
    const kept = await t.page(`const m = canvas.scene.tokens.get(args.m).actor, f = canvas.scene.tokens.get(args.f).actor;
      const held = await m.beginConcentrating(m.items.get(args.b).system.activities.contents[0]);
      const [mark] = await f.createEmbeddedDocuments("ActiveEffect", [{ name: "zz-witness", img: "icons/svg/aura.svg", origin: m.items.get(args.b).uuid }]);
      return { held: held?.id ?? null, mark: mark.id };`, { m: mage.id, f: fighter.id, b: bless });
    ctx.restore(() => t.page(`const m = canvas.scene.tokens.get(args.m).actor, f = canvas.scene.tokens.get(args.f).actor;
      await m.endConcentration(); if ( f.effects.has(args.mark) ) await f.effects.get(args.mark).delete(); return true;`, { m: mage.id, f: fighter.id, mark: kept.mark }).catch(() => {}));

    await t.start();
    const lend = t.lend;
    const cast = async (itemId, { order="halt", face=1, activityType="save" }={}) => {
      await ctx.engine("rigD20", { face, count: 1 });
      const used = await ctx.use({ tokenId: mage.id, itemId, activityType, consume: false, targetTokenIds: [fighter.id], ...(order ? { usageConfig: { [MODULE_ID]: { order } } } : {}) });
      return used?.usageMessageId ?? null;
    };
    const part = async (label, fn) => {
      try { await t.clear(); await goHome(); await t.turnOf(mage); await fn(label); }
      catch ( err ) { ctx.expect(false, `${label}: ${err.message}`); }
      finally { await t.clear(); }
    };

    await part("1. the spell kept", async label => {
      await cast(await lend(COMMAND));
      await t.waitOrder();
      await t.endsWithTurn(label);
    });

    await part("1. the 2014 spell, removed", async label => {
      const old = await t.page(`const p = game.packs.get("dnd5e.spells"); if ( !p ) return null; const i = await p.getIndex({ fields: ["system.identifier"] });
        return i.find(e => e.system?.identifier === "command")?.uuid ?? null;`);
      if ( !old ) { ctx.log(`${label}: no 2014 Command in dnd5e.spells`); return; }
      const itemId = await lend(old);
      await cast(itemId);
      if ( !ctx.expect(!!(await t.waitOrder()), `${label}: the order is placed`) ) return;
      await t.deleteItem(itemId);
      await t.endsWithTurn(label);
    });

    await part("2. removed while the order window is open", async label => {
      const itemId = await lend(COMMAND);
      const known = (await ctx.call("list-dialogs", {})).windows.map(w => w.id);
      const casting = cast(itemId, { order: null });
      let dialog = null;
      for ( let i = 0; (i < 3) && !dialog; i++ ) dialog = (await ctx.call("list-dialogs", { dialogsOnly: true, excludeIds: known, waitMs: 7000 })).windows[0] ?? null;
      if ( !ctx.expect(!!dialog, `${label}: the window opens (${dialog?.title ?? "none"})`) ) return;
      ctx.expect(await t.deleteItem(itemId), `${label}: the spell has left the sheet`);
      const halt = (dialog.buttons ?? []).find(b => /Halt/.test(b.label ?? ""));
      await ctx.call("answer-dialog", { id: dialog.id, button: halt?.action ?? halt?.label });
      await casting;
      const placed = await t.waitOrder();
      ctx.expect((placed?.order === "halt") && !placed.found, `${label}: the order chosen is placed, its item gone (${JSON.stringify(placed)})`);
      await t.endsWithTurn(label);
    });

    for ( const order of ["approach", "drop", "flee", "grovel", "halt"] ) await part(`2. ${order}, the spell removed after`, async label => {
      const itemId = await lend(COMMAND);
      await cast(itemId, { order });
      if ( !ctx.expect(!!(await t.waitOrder()), `${label}: the order is placed`) ) return;
      await t.deleteItem(itemId);
      const placed = await t.order();
      ctx.expect((placed?.order === order) && !placed.found && (placed.seconds > 0), `${label}: the item is gone, the effect has a duration (${JSON.stringify(placed)})`);
      await t.endsWithTurn(label);
    });

    for ( const cardGone of [false, true] ) await part(`3. the last scroll${cardGone ? ", its card deleted" : ""}`, async label => {
      const scroll = await ctx.engine("makeScroll", { tokenId: mage.id, spellUuid: COMMAND, quantity: 1 });
      ctx.restore(() => t.deleteItem(scroll.itemId).catch(() => {}));
      await ctx.engine("rigD20", { face: 1, count: 1 });
      const last = await ctx.lastMessageId();
      // Read for real (consumed), dnd5e's own windows answered; the order window is answered below.
      await t.page(`const actor = canvas.scene.tokens.get(args.m).actor, item = actor.items.get(args.i);
        canvas.tokens.setTargets([args.f]);
        const known = new Set(foundry.applications.instances.keys());
        const timer = setInterval(() => { for ( const [id, app] of foundry.applications.instances ) {
          const use = (known.has(id) || !app.rendered) ? null : app.element.querySelector("button[data-action='use']");
          if ( use ) { known.add(id); use.click(); }
        } }, 300);
        setTimeout(() => clearInterval(timer), 12000);
        const a = item.system.activities.find(x => x.type === "cast") ?? item.system.activities.contents[0];
        a.use({ "${MODULE_ID}": { confirmed: true, autoReact: "none", order: "halt" } }, { configure: false }).catch(err => console.error(err));
        return true;`, { m: mage.id, f: fighter.id, i: scroll.itemId });
      for ( let i = 0; (i < 20) && !(await t.order()); i++ ) {
        const w = ((await ctx.call("list-dialogs", { dialogsOnly: true })).windows ?? []).find(x => /Command|Injonction/.test(x.title ?? "") && (x.buttons ?? []).some(b => /Halt/.test(b.label ?? "")));
        if ( w ) { const b = w.buttons.find(x => /Halt/.test(x.label)); await ctx.call("answer-dialog", { id: w.id, button: b.action ?? b.label }).catch(() => {}); }
        await pause(700);
      }
      const placed = await t.order();
      const left = await t.page(`return canvas.scene.tokens.get(args.m).actor.items.has(args.i);`, { m: mage.id, i: scroll.itemId });
      ctx.expect(!left, `${label}: the scroll is used up`);
      if ( !ctx.expect(!!placed && !placed.found, `${label}: the order is placed (${JSON.stringify(placed)})`) ) return;
      if ( cardGone ) await t.page(`const at = game.messages.get(args.last)?.timestamp ?? 0;
        await ChatMessage.implementation.deleteDocuments(game.messages.filter(m => m.timestamp > at).map(m => m.id)); return true;`, { last });
      await t.endsWithTurn(label);
    });

    await part("4. a successful save", async label => {
      await cast(await lend(COMMAND), { face: 20 });
      ctx.expect(!(await t.waitOrder(6000)), `${label}: no order on the target`);
    });

    await part("5. cast on the target's own turn, the spell removed", async label => {
      const itemId = await lend(COMMAND);
      await t.turnOf(fighter);
      await cast(itemId);
      const placed = await t.waitOrder();
      if ( !ctx.expect(!!placed, `${label}: the order is placed`) ) return;
      await t.deleteItem(itemId);
      await t.turnOf(mage);
      await pause(3000);
      ctx.expect((await t.order())?.id === placed.id, `${label}: kept at the end of the turn it was placed in`);
      await t.endsWithTurn(label);
    });

    await part("6. an order from before the fix, the spell removed", async label => {
      const itemId = await lend(COMMAND);
      await cast(itemId);
      const placed = await t.waitOrder();
      if ( !ctx.expect(!!placed, `${label}: the order is placed`) ) return;
      await t.page(`const e = canvas.scene.tokens.get(args.t).actor.effects.get(args.e);
        await e.update({ "duration.value": null, "duration.units": "" }); await e.unsetFlag("${MODULE_ID}", "originIdentifier"); return true;`, { t: fighter.id, e: placed.id });
      await t.deleteItem(itemId);
      await t.endsWithTurn(label);
    });

    await part("7. Vicious Mockery, the spell removed", async label => {
      const itemId = await lend(`${PHB}phbsplViciousMoc`);
      await cast(itemId, { order: null });
      const borne = () => t.page(`const e = canvas.scene.tokens.get(args.t).actor.effects.find(x => (x.system.origin?.item ?? x.origin ?? "").includes(args.i)); return e?.id ?? null;`, { t: fighter.id, i: itemId });
      let id = null;
      for ( let i = 0; (i < 20) && !id; i++ ) { await pause(500); id = await borne(); }
      if ( !ctx.expect(!!id, `${label}: its effect is placed`) ) return;
      await t.deleteItem(itemId);
      await t.turnOf(fighter);
      await pause(2000);
      ctx.expect((await borne()) === id, `${label}: still there during the target's turn`);
      await t.turnOf(mage);
      await pause(3000);
      ctx.expect(!(await borne()), `${label}: gone at the end of the target's turn`);
      await t.page(`const e = canvas.scene.tokens.get(args.t).actor.effects.get(args.e); if ( e ) await e.delete(); return true;`, { t: fighter.id, e: id });
    });

    const still = await t.page(`const m = canvas.scene.tokens.get(args.m).actor, f = canvas.scene.tokens.get(args.f).actor;
      return { held: m.effects.has(args.held), mark: f.effects.has(args.mark) };`, { m: mage.id, f: fighter.id, ...kept });
    ctx.expect(still.held && still.mark, `8. the Mage's concentration and the Guerrier's other effect are left alone (${JSON.stringify(still)})`);
  }
};
