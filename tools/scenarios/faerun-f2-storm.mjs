/**
 * Heroes of Faerun F2, Spellfire Storm (`spellfire-storm`), « Arène des sorts »: a 20 ft Cylinder (zone choice off: the allies are spared).
 *  - appearing: Bright Light at the centre; the two enemies inside save (die forced) and fail: damage; the spared Allié and the caster, inside
 *    too, make no save;
 *  - a creature the area affects that casts a spell makes a Constitution save: failed, the spell is lost, the slot kept, the action spent;
 *    succeeded: the spell goes through and the slot is spent;
 *  - the spared Allié, the caster (both inside) and a creature outside cast freely, with no save;
 *  - end of an affected creature's turn inside: a save again (forced success: it is made).
 * Puts back: positions, Hit Points, slots, effects, combat, region and light.
 */
import { ARENE_SORTS } from "../lib/stages.mjs";
import { lend } from "../lib/arcana.mjs";

const HOF = id => `Compendium.dnd-heroes-faerun.options.Item.${id}`;
const CURE = "Compendium.dnd-players-handbook.spells.Item.phbsplCureWounds";
const pause = ms => new Promise(r => setTimeout(r, ms));
const isTick = (m, event) => (m.type === "usage") && (m.flags?.["dnd5e-combat"]?.areaTick?.event === event);

export default {
  name: "faerun F2 — Spellfire Storm: saves on appearing, a failed Constitution save loses the spell, spared and outside creatures cast freely",
  scene: ARENE_SORTS.name,

  async run(ctx) {
    const present = (await ctx.call("run-script", { code: `return !!game.packs.get("dnd-heroes-faerun.options");` }))?.result;
    if ( !present ) { ctx.log("dnd-heroes-faerun absent: not applicable"); return; }
    const caster = await ctx.token("Lanceur");
    const ally = await ctx.token("Allié");
    const foeA = await ctx.token("Cible");
    const foeB = await ctx.token("Cible voisine");
    const outside = await ctx.token("Mort-vivant");
    const grid = await ctx.gridSize();
    const all = [caster, ally, foeA, foeB, outside];
    const script = async (code, args={}) => (await ctx.call("run-script", { waitMs: 15000, args, code }))?.result;
    const unrig = () => script(`CONFIG.Dice.randomUniform = foundry.dice.MersenneTwister.random; return true;`).catch(() => {});
    const rig = async (face, count=1) => { await unrig(); await ctx.engine("rigD20", { face, count }); };
    ctx.restore(unrig);
    const slotsOf = t => script(`return canvas.tokens.get(args.t).actor.system.spells.spell1.value ?? null;`, { t: t.id });
    for ( const t of all ) {
      const pos = await ctx.position(t); const hp = await ctx.hp(t);
      const before = await script(`const s = canvas.tokens.get(args.t).actor.system.spells.spell1; return { value: s.value, override: s.override ?? null };`, { t: t.id });
      ctx.restore(() => ctx.setHp(t, hp));
      ctx.restore(() => ctx.call("move-token", { tokenId: t.id, x: pos.x, y: pos.y, elevation: pos.elevation }).catch(() => {}));
      ctx.restore(() => ctx.removeEffectsFrom(t, "spellfire-storm"));
      ctx.restore(() => script(`await canvas.tokens.get(args.t).actor.update({ "system.spells.spell1.value": args.v, "system.spells.spell1.override": args.o }); return true;`, { t: t.id, v: before.value, o: before.override }).catch(() => {}));
      await script(`await canvas.tokens.get(args.t).actor.update({ "system.spells.spell1.override": 6, "system.spells.spell1.value": 4 }); return true;`, { t: t.id });
    }
    { const r = await ctx.engine("setting", { key: "zoneChoice", value: "never" }); ctx.restore(() => ctx.engine("setting", { key: "zoneChoice", value: r?.before ?? "never" })); }
    const storm = (await lend(ctx, caster, HOF("hofSpellfireStor"))).itemId;
    const cure = {};
    for ( const t of [caster, ally, foeA, foeB, outside] ) {
      cure[t.id] = (await lend(ctx, t, CURE)).itemId;
      ctx.restore(() => ctx.removeEffectsNamed(t, /concentr/i));
    }
    // The caster and the Allié stand inside the Cylinder (centred on the Cible, 4 squares of radius).
    const foePos = await ctx.position(foeA);
    await ctx.call("move-token", { tokenId: caster.id, x: foePos.x - 2 * grid, y: foePos.y, elevation: foePos.elevation });
    await ctx.call("move-token", { tokenId: ally.id, x: foePos.x - 2 * grid, y: foePos.y + grid, elevation: foePos.elevation });
    await pause(1000);
    const centre = { x: foePos.x + grid / 2, y: foePos.y + grid / 2 };
    const hpA = await ctx.hp(foeA), hpB = await ctx.hp(foeB);
    await rig(1, 30);
    const used = await ctx.use({ tokenId: caster.id, itemId: storm, activityType: "save", consume: false, area: { shape: "circle", ...centre, radius: 4 * grid } });
    ctx.expect(used.used && !!used.regionId, "Spellfire Storm placed");
    if ( !used.regionId ) return;
    ctx.restore(() => ctx.call("delete-scene-object", { type: "Region", objectId: used.regionId }).catch(() => {}));
    ctx.restore(() => ctx.removeEffectsNamed(caster, /concentr/i));
    const r = await ctx.settle(used.usageMessageId, { timeoutMs: 45000 }).catch(() => null);
    const names = (r?.targets ?? []).map(t => t.name);
    ctx.expect(names.includes("Cible") && names.includes("Cible voisine") && (await ctx.hp(foeA)) < hpA && (await ctx.hp(foeB)) < hpB,
      `appearing: the two enemies inside save and fail (${names.join(", ")})`);
    ctx.expect(!names.includes("Allié") && !names.includes("Lanceur"), "the spared Allié and the caster make no save");
    await unrig();
    await pause(3000);
    const lamps = [];
    for ( const l of ((await ctx.call("list-scene-objects", { types: ["AmbientLight"] })).objects?.AmbientLight ?? []) ) {
      const { data } = await ctx.call("get-scene-object", { type: "AmbientLight", objectId: l.id });
      if ( data.flags?.["dnd5e-combat"]?.region === used.regionId ) lamps.push(data);
    }
    ctx.expect(lamps.length > 0 && lamps[0].config?.negative !== true && Number(lamps[0].config?.bright) > 0, `Bright Light at the centre (${JSON.stringify(lamps[0]?.config ?? null)})`);

    // Casting inside.
    await ctx.startCombat(all);
    await pause(1500);
    const live = await ctx.combat(); const cb = live.combat ?? live.combats?.[0] ?? live;
    for ( const [t, n] of [[caster, 20], [foeA, 18], [ally, 15], [outside, 12], [foeB, 9]] ) await ctx.call("set-initiative", { combatantId: cb.combatants.find(x => x.tokenId === t.id).id, value: n, combatId: ctx.ownCombat });
    const current = async () => { const s = await ctx.combat(); const c = s.combat ?? s.combats?.[0] ?? s; return c.combatants?.find(x => x.id === c.currentCombatantId)?.tokenId ?? null; };
    const turnOf = async t => { for ( let i = 0; (i < 8) && ((await current()) !== t.id); i++ ) { await ctx.nextTurn(); await pause(2500); } return (await current()) === t.id; };
    const castCure = async (t, face) => {
      await rig(face, 1);
      const since = await ctx.lastMessageId();
      const s0 = await slotsOf(t);
      const u = await ctx.use({ tokenId: t.id, itemId: cure[t.id], consume: true, targetTokenIds: [t.id] }).catch(err => ({ error: err.message }));
      await pause(3500);
      await unrig();
      const gate = (await ctx.messagesSince(since)).map(m => m.flags?.["dnd5e-combat"]?.gate).find(g => g?.kind === "spellFailure") ?? null;
      return { gate, used: !!u?.usageMessageId, slotsSpent: s0 - (await slotsOf(t)), action: (await ctx.engine("budget", { tokenId: t.id }).catch(() => null))?.action };
    };
    await turnOf(caster);
    let c = await castCure(caster, 1);
    ctx.expect(!c.gate && c.used && c.slotsSpent === 1, `the caster, inside, casts freely (${JSON.stringify(c)})`);
    // The enemy inside: forced failure, then (another enemy) forced success.
    await turnOf(foeA);
    c = await castCure(foeA, 1);
    ctx.expect(c.gate?.failed === true && !c.used && c.slotsSpent === 0 && c.action === 0, `a creature inside fails the Constitution save: spell lost, slot kept, action spent (${JSON.stringify(c)})`);
    await rig(20, 5);
    const beforeEnd = await ctx.lastMessageId();
    await ctx.nextTurn(); await pause(6000);        // the end of its turn inside: a save, forced success
    const ends = (await ctx.messagesSince(beforeEnd)).filter(m => isTick(m, "turnEnd"));
    let endHit = null;
    for ( const m of ends ) { const x = await ctx.settle(m.id).catch(() => null); const t = x?.targets?.find(v => v.name === "Cible"); if ( t ) endHit = t; }
    await unrig();
    ctx.expect(endHit?.save?.success === true, `end of the turn inside: a save again, made (${endHit?.save?.total ?? "none"})`);
    await turnOf(ally);
    c = await castCure(ally, 1);
    ctx.expect(!c.gate && c.used && c.slotsSpent === 1, `the spared Allié, inside, casts freely (${JSON.stringify(c)})`);
    await turnOf(outside);
    c = await castCure(outside, 1);
    ctx.expect(!c.gate && c.used && c.slotsSpent === 1, `a creature outside casts freely (${JSON.stringify(c)})`);
    await turnOf(foeB);
    c = await castCure(foeB, 20);
    ctx.expect(c.gate?.failed === false && c.used && c.slotsSpent === 1, `a creature inside makes the save: the spell goes through, the slot is spent (${JSON.stringify(c)})`);
    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
