/**
 * §125, played on one client (the GM's or a player's): the targets an action holds against the ones set by hand. "Arène des refus", out of
 * combat; the Mage's Ray of Frost is the use of a sheet or a bar (no `engaged`). The checks 1 to 6 of `stale-in-flight-targets` and of
 * `stale-in-flight-targets-player`; `page(code, args)` runs a function body on that client.
 */
export const MODULE_ID = "dnd5e-combat";
export const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

/** Returns the table and the helpers, the Mannequin next to the Guerrier, Help just used on it (the hold is up, its target released). */
export async function handTargets(ctx, page, { player=false }={}) {
  const fighter = await ctx.token("Guerrier des refus");
  const dummy = await ctx.token("Mannequin des refus");
  const mage = await ctx.token("Mage des refus");
  const script = (code, args={}) => page(`
    const { forgetInFlight } = await import("/modules/${MODULE_ID}/scripts/adapter/engine/show-targets.mjs");
    const { stopTargeting } = await import("/modules/${MODULE_ID}/scripts/ui/pointer.mjs");
    const { engage } = await import("/modules/${MODULE_ID}/scripts/runtime/engine/actions.mjs");
    const { openLegalityDialogs, closeLegalityDialogs } = await import("/modules/${MODULE_ID}/scripts/runtime/turn/turn.mjs");
    const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
    const [F, D, M] = [args.f, args.d, args.m].map(id => canvas.scene.tokens.get(id));
    const activityOf = (token, identifier, type) => token.actor.items.find(i => i.system.identifier === identifier).system.activities.find(a => a.type === type);
    const untarget = () => { for ( const t of [...game.user.targets] ) t.setTarget(false, { releaseOthers: false }); };
    ${code}`, { f: fighter.id, d: dummy.id, m: mage.id, ...args });
  const fixed = [["refusalMode", "window"], ["autoFall", "off"]];
  for ( const [key, value] of fixed ) {
    const before = (await ctx.engine("setting", { key }))?.now;
    ctx.restore(() => ctx.engine("setting", { key, value: before }));
    await ctx.engine("setting", { key, value });
  }
  const grid = await ctx.gridSize();
  const home = await ctx.position(dummy);
  const beside = await ctx.position(fighter);
  const place = (x, y, elevation=0) => ctx.call("move-token", { tokenId: dummy.id, x, y, elevation });
  ctx.restore(() => place(home.x, home.y));
  const reset = () => script("stopTargeting(); await closeLegalityDialogs(); untarget(); forgetInFlight(); return true;");
  if ( player ) ctx.restorePlayer("for ( const t of [...game.user.targets] ) t.setTarget(false, { releaseOthers: false }); return true;");
  else ctx.restore(reset);
  /** Ray of Frost from the sheet: `byHand` sets the Mannequin as the only target first, as T does. */
  const ray = byHand => script(`if ( args.byHand ) { untarget(); await wait(200); D.object.setTarget(true, { releaseOthers: false }); }
    const before = game.messages.size;
    const used = await activityOf(M, "ray-of-frost", "attack").use({ consume: false, subsequentActions: false }, { configure: false }, {});
    await wait(500);
    return { used: !!used, cards: game.messages.size - before, targets: [...game.user.targets].map(t => t.name) };`, { byHand });
  const kept = r => !!r?.used && (r.cards === 1) && (r.targets.join() === dummy.name);
  const help = () => script(`await engage(F, D, activityOf(F, "dnd5e-combat-help", "utility"), { fast: true }); return true;`);

  await place(beside.x + grid, beside.y);
  await pause(1200);

  // 1. Control.
  await reset();
  let r = await ray(true);
  ctx.expect(kept(r), `nothing before: the target set by hand serves (${JSON.stringify(r)})`);

  // 2. After Help, which has no resolution to settle.
  await reset();
  await help();
  await pause(5000);
  r = await ray(true);
  ctx.expect(kept(r), `5 s after Help on the same creature: the target set by hand serves (${JSON.stringify(r)})`);

  // 3. After an attack given up in the legality window.
  await reset();
  await place(beside.x + grid, beside.y, 20);
  await pause(1200);
  await script(`engage(F, D, activityOf(F, "greatsword", "attack"), { fast: true }); return true;`);
  let windows = [];
  for ( const stop = Date.now() + 6000; !windows.length && (Date.now() < stop); await pause(400) ) {
    windows = (await script("return openLegalityDialogs().map(w => w.title);")) ?? [];
  }
  if ( ctx.expect(windows.length === 1, `the greatsword out of reach opens the legality window (${windows.join(", ")})`) ) {
    await script("await closeLegalityDialogs(); return true;");
    await place(beside.x + grid, beside.y);
    await pause(1200);
    r = await ray(true);
    ctx.expect(kept(r), `after the attack was given up: the target set by hand serves (${JSON.stringify(r)})`);
  }

  // 4. §125 still holds: a target only inherited is not taken.
  await reset();
  await help();
  await pause(1000);
  r = await ray(false);
  ctx.expect(!r?.used && !r?.cards && !r?.targets.length, `§125: the target Help left, not set again, is not taken (${JSON.stringify(r)})`);

  // 5. A spell on two creatures (Bless, launched as the group targeting does; `confirmed`: the Clerc's hands are full): both get it, and neither is taken by the next action.
  const cleric = await ctx.token("Clerc des refus");
  const bless = await ctx.ensureItem(cleric, "Compendium.dnd-players-handbook.spells.Item.phbsplBless00000", { system: { method: "atwill" } });
  const missile = await ctx.ensureItem(mage, "Compendium.dnd-players-handbook.spells.Item.phbsplMagicMissi", { system: { method: "atwill" } });
  await pause(1000);
  await reset();
  const had = await script("return [F, M].flatMap(t => t.actor.effects.map(e => e.id));");
  r = await script(`const { castOnTargets } = await import("/modules/${MODULE_ID}/scripts/runtime/engine/actions.mjs");
    const spell = canvas.scene.tokens.get(args.c).actor.items.get(args.bless).system.activities.contents[0];
    await castOnTargets(spell, [{ consume: false, ["${MODULE_ID}"]: { confirmed: true } }, { configure: false }, {}], [F.uuid, M.uuid]);
    await wait(300);
    const held = [...game.user.targets].map(t => t.id).sort().join() === [F.id, M.id].sort().join();
    const before = game.messages.size;
    const used = held ? await activityOf(M, "ray-of-frost", "attack").use({ consume: false, subsequentActions: false }, { configure: false }, {}) : null;
    await wait(500);
    return { held, used: !!used, targets: [...game.user.targets].map(t => t.name) };`, { c: cleric.id, bless });
  ctx.expect(r?.held && !r.used && !r.targets.length, `§125: the two creatures blessed are not taken by the next action (${JSON.stringify(r)})`);
  const blessed = () => script("return [F, M].map(t => t.actor.effects.some(e => !args.had.includes(e.id)));", { had });
  let both = null;
  for ( const stop = Date.now() + 8000; !both?.every(Boolean) && (Date.now() < stop); await pause(400) ) both = await blessed();
  ctx.expect(both?.every(Boolean), `the Guerrier and the Mage are both blessed (${both})`);

  // 6. Chained projectiles, after Help on the same creature: Magic Missile, a dart per click, all on the Mannequin.
  await reset();
  await help();
  await pause(1000);
  const since = await ctx.lastMessageId();
  await script(`const { castWithPicks } = await import("/modules/${MODULE_ID}/scripts/runtime/spells/projectiles.mjs");
    castWithPicks(M.actor.items.get(args.missile).system.activities.find(a => a.type === "damage"), [{ consume: false }, { configure: false }, {}], [D.uuid, D.uuid, D.uuid]);
    return true;`, { missile });
  let darts = [];
  const step = m => (m.flags?.[MODULE_ID] ?? m.flags)?.resolution?.step;
  for ( const stop = Date.now() + 45000; !((darts.length === 3) && darts.every(m => step(m) === "done")) && (Date.now() < stop); await pause(1000) ) {
    darts = (await ctx.messagesSince(since)).filter(m => m.type === "usage");
  }
  ctx.expect((darts.length === 3) && darts.every(m => step(m) === "done"), `Magic Missile: three darts, each resolved (${darts.map(step).join(", ")})`);
  return { fighter, dummy, mage, script, reset, ray, grid, beside, place };
}
