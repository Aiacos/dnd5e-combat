/**
 * Spec ATTACK.md ATK-202 — a click attack whose walk is cut short tells the player: « You stop: click again to attack. ». The interruption is
 * the real one: DAS · Loot & Trade has the character notice a hidden trap token beside its way (Passive Perception), which stops every walk
 * (`api.stopWalks`). On a real player's client (« claude player ») with real pointer events, out of combat, « Basic attack on enemy click »
 * on « always »; a scene, a character with one longsword, an enemy nine squares away, made here. The use is recorded and stopped: no roll.
 *  1. the trap hidden: the character stops short, no attack, the message once on the player's screen, nothing about it on the GM's;
 *  2. the second click: it walks on and attacks, no message;
 *  3. opposite, the trap already noticed: one click walks and attacks, no message;
 *  4. opposite, the player's own click elsewhere stops the walk: no attack, no message;
 *  5. opposite, the GM pauses the game on the way: no attack, no message;
 *  6. the GM drives the same character from the menu, the trap hidden again: the other sentence, on the GM's screen.
 *  7. the trap on the way and never noticed: it goes off, which stops Foundry's own movement (`stopMovement`): the player is told too.
 * Restored: the player's settings, the scene shown, the pause; the scene and the two actors are deleted.
 */
const TOOLS = `
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const until = async (test, ms=8000) => { for ( let i = 0; i < ms / 50; i++ ) { const r = await test(); if ( r ) return r; await wait(50); } return null; };
  const scene = game.scenes.get(args.scene);
  const tok = k => scene?.tokens.get(args[k]) ?? null;   // no scene yet at the first call
  /** What this client uses and what its screen says, from now on. */
  const watch = () => {
    const w = globalThis.dasApproach ??= { uses: [], notes: [], notify: ui.notifications.notify };
    w.uses.length = w.notes.length = 0;
    if ( !w.hook ) {
      ui.notifications.notify = function(message, ...rest) { w.notes.push(String(message)); return w.notify.call(this, message, ...rest); };
      w.hook = Hooks.on("dnd5e.preUseActivity", activity => { w.uses.push(activity.item?.name ?? "?"); return false; });
    }
    return w;
  };
  const unwatch = () => { const w = globalThis.dasApproach; if ( !w ) return; Hooks.off("dnd5e.preUseActivity", w.hook); delete ui.notifications.notify; if ( ui.notifications.notify !== w.notify ) ui.notifications.notify = w.notify; delete globalThis.dasApproach; };
  const CLICK = game.i18n.localize("DND5ECOMBAT.Deplacement.ArretAttaque"), AGAIN = game.i18n.format("DND5ECOMBAT.Deplacement.ArretAction", { name: tok("hero")?.name });
  const said = w => ({ click: w.notes.filter(n => n === CLICK).length, again: w.notes.filter(n => n === AGAIN).length, notes: [...w.notes], uses: [...w.uses] });
  /** Until the token has stood still for a second and a half, or the action is used. */
  const settled = async w => { let last = null, still = 0; for ( let i = 0; (i < 120) && (still < 15) && !w.uses.length; i++ ) { const now = tok("hero")._source.x + "," + tok("hero")._source.y; still = (now === last) ? still + 1 : 0; last = now; await wait(100); } await wait(300); };
  const at = () => ({ x: tok("hero")._source.x / 100, y: tok("hero")._source.y / 100 });
`;

/** The player's page: click the enemy; \`args.during\`: "elsewhere", a second click on the ground on the way. */
const PLAY = `${TOOLS}
  for ( const [k, v] of Object.entries(args.settings) ) if ( game.settings.get("dnd5e-combat", k) !== v ) await game.settings.set("dnd5e-combat", k, v);
  if ( canvas.scene?.id !== scene.id ) await scene.view();
  await until(() => canvas.ready && !canvas.loading && (canvas.scene?.id === scene.id) && tok("hero")?.object, 20000);
  await wait(500);
  canvas.tokens.activate();
  await canvas.animatePan({ x: 700, y: 400, scale: 0.8, duration: 0 });
  const mouse = (type, p, buttons=0) => { const c = canvas.clientCoordinatesFromCanvas(p);
    canvas.app.view.dispatchEvent(new PointerEvent(type, { clientX: c.x, clientY: c.y, bubbles: true, cancelable: true, composed: true, button: (type === "pointermove") ? -1 : 0, buttons, pointerId: 1, pointerType: "mouse", isPrimary: true })); };
  const click = async p => { mouse("pointermove", p); await wait(150); mouse("pointermove", { x: p.x + 2, y: p.y }); await wait(300); mouse("pointerdown", p, 1); await wait(60); mouse("pointerup", p); };
  for ( const t of [...game.user.targets] ) t.setTarget(false, { releaseOthers: false });
  tok("hero").object.control({ releaseOthers: true });
  const w = watch(), from = at();
  await click({ x: tok("foe")._source.x + 50, y: tok("foe")._source.y + 50 });
  const left = await until(() => at().x !== from.x, 5000);
  if ( args.during === "elsewhere" ) await click({ x: 300, y: 750 });
  await settled(w);
  const screen = document.querySelector("#notifications")?.innerText ?? "";
  return { ...said(w), from, at: at(), left: !!left, onScreen: screen.includes(CLICK), trapSeen: !!tok("trap")?.object?.visible };`;

export default {
  name: "ATK-202 — a click attack cut short by a trap noticed on the way: the player is told, the second click attacks",
  players: true,

  async run(ctx) {
    const s = {};
    const gm = async (code, extra) => (await ctx.call("run-script", { code: TOOLS + code, args: { ...s, ...extra }, waitMs: 30000 }))?.result;
    if ( !(await ctx.call("run-script", { code: `return !!game.modules.get("darsh-loot")?.active;` }))?.result ) { ctx.log("DAS · Loot & Trade is not active: not applicable"); return; }
    const { before: levelBefore } = await ctx.engine("setting", { key: "automationLevel", value: "full" });
    ctx.restore(() => ctx.engine("setting", { key: "automationLevel", value: levelBefore }));
    Object.assign(s, await gm(`
      const user = game.users.find(u => u.name === "claude player");
      const previous = { active: game.scenes.active?.id ?? null, viewed: canvas.scene?.id ?? null, paused: game.paused };
      if ( previous.paused ) await game.togglePause(false, { broadcast: true });
      const made = await Scene.create({ name: "DAS — approach cut short (test)", width: 1400, height: 900, padding: 0, grid: { size: 100, distance: 5, units: "ft" },
        tokenVision: false, environment: { darknessLevel: 0, globalLight: { enabled: true } }, ownership: { default: 2 } });
      const hero = await Actor.create({ name: "DAS approach hero", type: "character", ownership: { default: 0, [user.id]: 3 }, system: { attributes: { hp: { value: 20, max: 20 } } },
        items: [{ name: "Test longsword", type: "weapon", system: { identifier: "test-longsword", equipped: true, quantity: 1, type: { value: "martialM", baseItem: "longsword" }, range: { reach: 5, units: "ft" }, damage: { base: { number: 1, denomination: 8, types: ["slashing"] } },
          activities: { dasSword00000000: { _id: "dasSword00000000", type: "attack", attack: { type: { value: "melee", classification: "weapon" } } } } } }] });
      const npc = (name, type) => Actor.create({ name, type: "npc", system: { attributes: { hp: { value: 30, max: 30 } }, details: { type } } });
      const foe = await npc("DAS approach foe", { value: "humanoid" }), trap = await npc("DAS approach trap", { value: "custom", custom: "Trap" });
      const level = made.levels?.contents[0]?.id ?? null, base = level ? { level } : {};
      const ids = {};
      // One at a time: the created documents do not always come back in the order asked.
      for ( const [k, data] of Object.entries({
        hero: { name: hero.name, actorId: hero.id, actorLink: true, x: 100, y: 300, disposition: 1 },
        foe: { name: foe.name, actorId: foe.id, x: 1000, y: 300, disposition: -1 },
        trap: { name: trap.name, actorId: trap.id, x: 500, y: 500, hidden: true, disposition: -2,
          flags: { "darsh-loot": { trap: { enabled: true, armed: true, effectOn: "victim", hidden: { enabled: true, found: false, skill: "prc", dc: 1, passive: 10, text: "" } } } } } }) ) {
        ids[k] = (await made.createEmbeddedDocuments("Token", [{ ...data, ...base }]))[0].id;
      }
      return { scene: made.id, ...ids, actors: [hero.id, foe.id, trap.id], previous };`));
    ctx.restore(() => gm(`
      unwatch();
      const p = args.previous;
      if ( game.paused !== p.paused ) await game.togglePause(p.paused, { broadcast: true });
      if ( p.active ) await game.scenes.get(p.active)?.activate();
      if ( p.viewed ) await game.scenes.get(p.viewed)?.view();
      await scene?.delete();
      await Actor.deleteDocuments(args.actors.filter(id => game.actors.has(id)));
      return true;`));
    if ( !ctx.expect(!!s.scene && !!s.hero && !!s.foe && !!s.trap, "the scene, the character, the enemy and the hidden trap") ) return;
    // Apart from the making: the connector waits ten seconds for one answer.
    await gm(`await scene.activate(); await scene.view(); await until(() => canvas.ready && (canvas.scene?.id === scene.id), 7000); await wait(1000); return true;`);

    const wanted = { clickToAttack: "always", clickToMove: "off", stackUnfold: false, fastAttack: true };
    const was = await ctx.asPlayer(`return Object.fromEntries(Object.keys(args.settings).map(k => [k, game.settings.get("dnd5e-combat", k)]));`, { settings: wanted });
    ctx.restorePlayer(`${TOOLS} unwatch(); for ( const [k, v] of Object.entries(args.settings) ) await game.settings.set("dnd5e-combat", k, v); return true;`, { ...s, settings: was });
    const play = async (label, extra) => { const r = await ctx.asPlayer(PLAY, { ...s, settings: wanted, ...extra }); ctx.log(`${label}: ${JSON.stringify(r)}`); return r ?? {}; };
    /** The character back at its start, the trap hidden or noticed, the GM's screen listened to. */
    const reset = found => gm(`
      if ( game.paused ) await game.togglePause(false, { broadcast: true });
      await tok("hero").update({ x: 1200, y: 800 }, { animate: false, teleport: true }); await wait(300);
      await tok("trap").update({ "flags.darsh-loot.trap.hidden.found": args.found }); await wait(800);
      await tok("hero").update({ x: 100, y: 300 }, { animate: false, teleport: true }); await wait(1200);
      watch(); return { found: tok("trap").getFlag("darsh-loot", "trap")?.hidden?.found, shown: !tok("trap").hidden };`, { found });
    const gmSaw = () => gm(`return { ...said(globalThis.dasApproach), found: tok("trap").getFlag("darsh-loot", "trap")?.hidden?.found };`);
    const beside = r => Math.max(Math.abs(r.at?.x - 10), Math.abs(r.at?.y - 3)) <= 1;

    // 1. The trap noticed on the way.
    let state = await reset(false);
    ctx.expect((state?.found === false) && !state.shown, `the trap is hidden before the click (${JSON.stringify(state)})`);
    let r = await play("1. click, hidden trap");
    let master = await gmSaw();
    ctx.expect(r.left && (r.at.x > 1) && !beside(r) && !r.uses.length, `1. the character sets off, stops short (square ${r.at?.x}, ${r.at?.y}) and does not attack (${r.uses?.join() || "no use"})`);
    ctx.expect(master?.found === true, `1. the trap is what stopped it: noticed (${master?.found})`);
    ctx.expect((r.click === 1) && r.onScreen && !r.again, `1. the player reads the message, once (${r.click}; on screen ${r.onScreen}; ${r.notes?.join(" | ")})`);
    ctx.expect(!master.click && !master.again, `1. the GM's screen says nothing of it (${master.notes.join(" | ") || "nothing"})`);

    // 2. The second click.
    r = await play("2. second click");
    ctx.expect(beside(r) && (r.uses.length === 1) && !r.click && !r.again, `2. the second click walks on and attacks, no message (square ${r.at?.x}, ${r.at?.y}; ${r.uses?.join()}; ${r.notes?.join(" | ") || "nothing"})`);

    // 3. The trap known: nothing stops the walk.
    await reset(true);
    r = await play("3. click, trap known");
    ctx.expect(beside(r) && (r.uses.length === 1) && !r.click && !r.again, `3. opposite, the trap already noticed: one click walks and attacks, no message (${r.uses?.join()}; ${r.notes?.join(" | ") || "nothing"})`);

    // 4. The player's own click.
    await reset(true);
    r = await play("4. own click elsewhere", { during: "elsewhere" });
    ctx.expect(r.left && !beside(r) && !r.uses.length && !r.click && !r.again, `4. opposite, stopped by the player's own click: no attack, no message (square ${r.at?.x}, ${r.at?.y}; ${r.uses?.join() || "no use"}; ${r.notes?.join(" | ") || "nothing"})`);

    // 5. The pause: the GM's client waits for the character to be on its way.
    await reset(true);
    const [, paused] = await Promise.all([gm(`await until(() => at().x > 2, 9000); await game.togglePause(true, { broadcast: true }); return at();`), play("5. paused on the way")]);
    ctx.expect(paused.left && !beside(paused) && !paused.uses.length && !paused.click && !paused.again, `5. opposite, the game paused on the way: no attack, no message (square ${paused.at?.x}, ${paused.at?.y}; ${paused.notes?.join(" | ") || "nothing"})`);

    // 6. The GM drives the character, from the menu.
    await reset(false);
    const menu = await gm(`
      const w = watch();
      tok("hero").object.control({ releaseOthers: true });
      const entry = game.modules.get("dnd5e-combat").api.ui.tokenMenu(tok("foe").object).find(e => (e.group === "attack") && e.run);
      if ( !entry ) return { error: "no attack entry" };
      entry.run(null);
      await until(() => at().x !== 1, 3000);
      let last = null, still = 0; for ( let i = 0; (i < 45) && (still < 10) && !w.uses.length; i++ ) { const now = at().x; still = (now === last) ? still + 1 : 0; last = now; await wait(100); }
      return { ...said(w), at: at(), label: entry.label, found: tok("trap").getFlag("darsh-loot", "trap")?.hidden?.found };`);
    ctx.log(`6. GM, menu: ${JSON.stringify(menu)}`);
    ctx.expect(!menu?.error && menu.found && !menu.uses.length && (menu.again === 1) && !menu.click, `6. the GM from the menu (« ${menu?.label} »): stopped, told to choose the action again (${menu?.error ?? menu?.notes.join(" | ")})`);

    // 7. A trap that goes off under the character.
    await reset(false);
    await gm(`await tok("trap").update({ x: 500, y: 300, "flags.darsh-loot.trap.hidden.passive": 0 }); await wait(1500); return true;`);
    r = await play("7. click, a trap goes off");
    master = await gmSaw();
    const armed = await gm(`return tok("trap").getFlag("darsh-loot", "trap")?.armed;`);
    ctx.expect(r.left && (r.at.x > 1) && !beside(r) && !r.uses.length && (r.click === 1) && r.onScreen && !master.click,
      `7. the trap that goes off (still armed: ${armed}) stops the walk on square ${r.at?.x}, ${r.at?.y}: no attack, the player told once (${r.notes?.join(" | ") || "nothing"})`);

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
