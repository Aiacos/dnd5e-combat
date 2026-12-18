/**
 * Heroes of Faerun F5, brick 2 — Spellfire Spark (`spellfire-spark`), Magic Absorption: once per turn, damage from a spell or a magical
 * effect is reduced by 1d4, with no window and no Reaction, not while Incapacitated. « Arène des sorts », in combat; the Cible carries
 * the feat, the Lanceur throws at it (save dice forced to fail, no half damage):
 *  1. a Fireball (spell): 1 to 4 taken off, the die rolled in clear, no Reaction spent;
 *  2. a second Fireball in the same turn: nothing taken off (once per turn);
 *  3. next turn, a feature with no spell and no magic property: nothing taken off;
 *  4. same turn, the Cible Stunned, a Fireball: nothing taken off;
 *  5. same turn, Stunned removed, a feature with the Magical property: 1 to 4 taken off (the earlier throws did not spend the turn).
 * Puts back: combat, Hit Points, status, lent and created items.
 */
import { ARENE_SORTS } from "../lib/stages.mjs";
import { lend } from "../lib/arcana.mjs";

const HOF = id => `Compendium.dnd-heroes-faerun.options.Item.${id}`;
const PHB = id => `Compendium.dnd-players-handbook.spells.Item.${id}`;
const pause = ms => new Promise(r => setTimeout(r, ms));

/** A save feature of the Lanceur: 2d6 fire, Dexterity save DC 15, nothing on a success; `magical`: the Magical property. */
const blastCode = `
  const actor = canvas.tokens.get(args.tokenId).actor;
  const id = args.activity;
  const [item] = await actor.createEmbeddedDocuments("Item", [{ name: args.name, type: "feat",
    system: { identifier: args.identifier, properties: args.magical ? ["mgc"] : [], activities: { [id]: { _id: id, type: "save",
      activation: { type: "action", value: 1 }, range: { units: "self" },
      target: { template: { type: "sphere", size: "5", units: "ft" }, affects: { type: "creature", choice: false } },
      save: { ability: ["dex"], dc: { calculation: "", formula: "15" } },
      damage: { onSave: "none", parts: [{ number: 2, denomination: 6, types: ["fire"] }] } } } } }]);
  return item.id;`;

export default {
  name: "faerun F5 — Spellfire Spark: 1d4 off magical damage, once per turn, not while Incapacitated, no Reaction",
  scene: ARENE_SORTS.name,

  async run(ctx) {
    const present = (await ctx.call("run-script", { code: `return !!game.packs.get("dnd-heroes-faerun.options");` }))?.result;
    if ( !present ) { ctx.log("dnd-heroes-faerun absent: not applicable"); return; }
    const caster = await ctx.token("Lanceur");
    const target = await ctx.token("Cible");
    const hp0 = await ctx.hp(target);
    ctx.restore(() => ctx.setHp(target, hp0));
    ctx.restore(() => ctx.call("set-status", { tokenId: target.id, statusId: "stunned", active: false }).catch(() => {}));
    ctx.restore(async () => { if ( ctx.ownCombat ) { await ctx.call("end-combat", { combatId: ctx.ownCombat }).catch(() => {}); ctx.ownCombat = null; } });
    const grid = await ctx.gridSize();
    await ctx.ensureItem(caster, PHB("phbsplFireball00"));
    await lend(ctx, target, HOF("hofSpellfireSpar"));
    const created = [];
    for ( const [name, identifier, magical, activity] of [["Plain Blast", "plain-blast", false, "faerunPlainBlast"],
      ["Magic Blast", "magic-blast", true, "faerunMagicBlast"]] ) {
      const id = (await ctx.call("run-script", { waitMs: 15000, args: { tokenId: caster.id, name, identifier, magical, activity }, code: blastCode }))?.result;
      if ( id ) created.push(id);
    }
    ctx.restore(() => ctx.call("run-script", { args: { tokenId: caster.id, ids: created },
      code: `await canvas.tokens.get(args.tokenId)?.actor?.deleteEmbeddedDocuments("Item", args.ids);` }).catch(() => {}));
    if ( !ctx.expect(created.length === 2, "two test features were created on the Lanceur") ) return;

    await ctx.startCombat([caster, target]);
    await pause(1500);
    const reactionLeft = async () => (await ctx.engine("budget", { tokenId: target.id }).catch(() => null))?.reaction ?? null;

    const sparkLines = async () => (await ctx.engineLog()).filter(l => /Spellfire Spark takes/.test(l)).length;
    const area = async () => { const p = await ctx.position(target); return { shape: "circle", x: p.x + grid / 2, y: p.y + grid / 2, radius: grid / 2 }; };
    /** One throw at the Cible, its save forced to fail: what was rolled, what was lost, and the engine's lines about the Spark. */
    const throwAt = async identifier => {
      await ctx.setHp(target, 200);
      const before = await ctx.hp(target);
      await ctx.engine("rigD20", { face: 1, count: 2 });
      const u = await ctx.use({ tokenId: caster.id, identifier, activityType: "save", consume: false, area: await area() });
      await ctx.settle(u.usageMessageId, { timeoutMs: 45000 }).catch(() => null);
      await pause(1500);
      const damage = (await ctx.messagesSince(u.usageMessageId)).find(m => m.type === "damage");
      const rolled = (damage?.rolls ?? []).reduce((sum, roll) => sum + (roll.total ?? 0), 0);
      const lost = before - (await ctx.hp(target));
      return { rolled, lost, cut: rolled - lost, spark: await sparkLines() };
    };

    // 1. A spell: reduced by 1 to 4.
    let n0 = await sparkLines();
    let r = await throwAt("fireball");
    ctx.expect(r.rolled > 0 && r.cut >= 1 && r.cut <= 4 && r.spark === n0 + 1, `Fireball: 1d4 taken off (${r.rolled} rolled, ${r.lost} lost)`);
    const left = await reactionLeft();
    ctx.expect(left !== 0, `no Reaction spent by the Spark (${left})`);
    // 2. Same turn: once per turn.
    n0 = await sparkLines();
    r = await throwAt("fireball");
    ctx.expect(r.rolled > 0 && r.cut === 0 && r.spark === n0, `second Fireball in the same turn: nothing taken off (${r.rolled} rolled, ${r.lost} lost)`);
    // 3. Next turn: a non-magical feature.
    await ctx.nextTurn();
    await pause(1500);
    n0 = await sparkLines();
    r = await throwAt("plain-blast");
    ctx.expect(r.rolled > 0 && r.cut === 0 && r.spark === n0, `non-magical feature: nothing taken off (${r.rolled} rolled, ${r.lost} lost)`);
    // 4. Stunned: nothing.
    await ctx.call("set-status", { tokenId: target.id, statusId: "stunned", active: true });
    await pause(800);
    n0 = await sparkLines();
    r = await throwAt("fireball");
    ctx.expect(r.rolled > 0 && r.cut === 0 && r.spark === n0, `Stunned: nothing taken off (${r.rolled} rolled, ${r.lost} lost)`);
    // 5. Stunned removed: a Magical feature, still this turn's first reduction.
    await ctx.call("set-status", { tokenId: target.id, statusId: "stunned", active: false });
    await pause(800);
    n0 = await sparkLines();
    r = await throwAt("magic-blast");
    ctx.expect(r.rolled > 0 && r.cut >= 1 && r.cut <= 4 && r.spark === n0 + 1, `Magical feature: 1d4 taken off (${r.rolled} rolled, ${r.lost} lost)`);
  }
};
