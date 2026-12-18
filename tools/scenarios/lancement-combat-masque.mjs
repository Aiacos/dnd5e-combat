/**
 * Combat launch: masking and the canvas (user's requests, 2026-12-18). Played through the real window, Arène de test, three NPCs:
 *  1. each checked creature is framed on the canvas, an unchecked one is not; hovering a tile hovers its token;
 *  2. « Mask » on A, then the launch: A enters the tracker hidden from the players and is not shown again by itself; B, left alone,
 *     follows the old rule (shown when a player sees it);
 *  3. a creature Hidden by Stealth (C) added through the token HUD enters the tracker masked;
 *  4. the tracker and the window agree: C masked in the tracker shows masked in the window; shown in the tracker, shown in the window;
 *  5. the window closed, no frame is left.
 */
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const CANVAS = "/modules/dnd5e-combat/scripts/ui/combat-launch-canvas.mjs";

export default {
  name: "combat launch — mask a creature from the players, frames and hover on the canvas",

  async run(ctx) {
    const script = async (code, args={}) => (await ctx.call("run-script", { code, args, waitMs: 30000 }))?.result;
    const { sceneId } = await ctx.scene();
    const known = await script(`return game.combats.contents.map(c => c.id);`);
    if ( await script(`return !!game.combats.viewed || game.combats.some(c => c.scene?.id === args.scene);`, { scene: sceneId }) ) {
      ctx.log("a combat is already viewed or on the scene: not applicable"); return;
    }
    const pick = await script(`
      const npcs = canvas.scene.tokens.filter(t => t.actor && (t.actor.type === "npc") && !t.actor.hasPlayerOwner && !t.hidden && t.object
        && ((t.actor.system.attributes.hp?.value ?? 1) > 0));
      return npcs.slice(0, 3).map(t => ({ id: t.id, uuid: t.uuid, name: t.name }));`);
    if ( (pick?.length ?? 0) < 3 ) { ctx.log("fewer than three NPCs drawn: not applicable"); return; }
    const [a, b, c] = pick;
    ctx.log(`A: ${a.name}; B: ${b.name}; C (Hidden): ${c.name}`);
    const cleanup = () => script(`await foundry.applications.instances.get("das-combat-launch")?.close();
      for ( const cb of game.combats.contents.filter(cb => args.known.indexOf(cb.id) < 0) ) await cb.delete();
      for ( const id of args.ids ) { const actor = canvas.scene.tokens.get(id)?.actor;
        const fx = actor?.effects.filter(e => e.getFlag("dnd5e-combat", "hidden")).map(e => e.id) ?? [];
        if ( fx.length ) await actor.deleteEmbeddedDocuments("ActiveEffect", fx); }
      await game.modules.get("dnd5e-combat").api.combatLaunch.cancel(); if ( game.paused ) game.togglePause(false, { broadcast: true });
      return true;`, { known, ids: [c.id] });
    ctx.restore(() => cleanup().catch(() => {}));
    const app = `const app = foundry.applications.instances.get("das-combat-launch");`;
    const setOn = (uuid, on) => script(`${app} if ( !!app.chosen.get(args.uuid)?.on !== args.on )
        app.element.querySelector('.das-launch__tile[data-uuid="' + args.uuid + '"] .das-launch__portrait').click();
      return !!app.chosen.get(args.uuid)?.on;`, { uuid, on });

    // 1. Frames and hover.
    await script(`await game.modules.get("dnd5e-combat").api.combatLaunch.open(); return true;`);
    await pause(1500);
    for ( const t of [a, b] ) await setOn(t.uuid, true);
    await setOn(c.uuid, false);
    await pause(500);
    const frames = await script(`const { launchFramesNow } = await import(args.canvas); return launchFramesNow();`, { canvas: CANVAS });
    ctx.log(`frames: ${JSON.stringify(frames)}`);
    ctx.expect(frames?.includes(a.id) && frames?.includes(b.id), "each checked creature is framed on the canvas");
    ctx.expect(!frames?.includes(c.id), "opposite: an unchecked creature is not framed");
    const hover = await script(`${app} const el = app.element.querySelector('.das-launch__tile[data-uuid="' + args.uuid + '"]');
      el.dispatchEvent(new PointerEvent("pointerenter")); const on = canvas.tokens.hover?.id ?? null;
      el.dispatchEvent(new PointerEvent("pointerleave")); return { on, off: canvas.tokens.hover?.id ?? null };`, { uuid: a.uuid });
    ctx.log(`hover: ${JSON.stringify(hover)}`);
    ctx.expect(hover?.on === a.id, "hovering a tile hovers its token on the canvas");
    ctx.expect(hover?.off !== a.id, "leaving the tile ends the hover");

    // 2. Mask A, launch A and B.
    await script(`${app} app.element.querySelector('.das-launch__tile[data-uuid="' + args.uuid + '"] .das-launch__mask').click(); return true;`,
      { uuid: a.uuid });
    await pause(500);
    const maskedA = await script(`${app} return app.chosen.get(args.uuid);`, { uuid: a.uuid });
    ctx.expect(maskedA?.masked && maskedA?.touched, "« Mask » marks the creature masked in the window");
    await script(`${app} app.element.querySelector('[data-action="launch"]').click(); return true;`);
    await pause(5000);
    const launched = await script(`const cb = game.combats.viewed; const of = id => cb?.combatants.find(x => x.tokenId === id);
      const f = x => x ? { hidden: x.hidden, reveal: !!x.getFlag("dnd5e-combat", "revealWhenSeen") } : null;
      return { a: f(of(args.a)), b: f(of(args.b)) };`, { a: a.id, b: b.id });
    ctx.log(`launched: ${JSON.stringify(launched)}`);
    ctx.expect(launched?.a?.hidden && !launched.a.reveal, "A, masked by the GM, is hidden from the players and not shown again by itself");
    ctx.expect(!!launched?.b && (!launched.b.hidden || launched.b.reveal), "opposite: B, left alone, follows the old rule");
    const after = await script(`const { launchFramesNow } = await import(args.canvas); return launchFramesNow();`, { canvas: CANVAS });
    ctx.expect((after?.length ?? 1) === 0, "the window closed by the launch: no frame is left");
    await cleanup();
    await pause(1500);

    // 3. Hidden by Stealth, added through the HUD. DC 40: the players' passive Perception (auto mode) would end a lower one at once.
    await script(`const { hiddenEffectData } = await import("/modules/dnd5e-combat/scripts/adapter/vision/hide.mjs");
      await canvas.scene.tokens.get(args.id).actor.createEmbeddedDocuments("ActiveEffect", [hiddenEffectData(40, "Hidden")]); return true;`,
      { id: c.id });
    await script(`await game.modules.get("dnd5e-combat").api.combatLaunch.open(); return true;`);
    await pause(1500);
    await script(`await TokenDocument.implementation.createCombatants([canvas.scene.tokens.get(args.id)]); return true;`, { id: c.id });
    await pause(1500);
    const hud = await script(`const x = game.combats.viewed?.combatants.find(x => x.tokenId === args.id); return x ? x.hidden : null;`,
      { id: c.id });
    ctx.expect(hud === true, "a creature Hidden by Stealth, added through the token HUD, enters the tracker masked");

    // 4. The tracker and the window agree.
    const inWindow = () => script(`${app} return app.chosen.get(args.uuid)?.masked ?? null;`, { uuid: c.uuid });
    const masked1 = await inWindow();
    await script(`const x = game.combats.viewed.combatants.find(x => x.tokenId === args.id); await x.update({ hidden: false }); return true;`,
      { id: c.id });
    await pause(1500);
    const shown = await inWindow();
    await script(`${app} app.element.querySelector('.das-launch__tile[data-uuid="' + args.uuid + '"] .das-launch__mask').click(); return true;`,
      { uuid: c.uuid });
    await pause(1500);
    const tracker = await script(`return game.combats.viewed.combatants.find(x => x.tokenId === args.id)?.hidden ?? null;`, { id: c.id });
    ctx.log(`C: window masked ${masked1}, shown in the tracker → window ${shown}, masked from the window → tracker ${tracker}`);
    ctx.expect(masked1 === true, "masked in the tracker: masked in the window");
    ctx.expect(shown === false, "shown in the tracker: shown in the window");
    ctx.expect(tracker === true, "masked from the window: masked in the tracker at once");

    // 5. Closing the window leaves no frame.
    await script(`await foundry.applications.instances.get("das-combat-launch")?.close(); return true;`);
    await pause(500);
    const closed = await script(`const { launchFramesNow } = await import(args.canvas); return launchFramesNow();`, { canvas: CANVAS });
    ctx.expect((closed?.length ?? 1) === 0, "the window closed: no frame is left");
  }
};
