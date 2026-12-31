/**
 * Fly (2024, then 2014): the token follows the spell. Test arena; the Wizard casts on itself and on the Warrior beside it, from the
 * GM's client and from a player's; the Zombie casts too.
 *  1. cast: 5 ft up, flying mode, nothing paid (in combat, on its turn); the player sees the same;
 *  2. concentration dropped at 5 ft: on the ground, walking, unhurt, out of combat too;
 *  3. dropped at 30 ft, in combat: it falls, hurt; out of combat (setting « in combat »): marked Falling, left to the GM;
 *  4. the effect removed by hand; disabled, then enabled again;
 *  5. the use window closed: no slot, no effect, still walking;
 *  6. two casters on the same creature: the first spell ends, it still flies; the second ends, it lands; an NPC casts on itself;
 *  7. left as they are: a creature with a Fly Speed of its own, a Prone one;
 *  8. « Climbing and falling » switched off: up 5 ft, then back where it was.
 * Below the « full » automation level the token does nothing by itself: the effect is there, « Take off » is offered.
 */
import { CAST, EFFECT, END, FLY, FLY_2014, GIVE_UP, brief, flightStage, gm, on, onGround, pause, raise } from "../lib/flight-spells.mjs";

const inAir = s => (s.mode === "fly") && (s.elevation === 5) && (s.fly >= 60) && !s.statuses.includes("falling");

export default {
  name: "Fly — the token takes off with the spell, lands or falls at its end (GM, player, NPC, two casters)",
  players: true,

  async run(ctx) {
    const { mage, warrior, zombie, scene, reset, automatic, level, see } = await flightStage(ctx);
    const spell = await ctx.ensureItem(mage, FLY, { system: { method: "atwill" } });
    const cast = (who, target, item=spell, by=mage) => on(ctx, who, CAST, { t: by.id, item, on: [target.id], scene });
    const end = (who, by=mage, wait=2500) => on(ctx, who, END, { t: by.id, wait });

    if ( !automatic ) {
      const r = await cast("player", mage);
      const s = await see("GM", mage);
      const { choice } = await ctx.engine("flight", { tokenId: mage.id });
      ctx.expect(!r.error && (s.mode === "walk") && (s.elevation === 0) && (s.fly >= 60) && (choice === "takeOff"), `level ${level}: the Fly Speed, the token left on the ground, « Take off » offered (${brief(s)}, ${choice})`);
      await end("player");
      ctx.expect(onGround(await see("GM", mage)), `level ${level}: the spell over, nothing left`);
      return;
    }

    // 1–2. Cast and dropped, both clients, on oneself and on an ally.
    for ( const who of ["GM", "player"] ) for ( const [name, target] of [["itself", mage], ["the Warrior", warrior]] ) {
      await reset();
      const { hp } = await see("GM", target);
      const r = await cast(who, target);
      const [s, p] = [await see("GM", target), await see("player", target)];
      ctx.expect(!r.error && inAir(s) && inAir(p), `1. cast by the ${who} on ${name}: 5 ft up, flying (GM: ${r.error ?? brief(s)}; player: ${brief(p)})`);
      await end(who);
      const [t, q] = [await see("GM", target), await see("player", target)];
      ctx.expect(onGround(t) && onGround(q) && (t.hp === hp) && !t.statuses.includes("prone"), `2. dropped by the ${who}, on ${name}: on the ground, walking, unhurt (GM: ${brief(t)}; player: ${brief(q)})`);
    }

    // 1. In combat: nothing paid. 3. At 30 ft: the fall.
    await reset();
    await ctx.startCombat([mage]);
    await pause(1000);
    await cast("GM", mage);
    let s = await see("GM", mage);
    const { combat } = await ctx.engine("movement", { tokenId: mage.id });
    ctx.expect(inAir(s) && !combat?.spent, `1. in combat: up, no movement spent (${brief(s)}, ${combat?.spent ?? "no budget"} spent)`);
    await raise(ctx, mage, 30);
    await end("GM", mage, 6500);
    const fallen = await see("GM", mage);
    ctx.expect((fallen.mode !== "fly") && (fallen.elevation === 0) && (fallen.hp < s.hp), `3. dropped at 30 ft in combat: falls, hurt (${brief(fallen)}; ${s.hp} HP before)`);
    await reset();
    await cast("GM", mage);
    await raise(ctx, mage, 30);
    await end("GM", mage, 4000);
    s = await see("GM", mage);
    ctx.expect((s.mode === "walk") && (s.elevation === 30) && s.statuses.includes("falling"), `3. dropped at 30 ft out of combat: Falling, for the GM to resolve (${brief(s)})`);

    // 4. By hand.
    await reset();
    await cast("GM", warrior);
    ctx.expect((await gm(ctx, EFFECT, { t: warrior.id, identifier: "fly", do: "disable" })) === 1, "4. the effect disabled by hand");
    s = await see("GM", warrior);
    ctx.expect(onGround(s), `4. disabled: on the ground (${brief(s)})`);
    await gm(ctx, EFFECT, { t: warrior.id, identifier: "fly", do: "enable" });
    s = await see("GM", warrior);
    ctx.expect(inAir(s), `4. enabled again: up (${brief(s)})`);
    await gm(ctx, EFFECT, { t: warrior.id, identifier: "fly", do: "delete" });
    s = await see("GM", warrior);
    ctx.expect(onGround(s), `4. removed: on the ground (${brief(s)})`);

    // 5. Given up.
    for ( const who of ["GM", "player"] ) {
      await reset();
      const r = await on(ctx, who, GIVE_UP, { t: mage.id, item: spell, on: [mage.id], scene });
      s = await see("GM", mage);
      ctx.expect(r.asked && !r.spent && onGround(s) && !s.concentrating, `5. the use window closed by the ${who}: nothing spent, still walking (${JSON.stringify(r)}, ${brief(s)})`);
    }

    // 6. Two casters, one of them an NPC.
    await reset();
    const other = await ctx.ensureItem(zombie, FLY, { system: { method: "atwill" } });
    await cast("GM", zombie, other, zombie);
    s = await see("player", zombie);
    ctx.expect(inAir(s), `6. an NPC casts on itself: up, seen by the player (${brief(s)})`);
    await end("GM", zombie);
    ctx.expect(onGround(await see("GM", zombie)), "6. the NPC's spell over: on the ground");
    await cast("player", warrior);
    await cast("GM", warrior, other, zombie);
    await end("player");
    s = await see("GM", warrior);
    ctx.expect(inAir(s), `6. two casters, the first spell ends: still flying (${brief(s)})`);
    await end("GM", zombie);
    s = await see("GM", warrior);
    ctx.expect(onGround(s), `6. the second ends: on the ground (${brief(s)})`);

    // 7. Left as they are.
    await reset();
    await gm(ctx, `await canvas.tokens.get(args.t).actor.createEmbeddedDocuments("ActiveEffect", [{ name: "wings", img: "icons/svg/wing.svg", system: { changes: [{ key: "system.attributes.movement.speeds.fly", value: "30", type: "upgrade", phase: "initial" }] } }]); return true;`, { t: warrior.id });
    await cast("GM", warrior);
    s = await see("GM", warrior);
    ctx.expect((s.mode === "walk") && (s.elevation === 0) && (s.fly === 60), `7. a creature with wings that walks: it goes on walking (${brief(s)})`);
    await reset();
    await gm(ctx, `await canvas.tokens.get(args.t).actor.toggleStatusEffect("prone", { active: true }); await new Promise(r => setTimeout(r, 800)); return true;`, { t: warrior.id });
    await cast("GM", warrior);
    s = await see("GM", warrior);
    ctx.expect((s.mode === "crawl") && (s.elevation === 0), `7. a Prone creature stays on the ground (${brief(s)})`);

    // 8. The switch off.
    await reset();
    await ctx.engine("setting", { key: "climbSystem", value: false });
    await cast("GM", mage);
    s = await see("GM", mage);
    ctx.expect(inAir(s), `8. climbing switch off: up (${brief(s)})`);
    await end("GM");
    s = await see("GM", mage);
    ctx.expect(onGround(s), `8. climbing switch off, the spell over: back where it was (${brief(s)})`);
    await ctx.engine("setting", { key: "climbSystem", value: true });

    // The 2014 spell.
    await reset();
    const old = await ctx.ensureItem(warrior, FLY_2014, { system: { method: "atwill" } });
    await cast("GM", warrior, old, warrior);
    s = await see("GM", warrior);
    ctx.expect(inAir(s) && !s.hover, `2014 spell: up, without hover (${brief(s)})`);
    await end("GM", warrior);
    s = await see("GM", warrior);
    ctx.expect(onGround(s), `2014 spell over: on the ground (${brief(s)})`);

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
