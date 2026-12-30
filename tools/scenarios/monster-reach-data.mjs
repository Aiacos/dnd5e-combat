/**
 * Core#523: the missing reaches as data, on creatures made for the test (no scene).
 *  1. created with `dataFixes` on: the Pit Fiend's Bite gets 10 ft, dnd5e's own Ancient Gold Dragon's Rend 15 ft; its other attacks stay;
 *  2. contrary: the Wolf's Bite (same item id, really 5 ft) stays empty; a reach typed by hand before creation stays;
 *  3. creatures already in a world (created with the setting off): the world diagnostic lists the one with an empty reach, not the one whose
 *     reach was typed by hand; it repairs it, loses nothing, and finds nothing left;
 *  4. a wrong reach (the Kraken's Tentacle, 10 ft instead of 30): replaced at creation, and by the diagnostic on a creature already there;
 *     another value typed by hand stays;
 *  5. the compendium is never written.
 * Puts back: the creatures created, the setting, the diagnostic's backup.
 */
import { MM } from "../lib/creature-stage.mjs";

const BITE = "mmBite0000000000", REND = "mmRend0000000000";
const GOLD = "Compendium.dnd5e.actors24.Actor.mmAncientGoldDra";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  name: "Core#523: a missing or wrong reach is fixed at creation and by the diagnostic, a reach typed by hand stays",

  async run(ctx) {
    const script = async (code, args={}) => (await ctx.call("run-script", { waitMs: 30000, args, code }))?.result;
    const api = (fn, args={}) => ctx.engine(fn, args);
    const actors = [];
    ctx.restore(() => script(`const ids = args.ids.filter(id => game.actors.has(id)); if ( ids.length ) await Actor.implementation.deleteDocuments(ids); return true;`, { ids: actors }));
    const setting = await api("setting", { key: "dataFixes" });
    ctx.restore(() => api("setting", { key: "dataFixes", value: setting.before }));

    /** A creature of the world made from the compendium; `reach`: typed by hand on `item` before. */
    const make = async (uuid, item=null, reach=null) => {
      const id = await script(`const doc = await fromUuid(args.uuid); if ( !doc ) return null;
        const data = game.actors.fromCompendium(doc); data.name = "DAS reach " + doc.name;
        if ( args.item ) data.items.find(i => i._id === args.item).system.range.reach = args.reach;
        return (await Actor.implementation.create(data)).id;`, { uuid, item, reach });
      if ( id ) actors.push(id);
      await pause(1500);
      return id;
    };
    /** Reaches in feet by item id (a translation may have turned them into metres), as written in the source data. */
    const read = id => script(`return Object.fromEntries(game.actors.get(args.id).items.filter(i => i.type === "weapon").map(i => {
      const r = i._source.system.range; return [i.id, (r.reach === null) || (r.reach === undefined) ? null : (r.units === "m") ? Math.round(r.reach / 0.3) : r.reach]; }));`, { id });

    // 1. and 2. At creation.
    await api("setting", { key: "dataFixes", value: true });
    const fiend = await make(MM("mmPitFiend000000"));
    if ( !fiend ) { ctx.log("Monster Manual missing: not applicable"); return; }
    let r = await read(fiend);
    ctx.log(`Pit Fiend: ${JSON.stringify(r)}`);
    ctx.expect(r[BITE] === 10, `1. Pit Fiend, Bite: 10 ft (${r[BITE]})`);
    const gold = await read(await make(GOLD));
    ctx.expect(gold[REND] === 15, `1. dnd5e's Ancient Gold Dragon, Rend: 15 ft (${gold[REND]})`);
    const wolf = await read(await make(MM("mmWolf0000000000")));
    ctx.expect((BITE in wolf) && (wolf[BITE] === null), `2. Wolf, Bite: still empty (${wolf[BITE]})`);
    const typed = await read(await make(MM("mmPitFiend000000"), BITE, 20));
    ctx.expect(typed[BITE] > 10, `2. a Pit Fiend whose Bite was typed at 20 keeps it (${typed[BITE]})`);

    // 3. Creatures already in the world.
    await api("setting", { key: "dataFixes", value: false });
    const old = await make(MM("mmPitFiend000000")), hand = await make(MM("mmPitFiend000000"), BITE, 5);
    await api("setting", { key: "dataFixes", value: true });
    const before = await read(old);
    ctx.expect(before[BITE] === null, `3. setting off at creation: the reach stays empty (${before[BITE]})`);
    const tasksOf = async id => ((await api("diagnosticScan", { checks: ["data-fixes"] }))["data-fixes"] ?? []).filter(t => t.root?.uuid === `Actor.${id}`);
    const listed = await tasksOf(old);
    ctx.expect(listed.length === 1, `3. the diagnostic lists it once (${listed.map(t => t.text).join(" | ")})`);
    ctx.expect(!(await tasksOf(hand)).length, "3. the creature whose reach was typed by hand is not listed");
    const repaired = await api("diagnosticRepair", { checks: ["data-fixes"], roots: [`Actor.${old}`] });
    const backup = repaired?.backup?.uuid ?? repaired?.backup ?? null;
    if ( typeof backup === "string" ) ctx.restore(() => api("diagnosticForget", { uuids: [backup], dropPack: true, actors: [] }));
    await pause(1500);
    r = await read(old);
    ctx.expect(r[BITE] === 10, `3. repaired: 10 ft (${r[BITE]})`);
    ctx.expect(JSON.stringify({ ...r, [BITE]: null }) === JSON.stringify(before), `3. nothing else changed on its attacks (${JSON.stringify(r)})`);
    ctx.expect(!(await tasksOf(old)).length, "3. nothing left to fix");
    ctx.expect(Math.abs((await read(hand))[BITE]) !== 10, "3. the reach typed by hand is still there");

    // 4. A wrong reach.
    const TENTACLE = "mmTentacle000000";
    const kraken = await read(await make(MM("mmKraken00000000")));
    ctx.expect(kraken[TENTACLE] === 30, `4. Kraken, Tentacle: 30 ft (${kraken[TENTACLE]})`);
    const krakenHand = await make(MM("mmKraken00000000"), TENTACLE, 25);
    ctx.expect((await read(krakenHand))[TENTACLE] === 25, "4. a Kraken whose Tentacle was typed at 25 keeps it");
    await api("setting", { key: "dataFixes", value: false });
    const krakenOld = await make(MM("mmKraken00000000"));
    await api("setting", { key: "dataFixes", value: true });
    ctx.expect((await read(krakenOld))[TENTACLE] === 10, "4. setting off at creation: the wrong reach stays");
    ctx.expect(!(await tasksOf(krakenHand)).length, "4. the reach typed by hand is not listed by the diagnostic");
    const second = await api("diagnosticRepair", { checks: ["data-fixes"], roots: [`Actor.${krakenOld}`] });
    const backup2 = second?.backup?.uuid ?? second?.backup ?? null;
    if ( typeof backup2 === "string" ) ctx.restore(() => api("diagnosticForget", { uuids: [backup2], dropPack: true, actors: [] }));
    await pause(1500);
    ctx.expect((await read(krakenOld))[TENTACLE] === 30, "4. repaired by the diagnostic: 30 ft");
    ctx.expect(!(await tasksOf(krakenOld)).length, "4. nothing left to fix");

    // 5. The compendium.
    const pack = await script(`const d = await fromUuid(args.uuid); return d.items.get(args.i)._source.system.range.reach ?? null;`, { uuid: MM("mmPitFiend000000"), i: BITE });
    ctx.expect(pack === null, `5. the compendium is left as it is (${pack})`);
  }
};
