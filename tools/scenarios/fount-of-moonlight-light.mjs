/**
 * Fount of Moonlight (2024): its light. Test arena; the Wizard casts on itself from the GM's client and from a player's.
 *  1. cast: 20 ft of Bright Light, 40 ft in all, on both clients; Resistance to Radiant damage;
 *  2. the Concentration dropped, the effect removed by hand, disabled: the light of before, on both clients;
 *  3. the use window closed: no light;
 *  4. two casters side by side: each its own light; one ends, the other keeps its own (an NPC among them);
 *  5. the creature it blinds sheds no light, and is Blinded until the end of the caster's next turn.
 * Below the « full » automation level: no light by itself.
 */
import { castBelowFull, castSpell, EFFECT, END, FOUNT, GIVE_UP, flightStage, gm, on, pause } from "../lib/flight-spells.mjs";

const REACTION = "dnd5eactivity000";
const light = s => s ? `${s.bright}/${s.dim}` : "nothing";

export default {
  name: "Fount of Moonlight — its light, on every client, gone with the spell (GM, player, NPC, two casters)",
  players: true,

  async run(ctx) {
    const { mage, warrior, zombie, scene, reset, automatic, level, see } = await flightStage(ctx);
    const spell = await ctx.ensureItem(mage, FOUNT, { system: { method: "atwill" }, byUuid: true });
    const cast = (who, by=mage, item=spell) => castSpell(ctx, who, { t: by.id, item, on: [by.id], scene });
    const end = (who, by=mage) => on(ctx, who, END, { t: by.id });
    const both = async token => [await see("GM", token), await see("player", token)];
    const base = await see("GM", mage);
    const lit = l => l.every(s => (s.bright === 20) && (s.dim === 40));
    const asBefore = l => l.every(s => (s.bright === base.bright) && (s.dim === base.dim));
    const say = l => `GM ${light(l[0])}, player ${light(l[1])}`;
    let l;

    if ( !automatic ) {
      const there = await castBelowFull(ctx, "player", level, { t: mage.id, item: spell, scene });
      l = await both(mage);
      ctx.expect(there && asBefore(l), `level ${level}: no light by itself (${say(l)})`);
      return;
    }

    for ( const who of ["GM", "player"] ) {
      await reset();
      const r = await cast(who);
      l = await both(mage);
      const resists = await gm(ctx, `return canvas.tokens.get(args.t).actor.system.traits.dr.value.has("radiant");`, { t: mage.id });
      ctx.expect(!r.error && lit(l) && resists, `1. cast by the ${who}: 20 ft bright, 40 ft in all, Radiant resisted (${r.error ?? say(l)}, ${resists})`);
      await end(who);
      l = await both(mage);
      ctx.expect(asBefore(l), `2. dropped by the ${who}: the light of before (${say(l)})`);
    }
    await reset();
    await cast("GM");
    ctx.expect((await gm(ctx, EFFECT, { t: mage.id, identifier: "fount-of-moonlight", do: "disable" })) === 1, "2. one effect to disable");
    l = await both(mage);
    ctx.expect(asBefore(l), `2. disabled: out (${say(l)})`);
    ctx.expect((await gm(ctx, EFFECT, { t: mage.id, identifier: "fount-of-moonlight", do: "enable" })) === 1, "2. one effect to enable");
    l = await both(mage);
    ctx.expect(lit(l), `2. enabled again: lit (${say(l)})`);
    ctx.expect((await gm(ctx, EFFECT, { t: mage.id, identifier: "fount-of-moonlight", do: "delete" })) === 1, "2. one effect to delete");
    l = await both(mage);
    ctx.expect(asBefore(l), `2. removed by hand: out (${say(l)})`);

    for ( const who of ["GM", "player"] ) {
      await reset();
      const r = await on(ctx, who, GIVE_UP, { t: mage.id, item: spell, on: [mage.id], scene });
      l = await both(mage);
      ctx.expect(r.asked && !r.spent && asBefore(l), `3. the use window closed by the ${who}: nothing (${JSON.stringify(r)}, ${say(l)})`);
    }

    await reset();
    const other = await ctx.ensureItem(zombie, FOUNT, { system: { method: "atwill" }, byUuid: true });
    const dark = await both(zombie);
    await cast("player");
    await cast("GM", zombie, other);
    l = [...await both(mage), ...await both(zombie)];
    ctx.expect(lit(l), `4. two casters, one an NPC: both lit (${l.map(light).join(", ")})`);
    await end("player");
    const [m, z] = [await both(mage), await both(zombie)];
    ctx.expect(asBefore(m) && lit(z), `4. the first ends: the second keeps its light (${say(m)}; the Zombie: ${say(z)})`);
    await end("GM", zombie);
    const after = await both(zombie);
    ctx.expect(light(after[0]) === light(dark[0]), `4. the second ends: out (${say(after)})`);

    // 5. The blinded creature, on its own turn as after an attack; Blinded until the end of the caster's next turn.
    await reset();
    await ctx.startCombat([mage, warrior]);
    const state = await ctx.combat(), combat = state.combat ?? state.combats?.[0] ?? state;
    for ( const [t, value] of [[mage, 20], [warrior, 10]] ) await ctx.call("set-initiative", { combatantId: combat.combatants.find(c => c.tokenId === t.id).id, value, combatId: ctx.ownCombat });
    await pause(1500);
    await cast("GM");
    await ctx.nextTurn();
    await pause(1500);
    const con = await gm(ctx, `return canvas.tokens.get(args.t).actor._source.system.abilities.con.value;`, { t: warrior.id });
    await gm(ctx, `await canvas.tokens.get(args.t).actor.update({ "system.abilities.con.value": 1 }); return true;`, { t: warrior.id });
    ctx.restore(() => gm(ctx, `await canvas.tokens.get(args.t).actor.update({ "system.abilities.con.value": args.v }); return true;`, { t: warrior.id, v: con }));
    const turn = () => gm(ctx, `return game.combat?.combatant?.token?.name ?? null;`);
    const blinded = async () => (await see("GM", warrior)).statuses.includes("blinded");
    for ( let i = 0; (i < 4) && !(await blinded()); i++ ) await castSpell(ctx, "GM", { t: mage.id, item: spell, on: [warrior.id], activity: REACTION, wait: 3000 });
    const blind = await see("GM", warrior);
    if ( ctx.expect(blind.statuses.includes("blinded"), `5. the Warrior is Blinded by the Reaction, on the turn of ${await turn()}`) ) {
      ctx.expect(blind.bright !== 20, `5. it sheds no light (${light(blind)})`);
      await ctx.nextTurn();
      await pause(2500);
      ctx.expect(await blinded(), `5. still Blinded during the caster's next turn (${await turn()})`);
      await ctx.nextTurn();
      await pause(2500);
      ctx.expect(!(await blinded()), `5. no longer once that turn is over (${await turn()})`);
    }

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
