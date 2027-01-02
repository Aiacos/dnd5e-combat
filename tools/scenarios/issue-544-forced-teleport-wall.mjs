/**
 * #544: a teleport forced onto a space behind a wall (« use anyway ») lands on that space, not in front of the wall. Played on the GM's client,
 * then on the player's who owns the creature, with real pointer events: both may force.
 *  - the Blink Dog's Teleport behind a wall: refused with its reason; given up, it stays and nothing is spent; forced, it lands there, paid once;
 *  - the choice of a near space (Blink's return, Steel Wind Strike): the same, given up then forced; a space in view needs no window.
 *  - who goes with it, forced behind the wall too: the rider in a Fey Steed's space lands at the same offset; the creature a Mezzoloth grapples
 *    lands beside it.
 * The third move, the ally Reaction's, is played in faerun-f4-eventides-joueur.mjs (4f). Test arena; the creatures and the wall are removed.
 */
import { NEAR, creatureStage } from "../lib/creature-teleport.mjs";

const ANYWAY = "anyway|quand m[eê]me", RENOUNCE = "give up|renoncer|cancel|annuler";
const aim = { on: "teleport aim", ms: 6000 };

export default {
  name: "#544 — a teleport forced behind a wall lands on the chosen space, GM and player",
  scene: "Arène des refus",
  levels: ["full"],
  kind: "regression",
  fails: "forced behind the wall",
  players: true,

  async run(ctx) {
    const s = await creatureStage(ctx);
    if ( !s ) return;
    const check = (r, ok, text) => ctx.expect(ok, ok ? text : text + s.told(r));
    for ( const side of ["gm", "player"] ) {
      const c = await s.bring("dnd-monster-manual.actors", "mmBlinkDog000000", { rows: -4 });
      if ( c?.missing ) { ctx.log("Monster Manual missing: not applicable"); return; }
      const who = `${side}, ${c.name}`;
      await s.turn(c);
      await s.wall(c, true);
      const kept = await s.use(side, c, [{ do: "click", ...aim, at: await s.square(c, -4) }, { do: "button", on: "window", label: RENOUNCE }, { do: "escape", ...aim }]);
      check(kept, /^window/.test(kept.seen[1] ?? "") && !kept.costs.length && (kept.jump?.cols === 0), `${who}: a space behind the wall is refused; given up, it stays and nothing is spent (${kept.costs.join("; ")})`);
      const r = await s.use(side, c, [{ do: "click", ...aim, at: await s.square(c, -4) }, { do: "button", on: "window", label: ANYWAY }]);
      check(r, (r.jump?.cols === -4) && (r.jump?.rows === 0), `${who}: forced behind the wall, it lands on the chosen space, 4 squares away (${JSON.stringify(r.jump ?? r.error)})`);
      check(r, s.spent(r, "bonus") && /(^|; )1 chat card/.test(r.costs.join("; ")), `${who}: one card, one Bonus Action (${r.costs.join("; ")})`);
      await s.leave(c);

      // The near space: out of combat, so that nothing but the choice itself is read.
      const d = await s.bring("dnd-monster-manual.actors", "mmBlinkDog000000", { rows: -4 });
      await s.wall(d, true);
      const near = async (cols, press) => {
        const args = { token: d.token, at: await s.square(d, cols), press };
        return (side === "gm") ? s.gm(NEAR, args) : ctx.asPlayer(NEAR, args);
      };
      const given = await near(-3, "cancel");
      ctx.expect(given?.taken && given.asked && !given.error && (given.cols === 0), `${side}, near space behind the wall: refused with a window; given up, it stays (${JSON.stringify(given)})`);
      const forced = await near(-3, "go");
      ctx.expect(forced?.taken && forced.asked && !forced.error && (forced.cols === -3) && (forced.rows === 0), `${side}, near space forced behind the wall: it lands there, 3 squares away (${JSON.stringify(forced)})`);
      await s.wall(d, false);
      const plain = await near(-2, null);   // away from where the wall stood
      ctx.expect(plain?.taken && !plain.asked && !plain.error && (plain.cols === -2), `${side}, near space in view: no window, it lands there (${JSON.stringify(plain)})`);
      await s.leave(d);

      // Who goes with it: moved on their own by the active GM, the wall stands between them and the steed.
      const steed = await s.bring("dnd-players-handbook.actors", "phbostFey0000000", { cols: 12, rows: -4 });
      if ( steed?.missing ) { ctx.log("Player's Handbook missing: no steed"); continue; }
      const place = id => s.gm(`const t = canvas.scene.tokens.get(args.id)._source; return { x: t.x, y: t.y };`, { id });
      await s.at(s.mage, steed, 0, 0);
      await s.wall(steed, true);
      await s.turn(steed);
      const from = await place(s.mage.id);
      // Onto the Dummy: refused as occupied, whatever the steed sees.
      await s.at(s.dummy, steed, -6, 0);
      const ride = await s.use(side, steed, [{ do: "click", ...aim, at: await s.square(steed, -6, 0) }, { do: "button", on: "window", label: ANYWAY }], { settle: 3000 });
      await ctx.quiet("the rider has followed");
      const to = await place(s.mage.id), rider = { cols: (to.x - from.x) / s.grid, rows: (to.y - from.y) / s.grid };
      check(ride, (ride.jump?.cols === -6) && (rider.cols === ride.jump.cols) && (rider.rows === ride.jump.rows), `${side}, ${steed.name} forced behind the wall with its rider: both land there (steed ${JSON.stringify(ride.jump ?? ride.error)}, rider ${JSON.stringify(rider)})`);
      await s.leave(steed);
      await s.wall(null, false);

      const mezzo = await s.bring("dnd-monster-manual.actors", "mmMezzoloth00000", { cols: 12, rows: -4 });
      await s.gm(`await canvas.scene.tokens.get(args.id).update({ "sight.enabled": true }); return true;`, { id: mezzo.token });
      await s.at(s.dummy, mezzo, 1, 0);
      await s.gm(`const by = canvas.scene.tokens.get(args.by).actor, a = canvas.scene.tokens.get(args.id).actor;
        const activity = by.items.find(i => i.system.activities?.size).system.activities.contents[0];
        await a.createEmbeddedDocuments("ActiveEffect", [{ name: "Grappled (test)", statuses: ["grappled"], origin: activity.uuid }]); return true;`, { by: mezzo.token, id: s.dummy.id });
      await s.wall(mezzo, true);
      await s.turn(mezzo);
      const haul = await s.use(side, mezzo, [{ do: "button", on: "window", label: "Mannequin" }, { do: "click", ...aim, at: await s.square(mezzo, -6, 0) },
        { do: "button", on: "window", label: ANYWAY }], { settle: 3000 });
      await ctx.quiet("the grappled creature has followed");
      const a = await place(mezzo.token), b = await place(s.dummy.id);
      const gap = Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y)) / s.grid;
      check(haul, (haul.jump?.cols === -6) && (gap === 1), `${side}, ${mezzo.name} forced behind the wall with the creature it grapples: it lands beside (${JSON.stringify(haul.jump ?? haul.error)}, ${gap} square(s) apart)`);
      await s.gm(`const a = canvas.scene.tokens.get(args.id).actor; await a.deleteEmbeddedDocuments("ActiveEffect", a.effects.filter(e => e.name === "Grappled (test)").map(e => e.id)); return true;`, { id: s.dummy.id });
      await s.leave(mezzo);
      await s.wall(null, false);
      await s.gm(`await canvas.scene.tokens.get(args.id).update({ x: args.x, y: args.y }, { animate: false, teleport: true }); return true;`, { id: s.mage.id, ...s.home });
    }
    await s.noErrors();
  }
};
