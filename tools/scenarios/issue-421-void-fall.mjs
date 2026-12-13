/**
 * Issues #421/#422 (steps 1 and 3) — a player drags a creature off a ledge: a window asks « Jump? ». Yes: it falls (it no longer
 * hangs in the air, step 1); no: it stops on the last square before the edge. Test arena (one level), a 20 ft Surface « platform »
 * two squares wide under the Wizard (a player's character), « Climbing and falling » on. On the player's client, as the core plays a
 * drag (`TokenDocument#move`, `method: "dragging"`, same elevation and level):
 *  1. one square east, still on the platform: no window, no fall — 20 ft, hit points kept;
 *  2. two squares east, past the edge, out of combat, « Jump »: over the void, then on the ground (0 ft), hurt, Prone;
 *  3. the same in combat: the window, then the fall; the two squares walked are paid (10 ft);
 *  4. « Stay on the edge »: on the edge square (one square east), 20 ft, unhurt;
 *  5. the contrary: the switch off — no window, free elevation, the Wizard stays at 20 ft over the void, unhurt.
 * The window names the distance and the place: « 20 ft down to the ground » (one level).
 * Put back: the switch, the platform, the Wizard's place, hit points, statuses, mode, the combat.
 */
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

/** On the player's page: drag as the core does; when the void window opens, read it and press `args.choice`; read where it ends. */
const DRAG = `
  if ( canvas.scene?.id !== args.scene ) { await game.scenes.get(args.scene)?.view(); await new Promise(r => setTimeout(r, 3000)); }
  if ( args.cid ) for ( let i = 0; (i < 40) && !game.combats.get(args.cid)?.started; i++ ) await new Promise(r => setTimeout(r, 250));
  const tok = canvas.tokens.get(args.token)?.document;
  if ( !tok ) return { error: "no token" };
  if ( !tok.isOwner ) return { error: "not owner" };
  const hpBefore = tok.actor.system.attributes.hp.value;
  const before = new Set(foundry.applications.instances.values());
  const wp = args.path.map(p => ({ x: p.x, y: p.y, elevation: tok.elevation, level: tok.level, action: tok.movementAction ?? "walk" }));
  let settled = false;
  const moved = tok.move(wp, { method: "dragging" }).catch(err => "error " + err.message).finally(() => { settled = true; });
  let window = null;
  // The window opens within a second of the drag; a move already settled with no window for 1.5 s has none.
  for ( let i = 0; (i < 24) && !window && !(settled && (i >= 6)); i++ ) {
    await new Promise(r => setTimeout(r, 250));
    const app = [...foundry.applications.instances.values()].find(a => !before.has(a) && a.rendered && a.element?.querySelector('button[data-action="stay"]'));
    if ( !app ) continue;
    window = { title: app.title, text: app.element.querySelector(".window-content p")?.textContent?.trim() ?? "",
      buttons: [...app.element.querySelectorAll("button[data-action]")].map(b => b.textContent.trim()).filter(Boolean) };
    app.element.querySelector('button[data-action="' + args.choice + '"]')?.click();
  }
  await Promise.race([moved, new Promise(r => setTimeout(r, 6000))]);
  await new Promise(r => setTimeout(r, args.wait ?? 4000));
  return { user: game.user.name, window, x: tok.x, elevation: tok.elevation, prone: tok.actor.statuses.has("prone"),
    falling: tok.actor.statuses.has("falling"), hp: tok.actor.system.attributes.hp.value, hpBefore };`;

export default {
  name: "issue #421/#422 — a player drags a creature off a ledge: « Jump? » — yes falls, no stops on the edge",
  players: true,

  async run(ctx) {
    const mage = await ctx.token("Magicien");
    const home = await ctx.position(mage);
    const hp0 = await ctx.hp(mage);
    const { sceneId } = await ctx.scene();
    const size = await ctx.gridSize();
    const { before: switch0 } = await ctx.engine("setting", { key: "climbSystem", value: true });
    ctx.restore(() => ctx.engine("setting", { key: "climbSystem", value: switch0 }).catch(() => {}));
    const reset = async elevation => {
      if ( ctx.ownCombat ) { await ctx.call("end-combat", { combatId: ctx.ownCombat }).catch(() => {}); ctx.ownCombat = null; }
      await ctx.call("update-scene-object", { type: "Token", objectId: mage.id, data: { movementAction: "walk" } }).catch(err => ctx.log(`mode not reset: ${err.message}`));
      for ( const s of ["prone", "falling"] ) await ctx.call("set-status", { tokenId: mage.id, statusId: s, active: false }).catch(err => ctx.log(`${s} not cleared: ${err.message}`));
      await ctx.setHp(mage, Math.max(hp0, 30));
      await ctx.call("move-token", { tokenId: mage.id, x: home.x, y: home.y, elevation, levelId: home.level });
      await pause(1500);
    };
    ctx.restore(async () => { await reset(home.elevation ?? 0); await ctx.setHp(mage, hp0); });

    const surf = await ctx.call("create-surface", { sceneId, name: "Issue 421 platform", elevation: 20, placement: "both",
      shapes: [{ type: "rectangle", x: home.x, y: home.y, width: 2 * size, height: size }] });
    const regionId = surf?.regionId ?? surf?.id ?? surf?.region?.id;
    ctx.restore(() => regionId && ctx.call("delete-scene-object", { sceneId, type: "Region", objectId: regionId }).catch(() => {}));
    if ( !ctx.expect(!!regionId, "a 20 ft platform under the Wizard") ) return;

    const drag = async (squares, { combat=false, choice="jump" }={}) => {
      if ( combat ) { await ctx.startCombat([mage]); await pause(1500); }
      const r = await ctx.asPlayer(DRAG, { scene: sceneId, token: mage.id, path: [{ x: home.x + squares * size, y: home.y }],
        cid: combat ? ctx.ownCombat : null, choice, wait: combat ? 6000 : 4000 });
      ctx.log(`drag ${squares} square(s)${combat ? ", in combat" : ""}, ${choice}: ${JSON.stringify(r)}`);
      return r ?? {};
    };

    // 1. On the platform.
    await reset(20);
    let r = await drag(1);
    ctx.expect(!r.error && !r.window && (r.elevation === 20) && (r.hp >= r.hpBefore) && !r.prone,
      `1. one square, still on the platform: no window, no fall (${r.error ?? `${r.window ? "window" : "none"}, ${r.elevation} ft, ${r.hp} HP`})`);

    // 2–3. Past the edge, out of combat then in combat.
    for ( const [n, combat] of [["2", false], ["3", true]] ) {
      await reset(20);
      r = await drag(2, { combat });
      const where = combat ? "in combat" : "out of combat";
      ctx.expect(!!r.window, `${n}. ${where}: the « Jump? » window (${r.window ? `${r.window.text} — ${r.window.buttons.join(" | ")}` : r.error ?? "none"})`);
      if ( n === "2" ) ctx.expect(/20 ft/.test(r.window?.text ?? "") && /ground/.test(r.window?.text ?? ""), `2. it names the distance and the place (${r.window?.text ?? "none"})`);
      ctx.expect(!r.error && (r.x === home.x + 2 * size), `${n}. past the edge, ${where}: the drag goes over the void (${r.error ?? r.x})`);
      ctx.expect(r.elevation === 0, `${n}. ${where}: on the ground after the fall (${r.elevation} ft)`);
      ctx.expect((r.hp < r.hpBefore) && r.prone, `${n}. ${where}: hurt by the fall and Prone (${r.hp} HP, prone ${r.prone})`);
      if ( combat ) {
        // The walk pays its squares like any move: two squares, the second one over the void.
        const spent = (await ctx.engine("movement", { tokenId: mage.id })).combat?.spent;
        ctx.expect(spent === 2 * 5, `3. in combat: the two squares walked are paid, the one over the void included (${spent} ft)`);
      }
    }

    // 4. « Stay on the edge »: the walk stops on the last square before the void.
    await reset(20);
    r = await drag(2, { choice: "stay" });
    ctx.expect(!!r.window && (r.x === home.x + size) && (r.elevation === 20) && (r.hp >= r.hpBefore) && !r.prone,
      `4. stay: on the edge square, 20 ft, unhurt (${r.error ?? `${r.window ? "window" : "no window"}, x ${r.x === home.x + size ? "edge" : r.x}, ${r.elevation} ft, ${r.hp} HP`})`);

    // 5. The switch off: free elevation.
    await reset(20);
    await ctx.engine("setting", { key: "climbSystem", value: false });
    await pause(800);
    r = await drag(2);
    ctx.expect(!r.error && !r.window && (r.elevation === 20) && (r.hp >= r.hpBefore) && !r.prone,
      `5. switch off: no window, no fall, still at 20 ft (${r.error ?? `${r.window ? "window" : "none"}, ${r.elevation} ft, ${r.hp} HP`})`);
    await ctx.engine("setting", { key: "climbSystem", value: true });

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
