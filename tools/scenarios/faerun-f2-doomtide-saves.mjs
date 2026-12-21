/**
 * Heroes of Faerun F2, Doomtide (`doomtide`), « Arène des sorts », in combat, with every die forced to one face (a made save rolls 20 and the
 * five d6 show 6: 30 damage; a failed save rolls 1 and they show 1: 5 damage):
 *  - a successful save takes half the damage (15 of 30) and places no penalty;
 *  - a failed save takes it whole (5, not 2) and places the penalty, which really is subtracted from the creature's next saving throw
 *    (the same forced roll comes out 6 lower with the effect than without);
 *  - the penalty ends at the end of the creature's next turn, not before (its turn ends inside the Sphere: a made save, no new penalty);
 *  - once per turn: the creature walks out and back in during the same turn, the Sphere makes it save once, not twice.
 */
import { ARENE_SORTS } from "../lib/stages.mjs";
import { lend } from "../lib/arcana.mjs";

const HOF = id => `Compendium.dnd-heroes-faerun.options.Item.${id}`;
const pause = ms => new Promise(r => setTimeout(r, ms));
const isTick = (m, event) => (m.type === "usage") && (m.flags?.["dnd5e-combat"]?.areaTick?.event === event);

export default {
  name: "faerun F2 — Doomtide: half damage on a success, the penalty die subtracted from a later save and ending with the creature's next turn, once per turn",
  scene: ARENE_SORTS.name,

  async run(ctx) {
    const present = (await ctx.call("run-script", { code: `return !!game.packs.get("dnd-heroes-faerun.options");` }))?.result;
    if ( !present ) { ctx.log("dnd-heroes-faerun absent: not applicable"); return; }
    const caster = await ctx.token("Lanceur");
    const near = await ctx.token("Cible");
    const grid = await ctx.gridSize();
    for ( const t of [caster, near] ) {
      const pos = await ctx.position(t);
      ctx.restore(() => ctx.call("move-token", { tokenId: t.id, x: pos.x, y: pos.y, elevation: pos.elevation }).catch(() => {}));
      ctx.restore(() => ctx.removeEffectsFrom(t, "doomtide"));
    }
    const hp0 = await ctx.hp(near);
    const hpCaster = await ctx.hp(caster);
    ctx.restore(() => ctx.setHp(near, hp0));
    const doom = (await lend(ctx, caster, HOF("hofDoomtide00000"))).itemId;
    const script = async (code, args={}) => (await ctx.call("run-script", { waitMs: 15000, args, code }))?.result;
    const doomed = async () => (await ctx.effectsFrom(near, "doomtide")).filter(e => !/concentr/i.test(e.effect ?? ""));
    const unrig = () => script(`CONFIG.Dice.randomUniform = foundry.dice.MersenneTwister.random; return true;`).catch(() => {});
    const rig = async (face, count=40) => { await unrig(); await ctx.engine("rigD20", { face, count, ms: 120000 }); };
    ctx.restore(unrig);
    ctx.restore(() => ctx.setHp(caster, hpCaster));
    const saveRoll = () => script(`const a = canvas.tokens.get(args.id).actor; const r = (await a.rollSavingThrow({ ability: "wis" }, { configure: false }, { create: false }))?.[0]; return r?.total ?? null;`, { id: near.id });
    const current = async () => { const s = await ctx.combat(); const c = s.combat ?? s.combats?.[0] ?? s; return c.combatants?.find(x => x.id === c.currentCombatantId)?.tokenId ?? null; };

    await ctx.setHp(near, 600);
    await ctx.startCombat([caster, near]);
    await pause(1500);
    const live = await ctx.combat(); const cb = live.combat ?? live.combats?.[0] ?? live;
    for ( const [t, n] of [[caster, 20], [near, 10]] ) {
      await ctx.call("set-initiative", { combatantId: cb.combatants.find(x => x.tokenId === t.id).id, value: n, combatId: ctx.ownCombat });
    }
    for ( let i = 0; (i < 4) && ((await current()) !== caster.id); i++ ) { await ctx.call("previous-turn", { combatId: ctx.ownCombat }); await pause(1500); }
    if ( !ctx.expect((await current()) === caster.id, "combat: the Lanceur's turn") ) return;

    const nearPos = await ctx.position(near);
    const centre = { x: nearPos.x + grid / 2, y: nearPos.y + grid / 2 };
    const cast = async seq => {
      await rig(...seq);
      const before = await ctx.hp(near);
      const used = await ctx.use({ tokenId: caster.id, itemId: doom, activityType: "save", consume: false, area: { shape: "circle", ...centre, radius: 4 * grid } });
      if ( used.regionId ) ctx.restore(() => ctx.call("delete-scene-object", { type: "Region", objectId: used.regionId }).catch(() => {}));
      await ctx.settle(used.usageMessageId, { timeoutMs: 45000 }).catch(() => null);
      await pause(1500);
      return { used, lost: before - (await ctx.hp(near)) };
    };
    const dropSphere = async used => {
      await ctx.removeEffectsNamed(caster, /concentr/i);
      if ( used?.regionId ) await ctx.call("delete-scene-object", { type: "Region", objectId: used.regionId }).catch(() => {});
      await ctx.removeEffectsFrom(near, "doomtide");
      await pause(1500);
    };

    // The baseline save, then a successful save: half damage, no penalty.
    await unrig();
    await ctx.engine("rigD20", { sequence: [10, 20], ms: 30000 });
    const base = await saveRoll();
    await unrig();
    let r = await cast([20]);
    await unrig();
    ctx.expect(r.lost === 15, `a successful save takes half (${r.lost} of 30)`);
    ctx.expect((await doomed()).length === 0, "a successful save places no penalty");
    await dropSphere(r.used);

    // A failed save: the whole damage and the penalty.
    await ctx.setHp(near, 600);
    r = await cast([1]);
    await unrig();
    ctx.expect(r.lost === 5, `a failed save takes it whole (${r.lost}: five d6 at 1)`);
    ctx.expect((await doomed()).length > 0, "a failed save places the penalty");
    await ctx.engine("rigD20", { sequence: [10, 20], ms: 30000 });
    const penalised = await saveRoll();
    await unrig();
    ctx.expect(base !== null && penalised !== null && (base - penalised) === 6, `the penalty die is subtracted from the next save (${base} -> ${penalised} on the same forced roll)`);

    // Its turn: the penalty holds through it, goes at its end (the end-of-turn save is made: no new penalty).
    await ctx.nextTurn(); await pause(2000);
    ctx.expect((await current()) === near.id && (await doomed()).length > 0, "the creature's turn: the penalty is still there");
    await rig(20);
    await ctx.nextTurn(); await pause(5000);
    const left = await script(`return canvas.tokens.get(args.id).actor.effects.filter(e => /doomed/i.test(e.name)).map(e => !!e.duration?.expired);`, { id: near.id });
    ctx.expect((await current()) === caster.id && left.every(Boolean), `the creature's turn over: the penalty has ended (${JSON.stringify(left)})`);

    // Once per turn: out and back in the same turn, one save.
    await rig(20, 60);
    const outAt = { x: nearPos.x + 8 * grid, y: nearPos.y };
    await ctx.call("move-token", { tokenId: near.id, x: outAt.x, y: outAt.y, elevation: nearPos.elevation }); await pause(2500);
    const since = await ctx.lastMessageId();
    await ctx.call("move-token", { tokenId: near.id, x: nearPos.x, y: nearPos.y, elevation: nearPos.elevation }); await pause(4000);
    await ctx.call("move-token", { tokenId: near.id, x: outAt.x, y: outAt.y, elevation: nearPos.elevation }); await pause(2500);
    await ctx.call("move-token", { tokenId: near.id, x: nearPos.x, y: nearPos.y, elevation: nearPos.elevation }); await pause(4000);
    let saves = 0;
    for ( const m of (await ctx.messagesSince(since)).filter(m => isTick(m, "enter")) ) {
      const x = await ctx.settle(m.id).catch(() => null);
      if ( x?.targets?.some(t => (t.name === "Cible") && t.save) ) saves++;
    }
    ctx.expect(saves === 1, `once per turn: out and back in twice, one save (${saves})`);

    await ctx.endCombat();
    await dropSphere(r.used);
    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
