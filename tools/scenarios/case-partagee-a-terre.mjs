/**
 * MOV-178 to MOV-181 — a creature that ends its turn in another creature's space falls Prone. "Arène de test", GM side, in a combat of the
 * scenario: the Zombi (its turn ends) stands on the Guerrier's square, both made of the same disposition.
 *  1. Two Medium allies: the Zombi is Prone, where it stands, the Guerrier is not; one public line gives the reason.
 *  2. Already Prone: no line.
 *  3. Opposites, nothing happens: the Zombi Tiny; the Zombi Large; the Guerrier dead; the Guerrier riding the Zombi; « previous turn ».
 *  4. The Guerrier unconscious: Prone all the same.
 *  5. The Guerrier hidden by the GM: Prone, the public line does not tell of a creature, the GM gets the reason apart.
 * Put back: places, size, disposition, statuses, flags, the combat.
 */
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  name: "shared space: Prone at the end of a turn in another creature's space (MOV-178)",

  async run(ctx) {
    const mover = await ctx.token("Zombi"), other = await ctx.token("Guerrier");
    const script = async (code, args) => (await ctx.call("run-script", { code, args: args ?? {} }))?.result;
    const ids = { m: mover.id, o: other.id };
    const HEAD = "const s = canvas.scene, m = s.tokens.get(args.m), o = s.tokens.get(args.o); ";
    const was = await script(`${HEAD} const f = t => ({ x: t.x, y: t.y, elevation: t.elevation, width: t.width, height: t.height, disposition: t.disposition, hidden: t.hidden });
      return { m: f(m), o: f(o), size: m.actor.system.traits.size };`, ids);
    const status = (token, statusId, active) => ctx.call("set-status", { tokenId: token.id, statusId, active });
    const size = async value => {
      await script(`${HEAD} await m.actor.update({ "system.traits.size": args.value }); return true;`, { ...ids, value });
      await pause(1200);
    };
    const together = async () => {
      await script(`${HEAD} const at = args.at; for ( const t of [m, o] ) await t.update({ x: at.x, y: at.y, elevation: 0 }, { animate: false, teleport: true }); return true;`, { ...ids, at: was.o });
      await pause(700);
    };
    const ride = on => script(`${HEAD} if ( args.on ) await o.setFlag("dnd5e-combat", "mountedOn", m.id); else await o.unsetFlag("dnd5e-combat", "mountedOn"); return true;`, { ...ids, on });
    const prone = async token => script("return canvas.scene.tokens.get(args.id).actor.statuses.has('prone');", { id: token.id });
    ctx.restore(async () => {
      if ( ctx.ownCombat ) { await ctx.call("end-combat", { combatId: ctx.ownCombat }).catch(() => {}); ctx.ownCombat = null; }
      await ride(false).catch(() => {});
      for ( const [t, s] of [[other, "dead"], [other, "unconscious"], [other, "prone"], [mover, "prone"]] ) await ctx.removeStatusEffects(t, s).catch(() => {});
      await size(was.size).catch(() => {});
      await script(`${HEAD} await m.update(args.was.m, { animate: false, teleport: true }); await o.update(args.was.o, { animate: false, teleport: true }); return true;`, { ...ids, was });
    });

    for ( const t of [mover, other] ) for ( const s of ["prone", "dead", "unconscious"] ) await ctx.removeStatusEffects(t, s).catch(() => {});
    await script(`${HEAD} await m.update({ disposition: o.disposition }); return true;`, ids);
    const text = await script(`const name = canvas.scene.tokens.get(args.m).name; const l = k => game.i18n.format("DND5ECOMBAT.EspacePartage." + k, { name, other: "" });
      return { reason: l("ATerre"), plain: l("ATerreSansRaison") };`, ids);
    // The public line names the Zombi only if everybody may read its name: compare without the name.
    const said = async (mark, line) => (await ctx.messagesSince(mark)).filter(m => (m.content ?? "").includes(line.replace(mover.name, "").trim()));

    await ctx.startCombat([mover, other]);
    const state = async () => { const s = await ctx.combat(); return s.combat ?? s.combats?.[0] ?? s; };
    const current = async () => { const s = await state(); return s.combatants?.find(c => c.id === s.currentCombatantId)?.tokenId; };
    // The Guerrier first, so that « previous turn » has a turn to go back to.
    for ( const c of (await state()).combatants ) await ctx.call("set-initiative", { combatId: ctx.ownCombat, combatantId: c.id, value: (c.tokenId === mover.id) ? 5 : 15 });
    await pause(800);
    /** The Zombi's turn, both on the same square; its turn ends. What the table and the Zombi got. */
    const endTurn = async (before = "standing") => {
      for ( let i = 0; (i < 3) && ((await current()) !== mover.id); i++ ) { await ctx.nextTurn(); await pause(1500); }
      if ( before === "standing" ) await ctx.removeStatusEffects(mover, "prone");
      await together();
      const mark = await ctx.lastMessageId();
      const at = await ctx.position(mover);
      await ctx.nextTurn();
      await pause(2500);
      const end = await ctx.position(mover);
      return { mark, prone: await prone(mover), still: (at.x === end.x) && (at.y === end.y), reason: (await said(mark, text.reason)).length, plain: (await said(mark, text.plain)).length };
    };

    // 1. and 2.
    let r = await endTurn();
    ctx.expect(r.prone && r.still && (r.reason === 1) && !(await prone(other)), `1. on an ally's square: Prone, not moved, one line, the other one standing (${JSON.stringify(r)})`);
    r = await endTurn("as it is");
    ctx.expect(r.prone && (r.reason === 0), `2. already Prone: no line (${JSON.stringify(r)})`);

    // 3. Opposites.
    await size("tiny");
    r = await endTurn();
    ctx.expect(!r.prone && !r.reason, `3. Tiny: nothing (${JSON.stringify(r)})`);
    await size("lg");
    r = await endTurn();
    ctx.expect(!r.prone && !r.reason, `3. Large on a Medium creature's square: nothing (${JSON.stringify(r)})`);
    await size("med");
    await script(`${HEAD} await m.update({ width: 1, height: 1 }); return true;`, ids);
    await ride(true);
    r = await endTurn();
    ctx.expect(!r.prone && !r.reason, `3. the mount under its rider: nothing (${JSON.stringify(r)})`);
    await ride(false);
    await status(other, "dead", true);
    r = await endTurn();
    ctx.expect(!r.prone && !r.reason, `3. on a corpse's square: nothing (${JSON.stringify(r)})`);
    await status(other, "dead", false);
    await pause(800);

    // 4. An unconscious occupant.
    await status(other, "unconscious", true);
    r = await endTurn();
    ctx.expect(r.prone && (r.reason === 1), `4. on an unconscious creature's square: Prone (${JSON.stringify(r)})`);
    await status(other, "unconscious", false);
    await ctx.removeStatusEffects(other, "prone");

    // 5. A hidden occupant.
    await script(`${HEAD} await o.update({ hidden: true }); return true;`, ids);
    r = await endTurn();
    const lines = await script("return game.messages.contents.slice(-6).map(m => ({ text: m.content, whisper: m.whisper.length }));");
    const open = lines.filter(l => !l.whisper).map(l => l.text).join(" ");
    ctx.expect(r.prone && !r.reason && (r.plain === 1), `5. on a hidden creature's square: Prone, a line without the reason (${JSON.stringify(r)})`);
    ctx.expect(lines.some(l => l.whisper && l.text.includes(other.name)) && !open.includes(other.name), "5. the reason goes to the GM alone");
    await script(`${HEAD} await o.update({ hidden: false }); return true;`, ids);

    // 3. (last) A turn taken back ends no turn.
    for ( let i = 0; (i < 3) && ((await current()) !== mover.id); i++ ) { await ctx.nextTurn(); await pause(1500); }
    await ctx.removeStatusEffects(mover, "prone");
    await together();
    await ctx.call("previous-turn", { combatId: ctx.ownCombat });
    await pause(2000);
    ctx.expect(!(await prone(mover)), "3. « previous turn » from the Zombi's turn: nothing");
  }
};
