/**
 * Negative Energy Flood (issue #333): the spell has one activity for a target that is not Undead (a Constitution save, necrotic
 * damage) and one for a target that is (Temporary Hit Points). The entry leaves the other kind of creature unaffected by each
 * (`targets.unaffectedIf`, told by the activity's type). Arène de test, Magicien, Zombi (Undead), Guerrier (Humanoid).
 * The spell is built here with the shape D&D Beyond Importer gives it (Xanathar's copy: identifier `negative-energy-flood`, activities
 * `saveNegaEnerFloo` and `addUndeadTarget1`, none of the ids of the Arcana Unleashed item), so no premium module is needed and the
 * rule is shown to hold on a copy whose ids the entry does not know:
 *  1. the save activity on the Zombi: unaffected, no save, no damage;
 *  2. the save activity on the Guerrier: a save, necrotic damage;
 *  3. the heal activity on the Guerrier: unaffected, no Temporary Hit Points;
 *  4. the heal activity on the Zombi: Temporary Hit Points.
 * Then, when `dnd-arcana-unleashed` is active (`ACTIVER=dnd-arcana-unleashed`), the same four checks on the official item lent from
 * the module's spells pack (its own activity ids).
 * Restores the items, Hit Points and Temporary Hit Points.
 */
import { aun, available } from "../lib/arcana.mjs";

const IDENTIFIER = "negative-energy-flood";
const OFFICIAL = { uuid: aun("spells", "aunNegativeEne16"), save: "d8FRQC8HzbZjrnWa", heal: "2hLBV02f8tkqdeXS" };
const SAVE = "saveNegaEnerFloo";
const HEAL = "addUndeadTarget1";
// Name as a constant: the bench and the reference take the first two-space indented "name:" as the scenario's title.
const ITEM_NAME = "Negative Energy Flood";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

/** The importer's item: a 5th-level spell, a save activity (5d12 necrotic, half on a success) and a heal activity (5d12 temphp). */
const SETUP = `
const actor = canvas.tokens.get(args.token).actor;
const had = actor.items.filter(i => i.system?.identifier === args.identifier).map(i => i.toObject());
if ( had.length ) await actor.deleteEmbeddedDocuments("Item", had.map(i => i._id));
const base = { activation: { type: "action" }, range: { units: "self" } };
const [item] = await actor.createEmbeddedDocuments("Item", [{ name: args.name, type: "spell", img: "icons/magic/unholy/beam-impact-purple.webp",
  flags: { ddbimporter: { dndbeyond: {}, is2014: true, is2024: false } },
  system: { identifier: args.identifier, level: 5, school: "nec", method: "spell", prepared: 2,
    description: { value: "<p>A save and necrotic damage for a target that is not Undead; Temporary Hit Points for one that is.</p>" },
    activation: { type: "action", value: 1 }, range: { value: "60", units: "ft" }, duration: { units: "inst" },
    target: { affects: { count: "1", type: "creature" } },
    activities: {
      [args.save]: { ...base, _id: args.save, type: "save", name: "Living Target", save: { ability: ["con"], dc: { calculation: "spellcasting" } },
        damage: { onSave: "half", parts: [{ number: 5, denomination: 12, types: ["necrotic"] }] } },
      [args.heal]: { ...base, _id: args.heal, type: "heal", name: "Undead Target", healing: { number: 5, denomination: 12, types: ["temphp"] },
        target: { affects: { type: "creature" }, override: true } } } } }]);
return { itemId: item.id, types: Object.fromEntries(item.system.activities.map(a => [a.id, a.type])), had };
`;
const CLEANUP = `
const actor = canvas.tokens.get(args.token)?.actor;
if ( !actor ) return false;
const ids = actor.items.filter(i => i.system?.identifier === args.identifier).map(i => i.id);
if ( ids.length ) await actor.deleteEmbeddedDocuments("Item", ids);
if ( args.had?.length ) await actor.createEmbeddedDocuments("Item", args.had, { keepId: true });
return true;
`;

export default {
  name: "Negative Energy Flood — the save spares an Undead, the Temporary Hit Points anything else (importer-shaped item)",

  async run(ctx) {
    const { tokens } = await ctx.scene();
    const names = ["Magicien", "Zombi", "Guerrier"];
    if ( !names.every(n => tokens.some(t => t.name === n)) ) { ctx.log(`${names.join(", ")} required: not applicable`); return; }
    const [mage, zombi, fighter] = await Promise.all(names.map(n => ctx.token(n)));
    const script = (code, args) => ctx.call("run-script", { code, args }).then(r => r?.result);
    const tempOf = async t => Number(await script(`return canvas.tokens.get(args.t)?.actor?.system?.attributes?.hp?.temp ?? 0;`, { t: t.id })) || 0;
    const setTemp = (t, value) => script(`await canvas.tokens.get(args.t)?.actor?.update({ "system.attributes.hp.temp": args.value }); return true;`, { t: t.id, value });
    const typeOf = t => script(`return canvas.tokens.get(args.t)?.actor?.system?.details?.type?.value ?? null;`, { t: t.id });
    let had = [];
    ctx.restore(() => script(CLEANUP, { token: mage.id, identifier: IDENTIFIER, had }).catch(() => {}));
    for ( const t of [zombi, fighter] ) {
      const hp = await ctx.hp(t), temp = await tempOf(t);
      ctx.restore(async () => { await ctx.setHp(t, hp).catch(() => {}); await setTemp(t, temp).catch(() => {}); });
      await setTemp(t, 0);
    }
    const types = { zombi: await typeOf(zombi), fighter: await typeOf(fighter) };
    if ( !ctx.expect((types.zombi === "undead") && (types.fighter !== "undead"), `the Zombi is Undead, the Guerrier is not (${JSON.stringify(types)})`) ) return;

    const made = await script(SETUP, { token: mage.id, identifier: IDENTIFIER, save: SAVE, heal: HEAL, name: ITEM_NAME });
    had = made?.had ?? [];
    ctx.log(`importer-shaped item: ${JSON.stringify({ itemId: made?.itemId, types: made?.types })}`);
    if ( !ctx.expect((made?.types?.[SAVE] === "save") && (made?.types?.[HEAL] === "heal"), "the item has the importer's two activities, a save and a heal") ) return;
    await pause(2000);

    /** One use of an activity on one token: the card's roll is clicked when the resolution waits for it. Returns the target's line. */
    const once = async (itemId, activityId, target) => {
      const used = await ctx.use({ tokenId: mage.id, itemId, activityId, targetTokenIds: [target.id], consume: false });
      if ( !used?.usageMessageId ) throw new Error(`use of ${activityId} refused (${used?.reason ?? used?.error ?? "no usage message"})`);
      let first = null;
      for ( let i = 0; (i < 8) && !first; i++ ) { first = await ctx.resolution(used.usageMessageId); if ( !first ) await pause(500); }
      if ( /^awaiting/.test(first?.step ?? "") ) await ctx.engine("rollCard", { messageId: used.usageMessageId }).catch(() => null);
      const resolution = await ctx.settle(used.usageMessageId, { timeoutMs: 45000 });
      await pause(2500);
      return (resolution?.targets ?? []).find(x => String(x?.token ?? "").endsWith(`.Token.${target.id}`)) ?? null;
    };
    const line = r => JSON.stringify({ unaffected: r?.unaffected ?? null, save: r?.save?.total ?? null, outcome: r?.outcome ?? null });

    /** The four checks on one copy of the spell (`tag`: which copy); Hit Points and Temporary Hit Points put back after. */
    const play = async (tag, itemId, save, heal) => {
      for ( const t of [zombi, fighter] ) await setTemp(t, 0);
      const zHp = await ctx.hp(zombi), fHp = await ctx.hp(fighter);
      const r1 = await once(itemId, save, zombi);
      ctx.expect(!!r1?.unaffected && ((await ctx.hp(zombi)) === zHp), `${tag} 1. save activity on the Zombi: unaffected, no damage (${line(r1)})`);
      const r2 = await once(itemId, save, fighter);
      ctx.expect(!!r2 && !r2.unaffected && ((await ctx.hp(fighter)) < fHp), `${tag} 2. save activity on the Guerrier: a save and necrotic damage (${line(r2)}, HP ${fHp} → ${await ctx.hp(fighter)})`);
      const r3 = await once(itemId, heal, fighter);
      ctx.expect(!!r3?.unaffected && ((await tempOf(fighter)) === 0), `${tag} 3. heal activity on the Guerrier: unaffected, no Temporary Hit Points (${line(r3)})`);
      const r4 = await once(itemId, heal, zombi);
      const temp = await tempOf(zombi);
      ctx.expect(!!r4 && !r4.unaffected && (temp > 0), `${tag} 4. heal activity on the Zombi: Temporary Hit Points (${line(r4)}, temp ${temp})`);
      await ctx.setHp(zombi, zHp);
      await ctx.setHp(fighter, fHp);
      for ( const t of [zombi, fighter] ) await setTemp(t, 0);
    };

    await play("[importer]", made.itemId, SAVE, HEAL);

    // The official item: the importer's copy removed first (same identifier), the module's spell lent by its uuid.
    if ( !(await available(ctx)) ) { ctx.log("dnd-arcana-unleashed inactive: official item not played (ACTIVER=dnd-arcana-unleashed)"); return; }
    await script(CLEANUP, { token: mage.id, identifier: IDENTIFIER, had });
    const officialId = await ctx.ensureItem(mage, OFFICIAL.uuid, { byUuid: true });
    await pause(2000);
    await play("[Arcana Unleashed]", officialId, OFFICIAL.save, OFFICIAL.heal);
  }
};
