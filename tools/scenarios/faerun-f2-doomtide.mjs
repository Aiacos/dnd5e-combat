/**
 * Heroes of Faerun F2, Doomtide (`doomtide`), « Arène des sorts »: a 20 ft Sphere of magical Darkness.
 *  - the Darkness: a negative light source at the Sphere's centre; the creatures inside save when it appears (die forced, failure: damage and
 *    the save-penalty effect);
 *  - the Sphere drifts: at the start of each of the caster's turns it moves 10 ft away from the caster, and a creature it then covers saves
 *    (the Cible lointaine, outside at first, is engulfed by the drift);
 *  - a creature that moves out of the Sphere and back in the same turn does not save twice.
 * Puts back: positions, Hit Points, effects, combat, region and light.
 */
import { ARENE_SORTS } from "../lib/stages.mjs";
import { lend } from "../lib/arcana.mjs";

const HOF = id => `Compendium.dnd-heroes-faerun.options.Item.${id}`;
const pause = ms => new Promise(r => setTimeout(r, ms));
const isTick = (m, event) => (m.type === "usage") && (m.flags?.["dnd5e-combat"]?.areaTick?.event === event);

export default {
  name: "faerun F2 — Doomtide: Darkness at the centre, saves on appearing, the Sphere drifts 10 ft from the caster each turn and saves whoever it covers",
  scene: ARENE_SORTS.name,

  async run(ctx) {
    const present = (await ctx.call("run-script", { code: `return !!game.packs.get("dnd-heroes-faerun.options");` }))?.result;
    if ( !present ) { ctx.log("dnd-heroes-faerun absent: not applicable"); return; }
    const caster = await ctx.token("Lanceur");
    const near = await ctx.token("Cible");
    const far = await ctx.token("Cible lointaine");
    const grid = await ctx.gridSize();
    for ( const t of [caster, near, far] ) {
      const pos = await ctx.position(t); const hp = await ctx.hp(t);
      ctx.restore(() => ctx.setHp(t, hp));
      ctx.restore(() => ctx.call("move-token", { tokenId: t.id, x: pos.x, y: pos.y, elevation: pos.elevation }).catch(() => {}));
      ctx.restore(() => ctx.removeEffectsFrom(t, "doomtide"));
    }
    const home = await ctx.position(caster);
    const doom = (await lend(ctx, caster, HOF("hofDoomtide00000"))).itemId;
    // The Cible lointaine two squares outside the Sphere's edge, on the caster's line.
    await ctx.call("move-token", { tokenId: far.id, x: home.x + 12 * grid, y: home.y, elevation: home.elevation });
    await pause(800);
    const centre = { x: home.x + 7.5 * grid, y: home.y + 0.5 * grid };
    await ctx.engine("rigD20", { face: 1, count: 30 });
    const hpNear = await ctx.hp(near);
    const used = await ctx.use({ tokenId: caster.id, itemId: doom, activityType: "save", consume: false, area: { shape: "circle", ...centre, radius: 4 * grid } });
    ctx.expect(used.used && !!used.regionId, "Doomtide placed");
    if ( !used.regionId ) return;
    ctx.restore(() => ctx.call("delete-scene-object", { type: "Region", objectId: used.regionId }).catch(() => {}));
    ctx.restore(() => ctx.removeEffectsNamed(caster, /concentr/i));
    const r = await ctx.settle(used.usageMessageId, { timeoutMs: 45000 }).catch(() => null);
    const hit = r?.targets?.find(x => x.name === "Cible");
    ctx.expect(hit?.save?.success === false && (await ctx.hp(near)) < hpNear, `appearing: the Cible inside saves, fails and takes damage (${hit?.save?.total}, ${hpNear} -> ${await ctx.hp(near)})`);
    ctx.expect(!r?.targets?.some(t => t.name === "Cible lointaine"), "the creature outside makes no save");
    await pause(1500);

    // The Darkness.
    const lights = async regionId => {
      const out = [];
      for ( const l of ((await ctx.call("list-scene-objects", { types: ["AmbientLight"] })).objects?.AmbientLight ?? []) ) {
        const { data } = await ctx.call("get-scene-object", { type: "AmbientLight", objectId: l.id });
        if ( data.flags?.["dnd5e-combat"]?.region === regionId ) out.push(data);
      }
      return out;
    };
    const [dark] = await lights(used.regionId);
    ctx.expect(!!dark && dark.config?.negative === true, `a negative light source at the centre (${dark?.config?.negative}, radius ${dark?.config?.dim})`);
    const regionCentre = async () => { const { data } = await ctx.call("get-scene-object", { type: "Region", objectId: used.regionId }); const s = data.shapes?.[0]; return { x: s?.x, y: s?.y }; };
    const c0 = await regionCentre();

    // The drift: a combat, the caster's turn starts again.
    await ctx.startCombat([caster, far]);
    await pause(1500);
    const live = await ctx.combat(); const cb = live.combat ?? live.combats?.[0] ?? live;
    for ( const [t, n] of [[caster, 20], [far, 10]] ) await ctx.call("set-initiative", { combatantId: cb.combatants.find(x => x.tokenId === t.id).id, value: n, combatId: ctx.ownCombat });
    const current = async () => { const s = await ctx.combat(); const c = s.combat ?? s.combats?.[0] ?? s; return c.combatants?.find(x => x.id === c.currentCombatantId)?.tokenId ?? null; };
    for ( let i = 0; (i < 3) && ((await current()) !== caster.id); i++ ) { await ctx.call("previous-turn", { combatId: ctx.ownCombat }); await pause(1500); }
    await pause(2500);
    const c1 = await regionCentre();
    const since = await ctx.lastMessageId();
    await ctx.engine("rigD20", { face: 1, count: 30 });
    await ctx.nextTurn(); await pause(2500);
    await ctx.nextTurn(); await pause(6000);        // back to the caster: the turn start drifts the Sphere
    const c2 = await regionCentre();
    const away = Math.hypot(c2.x - c1.x, c2.y - c1.y) / grid;
    ctx.log(`Sphere centres: ${JSON.stringify({ c0, c1, c2 })}`);
    ctx.expect(Math.abs(away - 2) < 0.3 && c2.x > c1.x, `the Sphere moved 10 ft away from the caster at the start of its turn (${away.toFixed(2)} squares)`);
    const [dark2] = await lights(used.regionId);
    ctx.expect(!!dark2 && Math.abs(dark2.x - (c2.x)) <= grid * 0.6, "the Darkness followed the Sphere");
    const msgs = await ctx.messagesSince(since);
    let engulfed = null;
    for ( const m of msgs.filter(m => isTick(m, "enter") || isTick(m, "turnEnd")) ) { const x = await ctx.settle(m.id).catch(() => null); const t = x?.targets?.find(v => v.name === "Cible lointaine"); if ( t ) engulfed = t; }
    ctx.expect(!!engulfed?.save, `the Sphere covers the Cible lointaine: it saves (${engulfed?.save?.total ?? "no save"})`);
    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
