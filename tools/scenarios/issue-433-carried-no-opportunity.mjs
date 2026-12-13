/**
 * Issue #433 — a creature that cannot move by itself is carried or dragged when its token moves: no Opportunity Attack, and the token
 * goes where it is dragged. Test arena, in combat: the Zombi (Hostile) beside the Wizard (a player's character), dragged two squares
 * away as the core plays a drag (`TokenDocument#move`, `method: "dragging"`).
 *  1. the GM drags the Wizard at 0 Hit Points, Unconscious: nothing offered, the token is moved;
 *  2. the same with the Wizard Paralyzed at full Hit Points;
 *  3. control — the Wizard able to move: the Opportunity Attack is offered, and the token moves once the window is closed;
 *  4. control — the Wizard drops to 0 Hit Points while the window is open: the token stays;
 *  5. on the player's client, his own Unconscious character: his Speed is 0, so the « do it anyway » window; forced, nothing is
 *     offered and the token is moved.
 * Put back: places, disposition, hit points, statuses, the combat.
 */
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

/** Starts the drag and returns at once: the outcome is read from outside (an Opportunity Attack window holds the move). */
const DRAG = `
  if ( canvas.scene?.id !== args.scene ) { await game.scenes.get(args.scene)?.view(); await new Promise(r => setTimeout(r, 3000)); }
  for ( let i = 0; (i < 40) && !game.combats.get(args.cid)?.started; i++ ) await new Promise(r => setTimeout(r, 250));
  const tok = canvas.tokens.get(args.token)?.document;
  if ( !tok?.isOwner ) return { error: "no token of one's own" };
  const before = new Set(foundry.applications.instances.values());
  tok.move([{ x: args.x, y: args.y, elevation: tok.elevation, level: tok.level, action: "walk" }], { method: "dragging" })
    .catch(err => console.error("issue 433 drag", err));
  let window = null;
  for ( let i = 0; args.force && (i < 16) && !window; i++ ) {
    await new Promise(r => setTimeout(r, 250));
    const app = [...foundry.applications.instances.values()].find(a => !before.has(a) && a.rendered && a.element?.querySelector('button[data-action="go"]'));
    if ( !app ) continue;
    window = app.element.querySelector(".window-content")?.textContent?.trim().replace(/\\s+/g, " ").slice(0, 160) ?? "";
    app.element.querySelector('button[data-action="go"]').click();
  }
  return { user: game.user.name, window, hp: tok.actor.system.attributes.hp.value, statuses: [...tok.actor.statuses] };`;

export default {
  name: "issue #433 — a creature that cannot move by itself is dragged without an Opportunity Attack",
  players: true,

  async run(ctx) {
    const mage = await ctx.token("Magicien");
    const zombi = await ctx.token("Zombi");
    const { sceneId } = await ctx.scene();
    const size = await ctx.gridSize();
    const home = await ctx.position(mage);
    const zombiHome = await ctx.position(zombi);
    const hp0 = await ctx.hp(mage);
    const script = async (code, args={}) => (await ctx.call("run-script", { waitMs: 8000, args, code }))?.result;
    const disposition = await script("return canvas.scene.tokens.get(args.id).disposition;", { id: zombi.id });
    const setDisposition = d => script("await canvas.scene.tokens.get(args.id).update({ disposition: args.d }); return true;", { id: zombi.id, d });
    const status = (statusId, active) => ctx.call("set-status", { tokenId: mage.id, statusId, active })
      .catch(err => ctx.log(`${statusId} not set: ${err.message}`));

    const reset = async () => {
      if ( ctx.ownCombat ) { await ctx.call("end-combat", { combatId: ctx.ownCombat }).catch(err => ctx.log(`combat not ended: ${err.message}`)); ctx.ownCombat = null; }
      await ctx.setHp(mage, hp0);
      await pause(1200);   // healed from 0, dnd5e takes Unconscious away itself
      const { statuses } = await script("return { statuses: [...canvas.scene.tokens.get(args.id).actor.statuses] };", { id: mage.id });
      for ( const s of ["unconscious", "paralyzed", "prone", "dead"] ) if ( statuses.includes(s) ) await status(s, false);
      await ctx.call("move-token", { tokenId: mage.id, x: home.x, y: home.y, elevation: home.elevation ?? 0, levelId: home.level });
      await pause(800);
    };
    ctx.restore(async () => {
      await reset();
      await setDisposition(disposition);
      await ctx.call("move-token", { tokenId: zombi.id, x: zombiHome.x, y: zombiHome.y, elevation: zombiHome.elevation ?? 0, levelId: zombiHome.level });
    });
    await setDisposition(-1);
    await ctx.call("move-token", { tokenId: zombi.id, x: home.x - size, y: home.y, elevation: home.elevation ?? 0, levelId: home.level });

    const offers = async () => (await ctx.engineLog()).filter(l => /Opportunity Attack offered/.test(l) && l.includes(mage.name)).length;
    const away = home.x + 2 * size;
    const place = async () => (await ctx.position(mage)).x;
    /** A fresh combat, the Wizard prepared, the drag; `during` runs once the window is offered. Waits for the move, 20 s at most. */
    const drag = async (label, { prepare=null, player=false, during=null }={}) => {
      await reset();
      await ctx.startCombat([mage, zombi]);
      await pause(1000);
      await prepare?.();
      await pause(1200);
      const before = await offers();
      const args = { scene: sceneId, token: mage.id, cid: ctx.ownCombat, x: away, y: home.y, force: player };
      const started = player ? await ctx.asPlayer(DRAG, args) : (await ctx.call("run-script", { code: DRAG, args, waitMs: 25000 }))?.result;
      let offered = false;
      let x = home.x;
      for ( const until = Date.now() + 20000; (Date.now() < until) && (x !== away); await pause(500) ) {
        if ( !offered && ((await offers()) > before) ) { offered = true; await during?.(); }
        x = await place();
      }
      offered ||= (await offers()) > before;
      ctx.log(`${label}: ${JSON.stringify({ started, offered, x, away })}`);
      return { ...started, offered, moved: x === away };
    };
    const told = r => `offered ${r.offered}, moved ${r.moved}, ${r.hp} HP, ${(r.statuses ?? []).join("+") || "no status"}${r.error ? `, ${r.error}` : ""}`;
    const down = () => ctx.setHp(mage, 0);   // in combat, dnd5e adds Unconscious itself

    let r = await drag("1. GM, unconscious", { prepare: down });
    ctx.expect(r.statuses?.includes("unconscious") && (r.hp === 0) && !r.offered && r.moved, `1. Unconscious at 0 HP, dragged by the GM: nothing offered, moved (${told(r)})`);

    r = await drag("2. GM, paralyzed", { prepare: () => status("paralyzed", true) });
    ctx.expect(r.statuses?.includes("paralyzed") && (r.hp > 0) && !r.offered && r.moved, `2. Paralyzed, dragged by the GM: nothing offered, moved (${told(r)})`);

    r = await drag("3. GM, able to move");
    ctx.expect(r.offered && r.moved, `3. control, able to move: the Opportunity Attack is offered, then the token moves (${told(r)})`);

    r = await drag("4. GM, drops meanwhile", { during: () => ctx.setHp(mage, 0) });
    ctx.expect(r.offered && !r.moved, `4. control, drops to 0 HP while the window is open: the token stays (${told(r)})`);

    r = await drag("5. player, unconscious", { prepare: down, player: true });
    ctx.expect(!!r.window && !r.offered && r.moved, `5. the player drags his own Unconscious character, forced: nothing offered, moved (window: ${r.window ?? "none"}; ${told(r)})`);

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
