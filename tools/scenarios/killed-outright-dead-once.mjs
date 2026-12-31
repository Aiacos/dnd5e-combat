/**
 * Core#514: a creature brought to 0 Hit Points by an item that also kills at 0 (`killsAtZero`: Disintegrate) got the Dead condition from
 * two places about 20 ms apart, and the second creation failed in the GM console: `The _id [dnd5edead0000000] already exists`. The
 * `apply` command (runtime/engine/engine-commands.mjs, `killsHere`) no longer sets it where the damage sets it by itself: instant death
 * (`markDead`), or a creature that dies at 0 HP, whose HP write does (`ensureDowned`, dnd5e's « Auto-Apply Downed » in combat).
 * Contraries: killed outright by a damage without that rule; a character brought to 0 by Disintegrate without massive damage, where the
 * rule is the only writer. An ordinary creature (Bandit): out of combat, in combat with the setting on, and cast from a player client.
 * Arène de test: Guerrier (a character), Magicien, Bandit.
 */
import { setUp, part, pause, playerReady, playerUse } from "../lib/aiacos-review.mjs";

export default {
  name: "killed outright by an item that kills at 0 Hit Points: the Dead condition is created once (Core#514)",
  players: true,

  async run(ctx) {
    const k = await setUp(ctx, ["Guerrier", "Magicien", "Bandit"]);
    if ( !k ) return;
    const [fighter, mage, bandit] = k.tokens;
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

    await part(ctx, "an ordinary creature", async () => {
      const spell = await k.lend(mage, "Compendium.dnd5e.spells24.Item.phbsplDisintegra", { system: { method: "atwill" } });
      const mode = await ctx.engine("foreignSetting", { namespace: "dnd5e", key: "autoApplyDowned" });
      ctx.restore(() => ctx.engine("foreignSetting", { namespace: "dnd5e", key: "autoApplyDowned", value: mode.before }));
      await ctx.engine("foreignSetting", { namespace: "dnd5e", key: "autoApplyDowned", value: "all" });
      const max = await k.gm(`return canvas.scene.tokens.get(args.t).actor.system.attributes.hp.max;`, { t: bandit.id });
      /** The Bandit from 3 Hit Points, Disintegrate failed (`cast`: by whom): statuses, creations of Dead asked, errors. */
      const fallBandit = async (cast=() => k.use(mage, spell, null, [bandit])) => {
        await k.gm(`const a = canvas.scene.tokens.get(args.t).actor;
          await a.update({ "system.attributes.hp.value": a.system.attributes.hp.max });
          await new Promise(r => setTimeout(r, 1500));
          for ( const s of ["dead", "unconscious", "prone"] ) if ( a.statuses.has(s) ) { try { await a.toggleStatusEffect(s, { active: false }); } catch(err) { /* already gone */ } }
          return true;`, { t: bandit.id });
        await ctx.setHp(bandit, 3); await pause(500);
        const before = (await texts()).length;
        await k.gm(`globalThis.dasDeadMade.n = 0; return true;`);
        await k.rig(1, ...Array(14).fill(20)); await cast(); await k.unrig();
        await pause(3000);
        const out = { dead: (await k.statuses(bandit)).includes("dead"), made: await k.gm(`return globalThis.dasDeadMade.n;`),
          errors: (await texts()).slice(before).map(t => t.slice(0, 140)) };
        ctx.log(JSON.stringify(out));
        return out;
      };
      ctx.restore(async () => { await k.gm(`const a = canvas.scene.tokens.get(args.t).actor;
        await a.update({ "system.attributes.hp.value": a.system.attributes.hp.max }); return true;`, { t: bandit.id }); });
      ctx.log(`the Bandit has ${max} Hit Points at most`);
      for ( let i = 1; i <= 2; i++ ) once(await fallBandit(), `ordinary creature, out of combat, ${i}`);
      // The same cast from the player who owns the Magicien: the damage and the Dead still go through the GM.
      if ( await playerReady(ctx, k.sceneId, mage) ) {
        once(await fallBandit(() => playerUse(ctx, mage, spell, null, [bandit], { wait: 6000 })), "ordinary creature, cast by the player");
      }
      if ( !ctx.expect(await k.fight([mage, bandit]), "the Magicien's turn") ) return;
      for ( let i = 1; i <= 2; i++ ) once(await fallBandit(), `ordinary creature, in combat, ${i}`);
    });
  }
};
