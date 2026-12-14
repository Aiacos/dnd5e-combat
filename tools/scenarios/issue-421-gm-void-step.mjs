/**
 * Issues #421/#422 (step 2) — the GM drags a walking creature into the void: a window offers to make it jump (it falls), to move
 * it down (no fall) or to cancel. It used to be stopped in silence. Test arena (one level), a 20 ft Surface « platform » two
 * squares wide under the Wizard, « Climbing and falling » on. On the GM's client, as the core plays a drag:
 *  1. one square east, still on the platform: no window, 20 ft;
 *  2. two squares east, « Make … jump … »: over the void, then on the ground (0 ft), hurt by the fall, Prone;
 *  3. the same, « Move … down … »: on the ground at 0 ft, over the void square, unhurt, not Prone;
 *  4. the same, « Cancel »: nothing moves (20 ft, on the platform);
 *  5. the jump in combat: the window, then the fall;
 *  6. the contrary: the switch off — no window, free elevation, still at 20 ft over the void.
 * The window names the distance and the place: « 20 ft down to the ground » (one level).
 * Put back: the switch, the platform, the Wizard's place, hit points, statuses, mode, the combat.
 */
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

/** On the GM's page: drag as the core does; when the void window opens, read it and press `args.choice`; read where it ends. */
export const GM_DRAG = `
  if ( canvas.scene?.id !== args.scene ) { await game.scenes.get(args.scene)?.view(); await new Promise(r => setTimeout(r, 3000)); }
  const tok = canvas.tokens.get(args.token)?.document;
  if ( !tok ) return { error: "no token" };
  const hpBefore = tok.actor.system.attributes.hp.value;
  const before = new Set(foundry.applications.instances.values());
  const wp = args.path.map(p => ({ x: p.x, y: p.y, elevation: tok.elevation, level: tok.level, action: tok.movementAction ?? "walk" }));
  let settled = false;
  const moved = tok.move(wp, { method: "dragging", ...(args.free ? { constrainOptions: { ignoreWalls: true, ignoreCost: true } } : {}) })
    .catch(err => "error " + err.message).finally(() => { settled = true; });
  let window = null;
  // The window opens within a second of the drag; a move already settled with no window for 1.5 s has none.
  for ( let i = 0; (i < 24) && !window && !(settled && (i >= 6)); i++ ) {
    await new Promise(r => setTimeout(r, 250));
    const app = [...foundry.applications.instances.values()].find(a => !before.has(a) && a.rendered && a.element?.querySelector('button[data-action="jump"]'));
    if ( !app ) continue;
    window = { title: app.title, text: app.element.querySelector(".window-content p")?.textContent?.trim() ?? "",
      buttons: [...app.element.querySelectorAll("button[data-action]")].map(b => b.textContent.trim()).filter(Boolean) };
    app.element.querySelector('button[data-action="' + args.choice + '"]')?.click();
  }
  await Promise.race([moved, new Promise(r => setTimeout(r, 6000))]);
  await new Promise(r => setTimeout(r, args.wait ?? 4000));
  return { window, x: tok.x, elevation: tok.elevation, level: tok.level, prone: tok.actor.statuses.has("prone"),
    hp: tok.actor.system.attributes.hp.value, hpBefore };`;

export default {
  name: "issue #421/#422 — the GM drags a creature into the void: jump, move down or cancel",

  async run(ctx) {
    const mage = await ctx.token("Magicien");
    const home = await ctx.position(mage);
    const hp0 = await ctx.hp(mage);
    const { sceneId } = await ctx.scene();
    const size = await ctx.gridSize();
    const { before: switch0 } = await ctx.engine("setting", { key: "climbSystem", value: true });
    ctx.restore(() => ctx.engine("setting", { key: "climbSystem", value: switch0 }).catch(err => ctx.log(`switch not put back: ${err.message}`)));
    const reset = async elevation => {
      if ( ctx.ownCombat ) { await ctx.call("end-combat", { combatId: ctx.ownCombat }).catch(err => ctx.log(`combat not ended: ${err.message}`)); ctx.ownCombat = null; }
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
    ctx.restore(() => regionId && ctx.call("delete-scene-object", { sceneId, type: "Region", objectId: regionId }).catch(err => ctx.log(`platform not removed: ${err.message}`)));
    if ( !ctx.expect(!!regionId, "a 20 ft platform under the Wizard") ) return;

    const drag = async (squares, choice, { combat=false }={}) => {
      if ( combat ) { await ctx.startCombat([mage]); await pause(1500); }
      const r = (await ctx.call("run-script", { code: GM_DRAG, args: { scene: sceneId, token: mage.id, path: [{ x: home.x + squares * size, y: home.y }],
        choice, wait: combat ? 6000 : 4000 }, waitMs: 30000 }))?.result ?? {};
      ctx.log(`GM drag ${squares} square(s), ${choice}${combat ? ", in combat" : ""}: ${JSON.stringify(r)}`);
      return r;
    };
    const over = home.x + 2 * size;   // the first square over the void (the platform is two squares wide)

    // 1. On the platform: no window.
    await reset(20);
    let r = await drag(1, "jump");
    ctx.expect(!r.error && !r.window && (r.elevation === 20) && (r.x === home.x + size), `1. one square, on the platform: no window, 20 ft (${r.error ?? `${r.window ? "window" : "none"}, ${r.elevation} ft`})`);

    // 2. Jump.
    await reset(20);
    r = await drag(2, "jump");
    ctx.expect(!!r.window, `2. past the edge: the void window (${r.window ? `${r.window.title} — ${r.window.buttons.join(" | ")}` : "none"})`);
    ctx.expect(/20 ft/.test(r.window?.text ?? "") && /ground/i.test(r.window?.text ?? ""), `2. it names the distance and the place (${r.window?.text ?? "none"})`);
    ctx.expect((r.x === over) && (r.elevation === 0), `2. jump: over the void, then on the ground (${r.x === over ? "over the void" : r.x}, ${r.elevation} ft)`);
    ctx.expect((r.hp < r.hpBefore) && r.prone, `2. jump: hurt by the fall and Prone (${r.hpBefore} → ${r.hp} HP, prone ${r.prone})`);

    // 3. Move down.
    await reset(20);
    r = await drag(2, "down");
    ctx.expect(!!r.window && (r.x === over) && (r.elevation === 0), `3. move down: on the ground, over the void square (${r.x === over ? "over the void" : r.x}, ${r.elevation} ft)`);
    ctx.expect((r.hp >= r.hpBefore) && !r.prone, `3. move down: unhurt, not Prone (${r.hpBefore} → ${r.hp} HP, prone ${r.prone})`);

    // 4. Cancel.
    await reset(20);
    r = await drag(2, "cancel");
    ctx.expect(!!r.window && (r.x === home.x) && (r.elevation === 20), `4. cancel: nothing moves (${r.x === home.x ? "home" : r.x}, ${r.elevation} ft)`);

    // 5. Jump in combat.
    await reset(20);
    r = await drag(2, "jump", { combat: true });
    ctx.expect(!!r.window && (r.x === over) && (r.elevation === 0) && (r.hp < r.hpBefore), `5. in combat: the window, then the fall (${r.window ? "window" : "none"}, ${r.elevation} ft, ${r.hpBefore} → ${r.hp} HP)`);

    // 6. The switch off: free elevation, no window.
    await reset(20);
    await ctx.engine("setting", { key: "climbSystem", value: false });
    await pause(800);
    r = await drag(2, "jump");
    ctx.expect(!r.window && (r.x === over) && (r.elevation === 20) && (r.hp >= r.hpBefore), `6. switch off: no window, still at 20 ft over the void (${r.window ? "window" : "none"}, ${r.elevation} ft)`);
    await ctx.engine("setting", { key: "climbSystem", value: true });

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
