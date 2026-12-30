/**
 * §290: combat windows without delay, world `dnd-6`, Test Arena. Needs a **connected** player whose character is on the scene
 * (in practice `claude player` and the Paladin, from the built-in browser); without one, not applicable. The Cleric casts Sacred
 * Flame on this character: its save is asked of the player. Checks:
 *  - the GM notes the wait (player, character, what);
 *  - no countdown: beyond the windows' delay, the question still waits, and the tracking window has opened for the GM;
 *  - "Force": the window closes for the player, its roll leaves without a dialog, the wait disappears; the GM's panel stays open,
 *    faded (§568).
 * `HOLD=<ms>` keeps the wait open that long before forcing (to watch both screens). Restores the two settings.
 */
const MODULE_ID = "dnd5e-combat";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const DELAY = 4;   // seconds: the windows' delay during the scenario

export default {
  name: "fenetres-sans-delai — le MJ voit qui il attend, et force",

  async run(ctx) {
    const { tokens } = await ctx.scene();
    const players = await ctx.call("list-players", {});
    const player = players.find(p => p.active && (p.role < 4) && tokens.some(t => (t.actorId === p.characterId) && (t.name !== "Clerc")));
    if ( !player || !tokens.some(t => t.name === "Clerc") ) {
      ctx.log("a connected player whose character is on the scene, and the Clerc, required: not applicable");
      return;
    }
    const target = tokens.find(t => t.actorId === player.characterId);
    const cleric = await ctx.token("Clerc");
    const flame = await ctx.itemId(cleric.id, "sacred-flame");
    for ( const [key, value] of [["combatWindowUnlimited", true], ["combatWindowSeconds", DELAY]] ) {
      const { before } = await ctx.engine("setting", { key, value });
      ctx.restore(() => ctx.engine("setting", { key, value: before }).catch(() => {}));
    }
    const hp = await ctx.hp(target);
    ctx.restore(() => ctx.setHp(target, hp));

    const since = await ctx.lastMessageId();
    await ctx.use({ tokenId: cleric.id, itemId: flame, targetTokenIds: [target.id], usageConfig: { [MODULE_ID]: { confirmed: true } } });
    let wait = null;
    for ( const stop = Date.now() + 15000; !wait && (Date.now() < stop); await pause(500) ) {
      wait = (await ctx.engine("waits", {})).waits.find(w => w.actor?.endsWith(target.actorId));
    }
    ctx.expect(!!wait, `${player.name}'s wait is recorded (${JSON.stringify(wait ?? null)})`);
    if ( !wait ) return;
    ctx.expect((wait.userName === player.name) && !!wait.label, `who and what: ${wait.userName}, « ${wait.label} »`);

    await pause((DELAY + 2) * 1000);
    const later = await ctx.engine("waits", {});
    ctx.expect(later.waits.some(w => w.id === wait.id), `past the delay (${DELAY} s), the question is still waiting`);
    ctx.expect(later.window, "the follow-up window opened at the GM");
    if ( process.env.HOLD ) await pause(Number(process.env.HOLD));

    const { forced } = await ctx.engine("forcePlayerWait", { id: wait.id });
    ctx.expect(forced, "« Forcer » accepted");
    let rolled = null;
    for ( const stop = Date.now() + 15000; !rolled && (Date.now() < stop); await pause(700) ) {
      rolled = (await ctx.messagesSince(since)).find(m => (m.actorId === target.actorId) && (m.type === "save"));
    }
    ctx.expect(!!rolled, `${target.name}'s roll goes out without a dialog (« ${(rolled?.flavor ?? "").slice(0, 60)} »)`);
    await pause(1500);
    const after = await ctx.engine("waits", {});
    ctx.expect(!after.waits.some(w => w.id === wait.id), "l'attente a disparu");
    // §568: the panel no longer closes itself when the queue empties; it stays open, faded.
    ctx.expect(!after.waits.length ? (after.window && after.faded) : true, "the queue is empty: the panel stays open, faded (§568)");

    // A button window (§282, Heroic Inspiration after the save): no countdown, forced → "Keep the roll".
    const inspired = async () => !!(await ctx.call("get-actor", { actorId: target.actorId }))?.system?.attributes?.inspiration;
    const was = await inspired();
    ctx.restore(() => ctx.call("update-actor", { actorId: target.actorId, actorData: { "system.attributes.inspiration": was } }));
    await ctx.call("update-actor", { actorId: target.actorId, actorData: { "system.attributes.inspiration": true } });
    await ctx.use({ tokenId: cleric.id, itemId: flame, targetTokenIds: [target.id], usageConfig: { [MODULE_ID]: { confirmed: true } } });
    const next = async (seen, ms=15000) => {
      for ( const stop = Date.now() + ms; Date.now() < stop; await pause(500) ) {
        const w = (await ctx.engine("waits", {})).waits.find(x => !seen.includes(x.id) && x.actor?.endsWith(target.actorId));
        if ( w ) return w;
      }
      return null;
    };
    const save = await next([wait.id]);
    ctx.expect(!!save, "second save expected");
    if ( !save ) return;
    await ctx.engine("forcePlayerWait", { id: save.id });
    const heroic = await next([wait.id, save.id]);
    ctx.expect(!!heroic, `then the Inspiration héroïque question waits (« ${heroic?.label ?? ""} »)`);
    if ( !heroic ) return;
    await pause((DELAY + 2) * 1000);
    ctx.expect((await ctx.engine("waits", {})).waits.some(w => w.id === heroic.id), "it is still waiting past the delay");
    if ( process.env.HOLD ) await pause(Number(process.env.HOLD));
    await ctx.engine("forcePlayerWait", { id: heroic.id });
    await pause(2500);
    ctx.expect(!(await ctx.engine("waits", {})).waits.some(w => w.id === heroic.id), "forced, it closes");
    ctx.expect(await inspired(), "forced: « Garder le jet », the Inspiration is not spent");
  }
};
