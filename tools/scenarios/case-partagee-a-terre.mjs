/**
 * MOV-178 to MOV-181 — a creature that ends its turn in another creature's space falls Prone. "Arène de test", GM side, in a combat of the
 * scenario: the Zombi (its turn ends) stands on the Guerrier's square, both made of the same disposition.
 *  1. Two Medium allies: the Zombi is Prone, where it stands, the Guerrier is not; one public line gives the reason.
 *  2. Already Prone: no line.
 *  3. Opposites, nothing happens: the Zombi Tiny; the Zombi Large; the Guerrier dead; the Guerrier riding the Zombi; « previous turn ».
 *  4. The Guerrier unconscious: Prone all the same.
 *  5. The Guerrier Invisible: Prone, the public line does not tell of a creature, the GM gets the reason apart. Opposite: hidden by the GM
 *     (out of play), nothing.
 *  6. The Guerrier on four squares, the Zombi on one of them: Prone. Opposite: the Zombi flying just above his head, nothing, no fall.
 *  7. The Zombi Grappled by the Guerrier on the same square (the Grappled effect with one of his activities for origin): nothing.
 *  8. What the Magicien's spells place, on the Zombi's square: a real Spiritual Weapon, a real conjured elemental, an Unseen Servant: nothing. Opposite: his
 *     Large steed, a creature: Prone.
 *  9. A Flaming Sphere from the last scroll, really read (the scroll is deleted, the token's origin leads nowhere): nothing.
 *  10. The setting `sharedSpaceProne` off: nothing.
 * Put back: the summons, the setting, places, size, disposition, statuses, flags, the combat.
 */
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  name: "shared space: Prone at the end of a turn in another creature's space (MOV-178)",

  async run(ctx) {
    const mover = await ctx.token("Zombi"), other = await ctx.token("Guerrier"), mage = await ctx.token("Magicien");
    const grid = await ctx.gridSize();
    const script = async (code, args) => (await ctx.call("run-script", { code, args: args ?? {}, waitMs: 20000 }))?.result;
    const ids = { m: mover.id, o: other.id };
    const HEAD = "const s = canvas.scene, m = s.tokens.get(args.m), o = s.tokens.get(args.o); ";
    const was = await script(`${HEAD} const f = t => ({ x: t.x, y: t.y, elevation: t.elevation, width: t.width, height: t.height, disposition: t.disposition, hidden: t.hidden });
      return { m: f(m), o: f(o), size: m.actor.system.traits.size };`, ids);
    const status = (token, statusId, active) => ctx.call("set-status", { tokenId: token.id, statusId, active });
    const size = async value => {
      await script(`${HEAD} await m.actor.update({ "system.traits.size": args.value }); return true;`, { ...ids, value });
      await pause(1200);
    };
    /** The Zombi on the Guerrier's square, or `dx` squares to the right, `up` feet above. */
    const together = async ({ dx=0, up=0 }={}) => {
      await script(`${HEAD} const at = args.at, still = { animate: false }; await o.move({ x: at.x, y: at.y, elevation: 0, action: "displace" }, still);
        // The mode first, as the GM picks it: the engine grants the Fly Speed the Zombi lacks. Written with the position, it falls at once.
        const mode = args.up ? "fly" : "walk";
        if ( m._source.movementAction !== mode ) { await m.update({ movementAction: mode }); await new Promise(r => setTimeout(r, 1200)); }
        await m.move({ x: at.x + args.dx, y: at.y, elevation: args.up, action: "displace" }, still); return true;`, { ...ids, at: was.o, dx: dx * grid, up });
      await pause(700);
    };
    const ride = on => script(`${HEAD} if ( args.on ) await o.setFlag("dnd5e-combat", "mountedOn", m.id); else await o.unsetFlag("dnd5e-combat", "mountedOn"); return true;`, { ...ids, on });
    const prone = async token => script("return canvas.scene.tokens.get(args.id).actor.statuses.has('prone');", { id: token.id });
    const setting = await ctx.engine("setting", { key: "sharedSpaceProne", value: true });
    const there = new Set((await ctx.liveTokens()).map(t => t.id));
    const clearSummons = async () => {
      await script("const a = canvas.scene.tokens.get(args.id)?.actor; if ( a?.concentration?.effects?.size ) await a.endConcentration(); return true;", { id: mage.id }).catch(() => {});
      await pause(800);
      for ( const t of await ctx.liveTokens() ) if ( !there.has(t.id) ) await ctx.call("delete-scene-object", { type: "Token", objectId: t.id }).catch(() => {});
      await pause(500);
    };
    ctx.restore(() => ctx.engine("setting", { key: "sharedSpaceProne", value: setting.before }));
    ctx.restore(async () => {
      if ( ctx.ownCombat ) { await ctx.call("end-combat", { combatId: ctx.ownCombat }).catch(() => {}); ctx.ownCombat = null; }
      await clearSummons();
      await ride(false).catch(() => {});
      for ( const [t, s] of [[other, "dead"], [other, "unconscious"], [other, "invisible"], [mover, "grappled"], [other, "prone"], [mover, "prone"]] ) await ctx.removeStatusEffects(t, s).catch(() => {});
      await size(was.size).catch(() => {});
      await script(`${HEAD} await m.move({ ...args.was.m, action: "displace" }, { animate: false }); await o.move({ ...args.was.o, action: "displace" }, { animate: false }); return true;`, { ...ids, was });
    });

    for ( const t of [mover, other] ) for ( const s of ["prone", "dead", "unconscious"] ) await ctx.removeStatusEffects(t, s).catch(() => {});
    await script(`${HEAD} await m.update({ disposition: o.disposition }); return true;`, ids);
    const text = await script(`const name = canvas.scene.tokens.get(args.m).name; const l = k => game.i18n.format("DND5ECOMBAT.EspacePartage." + k, { name, other: "" });
      return { reason: l("ATerre"), plain: l("ATerreSansRaison") };`, ids);
    // The public line names the Zombi only if everybody may read its name: compare without the name.
    const said = async (mark, line) => (await ctx.messagesSince(mark)).filter(m => (m.text ?? "").includes(line.replace(mover.name, "").trim()));

    await ctx.startCombat([mover, other]);
    const state = async () => { const s = await ctx.combat(); return s.combat ?? s.combats?.[0] ?? s; };
    const current = async () => { const s = await state(); return s.combatants?.find(c => c.id === s.currentCombatantId)?.tokenId; };
    // The Guerrier first, so that « previous turn » has a turn to go back to.
    for ( const c of (await state()).combatants ) await ctx.call("set-initiative", { combatId: ctx.ownCombat, combatantId: c.id, value: (c.tokenId === mover.id) ? 5 : 15 });
    await pause(800);
    /** The Zombi's turn, both on the same square; its turn ends. What the table and the Zombi got. */
    const endTurn = async (before = "standing", where = {}) => {
      for ( let i = 0; (i < 6) && ((await current()) !== mover.id); i++ ) { await ctx.nextTurn(); await pause(1500); }
      if ( before === "standing" ) await ctx.removeStatusEffects(mover, "prone");
      await together(where);
      const mark = await ctx.lastMessageId();
      const at = await ctx.position(mover);
      await ctx.nextTurn();
      await pause(2500);
      const end = await ctx.position(mover);
      return { mark, up: at.elevation ?? 0, prone: await prone(mover), still: (at.x === end.x) && (at.y === end.y) && ((at.elevation ?? 0) === (end.elevation ?? 0)), reason: (await said(mark, text.reason)).length, plain: (await said(mark, text.plain)).length };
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

    // 5. An Invisible occupant, then one out of play.
    await status(other, "invisible", true);
    await pause(500);
    r = await endTurn();
    const lines = await script("return game.messages.contents.slice(-6).map(m => ({ text: m.content, whisper: m.whisper.length }));");
    const open = lines.filter(l => !l.whisper).map(l => l.text).join(" ");
    ctx.expect(r.prone && !r.reason && (r.plain === 1), `5. on an Invisible creature's square: Prone, a line without the reason (${JSON.stringify(r)})`);
    ctx.expect(lines.some(l => l.whisper && l.text.includes(other.name)) && !open.includes(other.name), "5. the reason goes to the GM alone");
    await ctx.removeStatusEffects(other, "invisible");
    await script(`${HEAD} await o.update({ hidden: true }); return true;`, ids);
    r = await endTurn();
    ctx.expect(!r.prone && !r.reason && !r.plain, `5. on the square of a creature the GM hid: nothing (${JSON.stringify(r)})`);
    await script(`${HEAD} await o.update({ hidden: false }); return true;`, ids);

    // 6. Four squares, and the height.
    await script(`${HEAD} await o.update({ width: 2, height: 2 }); return true;`, ids);
    r = await endTurn("standing", { dx: 1 });
    ctx.expect(r.prone && r.still && (r.reason === 1), `6. on one of the four squares of a creature: Prone (${JSON.stringify(r)})`);
    await script(`${HEAD} await o.update({ width: 1, height: 1 }); return true;`, ids);
    const hp = await ctx.hp(mover);
    r = await endTurn("standing", { up: 5 });
    ctx.expect((r.up === 5) && !r.prone && r.still && !r.reason && ((await ctx.hp(mover)) === hp), `6. flying 5 ft up, just above a Medium creature: nothing, no fall (${JSON.stringify(r)})`);

    // 7. The grapple.
    const held = await script(`${HEAD} const activity = o.actor.items.map(i => i.system.activities?.contents?.[0]).find(Boolean); if ( !activity ) return null;
      const [e] = await m.actor.createEmbeddedDocuments("ActiveEffect", [{ name: "DAS test grapple", statuses: ["grappled"], origin: activity.uuid }]); return e.id;`, ids);
    r = await endTurn();
    const still = await script(`${HEAD} return m.actor.effects.some(e => e.statuses.has("grappled"));`, ids);
    ctx.expect(!!held && still && !r.prone && !r.reason, `7. Grappled by the creature of the square: nothing (${JSON.stringify({ held, still, ...r })})`);
    await ctx.removeStatusEffects(mover, "grappled");

    // 8. What spells place: the Guerrier away, the Zombi alone with it.
    const spells = "Compendium.dnd-players-handbook.spells.Item.";
    const away = { x: was.o.x, y: was.o.y };
    for ( const [label, id, falls] of [["a Spiritual Weapon", "phbsplSpiritualW", false], ["a conjured elemental", "phbsplConjureEle", false], ["an Unseen Servant", "phbsplUnseenServ", false],
      ["a steed", "phbsplFindSteed0", true]] ) {
      const made = await ctx.engine("summonAt", { tokenId: mage.id, itemId: await ctx.ensureItem(mage, spells + id), ...away });
      await pause(1500);
      const placed = made?.tokens?.[0];
      if ( !ctx.expect(!!placed, `8. ${label} is placed (${placed?.name ?? "nothing"})`) ) continue;
      // The Zombi two squares to the right of the Guerrier's, and the summoned token with it.
      await script("await canvas.scene.tokens.get(args.id).move({ x: args.x, y: args.y, elevation: 0, action: 'displace' }, { animate: false }); return true;", { id: placed.id, x: away.x + (2 * grid), y: away.y });
      r = await endTurn("standing", { dx: 2 });
      ctx.expect((r.prone === falls) && (r.reason === (falls ? 1 : 0)), `8. on the square of ${label}: ${falls ? "Prone" : "nothing"} (${JSON.stringify(r)})`);
      await clearSummons();
    }

    // 9. The last scroll: read with its consumption, only the placement is answered for the reader.
    const scroll = await ctx.engine("makeScroll", { tokenId: mage.id, spellUuid: `${spells}phbsplFlamingSph`, quantity: 1 });
    ctx.restore(() => ctx.call("remove-embedded-item", { documentType: "Actor", id: mage.actorId, itemId: scroll.itemId }).catch(() => {}));
    await script(`Hooks.once("dnd5e.preSummon", a => { a.getPlacement = async () => [{ x: args.x, y: args.y, elevation: 0, rotation: 0 }]; }); return true;`,
      { x: away.x + (2 * grid), y: away.y });
    // dnd5e asks which activity of the spell (summon or save), then may open its own window: answered as the reader would, by the page itself.
    await script(`const seen = window.dasScrollWindows = [], known = new Set(foundry.applications.instances.keys());
      const timer = setInterval(() => {
        for ( const [id, app] of foundry.applications.instances ) {
          if ( known.has(id) || !app.rendered ) continue;
          const use = app.element.querySelector("button[data-action='use']")
            ?? [...app.element.querySelectorAll("button[data-activity-id]")].find(b => app.item?.system.activities.get(b.dataset.activityId)?.type === "summon");
          if ( !use ) continue;
          known.add(id);
          seen.push(app.constructor.name + ": " + app.title);
          use.click();
        }
      }, 300);
      setTimeout(() => clearInterval(timer), 15000);
      canvas.scene.tokens.get(args.id).actor.items.get(args.item).system.activities.find(a => a.type === "cast")
        .use({ "dnd5e-combat": { confirmed: true, autoReact: "none" } }, { configure: false }).catch(err => seen.push("error: " + err.message));
      return true;`, { id: mage.id, item: scroll.itemId });
    let sphere = null;
    for ( let i = 0; (i < 20) && !sphere; i++ ) { await pause(700); sphere = (await ctx.liveTokens()).find(t => !there.has(t.id)) ?? null; }
    const shown = await script(`return window.dasScrollWindows.join(" | ") || "no window";`);
    const after = await script(`const t = canvas.scene.tokens.get(args.id), origin = t?.actor?.getFlag("dnd5e", "summon.origin");
      return { scroll: !!canvas.scene.tokens.get(args.mage).actor.items.get(args.item), origin: origin ?? null, found: !!(origin && await fromUuid(origin)), mark: t?.getFlag("dnd5e-combat", "noBody") ?? null };`,
    { id: sphere?.id ?? "", mage: mage.id, item: scroll.itemId });
    if ( ctx.expect(!!sphere && !after.scroll && !!after.origin && !after.found, `9. the last scroll read (${shown}): the sphere is there, the scroll is gone (${sphere?.name}, ${JSON.stringify(after)})`) ) {
      r = await endTurn("standing", { dx: 2 });
      ctx.expect(!r.prone && !r.reason, `9. on the square of that sphere: nothing (${JSON.stringify(r)})`);
    }
    await pause(500);
    await clearSummons();

    // 10. The setting.
    await ctx.engine("setting", { key: "sharedSpaceProne", value: false });
    r = await endTurn();
    ctx.expect(!r.prone && !r.reason, `10. the setting off: nothing (${JSON.stringify(r)})`);
    await ctx.engine("setting", { key: "sharedSpaceProne", value: true });

    // 3. (last) A turn taken back ends no turn.
    for ( let i = 0; (i < 6) && ((await current()) !== mover.id); i++ ) { await ctx.nextTurn(); await pause(1500); }
    await ctx.removeStatusEffects(mover, "prone");
    await together();
    await ctx.call("previous-turn", { combatId: ctx.ownCombat });
    await pause(2000);
    ctx.expect(!(await prone(mover)), "3. « previous turn » from the Zombi's turn: nothing");
  }
};
