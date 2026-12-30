/**
 * Arcana Unleashed, bench campaign C5 (checks 32, 35, 37): areas.
 *  32. Grave Ground (`difficultTerrain.enemiesOnly`, `zoneGroup`, `triggers` enter/turnEnd `replay` of "Grave Ground Save"): the
 *      Magicien casts it on a 10-foot square (the connector poses one area); the three other squares are copies of it, as dnd5e
 *      poses the four templates of one cast — four regions of one usage message.
 *      - the four regions carry the same usage (one area state per square, one cast);
 *      - the data's difficult terrain leaves the caster's allies out (`ignoredDispositions` of its behavior);
 *      - in combat, the Bandit walks through two adjacent squares in one move → one "enter" replay only, aimed at him; ending his
 *        turn there → no second save that turn;
 *      - the Guerrier (an ally) walks into a square → no replay (the replays aim at enemies).
 *  35. Lightning Ring: the Magicien uses "Emanation Save" (the activity without its own template) → one Emanation, attached to him;
 *      the Zombi walks into it → an "enter" replay of the Emanation Save aimed at him. "Lightning Line" (a 60-foot line,
 *      instantaneous): the line it poses does not replay the Emanation Save when the Bandit walks into it, out of the ring.
 *  37. Enervation (`tether` on the save activity "Initial Life Drain"): cast at the Bandit 30 feet away, his save forced to 1 →
 *      tethered (flag on the caster); the Bandit moved 70 feet away (beyond 60) → the tether breaks and the concentration ends.
 *      Cast again, his save forced to 20 → nobody affected, the spell ends at once (`endsWhen.unaffected`).
 * Arène de test: Magicien, Guerrier, Bandit, Zombi. Needs the module active in the bench's world copy:
 * `ACTIVER=dnd-arcana-unleashed`. Restored: lent spells, regions, concentration, positions, HP, combat.
 */
import { aun, available, lend, setSlots } from "../lib/arcana.mjs";

const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const GRAVE_CAST = "8aJnPEZ0nttU2jdh";
const RING_SAVE = "Yhx2AFaGBY6MwU7K";
const RING_LINE = "shTMZl9XHsTOkcmx";
const ENERVATION = "Wz1G6ehApCxRIGxV";

export default {
  name: "Arcana Unleashed C5 — zones : Grave Ground, Lightning Ring, Enervation",

  async run(ctx) {
    if ( !(await available(ctx)) ) { ctx.log("dnd-arcana-unleashed inactive: not applicable (ACTIVER=dnd-arcana-unleashed)"); return; }
    const { tokens } = await ctx.scene();
    if ( !["Magicien", "Guerrier", "Bandit", "Zombi"].every(n => tokens.some(t => t.name === n)) ) { ctx.log("Magicien, Guerrier, Bandit or Zombi missing: not applicable"); return; }
    const mage = await ctx.token("Magicien");
    const fighter = await ctx.token("Guerrier");
    const bandit = await ctx.token("Bandit");
    const zombi = await ctx.token("Zombi");
    const grid = await ctx.gridSize();
    const script = async (code, args={}) => (await ctx.call("run-script", { code, args, waitMs: 20000 }))?.result;
    const homes = new Map();
    for ( const t of [mage, fighter, bandit, zombi] ) homes.set(t.id, { ...(await ctx.position(t)), hp: await ctx.hp(t) });
    const regions = [];
    ctx.restore(async () => {
      await script(`CONFIG.Dice.randomUniform = foundry.dice.MersenneTwister.random; return true;`).catch(() => {});
      for ( const id of regions ) await ctx.call("delete-scene-object", { type: "Region", objectId: id }).catch(() => {});
      await script(`const a = canvas.tokens.get(args.t)?.actor; for ( const e of a?.effects.filter(e => e.statuses.has("concentrating")) ?? [] ) await e.delete();
        await a?.unsetFlag("dnd5e-combat", "tethers");`, { t: mage.id }).catch(() => {});
      for ( const t of [bandit, zombi] ) await ctx.call("set-status", { tokenId: t.id, statusId: "deafened", active: false }).catch(() => {});
      for ( const t of [mage, fighter, bandit, zombi] ) {
        const h = homes.get(t.id);
        await ctx.call("move-token", { tokenId: t.id, x: h.x, y: h.y, elevation: h.elevation }).catch(() => {});
        await ctx.setHp(t, h.hp).catch(() => {});
      }
    });
    const unrig = () => script(`CONFIG.Dice.randomUniform = foundry.dice.MersenneTwister.random; return true;`).catch(() => {});
    const rig = async (face, count=1) => { await unrig(); await ctx.engine("rigD20", { face, count }); };
    const rect = await script(`const r = canvas.dimensions.sceneRect; return { x: r.x, y: r.y };`);
    const anchor = { x: rect.x + (4 * grid), y: rect.y + (4 * grid) };
    const place = (t, dx, dy=0) => ctx.call("move-token", { tokenId: t.id, x: anchor.x + (dx * grid), y: anchor.y + (dy * grid), elevation: 0 });
    const cell = (dx, dy) => script(`return canvas.grid.getOffset({ x: args.x + 1, y: args.y + 1 });`, { x: anchor.x + (dx * grid), y: anchor.y + (dy * grid) });
    const replays = async (since, activityId) => {
      const out = [];
      for ( const m of await ctx.messagesSince(since) ) {
        const tick = m.flags?.["dnd5e-combat"]?.areaTick;
        if ( (m.type !== "usage") || !tick ) continue;
        if ( activityId && !(m.flags?.dnd5e?.activity?.id === activityId || JSON.stringify(m.flags?.dnd5e ?? {}).includes(activityId)) ) continue;
        // The card's targets live in `message.system` (dnd5e 6), which the chat list does not give: read through the resolution.
        const r = await ctx.settle(m.id, { timeoutMs: 20000 }).catch(() => null);
        out.push({ id: m.id, event: tick.event, targets: (r?.targets ?? []).map(t => t.name) });
      }
      return out;
    };
    const concentrating = () => script(`return !!canvas.tokens.get(args.t)?.actor?.effects.find(e => e.statuses.has("concentrating"));`, { t: mage.id });
    const endConcentration = () => script(`for ( const e of canvas.tokens.get(args.t)?.actor?.effects.filter(e => e.statuses.has("concentrating")) ?? [] ) await e.delete(); return true;`, { t: mage.id });

    await setSlots(ctx, mage, { spell5: 3, spell8: 1 });
    await place(mage, 0); await place(fighter, 0, 2); await place(bandit, 0, 6); await place(zombi, 0, 8);
    await pause(1200);

    // --- 32. Grave Ground -------------------------------------------------------------------------------------------------------------
    const grave = (await lend(ctx, mage, aun("spells", "aunGraveGroundcR"))).itemId;
    // Squares A (cols 4-5) and B (cols 6-7), side by side on rows 5-6; C and D further away.
    const sq = (dx, dy) => ({ shape: "rectangle", x: anchor.x + (dx * grid), y: anchor.y + (dy * grid), width: 2 * grid, height: 2 * grid });
    const used = await ctx.use({ tokenId: mage.id, itemId: grave, activityId: GRAVE_CAST, consume: false, targetTokenIds: [], area: sq(4, 5) });
    if ( used?.regionId ) regions.push(used.regionId);
    if ( ctx.expect(!!used?.regionId, "Grave Ground placed (first square)") ) {
      const copies = await script(`const first = canvas.scene.regions.get(args.id); const g = canvas.grid.size; const out = [];
        for ( const [dx, dy] of args.offsets ) {
          // Without its behaviors: dnd5e lays the activity's own on each new region, as for a square it poses itself.
          const data = first.toObject(); delete data._id; data.behaviors = [];
          data.shapes = data.shapes.map(s => ({ ...s, x: s.x + (dx * g), y: s.y + (dy * g) }));
          const [r] = await canvas.scene.createEmbeddedDocuments("Region", [data]); out.push(r.id);
        }
        return out;`, { id: used.regionId, offsets: [[2, 0], [0, 4], [2, 4]] });
      regions.push(...(copies ?? []));
      await pause(1500);
      const states = await script(`return args.ids.map(id => { const r = canvas.scene.regions.get(id);
        const s = r?.getFlag("dnd5e-combat", "area") ?? r?.flags?.["dnd5e-combat"] ?? null;
        return { id, usage: s?.usage ?? s?.area?.usage ?? null,
          terrain: r?.behaviors.filter(b => /difficultTerrain|modifyMovementCost/.test(b.type)).map(b => ({ ignored: [...(b.system.ignoredDispositions ?? [])], disabled: b.disabled })) ?? [] }; });`,
      { ids: regions });
      ctx.log(`Grave Ground: ${JSON.stringify(states)}`);
      ctx.expect((states?.length === 4) && states.every(s => s.usage && (s.usage === states[0].usage)), `four regions from one message (${states?.map(s => s.usage).join(", ")})`);
      ctx.expect(states?.every(s => (s.terrain.length === 1) && s.terrain[0].ignored.includes(1)),
        `each square: a single difficult terrain, the caster's allies (friendly) excluded (${JSON.stringify(states?.map(s => s.terrain))})`);

      await ctx.startCombat([mage, fighter, bandit, zombi]);
      const state = async () => { const s = await ctx.combat(); return s.combat ?? s.combats?.[0] ?? s; };
      const combat = await state();
      for ( const [tok, init] of [[mage, 20], [fighter, 15], [bandit, 10], [zombi, 5]] ) {
        const c = combat.combatants.find(x => x.tokenId === tok.id);
        if ( c ) await ctx.call("set-initiative", { combatantId: c.id, value: init, combatId: ctx.ownCombat });
      }
      const current = async () => { const c = await state(); return c.combatants?.find(x => x.id === c.currentCombatantId)?.tokenId ?? null; };
      const turnOf = async token => {
        for ( let i = 0; (i < 6) && ((await current()) !== token.id); i++ ) { await ctx.call("next-turn", { combatId: ctx.ownCombat }); await pause(1300); }
        return (await current()) === token.id;
      };
      await ctx.setHp(bandit, 300);
      // The Guerrier (ally) walks into square A.
      if ( await turnOf(fighter) ) {
        await place(fighter, 2, 5);
        await pause(800);
        const since = await ctx.lastMessageId();
        await ctx.engine("move", { tokenId: fighter.id, cell: await cell(5, 5) }).catch(err => ctx.log(`the Guerrier's walk: ${err.message}`));
        await pause(3000);
        const r = await replays(since);
        ctx.log(`Guerrier in the square: ${JSON.stringify(r)}`);
        ctx.expect(!r.some(x => x.targets.includes("Guerrier")), "an ally enters a square: no replay for them");
      }
      if ( await turnOf(bandit) ) {
        await place(bandit, 2, 6);
        await pause(800);
        const since = await ctx.lastMessageId();
        await rig(20, 30);
        await ctx.engine("move", { tokenId: bandit.id, cell: await cell(7, 6) }).catch(err => ctx.log(`the Bandit's walk: ${err.message}`));
        await pause(4000);
        const entered = await replays(since);
        ctx.log(`Bandit through A then B: ${JSON.stringify(entered)}; arrived ${JSON.stringify(await ctx.position(bandit))}`);
        const his = entered.filter(x => x.targets.includes("Bandit"));
        ctx.expect(his.length === 1, `they cross two squares in a single move: a single replay (${his.length})`);
        ctx.expect(his.every(x => x.targets.every(n => !["Magicien", "Guerrier"].includes(n))), "the replay targets enemies only");
        const since2 = await ctx.lastMessageId();
        await ctx.call("next-turn", { combatId: ctx.ownCombat });
        await pause(4000);
        await unrig();
        const ended = (await replays(since2)).filter(x => x.targets.includes("Bandit"));
        ctx.log(`end of the Bandit's turn in the square: ${JSON.stringify(ended)}`);
        ctx.expect(!ended.length, `end of their turn in the zone, same turn: no second save (${ended.length})`);
      }
      await ctx.call("end-combat", { combatId: ctx.ownCombat }).catch(() => {});
      ctx.ownCombat = null;
      await pause(1500);
    }
    for ( const id of regions.splice(0) ) await ctx.call("delete-scene-object", { type: "Region", objectId: id }).catch(() => {});
    await endConcentration();
    await pause(1000);

    // --- 35. Lightning Ring ---------------------------------------------------------------------------------------------------------------
    await place(mage, 0); await place(fighter, 0, 14); await place(bandit, 6, 8); await place(zombi, 5, 0);
    await pause(1200);
    const ring = (await lend(ctx, mage, aun("spells", "aunLightningRiWL"))).itemId;
    await pause(1500);
    const prompt = await script(`return canvas.tokens.get(args.t)?.actor?.items.get(args.i)?.system.activities.get(args.a)?.target?.prompt ?? null;`,
      { t: mage.id, i: ring, a: RING_SAVE });
    ctx.expect(prompt === true, `data fix: « Emanation Save » asks for its zone (target.prompt ${prompt})`);
    const cast = await ctx.engine("use", { tokenId: mage.id, itemId: ring, activityId: RING_SAVE }).catch(err => ({ error: err.message }));
    for ( const r of cast?.regions ?? [] ) regions.push(r.id);
    ctx.log(`Lightning Ring: ${JSON.stringify(cast)}`);
    const [emanation] = cast?.regions ?? [];
    if ( ctx.expect(!!emanation, `the zone comes from « Emanation Save » (${cast?.error ?? `${cast?.regions?.length} region`})`) ) {
      ctx.expect(emanation.shapes.join() === "emanation", `shape: emanation (${emanation.shapes.join()})`);
      ctx.expect(emanation.attachedTo === mage.id, "attached to the Magicien");
      await ctx.setHp(zombi, 200);
      const since = await ctx.lastMessageId();
      await rig(20, 30);
      await place(zombi, 2, 0);
      let hit = [];
      for ( let i = 0; (i < 8) && !hit.length; i++ ) { await pause(1000); hit = (await replays(since)).filter(x => x.targets.includes("Zombi")); }
      await unrig();
      ctx.log(`Zombi in the ring: ${JSON.stringify(hit)}`);
      ctx.expect(hit.length === 1 && hit[0].event === "enter", "the Zombi enters the emanation: the save replays");
    }
    // Lightning Line: 60 feet to the right from the Magicien, on his row (the Bandit is out of it, on row 8).
    const line = await ctx.use({ tokenId: mage.id, itemId: ring, activityId: RING_LINE, consume: false, targetTokenIds: [],
      area: { shape: "rectangle", x: anchor.x + grid, y: anchor.y, width: 12 * grid, height: grid } }).catch(err => ({ error: err.message }));
    if ( line?.regionId ) regions.push(line.regionId);
    await pause(2500);
    const lineLeft = line?.regionId ? await script(`return !!canvas.scene.regions.get(args.id);`, { id: line.regionId }) : false;
    const lasting = line?.regionId ? await script(`return !!canvas.scene.regions.get(args.id)?.getFlag("dnd5e-combat", "area")?.usage;`, { id: line.regionId }) : false;
    ctx.log(`Lightning Line: ${JSON.stringify({ region: line?.regionId ?? null, left: lineLeft, lasting, error: line?.error ?? null })}`);
    ctx.expect(!lasting, "data fix: the line is instantaneous, not a lasting zone");
    {
      await ctx.setHp(bandit, 300);
      const since = await ctx.lastMessageId();
      await place(bandit, 9, 0);
      await pause(4000);
      const r = (await replays(since)).filter(x => x.targets.includes("Bandit"));
      ctx.log(`Bandit in the line (outside the ring): ${JSON.stringify(r)}`);
      ctx.expect(!r.length, `the line (instantaneous) does not replay the emanation's save (${r.length})`);
    }
    for ( const id of regions.splice(0) ) await ctx.call("delete-scene-object", { type: "Region", objectId: id }).catch(() => {});
    await endConcentration();
    await pause(1000);

    // --- 37. Enervation -------------------------------------------------------------------------------------------------------------------
    await place(mage, 0); await place(bandit, 6, 0); await place(zombi, 0, 8);
    await pause(1200);
    const enervation = (await lend(ctx, mage, aun("spells", "aunEnervationNxK"))).itemId;
    const tetherOf = () => script(`return canvas.tokens.get(args.t)?.actor?.getFlag("dnd5e-combat", "tethers")?.[args.i] ?? null;`, { t: mage.id, i: enervation });
    const banditUuid = await script(`return canvas.tokens.get(args.t)?.document.uuid;`, { t: bandit.id });
    await ctx.setHp(bandit, 300);
    await rig(1, 1);
    const e1 = await ctx.use({ tokenId: mage.id, itemId: enervation, activityId: ENERVATION, consume: false, targetTokenIds: [bandit.id] }).catch(err => ({ error: err.message }));
    if ( e1?.usageMessageId ) await ctx.settle(e1.usageMessageId, { timeoutMs: 40000 }).catch(() => null);
    await pause(2500);
    await unrig();
    const tether = await tetherOf();
    ctx.log(`Enervation: link ${tether}; concentration ${await concentrating()}`);
    if ( ctx.expect(tether === banditUuid, "save failed: the Magicien is linked to the Bandit (save activity)") ) {
      ctx.expect(await concentrating(), "the Magicien concentrates");
      await place(bandit, 14, 0);
      await pause(3000);
      ctx.expect(!(await tetherOf()), "the Bandit at 21 m (more than 18 m): the link is broken");
      ctx.expect(!(await concentrating()), "and the spell ends (concentration over)");
    }
    await endConcentration();
    await place(bandit, 6, 0);
    await pause(1200);
    await rig(20, 1);
    const e2 = await ctx.use({ tokenId: mage.id, itemId: enervation, activityId: ENERVATION, consume: false, targetTokenIds: [bandit.id] }).catch(err => ({ error: err.message }));
    if ( e2?.usageMessageId ) await ctx.settle(e2.usageMessageId, { timeoutMs: 40000 }).catch(() => null);
    await pause(3000);
    await unrig();
    ctx.log(`Enervation, save succeeded: concentration ${await concentrating()}; link ${await tetherOf()}`);
    ctx.expect(!(await concentrating()), "save succeeded (nobody affected): the spell ends at once");

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
