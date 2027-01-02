/**
 * A fall out of a creature's reach provokes no Opportunity Attack (2024 rule: moved without using one's movement; the book names a fall).
 * A platform 20 ft up, a creature on it, the other one in the air next to it. « Climbing and falling » on. Each fall ends on the ground, its
 * damage applied once and only once it has landed, Prone.
 *  1. dnd5e's `plummet` (the GM clicks the condition); 2. the automatic fall in combat; 3. a flyer whose Speed drops to 0;
 *  4. a `fall` step sent by another module; 5. a walk then a fall: an attack for what is walked out of the reach, none when only the fall
 *     leaves it;
 *  6. landing within the range of a readied action: offered once, on the ground (its trigger is any perceivable circumstance); falling past
 *     it: nothing, and no stop in midair;
 *  7. the player's own fall, next to an enemy.
 * Puts back: places, Hit Points, statuses, speeds, ownership, combat, the platform, the settings.
 */
import { readyWalk, windowsOf, pause } from "../lib/ready-walk.mjs";

const PLUMMET = "const t = canvas.scene.tokens.get(args.id); await t.updateFalling(); if ( !t.actor.statuses.has('falling') ) throw new Error('not Falling'); t.plummet().catch(err => console.warn('fall |', err)); return true;";

export default {
  name: "a fall provokes no Opportunity Attack",
  levels: ["full"],
  kind: "regression",
  fails: "1. plummet: no window",
  players: true,

  async run(ctx) {
    const { sceneId } = await ctx.scene();
    const hero = await ctx.token("Guerrier"), bandit = await ctx.token("Bandit"), both = [hero, bandit];
    const grid = await ctx.gridSize(), homes = new Map();
    for ( const t of both ) homes.set(t, { at: await ctx.position(t), hp: await ctx.hp(t) });
    const rect = (await ctx.call("run-script", { code: "const r = canvas.dimensions.sceneRect; return { x: r.x, y: r.y };" })).result;
    const origin = { x: rect.x + (12 * grid), y: rect.y + (6 * grid) };
    const falls = { Bandit: readyWalk(ctx, { mover: bandit, origin, grid, player: true }), Guerrier: readyWalk(ctx, { mover: hero, origin, grid, player: true }) };
    const { gm, px, place } = falls.Bandit;
    /** Nothing left on it from the last fall. */
    const up = async t => { for ( const s of ["prone", "falling", "restrained"] ) await ctx.call("set-status", { tokenId: t.id, statusId: s, active: false }).catch(() => {}); };
    ctx.restore(async () => {
      for ( const [t, h] of homes ) {
        await up(t);
        await ctx.call("move-token", { tokenId: t.id, x: h.at.x, y: h.at.y, elevation: h.at.elevation ?? 0 }).catch(() => {});
        await ctx.setHp(t, h.hp).catch(() => {});
      }
    });
    const setting = async (key, value) => { const s = await ctx.engine("setting", { key, value }); ctx.restore(() => ctx.engine("setting", { key, value: s.before }).catch(() => {})); };
    await setting("climbSystem", true);
    await setting("autoFall", "off");
    const ownership = await gm("return game.actors.get(args.id).toObject().ownership;", { id: hero.actorId });
    ctx.restore(() => gm("await game.actors.get(args.id).update({ ownership: args.ownership }, { diff: false, recursive: false }); return true;", { id: hero.actorId, ownership }));
    await gm(`await game.actors.get(args.id).update({ ownership: { [game.users.getName("claude player").id]: 3 } }); return true;`, { id: hero.actorId });
    const owner = await ctx.asPlayer(`const scene = game.scenes.get(args.scene);
      if ( canvas.scene?.id !== scene.id ) await scene.view();
      for ( let i = 0; (i < 60) && !(canvas.ready && canvas.tokens.get(args.hero)?.actor?.isOwner); i++ ) await new Promise(r => setTimeout(r, 200));
      return !game.user.isGM && !!canvas.tokens.get(args.hero)?.actor?.isOwner;`, { scene: sceneId, hero: hero.id });
    if ( !ctx.expect(owner, "a player who owns the Guerrier") ) return;

    // dnd5e: as soon as a scene has a Surface, its ground must be one too.
    for ( const [name, elevation, corner, width, height] of [["Fall ground", 0, [-4, -3], 14, 12], ["Fall platform", 20, [-1, 0], 2, 1]] ) {
      const made = await ctx.call("create-surface", { sceneId, name, elevation, placement: "both", shapes: [{ type: "rectangle", ...px(corner), width: width * grid, height: height * grid }] });
      ctx.restore(() => ctx.call("delete-scene-object", { sceneId, type: "Region", objectId: made?.regionId ?? made?.id ?? made?.region?.id }).catch(() => {}));
    }
    await place(hero, [0, 0], 20); await place(bandit, [6, 4]);
    await ctx.startCombat(both);
    const s = await ctx.combat(), combat = s.combat ?? s.combats?.[0] ?? s;
    for ( const [t, value] of [[bandit, 30], [hero, 20]] ) await ctx.call("set-initiative", { combatantId: combat.combatants.find(c => c.tokenId === t.id).id, value, combatId: ctx.ownCombat });
    const turnOf = t => gm(`const c = game.combat; await c.update({ turn: c.turns.findIndex(t => t.tokenId === args.id) }); return true;`, { id: t.id });
    await turnOf(bandit);
    await ctx.quiet("the Bandit's turn");

    const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
    /** The mover in the air at `from`, then `run`; what it opened, where it ends, its fall cards and damage. */
    const drop = async (label, { mover=bandit, from=[1, 0], elevation=20, run=PLUMMET, path=null, windows=[], kind="opportunity", setup=null, ...options }) => {
      if ( process.env.PART && !process.env.PART.split(",").includes(label[0]) ) return null;
      try {
        await up(mover); await ctx.setHp(mover, 40);
        const hp0 = await gm("return canvas.scene.tokens.get(args.id).actor.system.attributes.hp.value;", { id: mover.id });
        await falls.Bandit.fresh(hero, bandit);
        if ( setup ) await setup();
        await place(mover, from, elevation);
        await pause(600);
        const since = await gm("return game.messages.size;");
        // How high the creature is when the damage card of its fall goes out.
        await gm(`if ( globalThis.dasCard ) Hooks.off("createChatMessage", globalThis.dasCard); globalThis.dasCards = []; globalThis.dasCard = Hooks.on("createChatMessage", m => { if ( m.getFlag("dnd5e", "context")?.fall ) globalThis.dasCards.push(canvas.scene.tokens.get(args.id)._source.elevation); }); return true;`, { id: mover.id });
        const r = await falls[mover === hero ? "Guerrier" : "Bandit"].go(from, path ?? [from], { run, landing: 0, place: false, elevation, ...options });
        await ctx.quiet(label);
        const read = () => gm(`const t = canvas.scene.tokens.get(args.id); return { cards: game.messages.contents.slice(args.since).filter(m => m.getFlag("dnd5e", "context")?.fall).map(m => m.rolls[0]?.total),
          hp: t.actor.system.attributes.hp.value, prone: t.actor.statuses.has("prone"), falling: t.actor.statuses.has("falling") };`, { id: mover.id, since });
        let end = await read();
        for ( let i = 0; (i < 16) && !end.prone; i++ ) { await pause(500); end = await read(); }
        await pause(800); end = await read();
        const seen = windowsOf(r.seen, kind), others = r.seen.filter(x => x.kind !== kind).length;
        ctx.expect(same(seen, windows) && !others, `${label}: ${windows.length ? `${kind} offered once` : "no window"} (${r.seen.map(x => `${x.kind} ${x.who}@${x.gap}, ${x.elevation} ft`).join("; ") || "none"})`);
        ctx.expect((r.elevation === 0) && same(r.at, (path ?? [from]).at(-1)), `… on the ground, where it fell (${r.at.join(", ")}, ${r.elevation} ft)`);
        const heights = await gm(`Hooks.off("createChatMessage", globalThis.dasCard); const h = globalThis.dasCards; delete globalThis.dasCards; delete globalThis.dasCard; return h;`);
        ctx.expect(!r.refusals.length, `… without a refusal (${r.refusals.join(" | ") || "none"})`);
        return { r, end, hp0, heights };
      } catch ( err ) { ctx.expect(false, `${label}. ${err.message}`); return null; }
    };
    const hurt = out => out && ctx.expect((out.end.cards.length === 1) && (out.hp0 - out.end.hp === out.end.cards[0]) && out.end.prone && !out.end.falling && same(out.heights, [0]),
      `… its damage once, Prone, no longer Falling (cards ${out.end.cards.join(", ") || "none"}; ${out.hp0} → ${out.end.hp}; ${out.end.prone ? "Prone" : "not Prone"}, ${out.end.falling ? "Falling" : "not Falling"}; card at ${out.heights.join(", ")} ft)`);

    hurt(await drop("1. plummet", {}));

    const ON = `await game.settings.set("dnd5e-combat", "autoFall", "combat"); const t = canvas.scene.tokens.get(args.id);`;
    const off = () => ctx.engine("setting", { key: "autoFall", value: "off" });
    hurt(await drop("2. automatic fall", { run: `${ON} await t.actor.toggleStatusEffect("falling", { active: false }); return true;` }));
    await off();

    const fly = value => gm(`const a = canvas.scene.tokens.get(args.id).actor, was = a._source.system.attributes.movement.fly ?? null; await a.update({ "system.attributes.movement.fly": args.value ?? 0 }); return { was };`, { id: bandit.id, value });
    let flew = null;
    const land = async () => { if ( flew ) await fly(flew.was); flew = null; };
    ctx.restore(() => land().catch(() => {}));
    hurt(await drop("3. a flyer Restrained", { setup: async () => { flew = await fly(30); }, run: `${ON} await t.actor.toggleStatusEffect("restrained", { active: true }); return true;` }));
    await up(bandit); await land(); await off();

    await drop("4. a fall step from another module", { run: `canvas.scene.tokens.get(args.id).move({ action: "fall", elevation: 0 }, { animate: false }); return true;` });

    const THEN_FALL = `const w = args.waypoints.at(-1); canvas.scene.tokens.get(args.id).move([...args.waypoints, { ...w, elevation: 0, action: "fall" }], { animate: false }).catch(err => console.warn("fall |", err)); return true;`;
    await drop("5. walked out of the reach, then a fall", { run: THEN_FALL, path: [[2, 0]], elevation: 20, windows: ["Guerrier@1"] });
    await drop("5. walked within the reach, then a fall", { run: THEN_FALL, path: [[1, 1]], elevation: 20 });

    hurt(await drop("6. falling next to a readied action", { from: [4, 3], kind: "ready", windows: ["Guerrier@1"],
      setup: async () => { await place(hero, [3, 3], 0); await falls.Bandit.ready(hero); } }));
    await place(hero, [0, 0], 20);
    hurt(await drop("6. falling past a readied action", { elevation: 40, kind: "ready", setup: () => falls.Bandit.ready(hero) }));

    hurt(await drop("7. the player's own fall", { mover: hero, byPlayer: true, setup: () => place(bandit, [0, 0], 20) }));

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
