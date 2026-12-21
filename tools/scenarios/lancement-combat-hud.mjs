/**
 * Combat launch and the token HUD (user's report and rule, 2026-12-18): a creature added to the tracker through the token HUD while
 * « Launch a combat » is open used to make a second combat — the HUD creates a combat with no scene when none is viewed
 * (client/documents/token.mjs:1557-1566, token-hud.mjs:311-320) and the launch only looked for the scene's. Now the launch uses the
 * existing tracker and adds to it. Arène de test, two NPCs A and B, A added through the HUD's path (`createCombatants`):
 *  1. A and B checked at the launch: one combat, linked to the scene, started, both with an initiative, and it is the viewed one;
 *  2. only B checked: A, already in the tracker, still gets its initiative in the same combat;
 *  3. the window open: A added through the HUD is checked and locked in the window; taken out through the HUD, it is unchecked.
 * Opposite (case 1 and 2): no second combat is made.
 */
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

const STATE = `
  const tok = id => canvas.scene.tokens.get(id)?.name ?? id;
  return {
    combats: game.combats.contents.filter(c => args.known.indexOf(c.id) < 0).map(c => ({ id: c.id, scene: c.scene?.id ?? null, active: c.active,
      started: c.started, combatants: c.combatants.map(x => ({ token: tok(x.tokenId), initiative: x.initiative })) })),
    viewed: game.combats.viewed?.id ?? null
  };`;

const WINDOW = `
  const app = foundry.applications.instances.get("das-combat-launch");
  if ( !app ) return null;
  return { locked: app.locked.has(args.uuid), on: !!app.chosen.get(args.uuid)?.on };`;

export default {
  name: "combat launch — a creature added through the token HUD joins the same tracker, never a second one",

  async run(ctx) {
    const script = async (code, args={}) => (await ctx.call("run-script", { code, args, waitMs: 30000 }))?.result;
    const { sceneId } = await ctx.scene();
    const known = await script(`return game.combats.contents.map(c => c.id);`);
    if ( await script(`return !!game.combats.viewed || game.combats.some(c => c.scene?.id === args.scene);`, { scene: sceneId }) ) {
      ctx.log("a combat is already viewed or on the scene: not applicable"); return;
    }
    const pick = await script(`
      const npcs = canvas.scene.tokens.filter(t => t.actor && (t.actor.type === "npc") && !t.actor.hasPlayerOwner && !t.hidden
        && ((t.actor.system.attributes.hp?.value ?? 1) > 0) && (t.level === (canvas.level?.id ?? t.level)));
      return npcs.slice(0, 2).map(t => ({ id: t.id, name: t.name }));`);
    if ( (pick?.length ?? 0) < 2 ) { ctx.log("fewer than two NPCs: not applicable"); return; }
    const [a, b] = pick;
    const uuid = t => `Scene.${sceneId}.Token.${t.id}`;
    ctx.log(`A (HUD): ${a.name}; B: ${b.name}`);
    const cleanup = () => script(`await foundry.applications.instances.get("das-combat-launch")?.close();
      for ( const c of game.combats.contents.filter(c => args.known.indexOf(c.id) < 0) ) await c.delete();
      await game.modules.get("dnd5e-combat").api.combatLaunch.cancel(); if ( game.paused ) game.togglePause(false, { broadcast: true });
      return game.combats.size;`, { known });
    ctx.restore(() => cleanup().catch(() => {}));
    const hud = (on, t) => script(`const t = canvas.scene.tokens.get(args.id);
      if ( args.on ) await TokenDocument.implementation.createCombatants([t]); else await TokenDocument.implementation.deleteCombatants([t]);
      return t.inCombat;`, { id: t.id, on });

    for ( const [label, chosen] of [["A and B checked", [a, b]], ["only B checked", [b]]] ) {
      await script(`return game.modules.get("dnd5e-combat").api.combatLaunch.begin();`);
      await hud(true, a);
      await pause(1000);
      await script(`await game.modules.get("dnd5e-combat").api.combatLaunch.launch({ participants: args.uuids.map(uuid => ({ uuid })), npcAuto: true });
        return true;`, { uuids: chosen.map(uuid) });
      await pause(5000);
      const s = await script(STATE, { known });
      ctx.log(`${label}: ${JSON.stringify(s)}`);
      const combat = s?.combats?.[0];
      ctx.expect((s?.combats?.length ?? 0) === 1, `${label}: one combat only, no second one (${s?.combats?.length})`);
      ctx.expect(combat?.scene === sceneId && combat?.started, `${label}: the combat is linked to the scene and started`);
      ctx.expect(combat?.combatants.length === 2 && combat.combatants.every(x => Number.isFinite(x.initiative)),
        `${label}: A and B are in it, each with an initiative`);
      ctx.expect(s?.viewed === combat?.id, `${label}: it is the viewed combat`);
      await cleanup();
      await pause(1500);
    }

    // 3. The window follows the HUD.
    await script(`await game.modules.get("dnd5e-combat").api.combatLaunch.open(); return true;`);
    await pause(1500);
    const before = await script(WINDOW, { uuid: uuid(a) });
    await hud(true, a);
    await pause(1500);
    const added = await script(WINDOW, { uuid: uuid(a) });
    await hud(false, a);
    await pause(1500);
    const removed = await script(WINDOW, { uuid: uuid(a) });
    ctx.log(`window: before ${JSON.stringify(before)}, after the HUD adds A ${JSON.stringify(added)}, after the HUD removes A ${JSON.stringify(removed)}`);
    ctx.expect(added?.locked && added?.on, "the window: A added through the HUD is checked and locked");
    ctx.expect(removed && !removed.locked && !removed.on, "the window: A taken out through the HUD is unchecked and free again");
  }
};
