/**
 * Written before its fix: a creature killed outright (what is left after 0 Hit Points reaches its maximum) by an item that also kills at
 * 0 Hit Points (`killsAtZero`: Disintegrate) gets the Dead condition from two places about 20 ms apart, and the second creation fails in the
 * GM console: `The _id [dnd5edead0000000] already exists`. The creature does end up dead. The two places: the `apply` command
 * (runtime/engine/engine-commands.mjs, `killsHere`) and `markDead` (adapter/health/death.mjs), which has posted its card in between.
 * Contraries, no error today: killed outright by a damage without that rule; brought to 0 by Disintegrate without massive damage.
 * Arène de test: Guerrier (a character), Magicien, Bandit.
 */
import { setUp, part, pause } from "../../lib/aiacos-review.mjs";

export default {
  name: "to fix — killed outright by an item that kills at 0 Hit Points: the Dead condition is created once",

  async run(ctx) {
    const k = await setUp(ctx, ["Guerrier", "Magicien", "Bandit"]);
    if ( !k ) return;
    const [fighter, mage] = k.tokens;
    const texts = async () => (await ctx.clientErrors()).map(e => e.message ?? e.text ?? "");
    const max = await k.gm(`return canvas.scene.tokens.get(args.t).actor.system.attributes.hp.max;`, { t: fighter.id });
    /** Every creation of the Dead condition asked on the GM's client. */
    await k.gm(`const seen = globalThis.dasDeadMade = { n: 0 };
      seen.hook = Hooks.on("preCreateActiveEffect", e => { if ( e.id === "dnd5edead0000000" ) seen.n++; }); return true;`);
    ctx.restore(() => k.gm(`Hooks.off("preCreateActiveEffect", globalThis.dasDeadMade?.hook); delete globalThis.dasDeadMade; return true;`));
    const stand = async () => {
      await k.gm(`const a = canvas.scene.tokens.get(args.t).actor;
        await a.update({ "system.attributes.hp.value": a.system.attributes.hp.max, "system.attributes.death.failure": 0 });
        await new Promise(r => setTimeout(r, 2500));
        for ( const s of ["dead", "unconscious", "prone"] ) if ( a.statuses.has(s) ) { try { await a.toggleStatusEffect(s, { active: false }); } catch(err) { /* the engine took it off first */ } }
        return true;`, { t: fighter.id });
      await pause(1000);
    };
    /** From `hp` Hit Points, `act`: the statuses, how many times Dead was asked, the errors. */
    const fall = async (hp, act) => {
      const before = (await texts()).length;
      await ctx.setHp(fighter, hp); await pause(500);
      await k.gm(`globalThis.dasDeadMade.n = 0; return true;`);
      await act();
      await pause(3000);
      const out = { dead: (await k.statuses(fighter)).includes("dead"), made: await k.gm(`return globalThis.dasDeadMade.n;`),
        errors: (await texts()).slice(before).map(t => t.slice(0, 140)) };
      await stand();
      ctx.log(JSON.stringify(out));
      return out;
    };
    const once = (r, what) => ctx.expect(r.dead && (r.made === 1) && !r.errors.length,
      `${what}: dead, created once, no error (dead ${r.dead}, ${r.made} creation(s), ${r.errors.join(" | ") || "no error"})`);

    await part(ctx, "contrary: massive damage alone", async () => {
      once(await fall(3, () => ctx.engine("hurt", { tokenId: fighter.id, amount: max + 10, type: "force" })), `${max + 10} damage on 3 Hit Points`);
    });
    await part(ctx, "Disintegrate", async () => {
      const spell = await k.lend(mage, "Compendium.dnd5e.spells24.Item.phbsplDisintegra", { system: { method: "atwill" } });
      const cast = face => async () => { await k.rig(1, ...Array(14).fill(face)); await k.use(mage, spell, null, [fighter]); await k.unrig(); };
      // 10d6 + 40 at 1 is 50 damage: a maximum of 200 Hit Points for this contrary only, from 50 to 0 with nothing left over.
      const raise = value => k.gm(`await canvas.scene.tokens.get(args.t).actor.update({ "system.attributes.hp.tempmax": args.v }); return true;`, { t: fighter.id, v: value });
      const tempmax = await k.gm(`return canvas.scene.tokens.get(args.t).actor.system.attributes.hp.tempmax ?? 0;`, { t: fighter.id });
      ctx.restore(() => raise(tempmax));
      await raise(200);
      once(await fall(50, cast(1)), "contrary, 0 Hit Points without massive damage");
      await raise(tempmax);
      for ( let i = 1; i <= 2; i++ ) once(await fall(3, cast(20)), `massive damage, ${i}`);
    });
  }
};
