/**
 * MOV-170 / MOV-171 — out of combat, a player may end a move on a square held only by allies (setting `allySpaceOutOfCombat`).
 * Test arena, on the player's client (`players: true`): the Wizard (a player's character) drags one square east, as the core plays a drag
 * (`TokenDocument#move`, `method: "dragging"`), onto a square where another creature stands.
 *  1. Out of combat, the Fighter (an ally) on the square: no « Do it anyway » window, the Wizard arrives.
 *  2. Out of combat, the same Fighter taken out of the party's faction and made neutral for DAS (flags `faction` "none" and `stance` "neutral", same disposition: dnd5e itself blocks a creature of
 *     another disposition before DAS is asked, so the window can only be seen with an equal disposition): not an ally, the window opens;
 *     given up, the Wizard stays where he is.
 *  3. In a started combat, the Fighter on the square: the window opens; given up, the Wizard stays.
 *  4. The setting on « Refused », out of combat, the Fighter on the square: the window opens.
 * Put back: the Fighter's place, disposition, faction and stance, the Wizard's place, the combat, the setting.
 */
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

/** On the player's page: drag one step as the core does; read the legality window if one opens, press `args.choice` (cancel by default). */
const DRAG = `
  if ( canvas.scene?.id !== args.scene ) { await game.scenes.get(args.scene)?.view(); await new Promise(r => setTimeout(r, 3000)); }
  if ( args.cid ) for ( let i = 0; (i < 40) && !game.combats.get(args.cid)?.started; i++ ) await new Promise(r => setTimeout(r, 250));
  const tok = canvas.tokens.get(args.token)?.document;
  if ( !tok ) return { error: "no token" };
  if ( !tok.isOwner ) return { error: "not owner" };
  const before = new Set(foundry.applications.instances.values());
  const wp = [{ x: args.x, y: args.y, elevation: tok.elevation, level: tok.level, action: tok.movementAction ?? "walk" }];
  let settled = false;
  const moved = tok.move(wp, { method: "dragging" }).catch(err => "error " + err.message).finally(() => { settled = true; });
  let window = null;
  for ( let i = 0; (i < 24) && !window && !(settled && (i >= 6)); i++ ) {
    await new Promise(r => setTimeout(r, 250));
    const app = [...foundry.applications.instances.values()].find(a => !before.has(a) && a.rendered && a.element?.querySelector('button[data-action="go"]'));
    if ( !app ) continue;
    window = { title: app.title, text: app.element.querySelector(".window-content")?.textContent?.replace(/\\s+/g, " ").trim() ?? "" };
    app.element.querySelector('button[data-action="' + (args.choice ?? "cancel") + '"]')?.click();
  }
  await Promise.race([moved, new Promise(r => setTimeout(r, 4000))]);
  await new Promise(r => setTimeout(r, 1500));
  return { user: game.user.name, window, x: tok.x, y: tok.y };`;

export default {
  name: "case alliée hors combat — a player may end a move on an ally's square out of combat (MOV-170, MOV-171)",
  players: true,

  async run(ctx) {
    const mage = await ctx.token("Magicien");
    const ally = await ctx.token("Guerrier");
    const home = await ctx.position(mage);
    const { sceneId } = await ctx.scene();
    const size = await ctx.gridSize();
    const script = async code => (await ctx.call("run-script", { code }))?.result;
    const mode = await ctx.engine("setting", { key: "allySpaceOutOfCombat", value: "allowed" });
    ctx.restore(() => ctx.engine("setting", { key: "allySpaceOutOfCombat", value: mode.before }).catch(() => {}));

    // The Fighter on the Wizard's side (same disposition), then in no faction with the DAS stance "neutral" (a surrendered creature: not an ally of anyone outside its faction) for case 2.
    const dispositionOf = id => script(`return canvas.scene.tokens.get("${id}").disposition;`);
    const own = await dispositionOf(mage.id);
    const wasDisposition = await dispositionOf(ally.id);
    ctx.restore(() => ctx.call("update-scene-object", { type: "Token", objectId: ally.id, data: { disposition: wasDisposition } }).catch(() => {}));
    await ctx.call("update-scene-object", { type: "Token", objectId: ally.id, data: { disposition: own } });
    const setStance = neutral => script(`const t = canvas.scene.tokens.get("${ally.id}"); ${neutral ? `await t.setFlag("dnd5e-combat", "stance", "neutral"); await t.setFlag("dnd5e-combat", "faction", "none")` : `await t.unsetFlag("dnd5e-combat", "stance"); await t.unsetFlag("dnd5e-combat", "faction")`}; return true;`);
    ctx.restore(() => setStance(false).catch(() => {}));
    await setStance(false);
    const relation = (a, b) => script(`const f = await import("/modules/dnd5e-combat/scripts/adapter/table/factions.mjs"); const t = id => canvas.scene.tokens.get(id); return f.areAllies(t("${a.id}"), t("${b.id}"));`);
    ctx.expect((await relation(mage, ally)) === true, "setup: the Fighter is the Wizard's ally");

    const back = async () => {
      if ( ctx.ownCombat ) { await ctx.call("end-combat", { combatId: ctx.ownCombat }).catch(() => {}); ctx.ownCombat = null; }
      await ctx.call("move-token", { tokenId: mage.id, x: home.x, y: home.y, elevation: home.elevation ?? 0, levelId: home.level });
      await pause(800);
    };
    for ( const token of [mage, ally] ) {
      const was = await ctx.position(token);
      ctx.restore(() => ctx.call("move-token", { tokenId: token.id, x: was.x, y: was.y, elevation: was.elevation ?? 0, levelId: was.level }).catch(() => {}));
    }
    ctx.restore(back);

    const east = { x: home.x + size, y: home.y };
    const stand = async token => {
      await ctx.call("move-token", { tokenId: token.id, x: east.x, y: east.y, elevation: home.elevation ?? 0, levelId: home.level });
      await pause(600);
    };
    const drag = async ({ combat=false }={}) => {
      if ( combat ) { await ctx.startCombat([mage]); await pause(1500); }
      const r = await ctx.asPlayer(DRAG, { scene: sceneId, token: mage.id, x: east.x, y: east.y, cid: combat ? ctx.ownCombat : null, choice: "cancel" }) ?? {};
      ctx.log(`drag east${combat ? ", in combat" : ""}: ${JSON.stringify(r)}`);
      return r;
    };
    const arrived = r => (r.x === east.x) && (r.y === east.y);

    // 1. Out of combat, on an ally.
    await back();
    await stand(ally);
    let r = await drag();
    ctx.expect(!r.error && !r.window && arrived(r), `1. out of combat, on an ally: no window, the Wizard arrives (${r.error ?? (r.window ? `window: ${r.window.text}` : `none, ${r.x},${r.y}`)})`);

    // 2. Out of combat, on a hostile creature.
    await back();
    await stand(ally);
    await setStance(true);
    await pause(300);
    ctx.expect((await relation(mage, ally)) === false, "2. setup: the neutral Fighter is no longer the Wizard's ally");
    r = await drag();
    ctx.expect(!!r.window && /occupied/i.test(r.window.text), `2. out of combat, on a hostile creature: the window (${r.error ?? r.window?.text ?? "none"})`);
    ctx.expect(!arrived(r) && (r.x === home.x), `2. given up: the Wizard stays where he is (${r.x},${r.y})`);

    // 3. In a started combat, on an ally.
    await setStance(false);
    await back();
    await stand(ally);
    r = await drag({ combat: true });
    ctx.expect(!!r.window && /occupied/i.test(r.window.text), `3. in combat, on an ally: the window (${r.error ?? r.window?.text ?? "none"})`);
    ctx.expect(!arrived(r) && (r.x === home.x), `3. given up: the Wizard stays where he is (${r.x},${r.y})`);

    // 4. The setting on « Refused »: the window out of combat too.
    await back();
    await stand(ally);
    await ctx.engine("setting", { key: "allySpaceOutOfCombat", value: "refused" });
    await pause(500);
    r = await drag();
    ctx.expect(!!r.window && /occupied/i.test(r.window.text), `4. setting « Refused », out of combat, on an ally: the window (${r.error ?? r.window?.text ?? "none"})`);

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
