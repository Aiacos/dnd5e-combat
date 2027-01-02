/**
 * A teleport the engine accepts lands on the chosen space, whatever stands on the way; one that cannot happen spends nothing. GM's client and
 * player's (who may teleport its own creature, and takes its passenger along through the GM's client):
 *  - the Fey Steed (its text asks no sight of the space) with the rider in its space, behind a wall: no window, both land, paid once;
 *  - Dimension Door to an unseen space behind a wall, with a companion: the same;
 *  - Misty Step behind a wall: still refused, given up for nothing; through a glass wall (seen, no way for a walk): it lands, by a click and by
 *    the core's own drag of the token; the near-space choice too;
 *  - Dimension Door aimed off the scene: not taken, the aim stays open; given up, nothing is spent;
 *  - a player's request to carry a creature that was not beside the caster is not followed.
 * Test arena; the creatures, the spells and the walls are removed.
 */
import { NEAR, creatureStage } from "../lib/creature-teleport.mjs";
import { setSlots } from "../lib/arcana.mjs";
import { LEND } from "../lib/spell-cancel-page.mjs";

const RENOUNCE = "give up|renoncer|cancel|annuler";
const aim = { on: "teleport aim", ms: 6000 };
const level = { do: "submit", on: "level window", optional: true, ms: 1500 };

export default {
  name: "an accepted teleport lands behind a wall, one that cannot happen costs nothing, GM and player",
  scene: "Arène des refus",
  levels: ["full"],
  kind: "regression",
  fails: "accepted, it lands",
  players: true,

  async run(ctx) {
    const s = await creatureStage(ctx);
    if ( !s ) return;
    const check = (r, ok, text) => ctx.expect(ok, ok ? text : text + s.told(r));
    const place = id => s.gm(`const t = canvas.scene.tokens.get(args.id)._source; return { x: t.x, y: t.y };`, { id });
    const cells = (a, b) => ({ cols: (b.x - a.x) / s.grid, rows: (b.y - a.y) / s.grid });
    const show = r => JSON.stringify(r.jump ?? r.error);
    const put = (id, at) => s.gm(`await canvas.scene.tokens.get(args.id).update({ x: args.x, y: args.y }, { animate: false, teleport: true }); return true;`, { id, ...at });
    const peace = async () => { if ( ctx.ownCombat ) await ctx.call("end-combat", { combatId: ctx.ownCombat }).catch(() => {}); ctx.ownCombat = null; };

    await setSlots(ctx, s.mage, { spell2: 9, spell4: 9 });
    const lent = await s.gm(LEND, { token: s.mage.id, spells: ["Misty Step", "Dimension Door"], charges: false });
    const spells = Object.values(lent?.items ?? {});
    ctx.restore(() => s.gm(`const a = canvas.scene.tokens.get(args.id)?.actor; const ids = args.ids.filter(i => a?.items.get(i)); if ( ids.length ) await a.deleteEmbeddedDocuments("Item", ids); return true;`, { id: s.mage.id, ids: spells }));
    if ( !ctx.expect(!!lent?.items["Misty Step"] && !!lent.items["Dimension Door"], `the spells are lent to the Mage (${JSON.stringify(lent?.missing ?? [])})`) ) return;
    const mage = item => ({ token: s.mage.id, name: s.mage.name, actor: s.mage.actorId, item: lent.items[item] });
    const start = { x: s.home.x + (12 * s.grid), y: s.home.y - (4 * s.grid) };
    const unpaid = r => !r.costs.some(l => /^(spell\d|turn budget|uses)|chat card/.test(l));

    for ( const side of ["gm", "player"] ) {
      await put(s.mage.id, s.home);
      const steed = await s.bring("dnd-players-handbook.actors", "phbostFey0000000", { cols: 12, rows: -4 });
      if ( steed?.missing ) { ctx.log("Player's Handbook missing: not applicable"); return; }
      await s.at(s.mage, steed, 0, 0);
      await s.wall(steed, true);
      await s.turn(steed);
      const from = await place(s.mage.id);
      const ride = await s.use(side, steed, [{ do: "click", ...aim, at: await s.square(steed, -6, 0) }], { settle: 3000 });
      await ctx.quiet("the rider has followed");
      const rider = cells(from, await place(s.mage.id));
      check(ride, (ride.jump?.cols === -6) && (rider.cols === -6) && (rider.rows === 0) && s.spent(ride, "bonus"), `${side}, ${steed.name} behind a wall: accepted, it lands with its rider, one Bonus Action (${show(ride)}, rider ${JSON.stringify(rider)})`);
      await s.leave(steed);

      // Dimension Door: no sight asked, a companion beside.
      await put(s.mage.id, start);
      const door = mage("Dimension Door"), misty = mage("Misty Step");
      const imp = await s.bring("dnd-monster-manual.actors", "mmImp00000000000", { cols: 13, rows: -4 });
      // The spell names its two creatures first: the companion, then the caster.
      const both = [imp.token, s.mage.id].map(token => ({ do: "pick", on: "^aim", token }));
      await s.wall(door, true);
      await s.turn(door);
      const jump = await s.use(side, door, [level, ...both, { do: "click", ...aim, at: await s.square(door, -6, 0) }], { settle: 3000 });
      await ctx.quiet("the companion has followed");
      const gap = cells(await place(s.mage.id), await place(imp.token));
      check(jump, (jump.jump?.cols === -6) && (jump.jump?.rows === 0), `${side}, Dimension Door to an unseen space behind a wall: accepted, it lands there (${show(jump)})`);
      check(jump, Math.max(Math.abs(gap.cols), Math.abs(gap.rows)) === 1, `${side}, Dimension Door: the companion lands beside (${JSON.stringify(gap)})`);
      check(jump, !unpaid(jump), `${side}, Dimension Door: paid (${jump.costs.join("; ")})`);
      await peace();

      // Off the scene.
      await put(s.mage.id, start);
      await put(imp.token, { x: start.x + s.grid, y: start.y });
      await s.turn(door);
      const edge = await s.gm(`const r = canvas.dimensions.rect; return { x: r.x - (2.5 * canvas.grid.size), y: args.y };`, { y: start.y + (s.grid / 2) });
      const off = await s.use(side, door, [level, ...both, { do: "click", ...aim, at: edge }, { do: "escape", ...aim }]);
      check(off, (off.jump?.cols === 0) && (off.jump?.rows === 0) && (off.seen.filter(x => x === "teleport aim").length === 2) && unpaid(off), `${side}, Dimension Door off the scene: not taken, the aim stays open; given up, nothing is spent (${off.costs.join("; ") || "nothing"})`);
      await peace();

      // Misty Step: « a space you can see ».
      await s.turn(misty);
      await s.wall(misty, true);
      const blind = await s.use(side, misty, [level, { do: "click", ...aim, at: await s.square(misty, -4, 0) }, { do: "button", on: "^window", label: RENOUNCE }, { do: "escape", ...aim }]);
      check(blind, blind.seen.some(x => /^window/.test(x)) && (blind.jump?.cols === 0) && unpaid(blind), `${side}, Misty Step behind a wall: still refused; given up, nothing is spent (${blind.costs.join("; ") || "nothing"})`);
      for ( const how of ["click", "drag"] ) {
        await put(s.mage.id, start);
        await s.wall(misty, true, { glass: true });
        await peace();
        await s.turn(misty);
        const seen = await s.use(side, misty, [level, { do: how, ...aim, at: await s.square(misty, -4, 0) }]);
        check(seen, (seen.jump?.cols === -4) && (seen.jump?.rows === 0) && s.spent(seen, "bonus"), `${side}, Misty Step through glass, ${how}: accepted, it lands there, one Bonus Action (${show(seen)})`);
      }
      await peace();
      await put(s.mage.id, start);
      const args = { token: s.mage.id, at: await s.square(misty, -3, 0), press: null };
      const near = await ((side === "gm") ? s.gm(NEAR, args) : ctx.asPlayer(NEAR, args));
      ctx.expect(near?.taken && !near.asked && !near.error && (near.cols === -3), `${side}, near space through glass: accepted, it lands there (${JSON.stringify(near)})`);
      await s.wall(null, false);

      if ( side === "player" ) {
        // The request of a modified client: a creature ten squares away, said to have been beside the caster.
        const far = { x: start.x + (4 * s.grid), y: start.y };
        await put(imp.token, far);
        await put(s.mage.id, start);
        await s.gm(`await canvas.scene.tokens.get(args.id).move([{ x: args.x, y: args.y, action: "blink", snapped: true }]); return true;`, { id: s.mage.id, x: start.x - (6 * s.grid), y: start.y });
        await ctx.asPlayer(`const u = id => canvas.scene.tokens.get(id).uuid;
          return game.users.activeGM.query("dnd5e-combat.teleportPassengers", { caster: u(args.mage), passengers: [{ token: u(args.imp), dx: canvas.grid.size, dy: 0 }] }, { timeout: 8000 });`, { mage: s.mage.id, imp: imp.token });
        await ctx.quiet("the request was judged");
        const still = cells(far, await place(imp.token));
        ctx.expect((still.cols === 0) && (still.rows === 0), `player: a creature that was not beside the caster is not carried (${JSON.stringify(still)})`);
      }
      await s.leave(imp);
    }
    await s.noErrors();
  }
};
