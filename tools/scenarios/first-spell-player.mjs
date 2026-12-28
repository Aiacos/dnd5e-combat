/**
 * The first spell a player casts after their page loads must not freeze it (report by Vaen, 2026-12-28: 17 to 26 s with 1,596 unlinked
 * tokens in 122 scenes). Core builds the actor of an unlinked token the first time `token.actor` is read, some ten milliseconds each;
 * the legality of a spell read it on every token of the world. The GM's client builds them all as the world loads: only a player's client
 * shows it. "Arène des refus", a real "claude player" client (`players: true`), owner of the Mage. 300 unlinked tokens are created on
 * three temporary scenes, then the player's page is reloaded.
 *  1. The player casts False Life twice: stopped right after the engine's legality, nothing is spent. The first one builds no actor of
 *     the other scenes, and its legality takes less than a second. Both times are logged.
 *  2. The search of a caster's summons on every scene (death, Long Rest, Incapacitated) finds a steed of the Mage that waits on another scene,
 *     and builds its actor only.
 *  3. Opposite: reading `token.actor` on the tokens left does build them. The time it takes is logged: what the first spell used to cost.
 * Restored: temporary scenes and actor, lent spells.
 */
const MODULE_ID = "dnd5e-combat";
const PHB = "Compendium.dnd-players-handbook.spells.Item.";
const CREATURE = "Compendium.dnd-monster-manual.actors.Actor.mmHobgoblinCapta";
const SCENES = 3;
const PER_SCENE = 100;
/** Tokens created per call: the GM's client builds the actors of those it creates. */
const BATCH = 20;
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

/** Player page: the tokens of the temporary scenes whose actor is not built yet. */
const LAZY = `const lazy = () => args.scenes.flatMap(id => game.scenes.get(id).tokens.contents).filter(t => t.isLazyDelta).length;`;

export default {
  name: "the first spell of a player after a page load does not build the actor of every unlinked token of the world",
  scene: "Arène des refus",
  players: true,

  async run(ctx) {
    const mage = await ctx.token("Mage des refus");
    const { sceneId } = await ctx.scene();
    const gm = async (code, args={}) => {
      const r = await ctx.call("run-script", { code, args, waitMs: 30000 });
      if ( r?.error ) throw new Error(r.error);
      return r.result;
    };
    const spell = await ctx.ensureItem(mage, `${PHB}phbsplFalseLife0`);
    const steed = await ctx.ensureItem(mage, `${PHB}phbsplFindSteed0`);

    // A creature of the Monster Manual, copied: the tokens go with the temporary scenes, the copy after them.
    const made = [];
    let extra = null;
    ctx.restore(async () => {
      await gm(`for ( const id of args.made ) await game.scenes.get(id)?.delete(); await game.actors.get(args.extra)?.delete(); return true;`, { made, extra });
    });
    const base = await gm(`
      const source = await fromUuid(args.creature);
      if ( !source ) return null;
      const data = source.toObject(); delete data._id; data.name = "DAS test - crowd"; data.folder = null;
      const actor = await Actor.implementation.create(data);
      return { id: actor.id, from: source.name, items: actor.items.size, effects: actor.effects.size };`, { creature: CREATURE });
    if ( !base ) { ctx.log("Monster Manual absent: not applicable"); return; }
    extra = base.id;
    const caster = await gm(`return canvas.scene.tokens.get(args.id).actor.uuid;`, { id: mage.id });
    for ( let i = 0; i < SCENES; i++ ) {
      const id = await gm(`return (await Scene.implementation.create({ name: "DAS test - crowd " + args.n, width: 2000, height: 2000,
        grid: { size: 100 } })).id;`, { n: i + 1 });
      made.push(id);
      for ( let n = 0; n < PER_SCENE; n += BATCH ) await gm(`
        const actor = game.actors.get(args.actor);
        const one = { ...actor.prototypeToken.toObject(), actorId: actor.id, actorLink: false };
        const tokens = Array.fromRange(args.count).map(i => i + args.from).map(n => ({ ...foundry.utils.deepClone(one), x: 100 * (n % 20),
          y: 100 * Math.floor(n / 20), delta: (n % 2) ? { system: { attributes: { hp: { value: 1 } } } } : {} }));
        if ( args.origin ) tokens[0].delta = { flags: { dnd5e: { summon: { origin: args.origin } } } };
        await game.scenes.get(args.scene).createEmbeddedDocuments("Token", tokens);
        return true;`, { actor: base.id, scene: id, count: BATCH, from: n, origin: (!i && !n) ? `${caster}.Item.${steed}` : null });
    }
    ctx.log(`${SCENES * PER_SCENE} unlinked tokens on ${SCENES} other scenes, copies of « ${base.from} » (${base.items} items, ${base.effects} effects)`);

    // The page reloaded: the call that asks for it, and those sent while it loads, are cut off.
    await ctx.asPlayer(`window.__dasBefore = true; setTimeout(() => location.reload(), 200); return true;`);
    let ready = null;
    for ( const stop = Date.now() + 90000; !ready && (Date.now() < stop); ) {
      await pause(1000);
      ready = await ctx.asPlayer(`if ( window.__dasBefore || !globalThis.game?.ready || !canvas?.ready || !ui.sidebar?.rendered ) return null;
        if ( canvas.scene?.id !== args.scene ) { await game.scenes.get(args.scene).view(); return null; }
        return { user: game.user.name, gm: game.user.isGM, owner: !!canvas.scene.tokens.get(args.mage)?.isOwner };`, { scene: sceneId, mage: mage.id }).catch(() => null);
    }
    if ( !ctx.expect(!!ready?.owner && !ready.gm, `the player's page reloaded, owner of the Mage (${JSON.stringify(ready)})`) ) return;
    await pause(2000);

    // 1. The first spell, then the second.
    const cast = () => ctx.asPlayer(`${LAZY}
      const activity = canvas.scene.tokens.get(args.mage).actor.items.get(args.spell).system.activities.contents[0];
      const perf = game.modules.get("${MODULE_ID}").api.perf;
      perf.reset();
      const before = lazy();
      // After the engine's own listener: reached only when the legality let the spell through; then nothing is spent.
      let through = false;
      const hook = Hooks.on("dnd5e.preUseActivity", () => { through = true; return false; });
      const t0 = performance.now();
      try { await activity.use({}, { configure: false }, {}); } finally { Hooks.off("dnd5e.preUseActivity", hook); }
      const row = perf.report().find(r => r.label === "use legality");
      return { through, legality: row ? Math.round(row.maxMs) : null, use: Math.round(performance.now() - t0), before, after: lazy() };`,
    { scenes: made, mage: mage.id, spell });
    const first = await cast();
    const second = await cast();
    ctx.log(`first spell: ${JSON.stringify(first)}; second: ${JSON.stringify(second)}`);
    if ( !ctx.expect(first.through && (first.legality !== null), "the spell went through the engine's legality") ) return;
    ctx.expect(first.before === (SCENES * PER_SCENE), `page just loaded: no actor of the other scenes is built yet (${first.before} left to build)`);
    ctx.expect(first.after === first.before, `1. the first spell builds none (${first.before - first.after} built)`);
    ctx.expect(first.legality < 1000, `1. its legality takes less than a second (${first.legality} ms; second spell ${second.legality} ms)`);

    // 2. Every scene searched: only the summon's actor is built. 3. Opposite: what reading them all costs.
    const search = await ctx.asPlayer(`${LAZY}
      const { summonsOfWith } = await import("/modules/${MODULE_ID}/scripts/adapter/summons/pilot.mjs");
      const before = lazy();
      let t0 = performance.now();
      const found = summonsOfWith(canvas.scene.tokens.get(args.mage).actor, "vanishesWithCaster").filter(t => args.scenes.includes(t.parent.id));
      const ms = Math.round(performance.now() - t0), after = lazy();
      t0 = performance.now();
      for ( const id of args.scenes ) for ( const t of game.scenes.get(id).tokens ) t.actor;
      return { found: found.map(t => t.parent.id), ms, before, after, all: Math.round(performance.now() - t0), left: lazy() };`,
    { scenes: made, mage: mage.id });
    ctx.log(`search on every scene: ${JSON.stringify(search)}`);
    ctx.expect((search.found.length === 1) && (search.found[0] === made[0]), "2. the steed waiting on another scene is found");
    ctx.expect((search.before - search.after) === 1, `2. only its actor is built (${search.before - search.after} built, ${search.ms} ms)`);
    ctx.expect((search.after > 0) && (search.left === 0), `3. opposite: reading \`token.actor\` builds the ${search.after} others (${search.all} ms)`);
  }
};
