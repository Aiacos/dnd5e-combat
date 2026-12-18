/**
 * Heroes of Faerun F2, Cacophonic Shield (`cacophonic-shield`), « Arène des sorts »: a 10 ft Emanation on the Lanceur.
 *  - nothing at the cast: the creature beside the caster makes no save; the caster has the thunder Resistance;
 *  - the Emanation reaches a creature (the caster steps one square): that creature (the Cible) saves, fails (die forced): damage and Deafened;
 *    the spared Allié (zone choice off: the allies are spared), reached by the same step, makes no save;
 *  - once per turn: the caster steps out and back in the same turn, no second save;
 *  - end of the Cible's turn inside: a save again; Deafened is gone when the caster's next turn starts;
 *  - a successful save (the Ennemi walks in): half the damage and no Deafened; a creature walking in is reached too;
 *  - cast again at a higher slot: the replayed damage has more dice (5d6 at slot 5, forced to its top);
 *  - Disadvantage on a ranged attack against the caster (a longbow, a thrown dagger), none in melee (a quarterstaff), and none once the
 *    caster has lost the spell's effect.
 * Puts back: positions, Hit Points, effects, lent items, settings, combat.
 */
import { ARENE_SORTS } from "../lib/stages.mjs";
import { lend } from "../lib/arcana.mjs";

const HOF = id => `Compendium.dnd-heroes-faerun.options.Item.${id}`;
const PHB = id => `Compendium.dnd-players-handbook.equipment.Item.${id}`;
const CAST = "Kp4FocISru3OyCeK";
const pause = ms => new Promise(r => setTimeout(r, ms));
const isTick = (m, event) => (m.type === "usage") && (m.flags?.["dnd5e-combat"]?.areaTick?.event === event);

export default {
  name: "faerun F2 — Cacophonic Shield: saves on being reached and at turn end, once per turn, allies spared, Deafened to the caster's turn, Disadvantage at range",
  scene: ARENE_SORTS.name,

  async run(ctx) {
    const present = (await ctx.call("run-script", { code: `return !!game.packs.get("dnd-heroes-faerun.options");` }))?.result;
    if ( !present ) { ctx.log("dnd-heroes-faerun absent: not applicable"); return; }
    const caster = await ctx.token("Lanceur");
    const foe = await ctx.token("Ennemi au contact");
    const ally = await ctx.token("Allié");
    const target = await ctx.token("Cible");
    const grid = await ctx.gridSize();
    const homes = new Map();
    for ( const t of [caster, foe, ally, target] ) homes.set(t.id, { pos: await ctx.position(t), hp: await ctx.hp(t) });
    for ( const [t, h] of homes.entries() ) {
      const tok = [caster, foe, ally, target].find(x => x.id === t);
      ctx.restore(() => ctx.setHp(tok, h.hp));
      ctx.restore(() => ctx.call("move-token", { tokenId: tok.id, x: h.pos.x, y: h.pos.y, elevation: h.pos.elevation }).catch(() => {}));
    }
    { const r = await ctx.engine("setting", { key: "zoneChoice", value: "never" }); ctx.restore(() => ctx.engine("setting", { key: "zoneChoice", value: r?.before ?? "never" })); }
    const shield = (await lend(ctx, caster, HOF("hofCacophonicShi"))).itemId;
    ctx.restore(() => ctx.removeEffectsFrom(caster, "cacophonic-shield"));
    ctx.restore(() => ctx.removeEffectsFrom(target, "cacophonic-shield"));
    const tpos = homes.get(target.id).pos;
    const cpos = homes.get(caster.id).pos;
    const step = dx => ctx.call("move-token", { tokenId: caster.id, x: cpos.x + dx * grid, y: cpos.y, elevation: cpos.elevation });
    // The Allié beside the Cible, so the caster's step reaches both.
    await ctx.call("move-token", { tokenId: ally.id, x: tpos.x, y: tpos.y + grid, elevation: tpos.elevation });
    await pause(800);

    // The cast: nothing happens to the creature beside the caster.
    const cast = await ctx.engine("use", { tokenId: caster.id, itemId: shield, activityId: CAST });
    for ( const r of cast.regions ?? [] ) ctx.restore(() => ctx.call("delete-scene-object", { type: "Region", objectId: r.id }).catch(() => {}));
    ctx.restore(async () => {
      const actor = await ctx.call("get-actor", { actorId: caster.actorId });
      for ( const e of (actor.effects ?? []).filter(e => /concentr/i.test(e.name ?? "")) ) {
        await ctx.call("remove-embedded-effect", { uuid: `Actor.${caster.actorId}`, effectId: e._id ?? e.id }).catch(() => {});
      }
    });
    await ctx.settle(cast.messageId).catch(() => null);
    await pause(1500);
    ctx.expect((cast.regions ?? []).length === 1 && cast.regions[0].shapes.join() === "emanation", `an Emanation is placed (${JSON.stringify(cast.regions)})`);
    const since = await ctx.lastMessageId();
    await pause(3500);
    ctx.expect(!(await ctx.messagesSince(since)).some(m => isTick(m, "enter")), "nothing at the cast: no save for the creature already beside the caster");
    ctx.expect((await ctx.hp(foe)) === homes.get(foe.id).hp, "the creature beside the caster loses nothing at the cast");
    const own = await ctx.effectsFrom(caster, "cacophonic-shield");
    ctx.expect(own.some(e => !e.disabled && !/concentr/i.test(e.effect ?? "")), `the Shielded effect is on the caster, active (${JSON.stringify(own.map(e => ({ n: e.effect, d: e.disabled })))})`);
    const dr = (await ctx.call("run-script", { args: { id: caster.id }, code: `return [...canvas.tokens.get(args.id).actor.system.traits.dr.value];` }))?.result ?? [];
    ctx.expect(dr.includes("thunder"), `thunder Resistance on the caster (${dr.join(", ")})`);

    // Combat: the Lanceur's turn first.
    await ctx.startCombat([caster, target, foe, ally]);
    await pause(1500);
    const live = (await ctx.combat()); const cb = live.combat ?? live.combats?.[0] ?? live;
    for ( const [t, n] of [[caster, 20], [target, 15], [foe, 10], [ally, 5]] ) {
      await ctx.call("set-initiative", { combatantId: cb.combatants.find(x => x.tokenId === t.id).id, value: n, combatId: ctx.ownCombat });
    }
    const current = async () => { const s = await ctx.combat(); const c = s.combat ?? s.combats?.[0] ?? s; return c.combatants?.find(x => x.id === c.currentCombatantId)?.tokenId ?? null; };
    for ( let i = 0; (i < 5) && ((await current()) !== caster.id); i++ ) { await ctx.call("previous-turn", { combatId: ctx.ownCombat }); await pause(1500); }
    if ( !ctx.expect((await current()) === caster.id, "combat: the Lanceur's turn") ) return;

    // The step: the Emanation reaches the Cible and the Allié.
    const beforeStep = await ctx.lastMessageId();
    await ctx.engine("rigD20", { face: 1, count: 20 });
    const hpTarget = await ctx.hp(target);
    await step(2);
    await pause(5000);
    let ticks = (await ctx.messagesSince(beforeStep)).filter(m => isTick(m, "enter"));
    const names = [];
    let hit = null;
    for ( const m of ticks ) {
      const r = await ctx.settle(m.id).catch(() => null);
      for ( const t of r?.targets ?? [] ) { names.push(t.name); if ( t.name === "Cible" ) hit = t; }
    }
    ctx.expect(!!hit?.save && hit.save.success === false, `the Emanation reaches the Cible: it saves and fails (${names.join(", ")})`);
    ctx.expect((await ctx.hp(target)) < hpTarget, `thunder damage taken (${hpTarget} -> ${await ctx.hp(target)})`);
    const deaf = async () => (await ctx.effects(target)).filter(e => (e.statuses ?? []).includes("deafened") || /deaf|assourdi/i.test(e.name ?? ""));
    ctx.expect((await deaf()).length > 0, "the Cible is Deafened");
    ctx.log(`Deafened effect: ${JSON.stringify((await deaf())[0] ?? null).slice(0, 1200)}`);
    ctx.expect(!names.includes("Allié") && !names.includes("Lanceur"), `the spared Allié and the caster make no save (${names.join(", ")})`);

    // Once per turn: out and back in, the same turn.
    const beforeAgain = await ctx.lastMessageId();
    await step(0); await pause(1200);
    await step(2); await pause(4000);
    const again = (await ctx.messagesSince(beforeAgain)).filter(m => isTick(m, "enter"));
    let second = 0;
    for ( const m of again ) { const r = await ctx.settle(m.id).catch(() => null); if ( r?.targets?.some(t => t.name === "Cible") ) second++; }
    ctx.expect(second === 0, `once per turn: no second save for the Cible in the same turn (${second})`);

    // The Cible's turn ends inside the Emanation: a save again.
    const beforeEnd = await ctx.lastMessageId();
    await ctx.engine("rigD20", { face: 1, count: 20 });
    await ctx.nextTurn(); await pause(2500);
    await ctx.nextTurn(); await pause(5000);
    const ends = (await ctx.messagesSince(beforeEnd)).filter(m => isTick(m, "turnEnd"));
    let endHit = null;
    for ( const m of ends ) { const r = await ctx.settle(m.id).catch(() => null); const t = r?.targets?.find(x => x.name === "Cible"); if ( t ) endHit = t; }
    ctx.expect(!!endHit?.save, `end of the Cible's turn inside the Emanation: a save (${endHit?.save?.total ?? "none"})`);
    ctx.expect((await deaf()).length > 0, "Deafened still on the Cible during the round");
    // Round to the caster's turn: Deafened ends when it starts.
    for ( let i = 0; (i < 6) && ((await current()) !== caster.id); i++ ) { await ctx.nextTurn(); await pause(2500); }
    await pause(2000);
    // dnd5e marks the effect expired at that edge (it may stay listed); what counts is that the creature no longer has the condition.
    const deafNow = async () => (await ctx.call("run-script", { waitMs: 15000, args: { id: target.id }, code: `const a = canvas.tokens.get(args.id).actor; return { has: a.statuses.has("deafened"), expired: a.effects.filter(x => x.statuses.has("deafened")).map(x => !!x.duration?.expired) };` }))?.result;
    ctx.log(`current turn: ${await current()} (caster ${caster.id}); Deafened: ${JSON.stringify((await deaf()).map(e => ({ s: e.statuses, d: e.duration?.expiry })))}`);
    ctx.expect((await current()) === caster.id && (await deafNow()).has === false, `the caster's next turn starts: Deafened is gone (${JSON.stringify(await deafNow())})`);

    // Disadvantage against ranged attacks on the caster.
    await ctx.endCombat();
    const bow = await ctx.ensureItem(target, PHB("phbwepLongbow000"), { ready: true });
    const staff = await ctx.ensureItem(target, PHB("phbwepQuartersta"), { ready: true });
    const dagger = await ctx.ensureItem(target, PHB("phbwepDagger0000"), { ready: true });
    const reasons = (itemId, attackMode=null) => ctx.engine("attackReasons", { attackerId: target.id, targetId: caster.id, itemId, attackMode });
    const ranged = await reasons(bow);
    ctx.expect(ranged.disadvantage.some(r => /Cacophonic/.test(r)), `a ranged attack against the caster has Disadvantage (${ranged.disadvantage.join(", ")})`);
    const thrown = await reasons(dagger, "thrown");
    ctx.expect(thrown.disadvantage.some(r => /Cacophonic/.test(r)), `a thrown weapon too (${thrown.disadvantage.join(", ")})`);
    const melee = await reasons(staff);
    ctx.expect(!melee.disadvantage.some(r => /Cacophonic/.test(r)), `a melee attack: not hindered by the spell (${melee.disadvantage.join(", ") || "none"})`);
    await ctx.removeEffectsFrom(caster, "cacophonic-shield");
    await pause(1000);
    const gone = await reasons(bow);
    ctx.expect(!gone.disadvantage.some(r => /Cacophonic/.test(r)), `the spell's effect gone: no Disadvantage (${gone.disadvantage.join(", ") || "none"})`);
    // Recast: the Ennemi walks in (a successful save, then a failed one at a higher slot). The old spell is over: its area and its effects go.
    for ( const r of cast.regions ?? [] ) await ctx.call("delete-scene-object", { type: "Region", objectId: r.id }).catch(() => {});
    await ctx.removeEffectsFrom(target, "cacophonic-shield");
    const newRound = async () => { for ( let i = 0; i < 6; i++ ) { await ctx.nextTurn(); await pause(2000); if ( (await current()) === caster.id ) break; } return (await current()) === caster.id; };
    const recast = async slot => {
      await ctx.engine("rigD20", { face: 20, count: 40, ms: 5000 });
      const used = await ctx.engine("use", { tokenId: caster.id, itemId: shield, activityId: CAST, ...(slot ? { slot } : {}) });
      for ( const r of used.regions ?? [] ) ctx.restore(() => ctx.call("delete-scene-object", { type: "Region", objectId: r.id }).catch(() => {}));
      await ctx.settle(used.messageId).catch(() => null);
      await pause(1500);
      return used;
    };
    const walkIn = async sequence => {
      const cp = await ctx.position(caster);
      await ctx.call("move-token", { tokenId: foe.id, x: cp.x + 8 * grid, y: cp.y, elevation: cp.elevation });
      await pause(2500);
      const hp0 = await ctx.hp(foe);
      const sinceWalk = await ctx.lastMessageId();
      await ctx.engine("rigD20", { sequence, ms: 60000 });
      await ctx.call("move-token", { tokenId: foe.id, x: cp.x + grid, y: cp.y, elevation: cp.elevation });
      await pause(5000);
      let t = null;
      for ( const m of (await ctx.messagesSince(sinceWalk)).filter(m => isTick(m, "enter")) ) {
        const r = await ctx.settle(m.id).catch(() => null);
        const found = r?.targets?.find(x => x.name === "Ennemi au contact");
        if ( found ) t = found;
      }
      const deafened = (await ctx.effects(foe)).some(e => (e.statuses ?? []).includes("deafened"));
      return { t, lost: hp0 - (await ctx.hp(foe)), deafened };
    };
    await ctx.startCombat([caster, target, foe, ally]);
    ctx.expect(await newRound(), "combat: a new round, the Lanceur's turn");
    await recast(null);
    let w = await walkIn([20, 20, 20, 20]);
    ctx.expect(w.t?.save?.success === true && w.lost === 9 && !w.deafened, `a creature walking in saves and succeeds: half the damage (9 of 18), not Deafened (${JSON.stringify({ lost: w.lost, deafened: w.deafened })})`);
    await ctx.removeEffectsFrom(caster, "cacophonic-shield");
    await pause(1500);
    ctx.expect(await newRound(), "combat: another round, the Lanceur's turn");
    await recast("spell5");
    w = await walkIn([1, 20, 20, 20, 20, 20]);
    ctx.expect(w.t?.save?.success === false && w.lost === 30, `cast at slot 5, a creature walking in fails: 5d6 (${w.lost} of 30)`);
    ctx.expect(w.deafened, "and is Deafened");
    await ctx.endCombat();
    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
