/**
 * Issue #400 (ATK-17): an attack at long range is told once. The range is checked at the use (no attack mode yet) and again at
 * the attack roll (with the roll's mode); the notice was remembered under a key holding the mode, so the first attack at long
 * range showed the notice twice (runtime/turn/turn.mjs, `assessRange`).
 * "Arène des refus" (`node tools/arene-refus.mjs`), `refusalMode` "window", automatic rolls off; no combat.
 *  1. The Guerrier des refus uses his shortbow at the Cible lointaine (155 ft: long range), then rolls the attack from the usage
 *     card (as the card's button does): exactly one long-range notice.
 *  2. The same again within the minute: no new notice.
 * Contrary: a step 0 with the Cible lointaine moved within normal range gives no notice at all.
 * Notices are counted by wrapping `ui.notifications.info` in the GM client (put back at the end); positions and settings are put back.
 */
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  name: "issue #400 — the long-range notice is shown once for the first attack (use, then its roll)",
  scene: "Arène des refus",

  async run(ctx) {
    const { tokens } = await ctx.scene();
    if ( !["Guerrier des refus", "Cible lointaine des refus"].every(n => tokens.some(t => t.name === n)) ) {
      ctx.log("Arène des refus required (tools/arene-refus.mjs): not applicable");
      return;
    }
    const fighter = await ctx.token("Guerrier des refus");
    const far = await ctx.token("Cible lointaine des refus");
    const script = async (code, args={}) => (await ctx.call("run-script", { code, args, waitMs: 20000 }))?.result;
    for ( const [key, value] of [["refusalMode", "window"], ["autoUsage", false]] ) {
      const before = (await ctx.engine("setting", { key }))?.now;
      ctx.restore(() => ctx.engine("setting", { key, value: before }));
      await ctx.engine("setting", { key, value });
    }
    const grid = await ctx.gridSize();
    const home = { fighter: await ctx.position(fighter), far: await ctx.position(far) };
    const place = (token, x, y) => ctx.call("move-token", { tokenId: token.id, x, y, elevation: 0 });
    for ( const [token, at] of [[fighter, home.fighter], [far, home.far]] ) ctx.restore(() => place(token, at.x, at.y).catch(() => {}));
    const shortbow = await ctx.itemId(fighter.id, "shortbow").catch(() => null);
    if ( !ctx.expect(!!shortbow, "the Guerrier has a shortbow") ) return;

    await script(`globalThis.__das400 = []; globalThis.__das400Info ??= ui.notifications.info;
      ui.notifications.info = function(message, options) { globalThis.__das400.push(String(message)); return globalThis.__das400Info.call(this, message, options); }; return true;`);
    ctx.restore(() => script(`if ( globalThis.__das400Info ) ui.notifications.info = globalThis.__das400Info; delete globalThis.__das400Info; delete globalThis.__das400; return true;`));
    const notes = async () => ((await script(`return globalThis.__das400 ?? [];`)) ?? []).filter(n => /long range|portée longue|longo alcance/i.test(n));

    /** Uses the shortbow at `target`, then rolls its attack attached to the usage card; returns the attack card id. */
    const attack = async target => {
      const since = await ctx.lastMessageId();
      await script(`canvas.tokens.get(args.target).setTarget(true, { releaseOthers: true });
        const activity = canvas.tokens.get(args.t).actor.items.get(args.i).system.activities.find(a => a.type === "attack");
        const r = await activity.use({}, { configure: false });
        if ( r?.message ) await activity.rollAttack({}, { configure: false }, { data: { system: { origin: r.message.id } } });
        return true;`, { t: fighter.id, i: shortbow, target: target.id });
      await pause(2500);
      return (await ctx.messagesSince(since)).find(m => m.type === "attack")?.id ?? null;
    };

    // 0. Contrary: within normal range (four squares), no notice.
    await place(far, home.fighter.x + 4 * grid, home.fighter.y);
    await pause(1000);
    let before = (await notes()).length;
    let card = await attack(far);
    let told = (await notes()).length - before;
    ctx.expect(!!card && (told === 0), `within normal range: an attack card, no long-range notice (card ${!!card}, ${told} notice(s))`);

    // 1. Long range, first attack: one notice for the use and its roll together.
    await place(far, home.far.x, home.far.y);
    await pause(1000);
    before = (await notes()).length;
    card = await attack(far);
    told = (await notes()).length - before;
    ctx.expect(!!card && (told === 1), `long range, first attack (use then roll): exactly one notice (card ${!!card}, ${told} notice(s))`);

    // 2. Again within the minute: none.
    before = (await notes()).length;
    card = await attack(far);
    told = (await notes()).length - before;
    ctx.expect(!!card && (told === 0), `long range, again within the minute: no new notice (card ${!!card}, ${told} notice(s))`);
  }
};
