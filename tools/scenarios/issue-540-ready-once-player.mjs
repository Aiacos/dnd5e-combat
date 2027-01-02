/**
 * Issue #540 (§211, REA-73), a player connected (« claude player », owner of the Guerrier):
 *  1. the GM drags the Bandit 3 squares to the Guerrier, who readied his sword: one window, at the player, next to the Guerrier — declined,
 *     left to its timer, then accepted (the attack is made);
 *  2. the player drags the Guerrier to the Bandit, who readied an attack: one window, at the GM, next to the Bandit; the walk ends;
 *  3. the whole Speed used by that walk, with a turn: one window, no « movement used up » refusal, the movement counted once;
 *  4. the same through Difficult Terrain; 5. leaving the Bandit's reach by a path with a turn: the Opportunity Attack once;
 *  6. an ally on the square where the walk is cut: walked through, one window, no « space taken » refusal.
 * Puts back: places, Hit Points, combat, the region, the settings.
 */
import { readyWalk, windowsOf } from "../lib/ready-walk.mjs";

const MODULE_ID = "dnd5e-combat";

export default {
  name: "issue #540 — a readied action is offered once, with a player",
  levels: ["full"],
  kind: "regression",
  fails: "1. the GM drags the Bandit, declined: offered once",
  players: true,

  async run(ctx) {
    const { sceneId } = await ctx.scene();
    const hero = await ctx.token("Guerrier"), bandit = await ctx.token("Bandit");
    const grid = await ctx.gridSize(), homes = new Map();
    for ( const t of [hero, bandit] ) homes.set(t, { at: await ctx.position(t), hp: await ctx.hp(t) });
    const rect = (await ctx.call("run-script", { code: "const r = canvas.dimensions.sceneRect; return { x: r.x, y: r.y };" })).result;
    const origin = { x: rect.x + (12 * grid), y: rect.y + (6 * grid) };
    const toHero = readyWalk(ctx, { mover: bandit, origin, grid, player: true }), toBandit = readyWalk(ctx, { mover: hero, origin, grid, player: true });
    ctx.restore(async () => {
      for ( const [t, h] of homes ) {
        await ctx.call("move-token", { tokenId: t.id, x: h.at.x, y: h.at.y, elevation: h.at.elevation ?? 0 }).catch(() => {});
        await ctx.setHp(t, h.hp).catch(() => {});
      }
    });
    const ownership = await toHero.gm("return game.actors.get(args.id).toObject().ownership;", { id: hero.actorId });
    ctx.restore(() => toHero.gm("await game.actors.get(args.id).update({ ownership: args.ownership }, { diff: false, recursive: false }); return true;", { id: hero.actorId, ownership }));
    await toHero.gm(`await game.actors.get(args.id).update({ ownership: { [game.users.getName("claude player").id]: 3 } }); return true;`, { id: hero.actorId });
    const who = await ctx.asPlayer(`const scene = game.scenes.get(args.scene);
      if ( canvas.scene?.id !== scene.id ) await scene.view();
      for ( let i = 0; (i < 60) && !(canvas.ready && canvas.tokens.get(args.hero)?.actor?.isOwner); i++ ) await new Promise(r => setTimeout(r, 200));
      return { gm: game.user.isGM, owner: !!canvas.tokens.get(args.hero)?.actor?.isOwner, enemy: !!canvas.tokens.get(args.bandit)?.actor?.isOwner };`, { scene: sceneId, hero: hero.id, bandit: bandit.id });
    if ( !ctx.expect(!who.gm && who.owner && !who.enemy, `a player who owns the Guerrier, not the Bandit (${JSON.stringify(who)})`) ) return;

    await toHero.place(hero, [0, 0]); await toHero.place(bandit, [4, 0]);
    await ctx.setHp(bandit, 300);
    await ctx.startCombat([hero, bandit]);
    const s = await ctx.combat(), combat = s.combat ?? s.combats?.[0] ?? s;
    for ( const [t, value] of [[hero, 30], [bandit, 20]] ) await ctx.call("set-initiative", { combatantId: combat.combatants.find(c => c.tokenId === t.id).id, value, combatId: ctx.ownCombat });
    await toHero.gm(`const c = game.combat; await c.update({ turn: c.turns.findIndex(t => t.tokenId === args.id) }); return true;`, { id: hero.id });
    await ctx.quiet("the Guerrier's turn");
    const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
    const check = (label, r, kind, who, client, goal) => {
      const list = r.seen.filter(x => x.kind === kind);
      ctx.expect(same(windowsOf(r.seen, kind), [`${who}@1`]) && (list[0].client === client), `${label}: offered once, at the ${client}, one square away (${list.map(x => `${x.who}@${x.gap} ${x.client}`).join(", ") || "none"})`);
      ctx.expect(same(r.at, goal), `… and the walk ends where it was dragged (${r.at.join(", ")})`);
      ctx.expect(!r.refusals.length, `… without a refusal (${r.refusals.join(" | ") || "none"})`);
    };

    // 1. The player answers.
    await toHero.fresh(hero, bandit);
    await toHero.ready(hero);
    check("1. the GM drags the Bandit, declined", await toHero.go([4, 0], [[1, 0]]), "ready", "Guerrier", "player", [1, 0]);
    const seconds = await ctx.engine("setting", { key: "combatWindowSeconds", value: 3 });
    const back = () => ctx.engine("setting", { key: "combatWindowSeconds", value: seconds.before });
    ctx.restore(() => back().catch(() => {}));
    check("1. unanswered", await toHero.go([4, 0], [[1, 0]], { answer: "wait" }), "ready", "Guerrier", "player", [1, 0]);
    await back();
    const since = await ctx.lastMessageId();
    check("1. accepted", await toHero.go([4, 0], [[1, 0]], { answer: "use" }), "ready", "Guerrier", "player", [1, 0]);
    ctx.expect((await ctx.messagesSince(since)).filter(m => m.flags?.[MODULE_ID]?.readiedRelease === true).length === 1, "… the readied attack is made, once");

    // 2 to 5. The player walks.
    const start = cell => toBandit.place(hero, cell);
    const spent = () => toBandit.gm("return canvas.scene.tokens.get(args.id).movementHistory.reduce((n, p) => n + (p.cost ?? 0), 0);", { id: hero.id });
    const drag = { byPlayer: true, place: false };
    await toBandit.place(bandit, [0, 0]);
    await toBandit.fresh(hero, bandit);
    await toBandit.ready(bandit);
    await start([4, 0]);
    check("2. the player drags the Guerrier", await toBandit.go(null, [[1, 0]], drag), "ready", "Bandit", "GM", [1, 0]);

    const speed = (await ctx.engine("movement", { tokenId: hero.id })).combat?.speed;
    if ( ctx.expect(speed === 30, `the Guerrier's Speed is 30 ft (${speed})`) ) {
      await start([5, 3]);
      check("3. the whole Speed, with a turn", await toBandit.go(null, [[2, 0], [1, 0], [1, -2]], drag), "ready", "Bandit", "GM", [1, -2]);
      ctx.expect(await spent() === 30, `… 30 ft of movement counted (${await spent()})`);

      const a = toBandit.px([1, -1]);
      const region = await ctx.call("create-region", { sceneId, name: "DAS test difficult #540", shapes: [{ type: "rectangle", x: a.x, y: a.y, width: 2 * grid, height: 3 * grid }],
        behaviors: [{ type: "dnd5e.difficultTerrain", system: { magical: false, types: [] } }] });
      const regionId = region?.id ?? region?.regionId ?? region?.region?._id ?? region?.region?.id;
      ctx.restore(() => ctx.call("delete-scene-object", { type: "Region", objectId: regionId }).catch(() => {}));
      await start([5, 0]);
      check("4. Difficult Terrain", await toBandit.go(null, [[1, 0]], drag), "ready", "Bandit", "GM", [1, 0]);
      ctx.expect(await spent() === 30, `… 30 ft of movement counted for 4 squares, two of them difficult (${await spent()})`);
      await ctx.call("delete-scene-object", { type: "Region", objectId: regionId }).catch(() => {});
    }

    await toBandit.fresh(bandit);
    await start([1, 0]);
    check("5. leaving the Bandit's reach, a turn on the way", await toBandit.go(null, [[1, 1], [4, 1]], drag), "opportunity", "Bandit", "GM", [4, 1]);

    // 6. An ally stands on the square where the walk is cut: one walks through it.
    const ally = await ctx.token("Paladin"), home = await ctx.position(ally);
    ctx.restore(() => ctx.call("move-token", { tokenId: ally.id, x: home.x, y: home.y, elevation: home.elevation ?? 0 }).catch(() => {}));
    await toBandit.fresh(bandit);
    await toBandit.ready(bandit);
    await toBandit.place(ally, [1, 1]);
    await start([4, 1]);
    check("6. an ally on that square", await toBandit.go(null, [[-1, 1]], drag), "ready", "Bandit", "GM", [-1, 1]);
    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
