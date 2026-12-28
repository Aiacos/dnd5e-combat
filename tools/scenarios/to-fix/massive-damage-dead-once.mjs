/**
 * Written before its fix: damage that kills outright (what is left after 0 Hit Points reaches the maximum) creates the Dead condition twice, and
 * the server answers `_id [dnd5edead0000000] already exists` in the GM console; the creature does end up dead. Two controls and two ways:
 *  1. contrary: an ordinary fall to 0 Hit Points, no error;
 *  2. a damage applied alone (engine helper `hurt`), three times: the two creations cross, so it may not show every time;
 *  3. a failed save whose damage kills outright, through an activity with no rule of its own (Blight of the Player's Handbook).
 * Arène de test: Guerrier (a character), Magicien, Bandit.
 */
import { setUp, part, pause, PHB } from "../../lib/aiacos-review.mjs";

export default {
  name: "to fix — massive damage: the Dead condition is created once",

  async run(ctx) {
    const k = await setUp(ctx, ["Guerrier", "Magicien", "Bandit"]);
    if ( !k ) return;
    const [fighter, mage] = k.tokens;
    const texts = async () => (await ctx.clientErrors()).map(e => e.message ?? e.text ?? "");
    const max = await k.gm(`return canvas.scene.tokens.get(args.t).actor.system.attributes.hp.max;`, { t: fighter.id });
    const stand = async () => {
      await k.gm(`const a = canvas.scene.tokens.get(args.t).actor;
        await a.update({ "system.attributes.hp.value": a.system.attributes.hp.max, "system.attributes.death.failure": 0 });
        await new Promise(r => setTimeout(r, 2500));
        for ( const s of ["dead", "unconscious", "prone"] ) if ( a.statuses.has(s) ) { try { await a.toggleStatusEffect(s, { active: false }); } catch(err) { /* the engine took it off first */ } }
        return true;`, { t: fighter.id });
      await pause(1000);
    };
    const fall = async act => {
      const before = (await texts()).length;
      await ctx.setHp(fighter, 3); await pause(500);
      await act();
      await pause(3000);
      const out = { statuses: await k.statuses(fighter), errors: (await texts()).slice(before).map(t => t.slice(0, 140)) };
      await stand();
      return out;
    };
    const hurt = amount => () => ctx.engine("hurt", { tokenId: fighter.id, amount, type: "force" });

    await part(ctx, "ordinary fall", async () => {
      const r = await fall(hurt(4));
      ctx.log(JSON.stringify(r));
      ctx.expect(!r.statuses.includes("dead") && !r.errors.length, `4 damage on 3 Hit Points: dying, no error (${r.statuses.join(",")}; ${r.errors.join(" | ") || "none"})`);
    });
    await part(ctx, "massive damage alone", async () => {
      for ( let i = 1; i <= 3; i++ ) {
        const r = await fall(hurt(max + 10));
        ctx.log(JSON.stringify(r));
        ctx.expect(r.statuses.includes("dead") && !r.errors.length, `${max + 10} damage on 3 Hit Points, ${i}: dead, no error (${r.errors.join(" | ") || "none"})`);
      }
    });
    await part(ctx, "massive damage of a failed save", async () => {
      const blight = await k.lend(mage, PHB("spells", "phbsplBlight0000"), { system: { method: "atwill" } });
      const r = await fall(async () => { await k.rig(1, ...Array(10).fill(20)); await k.use(mage, blight, null, [fighter]); await k.unrig(); });
      ctx.log(JSON.stringify(r));
      ctx.expect(r.statuses.includes("dead") && !r.errors.length, `Blight, save failed, high dice: dead, no error (${r.errors.join(" | ") || "none"})`);
    });
  }
};
