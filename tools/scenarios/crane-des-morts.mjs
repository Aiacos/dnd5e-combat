/**
 * DAM-155 / DAM-156 — the dead creatures' skull (world setting `deadIcon`: big / small / none). On a temporary scene, three NPCs, each
 * killed by a different writer of the Dead effect:
 *   « das »     (unlinked token): this module's `setDeathStatus`;
 *   « dnd5e »   (linked token): the effect as dnd5e's automatic death creates it (`updateDowned`: overlay flag + `autoDowned`);
 *   « tracker » (unlinked token, in a combat): Foundry's « defeated » toggle in the combat tracker.
 * For each value, from a clean state, the three are killed and read: the effect's overlay flag and `showIcon`, then what Foundry
 * really draws on the token (`token.effects.overlay` is the big skull; the other children are status icons).
 *  1. big: overlay on every effect, skull drawn; small: no overlay, icon drawn as a status icon; none: no overlay, `showIcon` never, nothing drawn;
 *  2. with the three dead on the scene, the setting changes big → small → none → big: every dead effect follows (DAM-156);
 *  3. revive then die again (the tracker toggle off and on, the status toggled off and on) under « none » and « small »: the new effect follows;
 *  4. the Dead status itself stays in every mode (`actor.statuses`).
 * Put back: the setting, the scene shown, the scene, the combat and the actors.
 */
const pause = ms => new Promise(r => setTimeout(r, ms));

export default {
  name: "dead creatures' skull — big / small / none, whoever sets Dead, and a change with the dead already there (DAM-155/156)",

  async run(ctx) {
    const gm = async (code, args) => (await ctx.call("run-script", { code, ...(args ? { args } : {}), waitMs: 40000 }))?.result;

    const setup = await gm(`
      const TEST = { "dnd5e-combat": { test: true } };
      const previous = { scene: canvas.scene?.id ?? null };
      const make = name => Actor.implementation.create({ name, type: "npc", img: "icons/svg/mystery-man.svg", flags: TEST,
        system: { attributes: { hp: { value: 5, max: 5 } } } });
      const actors = { das: await make("DAS skull das"), dnd5e: await make("DAS skull dnd5e"), tracker: await make("DAS skull tracker") };
      const scene = await Scene.create({ name: "DAS dead skull (test)", width: 1000, height: 600, padding: 0, grid: { size: 100, distance: 5 },
        tokenVision: false, flags: TEST });
      const created = await scene.createEmbeddedDocuments("Token", [
        { name: "das", actorId: actors.das.id, x: 100, y: 200, actorLink: false },
        { name: "dnd5e", actorId: actors.dnd5e.id, x: 300, y: 200, actorLink: true },
        { name: "tracker", actorId: actors.tracker.id, x: 500, y: 200, actorLink: false }]);
      const tokens = Object.fromEntries(created.map(t => [t.name, t.id]));
      const combat = await Combat.implementation.create({ scene: scene.id, flags: TEST });
      await combat.createEmbeddedDocuments("Combatant", [{ tokenId: tokens.tracker, sceneId: scene.id, actorId: actors.tracker.id, initiative: 10 }]);
      await scene.view();
      await new Promise(r => setTimeout(r, 2000));
      return { previous, scene: scene.id, combat: combat.id, tokens, actors: Object.values(actors).map(a => a.id),
        setting: (() => { const d = game.settings.settings.get("dnd5e-combat.deadIcon"); return d ? { scope: d.scope, default: d.default } : null; })() };`);
    if ( !ctx.expect(setup?.scene, "test scene, actors and combat ready") ) return;
    const before = await ctx.engine("setting", { key: "deadIcon", value: "big" });
    ctx.restore(async () => {
      await ctx.engine("setting", { key: "deadIcon", value: before?.before ?? "big" }).catch(err => ctx.log(`cleanup setting: ${err.message}`));
      await gm(`
        await game.combats.get(args.combat)?.delete();
        await game.scenes.get(args.previous.scene)?.view();
        await game.scenes.get(args.scene)?.delete();
        await Actor.implementation.deleteDocuments(args.actors.filter(id => game.actors.get(id)));
        return true;`, setup).catch(err => ctx.log(`cleanup: ${err.message}`));
    });
    ctx.expect(setup.setting?.scope === "world" && setup.setting.default === "big", `world setting, big by default (${JSON.stringify(setup.setting)})`);

    const set = value => ctx.engine("setting", { key: "deadIcon", value });
    /** The three tokens' Dead effects and what the canvas draws, by name. */
    const read = () => gm(`
      const scene = game.scenes.get(args.scene); const out = {};
      for ( const [name, id] of Object.entries(args.tokens) ) {
        const doc = scene.tokens.get(id); const actor = doc.actor;
        const dead = actor.effects.filter(e => e.statuses.has("dead"));
        const token = canvas.tokens.get(id);
        out[name] = { effects: dead.length, overlay: dead.map(e => !!e.getFlag("core", "overlay")), show: dead.map(e => e.showIcon),
          status: actor.statuses.has("dead"), drawnBig: !!token?.effects?.overlay,
          icons: (token?.effects?.children ?? []).filter(c => c !== token.effects.bg && c !== token.effects.overlay).length };
      }
      return out;`, setup);
    /** Brings the three back to alive (no Dead effect, the tracker's combatant not defeated). */
    const revive = () => gm(`
      const scene = game.scenes.get(args.scene);
      for ( const id of Object.values(args.tokens) ) {
        const actor = scene.tokens.get(id).actor;
        const ids = actor.effects.filter(e => e.statuses.has("dead")).map(e => e.id);
        if ( ids.length ) await actor.deleteEmbeddedDocuments("ActiveEffect", ids);
      }
      const c = game.combats.get(args.combat).combatants.contents[0]; if ( c?.defeated ) await c.update({ defeated: false });
      await new Promise(r => setTimeout(r, 800)); return true;`, setup);
    const killDas = () => gm(`
      const { setDeathStatus } = await import("/modules/dnd5e-combat/scripts/adapter/health/death.mjs");
      await setDeathStatus(game.scenes.get(args.scene).tokens.get(args.tokens.das).actor, "dead");
      await new Promise(r => setTimeout(r, 1200)); return true;`, setup);
    const killDnd5e = () => gm(`
      // The effect exactly as dnd5e's automatic death creates it (updateDowned): overlay flag + autoDowned.
      const actor = game.scenes.get(args.scene).tokens.get(args.tokens.dnd5e).actor;
      const effect = await ActiveEffect.implementation.fromStatusEffect("dead");
      effect.updateSource({ flags: { dnd5e: { autoDowned: true }, core: { overlay: true } } });
      await ActiveEffect.implementation.create(effect, { parent: actor, keepId: true });
      await new Promise(r => setTimeout(r, 1200)); return true;`, setup);
    const killTracker = () => gm(`
      // Foundry's tracker toggle (combat-tracker.mjs _onToggleDefeatedStatus): defeated flag, then the status as an overlay.
      const combatant = game.combats.get(args.combat).combatants.contents[0];
      await combatant.update({ defeated: true });
      await combatant.actor.toggleStatusEffect(CONFIG.specialStatusEffects.DEFEATED, { overlay: true, active: true });
      await new Promise(r => setTimeout(r, 1200)); return true;`, setup);
    const killAll = async () => { await killDas(); await killDnd5e(); await killTracker(); };
    const names = ["das", "dnd5e", "tracker"];
    const all = (r, test) => names.every(n => r?.[n] && test(r[n]));
    const show = r => JSON.stringify(r);
    const ALWAYS = 2, NEVER = 0;

    // 1. Each value, from a clean state.
    const expectMode = (mode, r) => {
      const common = all(r, x => x.effects === 1 && x.status);
      if ( mode === "big" ) ctx.expect(common && all(r, x => x.overlay[0] === true && x.show[0] === ALWAYS && x.drawnBig), `big: overlay flag on, skull drawn, for the three writers (${show(r)})`);
      if ( mode === "small" ) ctx.expect(common && all(r, x => x.overlay[0] === false && x.show[0] === ALWAYS && !x.drawnBig && x.icons >= 1),
        `small: no overlay, drawn as a status icon, for the three writers (${show(r)})`);
      if ( mode === "none" ) ctx.expect(common && all(r, x => x.overlay[0] === false && x.show[0] === NEVER && !x.drawnBig && x.icons === 0),
        `none: no overlay, showIcon never, nothing drawn, Dead still set (${show(r)})`);
    };
    for ( const mode of ["big", "small", "none"] ) {
      await revive(); await set(mode); await killAll(); await pause(800);
      expectMode(mode, await read());
    }

    // 2. A change with the dead already on the scene (DAM-156): the three are dead now (mode none), walk the other values.
    for ( const mode of ["big", "small", "none", "big"] ) {
      await set(mode); await pause(2500);
      expectMode(mode, await read());
    }

    // 3. Revive, then die again: the new effect follows the setting, whatever toggles it.
    for ( const mode of ["none", "small"] ) {
      await revive(); await set(mode); await pause(500);
      await killTracker(); await pause(600);
      let r = await read();
      ctx.expect(r.tracker.effects === 1 && r.tracker.status && r.tracker.overlay[0] === false && r.tracker.show[0] === (mode === "none" ? NEVER : ALWAYS),
        `${mode}: the tracker's toggle after a revive follows the setting (${show(r.tracker)})`);
      // The status toggled off and on again from the token (HUD left click: no overlay), then the tracker's way (overlay).
      await gm(`const a = game.scenes.get(args.scene).tokens.get(args.tokens.das).actor;
        await a.toggleStatusEffect("dead", { active: false }); await new Promise(r => setTimeout(r, 400));
        await a.toggleStatusEffect("dead", { active: true, overlay: true }); await new Promise(r => setTimeout(r, 1200)); return true;`, setup);
      r = await read();
      ctx.expect(r.das.effects === 1 && r.das.overlay[0] === false && r.das.show[0] === (mode === "none" ? NEVER : ALWAYS),
        `${mode}: Dead toggled off then on with overlay asked follows the setting (${show(r.das)})`);
    }
  }
};
