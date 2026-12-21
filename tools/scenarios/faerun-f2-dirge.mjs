/**
 * Heroes of Faerun F2, Dirge (`dirge`), « Arène des sorts »: a 60 ft Emanation on the Lanceur (zone choice off: the allies are spared).
 *  - nothing at the cast; the creatures the Emanation affects (the Ennemi and the Cible) carry the healing ban, the spared Allié does not;
 *  - no healing for an affected creature inside (a heal changes nothing), healing for the Allié, and for the Cible once it stands outside;
 *  - at the end of its turn inside, the Cible fails (die forced): Prone; the Ennemi succeeds: no Prone, its Speed halved, for the spell's
 *    whole duration (still there next round), gone when the Concentration ends together with the healing ban.
 * Puts back: positions, Hit Points, effects, settings, combat.
 */
import { ARENE_SORTS } from "../lib/stages.mjs";
import { lend } from "../lib/arcana.mjs";

const HOF = id => `Compendium.dnd-heroes-faerun.options.Item.${id}`;
const CAST = "6AEnf6WomTBwbtPX";
const pause = ms => new Promise(r => setTimeout(r, ms));
const isTick = (m, event) => (m.type === "usage") && (m.flags?.["dnd5e-combat"]?.areaTick?.event === event);

export default {
  name: "faerun F2 — Dirge: no healing inside for the creatures it affects, Prone on a failure, halved Speed on a success for the whole spell",
  scene: ARENE_SORTS.name,

  async run(ctx) {
    const present = (await ctx.call("run-script", { code: `return !!game.packs.get("dnd-heroes-faerun.options");` }))?.result;
    if ( !present ) { ctx.log("dnd-heroes-faerun absent: not applicable"); return; }
    const caster = await ctx.token("Lanceur");
    const foe = await ctx.token("Ennemi au contact");
    const ally = await ctx.token("Allié");
    const target = await ctx.token("Cible");
    const grid = await ctx.gridSize();
    const all = [caster, foe, ally, target];
    const homes = new Map();
    for ( const t of all ) homes.set(t.id, { pos: await ctx.position(t), hp: await ctx.hp(t) });
    for ( const t of all ) {
      const h = homes.get(t.id);
      ctx.restore(() => ctx.setHp(t, h.hp));
      ctx.restore(() => ctx.call("move-token", { tokenId: t.id, x: h.pos.x, y: h.pos.y, elevation: h.pos.elevation }).catch(() => {}));
      ctx.restore(() => ctx.removeEffectsFrom(t, "dirge"));
      ctx.restore(() => ctx.removeStatusEffects(t, "prone"));
    }
    { const r = await ctx.engine("setting", { key: "zoneChoice", value: "never" }); ctx.restore(() => ctx.engine("setting", { key: "zoneChoice", value: r?.before ?? "never" })); }
    const dirge = (await lend(ctx, caster, HOF("hofDirge00000000"))).itemId;
    const dirgeEffects = async t => (await ctx.effectsFrom(t, "dirge")).map(e => e.effect);
    const isSpeed = n => /speed|vitesse/i.test(n ?? "");
    const dirgeSpeedNames = ["Dirge of Speed"];
    const hurt = (t, amount) => ctx.engine("hurt", { tokenId: t.id, amount });
    const heal = (t, amount) => ctx.engine("heal", { tokenId: t.id, amount });

    const beforeCast = await ctx.lastMessageId();
    const hpAtCast = [await ctx.hp(foe), await ctx.hp(target)];
    const cast = await ctx.engine("use", { tokenId: caster.id, itemId: dirge, activityId: CAST });
    for ( const r of cast.regions ?? [] ) ctx.restore(() => ctx.call("delete-scene-object", { type: "Region", objectId: r.id }).catch(() => {}));
    ctx.restore(async () => {
      const actor = await ctx.call("get-actor", { actorId: caster.actorId });
      for ( const e of (actor.effects ?? []).filter(e => /concentr/i.test(e.name ?? "")) ) {
        await ctx.call("remove-embedded-effect", { uuid: `Actor.${caster.actorId}`, effectId: e._id ?? e.id }).catch(() => {});
      }
    });
    ctx.expect((cast.regions ?? []).length === 1, `an Emanation is placed (${JSON.stringify(cast.regions)})`);
    const since = await ctx.lastMessageId();
    const castCard = await ctx.settle(cast.messageId, { timeoutMs: 20000 }).catch(() => null);
    await pause(4000);
    ctx.expect(!(await ctx.messagesSince(since)).some(m => isTick(m, "enter")), "nothing at the cast: no replay of the save");
    // The cast activity is itself the save: without `quietPose` it would roll for the creatures already inside.
    const castMessages = await ctx.messagesSince(beforeCast);
    ctx.expect(!(castCard?.targets ?? []).some(t => t.save), `nothing at the cast: the cast card carries no save (${JSON.stringify((castCard?.targets ?? []).map(t => [t.name, !!t.save]))})`);
    ctx.expect(!castMessages.some(m => m.type === "damage") && (await ctx.hp(foe)) === hpAtCast[0] && (await ctx.hp(target)) === hpAtCast[1],
      "nothing at the cast: no damage reaches the creatures already inside");
    const foeFx = await dirgeEffects(foe), cibleFx = await dirgeEffects(target), allyFx = await dirgeEffects(ally);
    ctx.expect(foeFx.length > 0 && cibleFx.length > 0, `the creatures it affects carry the healing ban (${foeFx.join("|")} ; ${cibleFx.join("|")})`);
    ctx.expect(allyFx.length === 0, `the spared Allié carries nothing (${allyFx.join("|")})`);

    // Healing.
    const h0 = await ctx.hp(target);
    await hurt(target, 6);
    const afterHurt = await ctx.hp(target);
    await heal(target, 5);
    ctx.expect((await ctx.hp(target)) === afterHurt && afterHurt < h0, `no healing for the Cible inside (${afterHurt} -> ${await ctx.hp(target)})`);
    await hurt(ally, 6);
    const allyHurt = await ctx.hp(ally);
    await heal(ally, 5);
    ctx.expect((await ctx.hp(ally)) > allyHurt, `the spared Allié heals (${allyHurt} -> ${await ctx.hp(ally)})`);
    // The Cible leaves the Emanation (more than 60 ft away): the ban goes, healing works again.
    const far = homes.get(target.id).pos;
    await ctx.call("move-token", { tokenId: target.id, x: far.x + 14 * grid, y: far.y, elevation: far.elevation });
    await pause(4000);
    ctx.expect((await dirgeEffects(target)).length === 0, `outside the Emanation: no healing ban left (${(await dirgeEffects(target)).join("|")})`);
    await heal(target, 5);
    ctx.expect((await ctx.hp(target)) > afterHurt, `outside, the Cible heals (${await ctx.hp(target)})`);
    await ctx.call("move-token", { tokenId: target.id, x: far.x, y: far.y, elevation: far.elevation });
    await pause(4000);
    ctx.expect((await dirgeEffects(target)).length > 0, "back inside: the ban is back");

    const ticksOf = async since => { const out = []; for ( const m of await ctx.messagesSince(since) ) { const t = m.flags?.["dnd5e-combat"]?.areaTick; if ( (m.type !== "usage") || !t ) continue; const r = await ctx.settle(m.id).catch(() => null); out.push(`${t.event}:${(r?.targets ?? []).map(x => `${x.name}=${x.save?.success}`).join("/")}`); } return out.join(" ; "); };
    // Turn ends: the Cible fails, the Ennemi succeeds.
    const tCombat = await ctx.lastMessageId();
    await ctx.startCombat([caster, target, foe, ally]);
    await pause(1500);
    const live = await ctx.combat(); const cb = live.combat ?? live.combats?.[0] ?? live;
    for ( const [t, n] of [[caster, 20], [target, 15], [foe, 10], [ally, 5]] ) {
      await ctx.call("set-initiative", { combatantId: cb.combatants.find(x => x.tokenId === t.id).id, value: n, combatId: ctx.ownCombat });
    }
    const current = async () => { const s = await ctx.combat(); const c = s.combat ?? s.combats?.[0] ?? s; return c.combatants?.find(x => x.id === c.currentCombatantId)?.tokenId ?? null; };
    for ( let i = 0; (i < 5) && ((await current()) !== caster.id); i++ ) { await ctx.call("previous-turn", { combatId: ctx.ownCombat }); await pause(1500); }
    if ( !ctx.expect((await current()) === caster.id, "combat: the Lanceur's turn") ) return;
    const prone = async t => (await ctx.effects(t)).some(e => (e.statuses ?? []).includes("prone"));
    // Stepping the turn order back to the Lanceur may have run unrigged replays: play one full round, then clear what they left
    // (Prone, halved Speed) so the rigged round below starts clean, with a new round for the once-per-turn rule.
    ctx.log(`ticks while setting the turn order up: ${await ticksOf(tCombat)}`);
    for ( let i = 0; i < 4; i++ ) { await ctx.nextTurn(); await pause(2000); }
    ctx.expect((await current()) === caster.id, "a full round later: the Lanceur's turn again");
    for ( const t of [target, foe] ) {
      for ( const e of await ctx.effects(t) ) {
        if ( (e.statuses ?? []).includes("prone") || (dirgeSpeedNames.includes(e.name)) ) await ctx.call("remove-embedded-effect", { uuid: `Actor.${t.actorId}`, effectId: e._id ?? e.id }).catch(() => {});
      }
    }
    await pause(1500);
    ctx.expect(!(await prone(target)) && !(await prone(foe)) && !(await dirgeEffects(foe)).some(isSpeed), "the unrigged replays left nothing: clean start");
    const t0 = await ctx.lastMessageId();
    const hpT0 = await ctx.hp(target);
    await ctx.engine("rigD20", { face: 1, count: 20 });
    await ctx.nextTurn(); await pause(2500);      // the Cible's turn
    await ctx.nextTurn(); await pause(5000);      // its end
    ctx.log(`ticks of the Cible turn end: ${await ticksOf(t0)}`);
    let ends = (await ctx.messagesSince(t0)).filter(m => isTick(m, "turnEnd"));
    let res = null;
    for ( const m of ends ) { const r = await ctx.settle(m.id).catch(() => null); const t = r?.targets?.find(x => x.name === "Cible"); if ( t ) res = t; }
    ctx.expect(res?.save?.success === false, `the Cible's turn ends inside: it fails its save (${res?.save?.total ?? "no save"})`);
    ctx.expect(await prone(target), "failure: the Cible is Prone");
    ctx.expect(hpT0 - (await ctx.hp(target)) === 3, `failure: the whole damage (3d10 forced to 1 each: ${hpT0 - (await ctx.hp(target))})`);
    ctx.expect(!(await dirgeEffects(target)).some(isSpeed), "failure: no halved Speed");
    // The Ennemi succeeds at the end of its turn.
    const t1 = await ctx.lastMessageId();
    const hpF0 = await ctx.hp(foe);
    await ctx.engine("rigD20", { face: 20, count: 20 });
    await ctx.nextTurn(); await pause(5000);
    ctx.log(`ticks of the Ennemi turn end: ${await ticksOf(t1)}`);
    ends = (await ctx.messagesSince(t1)).filter(m => isTick(m, "turnEnd"));
    res = null;
    for ( const m of ends ) { const r = await ctx.settle(m.id).catch(() => null); const t = r?.targets?.find(x => x.name === "Ennemi au contact"); if ( t ) res = t; }
    ctx.expect(res?.save?.success === true, `the Ennemi's turn ends inside: it succeeds (${res?.save?.total ?? "no save"})`);
    ctx.expect(!(await prone(foe)), "success: the Ennemi is not Prone");
    ctx.expect(hpF0 - (await ctx.hp(foe)) === 15, `success: half the damage (3d10 forced to 10 each: ${hpF0 - (await ctx.hp(foe))} of 30)`);
    ctx.expect((await dirgeEffects(foe)).some(isSpeed), `success: its Speed is halved (${(await dirgeEffects(foe)).join("|")})`);
    // The halved Speed lasts while the spell lasts: round to the caster's turn and one more.
    for ( let i = 0; (i < 6) && ((await current()) !== caster.id); i++ ) { await ctx.nextTurn(); await pause(2500); }
    await ctx.nextTurn(); await pause(2500);
    ctx.expect((await dirgeEffects(foe)).some(isSpeed), "the halved Speed is still there next round (the spell goes on)");
    // Out of the Emanation: the ban goes, the halved Speed and the Prone stay (they last as long as the spell, not as long as the creature is inside).
    const foeAt = homes.get(foe.id).pos; const targetAt = homes.get(target.id).pos;
    await ctx.call("move-token", { tokenId: foe.id, x: foeAt.x + 14 * grid, y: foeAt.y, elevation: foeAt.elevation });
    await ctx.call("move-token", { tokenId: target.id, x: targetAt.x + 14 * grid, y: targetAt.y + 2 * grid, elevation: targetAt.elevation });
    await pause(4000);
    ctx.expect((await dirgeEffects(foe)).some(isSpeed) && !(await dirgeEffects(foe)).some(n => !isSpeed(n)), `the Ennemi out of the Emanation: the ban is gone, the halved Speed stays (${(await dirgeEffects(foe)).join("|")})`);
    ctx.expect(await prone(target), "the Cible out of the Emanation: still Prone");
    // End of the Concentration: everything goes.
    await ctx.endCombat();
    const actor = await ctx.call("get-actor", { actorId: caster.actorId });
    for ( const e of (actor.effects ?? []).filter(e => /concentr/i.test(e.name ?? "")) ) {
      await ctx.call("remove-embedded-effect", { uuid: `Actor.${caster.actorId}`, effectId: e._id ?? e.id }).catch(() => {});
    }
    await pause(5000);
    ctx.expect(!(await dirgeEffects(foe)).some(isSpeed), `the Concentration ended: the halved Speed is gone (${(await dirgeEffects(foe)).join("|") || "none"})`);
    ctx.expect((await dirgeEffects(foe)).length === 0 && (await dirgeEffects(target)).length === 0, "and the healing ban with it");
    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
