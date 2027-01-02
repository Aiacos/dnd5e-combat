/**
 * Issue #540, what surrounds the square where a readied action cuts the walk (§211, REA-73). GM's client, « Climbing and falling » on:
 *  A. uneven ground, flown over (a Surface's side stops a walking drag, readied action or not): on that square the creature is at the
 *     elevation the block under it asks for, and the flight ends at the right one;
 *  B. stopped before that square (what a trap does): nothing offered, the walk is over;
 *  C. an ally on that square: walked through, offered once;
 *  D. moved away by the first of two reactions due on the same square: the second creature is not asked; by an Opportunity Attack before
 *     that square: the walk goes on and the readied action is offered once;
 *  E. Opportunity Attacks on a path with turns: a creature that could not see the mover at the start, but sees it when it leaves, is asked;
 *     the same creature left twice is asked twice.
 *  F. the same with Difficult Terrain crossed after the square where the reach is left (the core adds points at the edges of a region, and
 *     sometimes one more when the path starts again): declined, the Opportunity Attack is not offered again at the turns.
 * Puts back: places, Hit Points, combat, walls, Surfaces, regions, the setting.
 */
import { readyWalk, windowsOf } from "../lib/ready-walk.mjs";

export default {
  name: "issue #540 — around the square where a readied action cuts the walk",
  levels: ["full"],
  kind: "regression",
  fails: "B. stopped two squares away: nothing offered",

  async run(ctx) {
    const { sceneId } = await ctx.scene();
    const hero = await ctx.token("Guerrier"), second = await ctx.token("Paladin"), ally = await ctx.token("Roublard"), mover = await ctx.token("Bandit");
    const all = [hero, second, ally, mover], grid = await ctx.gridSize(), homes = new Map();
    for ( const t of all ) homes.set(t, { at: await ctx.position(t), hp: await ctx.hp(t) });
    const rect = (await ctx.call("run-script", { code: "const r = canvas.dimensions.sceneRect; return { x: r.x, y: r.y };" })).result;
    const w = readyWalk(ctx, { mover, grid, origin: { x: rect.x + (12 * grid), y: rect.y + (6 * grid) } });
    ctx.restore(async () => {
      for ( const [t, h] of homes ) {
        await ctx.call("move-token", { tokenId: t.id, x: h.at.x, y: h.at.y, elevation: h.at.elevation ?? 0 }).catch(() => {});
        await ctx.setHp(t, h.hp).catch(() => {});
      }
    });
    const climb = await ctx.engine("setting", { key: "climbSystem", value: true });
    ctx.restore(() => ctx.engine("setting", { key: "climbSystem", value: climb.before }).catch(() => {}));
    await w.place(hero, [0, 0]); await w.place(second, [0, 8]); await w.place(ally, [3, 8]); await w.place(mover, [5, 0]);
    await ctx.setHp(mover, 300);
    await ctx.startCombat([hero, second, mover]);
    const s = await ctx.combat(), combat = s.combat ?? s.combats?.[0] ?? s;
    for ( const [t, value] of [[mover, 30], [hero, 20], [second, 10]] ) await ctx.call("set-initiative", { combatantId: combat.combatants.find(c => c.tokenId === t.id).id, value, combatId: ctx.ownCombat });
    await w.gm(`const c = game.combat; await c.update({ turn: c.turns.findIndex(t => t.tokenId === args.id) }); return true;`, { id: mover.id });
    await ctx.quiet("the Bandit's turn");
    const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
    const part = async (letter, fn) => {
      if ( process.env.PART && !process.env.PART.split(",").includes(letter) ) return;
      try { await fn(); } catch ( err ) { ctx.expect(false, `${letter}. ${err.message}`); }
    };
    const seen = (r, kind) => windowsOf(r.seen, kind).join(", ") || "none";
    const ends = (r, goal) => ctx.expect(same(r.at, goal), `… and the walk ends where it was dragged (${r.at.join(", ")})`);

    await part("A", async () => {
      // Flying 5 ft up, over a 5 ft block: every square of the path is put at least 5 ft above what is under it. Cut at [1, 1] on the way
      // from [4, 1] to [-3, 1]; `from`, `to`: the columns of the block, the Guerrier on it in the second case.
      const before = await w.gm(`const t = canvas.scene.tokens.get(args.id), fly = t.actor._source.system.attributes.movement.fly ?? null; await t.actor.update({ "system.attributes.movement.fly": 30 });
        const mode = t._source.movementAction; await t.update({ movementAction: "fly" }); return { fly, mode, speed: t.actor.system.attributes.movement.speeds?.fly ?? t.actor.system.attributes.movement.fly };`, { id: mover.id });
      let landed = false;
      const land = async () => { if ( landed ) return; landed = true;
        await w.gm(`const t = canvas.scene.tokens.get(args.id); await t.actor.update({ "system.attributes.movement.fly": args.fly ?? 0 }); await t.update({ movementAction: args.mode }); return true;`, { id: mover.id, ...before }); };
      ctx.restore(land);
      for ( const { label, from, to, hero: on, cut, end } of [
        { label: "a block after that square", from: -3, to: -1, hero: 0, cut: 5, end: 10 },
        { label: "the block under that square", from: -4, to: 2, hero: 5, cut: 10, end: 10 }
      ] ) {
        const at = w.px([from, 0]);
        const made = await ctx.call("create-surface", { sceneId, name: "Issue 540 block", elevation: 5, placement: "both", shapes: [{ type: "rectangle", x: at.x, y: at.y, width: (to - from + 1) * grid, height: 2 * grid }] });
        const id = made?.regionId ?? made?.id ?? made?.region?.id;
        let gone = false;
        const drop = async () => { if ( gone ) return; gone = true; await ctx.call("delete-scene-object", { sceneId, type: "Region", objectId: id }); };
        ctx.restore(() => drop().catch(() => {}));
        await w.place(hero, [0, 0], on);
        await w.fresh(hero);
        const free = await w.go([4, 1], [[-3, 1]], { elevation: 5, action: "fly" });
        ctx.expect(same(free.at, [-3, 1]) && (free.elevation === end), `A. ${label}, nothing readied: the flight ends at ${end} ft (${free.at.join(", ")}, ${free.elevation} ft)`);
        await w.fresh(hero); await w.ready(hero);
        const r = await w.go([4, 1], [[-3, 1]], { elevation: 5, action: "fly" });
        const asked = r.seen.filter(x => x.kind === "ready");
        ctx.expect(same(asked.map(x => [x.gap, x.elevation]), [[1, cut]]), `A. ${label}: offered once, the Bandit ${cut} ft up (${asked.map(x => `@${x.gap}, ${x.elevation} ft`).join("; ") || "none"})`);
        ctx.expect(same(r.at, [-3, 1]) && (r.elevation === end), `… and the flight ends at ${end} ft (${r.at.join(", ")}, ${r.elevation} ft)`);
        await drop();
      }
      await land();
      await w.place(hero, [0, 0]); await w.place(mover, [5, 0]);
    });

    await part("B", async () => {
      await w.fresh(hero, second); await w.ready(hero);
      const r = await w.go([5, 0], [[1, 0]], { stop: [3, 0] });
      ctx.expect(!r.seen.length && same(r.at, [3, 0]), `B. stopped two squares away: nothing offered (${seen(r, "ready")}; ${r.at.join(", ")})`);
    });

    await part("C", async () => {
      await w.fresh(hero, second); await w.ready(hero);
      // An ally of the Bandit: the Roublard turned to its side for this case.
      const side = await w.gm(`const t = canvas.scene.tokens.get(args.id), before = t.disposition; await t.update({ disposition: canvas.scene.tokens.get(args.mover).disposition }); return before;`, { id: ally.id, mover: mover.id });
      const back = () => w.gm(`await canvas.scene.tokens.get(args.id).update({ disposition: args.side }); return true;`, { id: ally.id, side });
      ctx.restore(back);
      await w.place(ally, [1, 1]);
      const r = await w.go([4, 1], [[-3, 1]]);
      ctx.expect(same(windowsOf(r.seen, "ready"), ["Guerrier@1"]), `C. an ally on that square: offered once (${seen(r, "ready")})`);
      ends(r, [-3, 1]);
      await w.place(ally, [3, 8]);
      await back();
    });

    await part("D", async () => {
      await w.fresh(hero, second); await w.ready(hero); await w.ready(second);
      await w.place(second, [0, 1]);
      let r = await w.go([4, 0], [[1, 0]], { push: [5, 3] });
      ctx.expect((windowsOf(r.seen, "ready").length === 1) && same(r.at, [5, 3]), `D. moved away by the first reaction: the second creature is not asked (${seen(r, "ready")}; ${r.at.join(", ")})`);
      await w.fresh(hero, second); await w.ready(second);
      await w.place(second, [5, 0]);
      r = await w.go([1, 0], [[4, 0]], { push: [1, 3] });
      ctx.expect(same(windowsOf(r.seen, "opportunity"), ["Guerrier@1"]) && same(windowsOf(r.seen, "ready"), ["Paladin@1"]), `D. moved by an Opportunity Attack before that square: the readied action still offered once (${seen(r, "opportunity")}; ${seen(r, "ready")})`);
      ends(r, [4, 0]);
      await w.place(second, [0, 8]);
    });

    await part("E", async () => {
      await w.fresh(hero, second);
      let r = await w.go([1, 1], [[3, 1], [1, 1], [4, 1]]);
      ctx.expect(same(windowsOf(r.seen, "opportunity"), ["Guerrier@1", "Guerrier@3"]), `E. the same creature left twice: asked twice, each time before the stretch that leaves it (${seen(r, "opportunity")})`);
      ends(r, [4, 1]);
      // The Guerrier is left first; the Paladin [5, 4] is behind a wall, until the turn at [4, 3].
      await w.fresh(hero, second);
      await w.place(second, [5, 4]);
      const wall = await w.gm(`const [d] = await canvas.scene.createEmbeddedDocuments("Wall", [{ c: [args.a.x, args.a.y, args.b.x, args.b.y], sight: 20, light: 20, move: 0 }]); return d.id;`, { a: w.px([2, 3]), b: w.px([7, 3]) });
      ctx.restore(() => w.gm(`await canvas.scene.walls.get(args.id)?.delete(); return true;`, { id: wall }));
      r = await w.go([1, 0], [[3, 0], [4, 3], [4, 7]]);
      ctx.expect(same(windowsOf(r.seen, "opportunity"), ["Guerrier@1", "Paladin@1"]), `E. out of sight at the start, seen at the turn: asked when left (${seen(r, "opportunity")})`);
      ends(r, [4, 7]);
      await w.gm(`await canvas.scene.walls.get(args.id)?.delete(); return true;`, { id: wall });
    });

    await part("F", async () => {
      // The reach is left at [1, 1], after two turns. `box`: the region (x, y, width, height in pixels for squares of 140, rotation). With the
      // tilted ones, the core adds a point more when the path is started again.
      for ( const { label, end, box } of [{ label: "straight", end: [6, 1], box: [378, 0, 224, 420, 0] },
        { label: "tilted", end: [4, 6], box: [270, 178, 397, 97, 5] }, { label: "tilted, farther", end: [6, 3], box: [527, 281, 252, 220, 6] }] ) {
        const o = w.px([0, 0]), [x, y, width, height] = box.slice(0, 4).map(n => Math.round(n * grid / 140));
        const region = await ctx.call("create-region", { sceneId, name: "DAS test difficult #540", shapes: [{ type: "rectangle", x: o.x + x, y: o.y + y, width, height, rotation: box[4] }],
          behaviors: [{ type: "dnd5e.difficultTerrain", system: { magical: false, types: [] } }] });
        const id = region?.id ?? region?.regionId ?? region?.region?._id ?? region?.region?.id;
        let gone = false;
        const drop = async () => { if ( gone ) return; gone = true; await ctx.call("delete-scene-object", { type: "Region", objectId: id }); };
        ctx.restore(() => drop().catch(() => {}));
        await w.fresh(hero, second);
        // What the gate reads, piece after piece: the points left, so that a region the path does not cross would show.
        await w.gm(`globalThis.das540pts = []; globalThis.das540pre = Hooks.on("preMoveToken", (d, m) => { if ( d.id === args.id ) globalThis.das540pts.push(m.passed.waypoints.length + m.pending.waypoints.length); }); const l = Hooks.events.preMoveToken; l.unshift(l.pop()); return l.length;`, { id: mover.id });
        const r = await w.go([1, -1], [[1, 0], [1, 1], end]);
        const points = await w.gm(`Hooks.off("preMoveToken", globalThis.das540pre); const p = globalThis.das540pts; delete globalThis.das540pts; delete globalThis.das540pre; return p;`);
        ctx.log(`points left, piece after piece: ${points?.join(", ")}`);
        ctx.expect(same(windowsOf(r.seen, "opportunity"), ["Guerrier@1"]), `F. Difficult Terrain after the reach, ${label}: offered once (${seen(r, "opportunity")})`);
        ends(r, end);
        await drop();
      }
    });

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
