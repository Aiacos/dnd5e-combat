/**
 * MOV-183 and MOV-151, in combat: the Wizard (a player's character) hovers at 5 ft next to the Zombie and is Prone.
 *  1. The player chooses Fly again in the token HUD, then a ground mode (landing): the window asks; given up, the Wizard stays at 5 ft and
 *     no window is left.
 *  2. The player drags the Wizard out of the Zombie's reach and forces it: the Opportunity Attack is offered once (declined), the Wizard
 *     has moved one square, still at 5 ft, without a fall.
 *  3. The landing again, forced with one window at most: it lands at 0 ft, without a fall nor damage.
 *  4. Grappled instead, dragged and forced: the Opportunity Attack is offered once too.
 * Put back: places, modes, statuses, hit points, the Zombie's disposition, the combat, the pause.
 */
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  name: "a Prone hoverer forced out of an enemy's reach, and landing — player",
  players: true,

  async run(ctx) {
    const mage = await ctx.token("Magicien");
    const zombi = await ctx.token("Zombi");
    const [home, zombiHome, hp0, size] = [await ctx.position(mage), await ctx.position(zombi), await ctx.hp(mage), await ctx.gridSize()];
    const gm = (code, args={}) => ctx.call("run-script", { code, args, waitMs: 8000 }).then(r => r?.result ?? r);
    for ( const [key, value] of [["altitude", true], ["climbSystem", true], ["autoFall", "combat"], ["refusalMode", "window"]] ) {
      const was = await ctx.engine("setting", { key, value });
      ctx.restore(() => ctx.engine("setting", { key, value: was?.before ?? value }));
    }
    const was = await gm(`const z = canvas.scene.tokens.get(args.z), m = canvas.scene.tokens.get(args.m), paused = game.paused;
      if ( paused ) await game.togglePause(false, { broadcast: true });
      return { disposition: z.disposition, mode: m._source.movementAction ?? null, paused };`, { z: zombi.id, m: mage.id });
    if ( was.paused ) ctx.restore(() => gm("await game.togglePause(true, { broadcast: true }); return true;"));
    const reset = () => gm(`const flags = { animate: false, "dnd5e-combat": { altitude: true, cleared: true }, constrainOptions: { ignoreWalls: true, ignoreTokens: true } };
      const m = canvas.scene.tokens.get(args.m), z = canvas.scene.tokens.get(args.z);
      await m.move([{ ...args.home, action: "displace" }], flags);
      await new Promise(r => setTimeout(r, 400));
      for ( const s of ["prone", "grappled", "hovering", "falling"] ) if ( m.actor.statuses.has(s) ) { await m.actor.toggleStatusEffect(s, { active: false }); await new Promise(r => setTimeout(r, 300)); }
      const lent = m.actor.effects.filter(e => e.getFlag("dnd5e-combat", "grantedSpeed")).map(e => e.id);
      if ( lent.length ) await m.actor.deleteEmbeddedDocuments("ActiveEffect", lent);
      await m.update({ movementAction: args.mode }, { "dnd5e-combat": { altitude: true } });
      await m.actor.update({ "system.attributes.hp.value": args.hp });
      await z.move([{ ...args.at, action: "displace" }], flags);
      await z.update({ disposition: args.disposition });
      return true;`, { m: mage.id, z: zombi.id, home, at: zombiHome, mode: was.mode, hp: hp0, disposition: was.disposition });
    ctx.restore(async () => { if ( ctx.ownCombat ) { await ctx.call("end-combat", { combatId: ctx.ownCombat }).catch(() => {}); ctx.ownCombat = null; } await reset(); });

    /** The Zombie, hostile, on the square to the right; the Wizard up at `elevation` with its statuses; a new combat, the Wizard first. */
    const place = async (statuses, elevation) => {
      if ( ctx.ownCombat ) { await ctx.call("end-combat", { combatId: ctx.ownCombat }); ctx.ownCombat = null; }
      await reset();
      await gm(`const flags = { animate: false, "dnd5e-combat": { altitude: true, cleared: true }, constrainOptions: { ignoreWalls: true, ignoreTokens: true } };
        const m = canvas.scene.tokens.get(args.m), z = canvas.scene.tokens.get(args.z);
        await z.update({ disposition: -1 });
        await z.move([{ x: args.home.x + args.size, y: args.home.y, elevation: args.home.elevation, action: "displace" }], flags);
        for ( const s of args.statuses ) { await m.actor.toggleStatusEffect(s, { active: true }); await new Promise(r => setTimeout(r, 400));
          if ( (s === "hovering") && args.up ) await m.move([{ x: args.home.x, y: args.home.y, elevation: args.home.elevation + args.up, action: "displace" }], flags); }
        return true;`, { m: mage.id, z: zombi.id, home, size, statuses, up: elevation });
      await pause(800);
      await ctx.startCombat([mage, zombi]);
      await pause(1000);
    };
    const read = () => gm(`const m = canvas.scene.tokens.get(args.id); return { x: m._source.x, elevation: m._source.elevation, mode: m.movementAction,
      falling: m.actor.statuses.has("falling"), hp: m.actor.system.attributes.hp.value };`, { id: mage.id });
    /** The engine's window on the player's client answered with \`button\` within \`ms\`: true if one opened. */
    const answer = (button, ms=3000) => ctx.asPlayer(`for ( let t = 0; t < args.ms; t += 200 ) {
        const app = [...foundry.applications.instances.values()].find(a => a.element?.classList?.contains("dnd5e-combat-legality"));
        if ( app ) { app.element.querySelector('button[data-action="' + args.button + '"]')?.click(); await new Promise(r => setTimeout(r, 600)); return true; }
        await new Promise(r => setTimeout(r, 200));
      }
      return false;`, { button, ms });
    const open = () => ctx.asPlayer(`return [...foundry.applications.instances.values()].filter(a => a.element?.classList?.contains("dnd5e-combat-legality")).length;`);
    const mode = to => ctx.asPlayer(`const m = canvas.tokens.get(args.id).document; await m.update({ movementAction: args.to }); await new Promise(r => setTimeout(r, 800)); return m.movementAction;`, { id: mage.id, to });
    const dragLeft = () => ctx.asPlayer(`const m = canvas.tokens.get(args.id).document;
      m.move([{ x: m._source.x - args.size, y: m._source.y, elevation: m._source.elevation, action: m.movementAction }], { method: "dragging" }); return true;`, { id: mage.id, size });
    /** Every reaction window of the Zombie within \`ms\`, declined: how many were offered. */
    const declined = async ms => {
      const seen = new Set();
      for ( const stop = Date.now() + ms; Date.now() < stop; ) {
        const r = await ctx.call("list-dialogs", { dialogsOnly: true, waitMs: 800 }).catch(() => null);
        for ( const w of (r?.windows ?? []).filter(w => (w.title ?? "").endsWith(` — ${zombi.name}`) && (w.buttons ?? []).some(b => b.action === "none") && !seen.has(w.id)) ) {
          seen.add(w.id);
          await ctx.call("answer-dialog", { id: w.id, button: "none" }).catch(() => {});
        }
        await pause(300);
      }
      return seen.size;
    };

    await place(["hovering", "prone"], 5);
    let s = await read();
    if ( !ctx.expect((s.elevation === home.elevation + 5) && (s.mode === "crawl"), `placed: Prone at 5 ft, crawling (${JSON.stringify(s)})`) ) return;

    // 1. Landing, given up.
    await mode("fly");
    await mode("crawl");
    ctx.expect(await answer("cancel"), "landing: the window asks the player first");
    await pause(1500);
    s = await read();
    ctx.expect((s.elevation === home.elevation + 5) && !(await open()), `given up: still at 5 ft, no window left (${s.elevation} ft)`);

    // 2. Forced out of the Zombie's reach.
    await dragLeft();
    ctx.expect(await answer("go"), "dragged out of reach: the window asks the player first");
    let offers = await declined(9000);
    ctx.expect(offers === 1, `the Opportunity Attack is offered once (${offers})`);
    s = await read();
    ctx.expect((s.x === home.x - size) && (s.elevation === home.elevation + 5) && !s.falling && (s.hp >= hp0), `moved one square at 5 ft, without a fall (${JSON.stringify(s)})`);
    ctx.expect(!(await open()), "no window left on the player's client");

    // 3. Landing, forced: one window at most, and none left behind (Prone takes the Fly Speed away: the gate used to ask again).
    await mode("crawl");
    await pause(1500);
    if ( await open() ) await answer("go");
    await pause(1000);
    s = await read();
    ctx.expect((s.elevation === home.elevation) && !s.falling && (s.hp >= hp0) && !(await open()), `forced: landed without a fall (${JSON.stringify(s)})`);

    // 4. Grappled, on the ground: the same loop, older than the hoverer's.
    await place(["grappled"], 0);
    await dragLeft();
    ctx.expect(await answer("go"), "Grappled, dragged out of reach: the window asks the player first");
    offers = await declined(9000);
    s = await read();
    ctx.expect((offers === 1) && (s.x === home.x - size), `the Opportunity Attack is offered once, and the Wizard has moved (${offers}, ${JSON.stringify(s)})`);
    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
