/**
 * Fly (2024, then 2014): the spell gives the Speed, the token comes down with it. Test arena; the Wizard casts on itself and on the Warrior
 * beside it, from the GM's client and from a player's; the Zombie casts too. The bearer takes off as from the token HUD.
 *  1. cast: Fly Speed 60, hover, the token still on the ground, « Take off » offered; taking off costs 5 ft in combat; both clients agree;
 *  2. concentration dropped at 5 ft: on the ground, walking, unhurt, out of combat too;
 *  3. dropped at 30 ft, in combat: it falls, hurt; out of combat (setting « in combat »): marked Falling, left to the GM;
 *  4. the effect removed by hand; disabled;
 *  5. the use window closed: no slot, no effect, still walking;
 *  6. two casters on the same creature: the first spell ends, it still flies; the second ends, it lands; an NPC casts on itself;
 *  7. a creature with wings of its own stays in the air at the end; one that climbs goes on climbing;
 *  8. « Climbing and falling » switched off: the mode comes back, the height is left to the GM, and nobody is marked Falling (§224).
 * Below the « full » automation level the end changes nothing by itself: dnd5e marks the creature Falling.
 */
import { EFFECT, END, FLY, FLY_2014, GIVE_UP, brief, castBelowFull, castSpell, flightStage, gm, on, onGround, pause, raise } from "../lib/flight-spells.mjs";

const inAir = s => (s.mode === "fly") && (s.elevation === 5) && (s.fly >= 60) && !s.statuses.includes("falling");
const ready = s => (s.mode === "walk") && (s.elevation === 0) && (s.fly === 60) && !s.statuses.includes("falling");

/** Takes off as the token HUD does: the mode alone is written, the engine lifts the token. */
const TAKE_OFF = `const d = canvas.tokens.get(args.t).document;
  await d.update({ movementAction: "fly" }).catch(() => {});
  for ( let i = 0; (i < 30) && (d._source.movementAction !== "fly"); i++ ) await new Promise(r => setTimeout(r, 150));
  await new Promise(r => setTimeout(r, 500));
  return d._source.elevation;`;

export default {
  name: "Fly — the Speed with the spell, the token lands or falls at its end (GM, player, NPC, two casters)",
  players: true,

  async run(ctx) {
    const { mage, warrior, zombie, scene, reset, automatic, level, see } = await flightStage(ctx);
    const spell = await ctx.ensureItem(mage, FLY, { system: { method: "atwill" }, byUuid: true });
    const cast = (who, target, item=spell, by=mage) => castSpell(ctx, who, { t: by.id, item, on: [target.id], scene });
    const end = (who, by=mage, wait=2500) => on(ctx, who, END, { t: by.id, wait });
    const takeOff = (who, target) => on(ctx, who, TAKE_OFF, { t: target.id });
    const offered = async target => (await ctx.engine("flight", { tokenId: target.id })).choice === "takeOff";
    let s;

    if ( !automatic ) {
      const there = await castBelowFull(ctx, "player", level, { t: mage.id, item: spell, scene });
      s = await see("GM", mage);
      ctx.expect(there && ready(s) && await offered(mage), `level ${level}: the Fly Speed, « Take off » offered (${brief(s)})`);
      await takeOff("player", mage);
      await end("player");
      s = await see("GM", mage);
      ctx.expect((s.mode === "fly") && !s.fly && s.statuses.includes("falling"), `level ${level}: the spell over in the air, Falling, left to the GM (${brief(s)})`);
      return;
    }

    // 1–2. Cast, take off, dropped: both clients, on oneself and on an ally (the Warrior is the GM's to move).
    for ( const who of ["GM", "player"] ) for ( const [name, target] of [["itself", mage], ["the Warrior", warrior]] ) {
      await reset();
      const { hp } = await see("GM", target);
      const r = await cast(who, target);
      let [g, p] = [await see("GM", target), await see("player", target)];
      ctx.expect(!r.error && ready(g) && ready(p) && g.hover && await offered(target), `1. cast by the ${who} on ${name}: Fly Speed 60, hover, on the ground, « Take off » offered (GM: ${r.error ?? brief(g)}; player: ${brief(p)})`);
      await takeOff((target === mage) ? who : "GM", target);
      [g, p] = [await see("GM", target), await see("player", target)];
      ctx.expect(inAir(g) && inAir(p), `1. ${name} takes off (GM: ${brief(g)}; player: ${brief(p)})`);
      await end(who);
      [g, p] = [await see("GM", target), await see("player", target)];
      ctx.expect(onGround(g) && onGround(p) && (g.hp === hp) && !g.statuses.includes("prone"), `2. dropped by the ${who}, on ${name}: on the ground, walking, unhurt (GM: ${brief(g)}; player: ${brief(p)})`);
    }

    // 1. In combat: 5 ft paid. 3. At 30 ft: the fall.
    await reset();
    await ctx.startCombat([mage]);
    await pause(1000);
    await cast("GM", mage);
    const cost = async () => (await ctx.engine("movement", { tokenId: mage.id })).combat?.spent;
    const free = await cost();
    await takeOff("player", mage);
    s = await see("GM", mage);
    const paid = await cost();
    ctx.expect(inAir(s) && !free && (paid === 5), `1. in combat: nothing spent by the spell, 5 ft by taking off (${brief(s)}, ${free} then ${paid})`);
    await raise(ctx, mage, 30);
    await end("GM", mage, 6500);
    const fallen = await see("GM", mage);
    ctx.expect((fallen.mode !== "fly") && (fallen.elevation === 0) && (fallen.hp < s.hp), `3. dropped at 30 ft in combat: falls, hurt (${brief(fallen)}; ${s.hp} HP before)`);
    await reset();
    await cast("GM", mage);
    await takeOff("GM", mage);
    await raise(ctx, mage, 30);
    await end("GM", mage, 4000);
    s = await see("GM", mage);
    ctx.expect((s.mode === "walk") && (s.elevation === 30) && s.statuses.includes("falling"), `3. dropped at 30 ft out of combat: Falling, for the GM to resolve (${brief(s)})`);

    // 4. By hand.
    for ( const how of ["disable", "delete"] ) {
      await reset();
      await cast("GM", warrior);
      await takeOff("GM", warrior);
      const n = await gm(ctx, EFFECT, { t: warrior.id, identifier: "fly", do: how });
      s = await see("GM", warrior);
      ctx.expect((n === 1) && onGround(s), `4. the effect ${how}d by hand: on the ground (${brief(s)})`);
    }

    // 5. Given up.
    for ( const who of ["GM", "player"] ) {
      await reset();
      const r = await on(ctx, who, GIVE_UP, { t: mage.id, item: spell, on: [mage.id], scene });
      s = await see("GM", mage);
      ctx.expect(r.asked && !r.spent && onGround(s) && !s.concentrating, `5. the use window closed by the ${who}: nothing spent, no Fly Speed (${JSON.stringify(r)}, ${brief(s)})`);
    }

    // 6. Two casters, one of them an NPC.
    await reset();
    const other = await ctx.ensureItem(zombie, FLY, { system: { method: "atwill" }, byUuid: true });
    await cast("GM", zombie, other, zombie);
    await takeOff("GM", zombie);
    s = await see("player", zombie);
    ctx.expect(inAir(s), `6. an NPC casts on itself and takes off, seen by the player (${brief(s)})`);
    await end("GM", zombie);
    ctx.expect(onGround(await see("GM", zombie)), "6. the NPC's spell over: on the ground");
    await cast("player", warrior);
    await cast("GM", warrior, other, zombie);
    await takeOff("GM", warrior);
    await end("player");
    s = await see("GM", warrior);
    ctx.expect(inAir(s), `6. two casters, the first spell ends: still flying (${brief(s)})`);
    await end("GM", zombie);
    s = await see("GM", warrior);
    ctx.expect(onGround(s), `6. the second ends: on the ground (${brief(s)})`);

    // 7. Wings of its own; a climber.
    await reset();
    await gm(ctx, `await canvas.tokens.get(args.t).actor.createEmbeddedDocuments("ActiveEffect", [{ name: "wings", img: "icons/svg/wing.svg", system: { changes: [{ key: "system.attributes.movement.speeds.fly", value: "30", type: "upgrade", phase: "initial" }] } }]); return true;`, { t: warrior.id });
    await cast("GM", warrior);
    await takeOff("GM", warrior);
    await end("GM");
    s = await see("GM", warrior);
    ctx.expect((s.mode === "fly") && (s.elevation === 5) && (s.fly === 30) && !s.statuses.includes("falling"), `7. wings of its own: still in the air at the end (${brief(s)})`);
    await reset();
    await cast("GM", warrior);
    await gm(ctx, `await canvas.tokens.get(args.t).document.update({ movementAction: "climb" }, { "dnd5e-combat": { altitude: true } }); return true;`, { t: warrior.id });
    await end("GM");
    s = await see("GM", warrior);
    ctx.expect(s.mode === "climb", `7. a climber goes on climbing at the end (${brief(s)})`);

    // 8. The switch off.
    await reset();
    await ctx.engine("setting", { key: "climbSystem", value: false });
    await cast("GM", mage);
    await gm(ctx, `await canvas.tokens.get(args.t).document.update({ movementAction: "fly" }, { "dnd5e-combat": { altitude: true } }); return true;`, { t: mage.id });
    await raise(ctx, mage, 5);
    await end("GM");
    s = await see("GM", mage);
    ctx.expect((s.mode === "walk") && (s.elevation === 5) && !s.statuses.includes("falling"), `8. climbing switch off, the spell over: walking, the height left to the GM, not Falling (${brief(s)})`);
    await reset();
    await ctx.engine("setting", { key: "climbSystem", value: true });

    // The 2014 spell.
    const old = await ctx.ensureItem(warrior, FLY_2014, { system: { method: "atwill" }, byUuid: true });
    await cast("GM", warrior, old, warrior);
    await takeOff("GM", warrior);
    s = await see("GM", warrior);
    ctx.expect(inAir(s) && !s.hover, `2014 spell: in the air, without hover (${brief(s)})`);
    await end("GM", warrior);
    s = await see("GM", warrior);
    ctx.expect(onGround(s), `2014 spell over: on the ground (${brief(s)})`);

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
