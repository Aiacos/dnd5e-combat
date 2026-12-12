/**
 * The initiative card of an NPC must not flash on a player's screen when the GM changes its hit points by hand and the world keeps such
 * changes silent (2026-12-06, Discord report by Kameleau: Core setting `floatHpGmSilent` on, Combat UI's « HP view by players » off,
 * the card still flashed red or green, so the players knew the GM had touched the NPC). The engine publishes its verdict with the hook
 * `dnd5e-combat.hpChange` (`silent`); Combat UI holds a player's flash until then (apps/portrait.mjs, `Portrait.verdict`).
 *
 * A temporary scene, an NPC no player owns in a started combat, the player client watching the Combat UI frieze (bench only,
 * `players: true`; not applicable without Combat UI):
 *  1. the GM edits the NPC's HP on the sheet → no flash on the player's card, a flash on the GM's;
 *  2. the GM uses the token HP bar → no flash for the player;
 *  3. damage applied from a chat card → the player's card flashes (red);
 *  4. the switch off: the GM's sheet edit flashes the player's card again.
 * Put back: the settings, the combat, the scene and the actor, the active and viewed scene.
 */

const UI_ID = "darsh-dnd-ui";

/** Either client: wait for the scene and the NPC's frieze card, then record every flash class put on a card. */
const WATCH = `
  for ( let i = 0; (i < 40) && !(canvas.ready && (canvas.scene?.id === args.scene)); i++ ) await new Promise(r => setTimeout(r, 150));
  const find = () => document.querySelector('#ddu-frieze .ddu-frieze__slot[data-combatant-id="' + args.combatant + '"] .ddu-portrait');
  for ( let i = 0; (i < 40) && !find(); i++ ) await new Promise(r => setTimeout(r, 150));
  globalThis.__dasFlashWatch?.disconnect();
  globalThis.__dasFlashes = [];
  const observer = new MutationObserver(records => {
    for ( const r of records ) {
      const el = r.target;
      if ( !el.classList?.contains("ddu-portrait") ) continue;
      for ( const kind of ["damage", "heal"] ) {
        if ( el.classList.contains("ddu-flash--" + kind) && !(r.oldValue ?? "").includes("ddu-flash--" + kind) ) {
          globalThis.__dasFlashes.push({ kind, combatant: el.closest(".ddu-frieze__slot")?.dataset.combatantId ?? null, at: Date.now() });
        }
      }
    }
  });
  observer.observe(document.body, { subtree: true, attributes: true, attributeFilter: ["class"], attributeOldValue: true });
  globalThis.__dasFlashWatch = observer;
  return { user: game.user.name, gm: game.user.isGM, onScene: canvas.scene?.id === args.scene, card: !!find(),
    verdicts: typeof game.modules.get("dnd5e-combat")?.api?.floats?.hpChangeSilent === "function" };`;

/** Either client: the flashes recorded on the NPC's card since `since`. */
const FLASHES = `
  return { user: game.user.name, flashes: (globalThis.__dasFlashes ?? []).filter(f => (f.at >= args.since) && (f.combatant === args.combatant)) };`;

const STOP = `globalThis.__dasFlashWatch?.disconnect(); delete globalThis.__dasFlashWatch; delete globalThis.__dasFlashes; return true;`;

const sleep = ms => new Promise(r => setTimeout(r, ms));

export default {
  name: "initiative card: no flash for the players on the GM's silent HP changes (Combat UI)",
  players: true,

  async run(ctx) {
    const gm = async (code, args) => (await ctx.call("run-script", { code, ...(args ? { args } : {}), waitMs: 30000 }))?.result;
    const show = r => JSON.stringify(r);
    if ( !(await gm(`return !!game.modules.get("${UI_ID}")?.active;`)) ) { ctx.log("Combat UI not active: not applicable"); return; }

    for ( const [key, value] of [["floatHpNpc", "all"], ["floatHpGmSilent", true]] ) {
      const before = await ctx.engine("setting", { key }).catch(() => null);
      if ( before && ("before" in before) ) ctx.restore(() => ctx.engine("setting", { key, value: before.before }));
      await ctx.engine("setting", { key, value });
    }
    const health = await gm(`const v = game.settings.get("${UI_ID}", "enemyHealth"); await game.settings.set("${UI_ID}", "enemyHealth", "none"); return v;`);
    ctx.restore(() => gm(`await game.settings.set("${UI_ID}", "enemyHealth", args.v); return true;`, { v: health }));

    const setup = await gm(`
      const TEST = { "dnd5e-combat": { test: true } };
      const previous = { viewed: canvas.scene?.id ?? null, active: game.scenes.active?.id ?? null };
      const scene = await Scene.create({ name: "DAS frieze flash (test)", width: 2000, height: 1000, padding: 0,
        grid: { size: 100, distance: 5, units: "ft" }, tokenVision: false, fog: { exploration: false },
        environment: { globalLight: { enabled: true } }, flags: TEST });
      const npc = await Actor.implementation.create({ name: "DAS flash NPC", type: "npc", img: "icons/svg/mystery-man.svg",
        ownership: { default: 0 }, system: { attributes: { hp: { value: 80, max: 80 } } }, flags: TEST });
      const [token] = await scene.createEmbeddedDocuments("Token", [{ name: npc.name, actorId: npc.id, actorLink: true, x: 500, y: 400,
        disposition: CONST.TOKEN_DISPOSITIONS.HOSTILE }]);
      await scene.activate();
      await scene.view();
      for ( let i = 0; (i < 40) && !(canvas.ready && (canvas.scene?.id === scene.id)); i++ ) await new Promise(r => setTimeout(r, 150));
      const combat = await Combat.implementation.create({ scene: scene.id, active: true, flags: TEST });
      const [combatant] = await combat.createEmbeddedDocuments("Combatant", [{ tokenId: token.id, sceneId: scene.id, actorId: npc.id, initiative: 10 }]);
      await combat.startCombat();
      return { previous, scene: scene.id, npc: npc.id, combat: combat.id, combatant: combatant.id };`);
    if ( !ctx.expect(setup?.combatant, `temporary scene, an NPC in a started combat (${show(setup)})`) ) return;
    ctx.restore(() => gm(`
      await game.combats.get(args.combat)?.delete();
      if ( args.previous.active ) await game.scenes.get(args.previous.active)?.activate();
      if ( args.previous.viewed ) await game.scenes.get(args.previous.viewed)?.view();
      await game.scenes.get(args.scene)?.delete();
      await game.actors.get(args.npc)?.delete();
      return true;`, setup).catch(err => ctx.log(`cleanup: ${err.message}`)));
    ctx.restore(() => ctx.asPlayer(STOP, {}).catch(() => null));
    ctx.restore(() => gm(STOP).catch(() => null));

    const gmWatch = await gm(WATCH, setup);
    const playerWatch = await ctx.asPlayer(WATCH, setup);
    ctx.log(`watching: ${show({ gmWatch, playerWatch })}`);
    if ( !ctx.expect(gmWatch?.card && playerWatch?.card && playerWatch.onScene && !playerWatch.gm,
      `the NPC's frieze card is on both clients (${show({ gmWatch, playerWatch })})`) ) return;
    ctx.expect(playerWatch.verdicts, `the engine publishes its HP verdicts (api.floats.hpChangeSilent) (${show(playerWatch)})`);
    await sleep(500);

    // Act on the GM's client, then read the flashes recorded on both clients.
    const step = async (label, code) => {
      const since = Date.now() - 100;
      await gm(code, setup);
      await sleep(1500);
      const g = await gm(FLASHES, { since, combatant: setup.combatant });
      const p = await ctx.asPlayer(FLASHES, { since, combatant: setup.combatant });
      const out = { gm: g?.flashes ?? null, player: p?.flashes ?? null };
      ctx.log(`${label}: ${show(out)}`);
      return out;
    };
    const hpDown = n => `const a = game.actors.get(args.npc); await a.update({ "system.attributes.hp.value": a.system.attributes.hp.value - ${n} }); return true;`;

    // 1. The GM's sheet edit.
    let r = await step("GM sheet edit", hpDown(3));
    ctx.expect(r.player && (r.player.length === 0), `GM sheet edit: no flash on the player's card (${show(r.player)})`);
    ctx.expect(r.gm?.some(f => f.kind === "damage"), `GM sheet edit: the GM's own card flashes (${show(r.gm)})`);

    // 2. The token HP bar.
    r = await step("GM token bar", `const a = game.actors.get(args.npc); await a.modifyTokenAttribute("attributes.hp", -2, true, true); return true;`);
    ctx.expect(r.player && (r.player.length === 0), `GM token bar: no flash on the player's card (${show(r.player)})`);

    // 3. Damage applied from a chat card.
    r = await step("card damage", `
      const a = game.actors.get(args.npc);
      const msg = await ChatMessage.implementation.create({ content: "DAS frieze flash (test)", flags: { "dnd5e-combat": { test: true } } });
      await a.applyDamage([{ value: 4, type: "fire" }], { isDelta: true, originatingMessage: msg });
      await msg.delete();
      return true;`);
    ctx.expect(r.player?.some(f => f.kind === "damage"), `card damage: the player's card flashes (${show(r.player)})`);

    // 4. The switch off.
    await ctx.engine("setting", { key: "floatHpGmSilent", value: false });
    r = await step("switch off, GM sheet edit", hpDown(3));
    ctx.expect(r.player?.some(f => f.kind === "damage"), `switch off: the GM's sheet edit flashes the player's card (${show(r.player)})`);
  }
};
