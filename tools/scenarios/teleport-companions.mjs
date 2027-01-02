/**
 * §884: who else a creature's teleport moves, GM's client and (the steed) player's.
 *  - Balor: « itself or a willing demon within 10 feet » — the question, the demon beside it teleports, the Balor stays; the hostile
 *    demon and the devil are not offered; the question closed gives the use up.
 *  - Fey Steed: whoever shares its space goes with it, unasked, at the same place on it; so does a rider mounted through DAS, once.
 *  - Mezzoloth: a creature it grapples is offered (nobody by default), lands beside it and stays grappled.
 */
import { creatureStage } from "../lib/creature-teleport.mjs";

const MM = "dnd-monster-manual.actors", PHB = "dnd-players-handbook.actors";
const aim = { on: "teleport aim", ms: 6000 };
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  name: "§884 — a creature's teleport that moves another one: a willing demon, a rider, a grappled creature",
  scene: "Arène des refus",
  players: true,

  async run(ctx) {
    const s = await creatureStage(ctx);
    if ( !s ) return;
    const place = id => s.gm(`const t = canvas.scene.tokens.get(args.id)._source; return { x: t.x, y: t.y };`, { id });
    const says = r => s.told(r);
    const moved = (a, b) => ({ cols: (b.x - a.x) / s.grid, rows: (b.y - a.y) / s.grid });

    const balor = await s.bring(MM, "mmBalor000000000", { cols: 12, rows: -4 });
    if ( balor?.missing ) { ctx.log("Monster Manual missing: not applicable"); return; }
    const quasit = await s.bring(MM, "mmQuasit00000000", { cols: 12, rows: 0 });
    const imp = await s.bring(MM, "mmImp00000000000", { cols: 14, rows: 0 });
    const foe = await s.bring(MM, "mmQuasit00000000", { cols: 11, rows: 0, disposition: -1 });
    await s.gm(`await canvas.scene.tokens.get(args.id).update({ name: "Hostile demon" }); return true;`, { id: foe.token });
    await s.turn(balor);
    let r = await s.use("gm", balor, [{ do: "escape", on: "window" }]);
    ctx.expect(/^window/.test(r.seen[0] ?? "") && !r.costs.length, `Balor: the question closed — nothing spent (${says(r)})`);
    const before = await place(quasit.token);
    const to = await s.square(quasit, -5, 1);
    r = await s.use("gm", balor, [{ do: "button", on: "window", label: quasit.name }, { do: "click", ...aim, at: to }]);
    const offered = (r.notes ?? []).join(" ");
    ctx.expect(offered.includes(quasit.name) && !offered.includes(imp.name) && !offered.includes("Hostile demon"), `Balor: only the willing demon is offered (${offered})`);
    const gone = moved(before, await place(quasit.token));
    ctx.expect((gone.cols === -5) && (gone.rows === 1) && (r.jump?.cols === 0) && s.spent(r, "bonus"), `Balor: ${quasit.name} teleports ${JSON.stringify(gone)}, the Balor stays, one bonus action (${says(r)})`);
    for ( const c of [foe, imp, quasit, balor] ) await s.leave(c);

    for ( const side of ["gm", "player"] ) for ( const mounted of [false, true] ) {
      const steed = await s.bring(PHB, "phbostFey0000000", { cols: 12, rows: -4 });
      if ( steed?.missing ) { ctx.log("Player's Handbook missing"); break; }
      if ( mounted ) {
        // The engine has no mount rule for this steed: lent here, as the world's overlay can.
        await s.lendMount(steed);
        await s.at(s.mage, steed, -1, 0);
        const up = await ctx.engine("mount", { action: "mount", tokenId: s.mage.id, targetId: steed.token }, { timeoutMs: 60000 });
        if ( !ctx.expect(up.done === true, `the Mage mounts the steed (${JSON.stringify(up.issues)})`) ) { await s.leave(steed); continue; }
      } else await s.at(s.mage, steed, 0, 0);
      await pause(1200);
      await s.turn(steed);
      const from = { steed: await place(steed.token), rider: await place(s.mage.id) };
      const jump = await s.use(side, steed, [{ do: "click", ...aim, at: await s.square(steed, -6, 1) }], { settle: 3000 });
      await pause(1500);
      const ride = moved(from.rider, await place(s.mage.id)), steps = moved(from.steed, await place(steed.token));
      ctx.expect(steps.cols && (ride.cols === steps.cols) && (ride.rows === steps.rows), `${side}, steed with a rider ${mounted ? "mounted" : "in its space"}: both jump by the same offset (steed ${JSON.stringify(steps)}, rider ${JSON.stringify(ride)}; ${says(jump)})`);
      ctx.expect(s.spent(jump, "bonus") && /uses of /.test(jump.costs.join("; ")), `${side}, steed: one bonus action and its one use spent`);
      if ( mounted ) await ctx.engine("mount", { action: "dismount", tokenId: s.mage.id }).catch(() => null);
      await s.leave(steed);
      await s.gm(`await canvas.scene.tokens.get(args.id).update({ x: args.x, y: args.y }, { animate: false, teleport: true }); return true;`, { id: s.mage.id, ...s.home });
    }

    for ( const take of [true, false] ) {
      const mezzo = await s.bring(MM, "mmMezzoloth00000", { cols: 12, rows: -4 });
      await s.at(s.dummy, mezzo, 1, 0);
      await s.gm(`const by = canvas.scene.tokens.get(args.by).actor, a = canvas.scene.tokens.get(args.id).actor;
        const activity = by.items.find(i => i.system.activities?.size).system.activities.contents[0];
        await a.createEmbeddedDocuments("ActiveEffect", [{ name: "Grappled (test)", statuses: ["grappled"], origin: activity.uuid }]); return true;`, { by: mezzo.token, id: s.dummy.id });
      await pause(1500);
      await s.turn(mezzo);
      const jump = await s.use("gm", mezzo, [{ do: "button", on: "window", label: take ? "Mannequin" : "^\\s*(Nobody|Personne)\\s*$" }, { do: "click", ...aim, at: await s.square(mezzo, -6, 0) }], { settle: 3000 });
      await pause(1500);
      const a = await place(mezzo.token), b = await place(s.dummy.id);
      const gap = Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y)) / s.grid;
      const held = (await s.statuses(s.dummy)).includes("grappled");
      if ( take ) ctx.expect((jump.jump?.cols === -6) && (gap === 1) && held, `Mezzoloth: the creature it grapples lands beside it, still grappled (${gap} square(s), grappled ${held}; ${says(jump)})`);
      else ctx.expect((jump.jump?.cols === -6) && (gap > 1) && !held, `Mezzoloth: « nobody » — the creature stays, the grapple is broken (${gap} squares, grappled ${held}; ${says(jump)})`);
      await s.gm(`const a = canvas.scene.tokens.get(args.id).actor; const ids = a.effects.map(e => e.id); if ( ids.length ) await a.deleteEmbeddedDocuments("ActiveEffect", ids); return true;`, { id: s.dummy.id });
      await s.leave(mezzo);
    }
    await s.noErrors();
  }
};
