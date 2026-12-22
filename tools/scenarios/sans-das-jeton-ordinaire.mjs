/**
 * SUI-83 — the mark of a cast « without DAS » on a token leaves out the rules of its summoning only: the token walks and enters areas like
 * any other. « Arène de test », Spirit Guardians around the Magicien; the Zombi, whose token is given the mark, in combat on its turn:
 *  1. it walks into the Emanation: the activity is played on it, as on anyone;
 *  2. asked for 60 ft past the Magicien, it is held before its first step: a reaction, or its Speed, is asked about first.
 * Put back: the fight, the positions, the mark, the area, the lent spell, the concentration, the Hit Points.
 */
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  name: "sans-das-jeton-ordinaire — a token placed without DAS enters areas and pays its movement like any other (SUI-83)",

  async run(ctx) {
    const { tokens } = await ctx.scene();
    if ( !["Magicien", "Zombi"].every(n => tokens.some(t => t.name === n)) ) { ctx.log("Magicien, Zombi required: not applicable"); return; }
    const [mage, zombi] = [await ctx.token("Magicien"), await ctx.token("Zombi")];
    const gm = (code, args={}) => ctx.call("run-script", { code, args, waitMs: 20000 }).then(r => r?.result);
    const grid = await ctx.gridSize();
    const home = await ctx.position(mage), zombiHome = await ctx.position(zombi), hp = await ctx.hp(zombi);
    const put = (x, y) => gm("const t = canvas.scene.tokens.get(args.id); await t.move({ x: args.x, y: args.y, action: 'displace' }, { animate: false }); await t.clearMovementHistory?.(); return true;",
      { id: zombi.id, x, y });
    const mark = on => gm(`const t = canvas.scene.tokens.get(args.id); if ( args.on ) await t.setFlag("dnd5e-combat", "vanilla", true); else await t.unsetFlag("dnd5e-combat", "vanilla");
      return true;`, { id: zombi.id, on });
    ctx.restore(async () => { await mark(false); await put(zombiHome.x, zombiHome.y); await ctx.setHp(zombi, hp); });
    // The area's removal ends the concentration by itself: given time to, so that the effect is not deleted twice.
    ctx.restore(() => gm("await new Promise(r => setTimeout(r, 2000)); const a = canvas.scene.tokens.get(args.id).actor; if ( a.concentration?.effects?.size ) await a.endConcentration(); return true;", { id: mage.id }));
    await put(home.x - (6 * grid), home.y);
    await ctx.setHp(zombi, 100);
    await mark(true);

    const spellId = await ctx.ensureItem(mage, "Compendium.dnd-players-handbook.spells.Item.phbsplSpiritGuar");
    const cast = await gm("const s = canvas.scene.tokens.get(args.id).actor.items.get(args.item); return !!s.system.activities.get('tevaatMC9LZxVPLS');", { id: mage.id, item: spellId });
    const used = await ctx.use({ tokenId: mage.id, identifier: "spirit-guardians", ...(cast ? { activityId: "tevaatMC9LZxVPLS" } : { activityType: "save" }), consume: false,
      area: { shape: "circle", x: home.x + (grid / 2), y: home.y + (grid / 2), radius: 3.5 * grid } });
    if ( used.regionId ) ctx.restore(() => ctx.call("delete-scene-object", { type: "Region", objectId: used.regionId }).catch(() => {}));
    if ( !ctx.expect(used.used && !!used.regionId, "Spirit Guardians is placed") ) return;

    await ctx.startCombat([mage, zombi]);
    const state = async () => { const s = await ctx.combat(); return s.combat ?? s.combats?.[0] ?? s; };
    for ( const [t, value] of [[mage, 20], [zombi, 10]] ) {
      await ctx.call("set-initiative", { combatId: ctx.ownCombat, combatantId: (await state()).combatants.find(x => x.tokenId === t.id).id, value });
    }
    const current = async () => { const c = await state(); return c.combatants?.find(x => x.id === c.currentCombatantId)?.tokenId; };
    for ( let i = 0; (i < 4) && ((await current()) !== zombi.id); i++ ) { await ctx.nextTurn(); await pause(1500); }

    const walk = column => gm(`canvas.scene.tokens.get(args.id).move([{ x: args.x, y: args.y, action: "walk" }], { autoRotate: false }).catch(err => console.error(err)); return true;`,
      { id: zombi.id, x: home.x + (column * grid), y: home.y });
    await walk(-2);
    let tick = null;
    for ( let i = 0; (i < 15) && !tick; i++ ) {
      await pause(700);
      tick = (await ctx.messagesSince(used.usageMessageId)).find(m => (m.type === "usage") && (m.flags?.["dnd5e-combat"]?.areaTick?.event === "enter")) ?? null;
    }
    ctx.expect((await ctx.position(zombi)).x === home.x - (2 * grid), "1. the marked Zombi walks 20 ft, into the Emanation");
    ctx.expect(!!tick, "1. the Emanation is played on it as it enters");
    if ( tick ) await ctx.settle(tick.id);

    await put(home.x - (6 * grid), home.y);
    const windows = async () => (await ctx.call("list-dialogs", { dialogsOnly: true }).catch(() => null))?.windows ?? [];
    const known = new Set((await windows()).map(w => w.id));
    await walk(6);
    await pause(3000);
    const asked = async () => (await windows()).filter(w => !known.has(w.id));
    const dialogs = await asked();
    const at = (await ctx.position(zombi)).x;
    // Every question is declined and the walk is over before the scenario ends: a window left open lets the Zombi walk during the next one.
    for ( let quiet = 0, i = 0; (quiet < 4) && (i < 30); i++ ) {
      const open = await asked();
      for ( const w of open ) {
        const no = ["cancel", "none"].find(a => (w.buttons ?? []).some(b => b.action === a));
        if ( no ) await ctx.call("answer-dialog", { id: w.id, button: no }).catch(() => {});
      }
      quiet = open.length ? 0 : quiet + 1;
      await pause(1000);
    }
    ctx.expect(!(await asked()).length, "2. no question left open");
    ctx.expect((at === home.x - (6 * grid)) && (dialogs.length > 0), `2. asked for 60 ft past the Magicien, it is held before its first step by a question (${(at - home.x) / grid + 6} squares, ${dialogs.map(w => w.title).join(" | ") || "no window"})`);
  }
};
