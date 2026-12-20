/**
 * Heroes of Faerun F8 B2: Order's Resilience (`orders-resilience`, `dnd-heroes-faerun` 2.1.1), « Arène de test ». The Clerc bears the feat.
 * Stronger Together: within 5 feet of an ally that is not Incapacitated, the bearer and that ally have Advantage on Strength saves (the aura
 * `pair`); the bearer Incapacitated has none. Resurge (`quickStand` 5 ft) is the Athlete key, already played.
 *  - the Guerrier adjacent: both hold the copy, and the Strength save mode is Advantage;
 *  - contrary: the Guerrier Incapacitated (alone next to the bearer): nobody holds a copy; the Guerrier 30 ft away: nobody; the Clerc Incapacitated:
 *    nobody (the ally has none either).
 * Restores: positions, statuses, the lent feat.
 */
import { lend } from "../lib/arcana.mjs";
import { HOF, pause, hasHeroes } from "../lib/faerun-f3.mjs";

export default {
  name: "faerun F8 B2 — Order's Resilience: Advantage on Strength saves for the bearer and an active ally within 5 feet (aura pair)",

  async run(ctx) {
    if ( !(await hasHeroes(ctx)) ) return;
    const bearer = await ctx.token("Clerc");
    const ally = await ctx.token("Guerrier");
    const grid = await ctx.gridSize();
    const page = async (code, args={}) => (await ctx.call("run-script", { code, args, waitMs: 30000 }))?.result;
    const homes = new Map();
    for ( const t of [bearer, ally] ) homes.set(t.id, await ctx.position(t));
    for ( const t of [bearer, ally] ) ctx.restore(() => { const h = homes.get(t.id); return ctx.call("move-token", { tokenId: t.id, x: h.x, y: h.y, elevation: h.elevation }).catch(() => {}); });
    const status = (t, id, on) => page(`await canvas.tokens.get(args.t).actor.toggleStatusEffect(args.id, { active: args.on }); return true;`, { t: t.id, id, on });
    ctx.restore(() => status(bearer, "incapacitated", false).catch(() => {}));
    ctx.restore(() => status(ally, "incapacitated", false).catch(() => {}));
    /** Copies of the feat's aura on a token, and its Strength save mode. */
    const copies = t => page(`const a = canvas.tokens.get(args.t).actor;
      const own = a.effects.filter(e => e.getFlag("dnd5e-combat", "aura")?.key === "orders-resilience");
      return { n: own.length, mode: a.system.abilities.str.save.roll.mode };`, { t: t.id });
    const settle = () => pause(3500);
    const home = homes.get(bearer.id);
    const place = (t, dx) => ctx.call("move-token", { tokenId: t.id, x: home.x + (dx * grid), y: home.y, elevation: 0 });
    for ( const t of [bearer, ally] ) {
      const c = await copies(t);
      if ( c.n ) { ctx.log(`${t.name} already holds a copy: not applicable`); return; }
    }

    await lend(ctx, bearer, HOF("hofOrdersResilie"));
    await place(bearer, 0); await place(ally, 1); await settle();
    let b = await copies(bearer), a = await copies(ally);
    ctx.expect((b.n === 1) && (a.n === 1), `adjacent ally: the bearer and the ally each hold one copy (${b.n}, ${a.n})`);
    ctx.expect((b.mode === 1) && (a.mode === 1), `Strength save mode is Advantage for both (${b.mode}, ${a.mode})`);

    await status(ally, "incapacitated", true); await settle();
    b = await copies(bearer); a = await copies(ally);
    ctx.expect((b.n === 0) && (a.n === 0), `contrary, the only ally Incapacitated: nobody holds a copy (${b.n}, ${a.n})`);
    await status(ally, "incapacitated", false); await place(ally, 6); await settle();
    b = await copies(bearer); a = await copies(ally);
    ctx.expect((b.n === 0) && (a.n === 0), `contrary, the ally 30 ft away: nobody holds a copy (${b.n}, ${a.n})`);
    await place(ally, 1); await status(bearer, "incapacitated", true); await settle();
    b = await copies(bearer); a = await copies(ally);
    ctx.expect((b.n === 0) && (a.n === 0), `contrary, the bearer Incapacitated: nobody holds a copy (${b.n}, ${a.n})`);

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
