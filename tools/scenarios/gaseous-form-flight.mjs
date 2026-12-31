/**
 * Gaseous Form (2024, then 2014): flying is all the bearer can do. Test arena; the Wizard casts on itself and on the Warrior beside it,
 * from the GM's client and from a player's.
 *  1. cast: 5 ft up, flying mode, Fly Speed 10 and no other, hovering; the bearer moves one square without a refusal;
 *  2. what it can't do: a weapon, a spell, an object carried — the reason is given; not to the creature beside it;
 *  3. dropped at 5 ft: on the ground, unhurt; at 30 ft in combat: it falls, hurt; at 0 hit points: the spell ends, on the ground;
 *  4. cast on a climbing creature, on a Prone one: both take off (Prone does not apply to it);
 *  5. the use window closed: nothing; two casters: the first spell ends, still a cloud;
 *  6. the 2014 spell: hovering too;
 *  7. « Climbing and falling » switched off: up 5 ft, then back where it was;
 *  8. the Zombie leaves the Warrior's reach: no Opportunity Attack offered to a cloud; offered to the same creature flying by Fly;
 *  9. an old token of the Wizard, 20 ft up on a scene nobody looks at: it does not move, and the Wizard does not fall because of it.
 * Below the « full » automation level the token does nothing by itself.
 */
import { END, FLY, GASEOUS_FORM, GASEOUS_FORM_2014, GIVE_UP, brief, castBelowFull, castSpell, flightStage, forgotten, gm, on, onGround, pause, raise } from "../lib/flight-spells.mjs";
import { moverFirst, walkAway } from "../lib/opportunity-offer.mjs";

const cloud = s => (s.mode === "fly") && (s.elevation === 5) && (s.fly === 10) && !s.walk && s.hover && !s.statuses.includes("falling");
const POTION = "Compendium.dnd-players-handbook.equipment.Item.phbagPotionofHea";

export default {
  name: "Gaseous Form — the cloud takes off, uses no object, comes down at the end (GM, player, two casters)",
  players: true,

  async run(ctx) {
    const { mage, warrior, zombie, scene, size, reset, automatic, level, see } = await flightStage(ctx);
    const spell = await ctx.ensureItem(mage, GASEOUS_FORM, { system: { method: "atwill" }, byUuid: true });
    const cast = (who, target, item=spell, by=mage) => castSpell(ctx, who, { t: by.id, item, on: [target.id], scene });
    const end = (who, by=mage, wait=2500) => on(ctx, who, END, { t: by.id, wait });
    let s;

    if ( !automatic ) {
      const there = await castBelowFull(ctx, "player", level, { t: mage.id, item: spell, scene });
      s = await see("GM", mage);
      ctx.expect(there && (s.mode === "walk") && (s.elevation === 0) && (s.fly === 10), `level ${level}: the token is left on the ground (${brief(s)})`);
      await end("player");
      ctx.expect(onGround(await see("GM", mage)), `level ${level}: the spell over, nothing left`);
      return;
    }

    for ( const who of ["GM", "player"] ) for ( const [name, target] of [["itself", mage], ["the Warrior", warrior]] ) {
      await reset();
      const { hp } = await see("GM", target);
      const r = await cast(who, target);
      const [g, p] = [await see("GM", target), await see("player", target)];
      ctx.expect(!r.error && cloud(g) && cloud(p), `1. cast by the ${who} on ${name}: a cloud 5 ft up (GM: ${r.error ?? brief(g)}; player: ${brief(p)})`);
      await end(who);
      s = await see("GM", target);
      ctx.expect(onGround(s) && (s.walk > 0) && (s.hp === hp), `3. dropped by the ${who}, on ${name}: on the ground, unhurt (${brief(s)})`);
    }

    // 1. It moves, in combat; 3. it falls.
    await reset();
    await ctx.startCombat([mage]);
    await pause(1000);
    await cast("GM", mage);
    const before = await see("GM", mage);
    const move = await ctx.asPlayer(`const d = canvas.tokens.get(args.t).document, known = new Set(foundry.applications.instances.values());
      const moved = d.move([{ x: d.x, y: d.y - args.s, elevation: d.elevation, action: d.movementAction }], { method: "dragging" });
      await Promise.race([moved, new Promise(r => setTimeout(r, 4000))]);
      const window = [...foundry.applications.instances.values()].find(a => !known.has(a) && a.element?.classList?.contains("dnd5e-combat-legality"));
      const text = window?.element.textContent.replace(/\\s+/g, " ").slice(0, 200) ?? null;
      await window?.close();
      return { y: d._source.y, text };`, { t: mage.id, s: size });
    s = await see("GM", mage);
    ctx.expect((before.y - s.y === size) && cloud(s) && !move.text, `1. the player moves the cloud one square, no refusal (${move.text ?? brief(s)})`);
    await raise(ctx, mage, 30);
    await end("GM", mage, 6500);
    s = await see("GM", mage);
    ctx.expect((s.elevation === 0) && (s.hp < before.hp) && (s.mode !== "fly"), `3. dropped at 30 ft in combat: falls, hurt (${brief(s)}; ${before.hp} HP before)`);

    // 2. Attack, spell, object.
    await reset();
    const potion = await ctx.ensureItem(warrior, POTION).catch(() => null);
    const lines = async (itemId, activityType) => (await ctx.engine("issues", { tokenId: warrior.id, itemId, ...(activityType ? { activityType } : {}) })) ?? [];
    const weapon = await gm(ctx, `return canvas.tokens.get(args.t).actor.items.find(i => (i.type === "weapon") && i.system.activities.some(a => a.type === "attack"))?.id ?? null;`, { t: warrior.id });
    const held = l => l.some(t => /Gaseous|gazeuse/i.test(t));
    const uses = [["a weapon", weapon, "attack"], ["a potion", potion, null]].filter(u => u[1]);
    ctx.expect(uses.length === 2, `2. the Warrior has a weapon and a potion (${uses.map(u => u[0]).join(", ")})`);
    for ( const [name, id, type] of uses ) { const l = await lines(id, type); ctx.expect(!held(l), `2. before the spell, ${name}: not a word about it (${l.join(" | ") || "nothing"})`); }
    await cast("GM", warrior);
    for ( const [name, id, type] of uses ) { const l = await lines(id, type), objects = l.some(t => /objects|objets/i.test(t)); ctx.expect(held(l) && (objects === (id === potion)), `2. as a cloud, ${name}: its own reason is given (${l.join(" | ") || "nothing"})`); }

    // 3. At 0 hit points.
    await ctx.setHp(warrior, 0);
    await pause(3500);
    s = await see("GM", warrior);
    ctx.expect(!s.fly && (s.mode !== "fly") && (s.elevation === 0), `3. at 0 hit points: the spell ends, on the ground (${brief(s)})`);

    // 4. Climbing, Prone.
    await reset();
    await gm(ctx, `await canvas.tokens.get(args.t).document.update({ movementAction: "climb" }, { "dnd5e-combat": { altitude: true } }); return true;`, { t: warrior.id });
    await pause(1500);   // its Climbing status is written after the mode
    ctx.expect((await see("GM", warrior)).statuses.includes("climbing"), "4. the Warrior is climbing");
    await cast("GM", warrior);
    s = await see("GM", warrior);
    ctx.expect(cloud(s) && !s.statuses.includes("climbing"), `4. cast on a climber: it flies, climbing no more (${brief(s)})`);
    await reset();
    await gm(ctx, `await canvas.tokens.get(args.t).actor.toggleStatusEffect("prone", { active: true }); await new Promise(r => setTimeout(r, 800)); return true;`, { t: warrior.id });
    await cast("GM", warrior);
    s = await see("GM", warrior);
    ctx.expect(cloud(s) && !s.statuses.includes("prone"), `4. cast on a Prone creature: it flies, Prone no more (${brief(s)})`);

    // 5. Given up; two casters.
    for ( const who of ["GM", "player"] ) {
      await reset();
      const r = await on(ctx, who, GIVE_UP, { t: mage.id, item: spell, on: [mage.id], scene });
      s = await see("GM", mage);
      ctx.expect(r.asked && !r.spent && onGround(s) && !s.concentrating, `5. the use window closed by the ${who}: nothing (${JSON.stringify(r)}, ${brief(s)})`);
    }
    await reset();
    const other = await ctx.ensureItem(zombie, GASEOUS_FORM, { system: { method: "atwill" }, byUuid: true });
    await cast("player", warrior);
    await cast("GM", warrior, other, zombie);
    await end("player");
    s = await see("GM", warrior);
    ctx.expect(cloud(s), `5. two casters, the first spell ends: still a cloud (${brief(s)})`);
    await end("GM", zombie);
    s = await see("GM", warrior);
    ctx.expect(onGround(s), `5. the second ends: on the ground (${brief(s)})`);

    // 6. The 2014 spell.
    await reset();
    const old = await ctx.ensureItem(warrior, GASEOUS_FORM_2014, { system: { method: "atwill" }, byUuid: true });
    await cast("GM", warrior, old, warrior);
    s = await see("GM", warrior);
    ctx.expect(cloud(s), `6. the 2014 spell: a cloud, hovering (${brief(s)})`);
    await end("GM", warrior);
    ctx.expect(onGround(await see("GM", warrior)), "6. the 2014 spell over: on the ground");

    // 7. The switch off.
    await reset();
    await ctx.engine("setting", { key: "climbSystem", value: false });
    await cast("GM", mage);
    s = await see("GM", mage);
    ctx.expect(cloud(s), `7. climbing switch off: up (${brief(s)})`);
    await end("GM");
    s = await see("GM", mage);
    ctx.expect(onGround(s), `7. climbing switch off, the spell over: back where it was (${brief(s)})`);
    await ctx.engine("setting", { key: "climbSystem", value: true });

    // 9. A token left on an old scene.
    await reset();
    const forgottenOne = await forgotten(ctx, mage);
    const left = await forgottenOne();
    await cast("GM", mage);
    s = await see("GM", mage);
    const during = await forgottenOne();
    await end("GM", mage, 4000);
    const over = await see("GM", mage), then = await forgottenOne();
    ctx.expect(cloud(s) && onGround(over) && [during, then].every(o => (o.mode === left.mode) && (o.elevation === left.elevation)),
      `9. an old token 20 ft up on another scene is left alone (${JSON.stringify([left, during, then])}; the Wizard: ${brief(s)}, then ${brief(over)})`);

    // 8. Opportunity Attack: the witness hovers at the same height, by Fly. The engine is asked who would strike, then the Zombie really
    // walks away and the window is waited for.
    const fly = await ctx.ensureItem(mage, FLY, { system: { method: "atwill" }, byUuid: true });
    const leaving = async (item, takeOff) => {
      await reset();
      await cast("GM", warrior, item);
      if ( takeOff ) await gm(ctx, `await canvas.tokens.get(args.t).document.update({ movementAction: "fly" }).catch(() => {}); await new Promise(r => setTimeout(r, 1500)); return true;`, { t: warrior.id });
      const at = await see("GM", warrior);
      await ctx.call("move-token", { tokenId: zombie.id, x: at.x + size, y: at.y, elevation: 0 });
      const turn = await moverFirst(ctx, zombie, warrior);
      const away = { tokenId: zombie.id, point: { x: at.x + (4.5 * size), y: at.y + (size / 2) } };
      const threats = await ctx.engine("threats", away), missed = await ctx.engine("missedOpportunities", away);
      return { at, turn, threats, missed, ...(await walkAway(ctx, zombie, warrior, { x: at.x + (4 * size), y: at.y })) };
    };
    const say = ({ at, ...r }) => `${brief(at)}, ${JSON.stringify(r)}`;
    const witness = await leaving(fly, true);
    ctx.expect((witness.at.elevation === 5) && witness.turn && witness.threats.includes(warrior.name), `8. witness flying by Fly: it has its Opportunity Attack (${say(witness)})`);
    ctx.expect(witness.offer && witness.arrived, "8. witness: the Zombie walks away, the window opens; declined, the Zombie arrives");
    const none = await leaving(spell, false);
    ctx.expect(cloud(none.at) && none.turn && !none.threats.includes(warrior.name), `8. as a cloud: it has none (${say(none)})`);
    ctx.expect(!none.offer && none.arrived, "8. as a cloud: the Zombie walks away and arrives, no window opens");

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
