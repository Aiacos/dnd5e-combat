/**
 * Heroes of Faerun F2, Elusion (`elusion`): the caster-side effect gives Advantage on saves against spells and magical effects, and
 * the « magic evasion » (a success against a half-damage effect takes none, a failure takes it whole). « Arène des sorts »: the Cible
 * casts Elusion on itself, the Lanceur throws a Fireball (Dexterity save, half on a success) at it. The save dice are forced.
 *  1. the effect is on the Cible, active;
 *  2. Advantage: dice [1, 20] — with the effect the 20 counts (success), without it the 1 does (failure);
 *  3. success against the Fireball: no damage; failure: the whole damage;
 *  4. a NON-magical save (a feature with no spell and no magic property, same dice [1, 20]): no Advantage, the 1 counts (failure).
 * Puts back: Hit Points, effects, lent items.
 */
import { ARENE_SORTS } from "../lib/stages.mjs";
import { lend } from "../lib/arcana.mjs";

const HOF = id => `Compendium.dnd-heroes-faerun.options.Item.${id}`;
const PHB = id => `Compendium.dnd-players-handbook.spells.Item.${id}`;
const pause = ms => new Promise(r => setTimeout(r, ms));

export default {
  name: "faerun F2 — Elusion: Advantage against magic only, success takes nothing, failure takes everything",
  scene: ARENE_SORTS.name,

  async run(ctx) {
    const present = (await ctx.call("run-script", { code: `return !!game.packs.get("dnd-heroes-faerun.options");` }))?.result;
    if ( !present ) { ctx.log("dnd-heroes-faerun absent: not applicable"); return; }
    const caster = await ctx.token("Lanceur");
    const target = await ctx.token("Cible");
    const hp0 = await ctx.hp(target);
    ctx.restore(() => ctx.setHp(target, hp0));
    ctx.restore(() => ctx.removeEffectsFrom(target, "elusion"));
    const grid = await ctx.gridSize();
    await ctx.ensureItem(caster, PHB("phbsplFireball00"));
    const elusion = (await lend(ctx, target, HOF("hofElminstersElu"))).itemId;
    const plain = (await ctx.call("run-script", { waitMs: 15000, args: { tokenId: caster.id }, code: `
      const actor = canvas.tokens.get(args.tokenId).actor;
      const id = "faerunPlainBlast";
      const [item] = await actor.createEmbeddedDocuments("Item", [{ name: "Plain Blast", type: "feat",
        system: { identifier: "plain-blast", activities: { [id]: { _id: id, type: "save", activation: { type: "action", value: 1 },
          range: { units: "self" }, target: { template: { type: "sphere", size: "5", units: "ft" }, affects: { type: "creature", choice: false } },
          save: { ability: ["dex"], dc: { calculation: "", formula: "15" } },
          damage: { onSave: "half", parts: [{ number: 4, denomination: 6, types: ["fire"] }] } } } } }]);
      return item.id;` }))?.result;
    ctx.restore(() => ctx.call("run-script", { args: { tokenId: caster.id, id: plain }, code: `await canvas.tokens.get(args.tokenId)?.actor?.items.get(args.id)?.delete();` }).catch(() => {}));
    if ( !ctx.expect(!!plain, "a non-magical feature was created on the Lanceur") ) return;

    // 1. Elusion cast on the Cible, by the Cible.
    await ctx.use({ tokenId: target.id, itemId: elusion, activityId: "e3dW4uuUjFLZEYpo", consume: false });
    await pause(2500);
    const fx = await ctx.effectsFrom(target, "elusion");
    ctx.expect(fx.length > 0 && fx.some(e => !e.disabled), `Elusion: its effect is on the caster and active (${JSON.stringify(fx.map(e => ({ n: e.effect, d: e.disabled })))})`);

    const area = async () => { const p = await ctx.position(target); return { shape: "circle", x: p.x + grid / 2, y: p.y + grid / 2, radius: grid / 2 }; };
    /** One throw at the Cible with the given dice; `identifier` picks the Fireball or the plain feature. */
    const throwAt = async (identifier, activityType, dice) => {
      const before = await ctx.hp(target);
      await ctx.engine("rigD20", dice);
      const u = await ctx.use({ tokenId: caster.id, identifier, activityType, consume: false, area: await area() });
      const r = await ctx.settle(u.usageMessageId, { timeoutMs: 45000 }).catch(() => null);
      await pause(1200);
      const damage = (await ctx.messagesSince(u.usageMessageId)).find(m => m.type === "damage");
      const rolled = (damage?.rolls ?? []).reduce((sum, roll) => sum + (roll.total ?? 0), 0);
      const lost = before - (await ctx.hp(target));
      await ctx.setHp(target, before);
      return { t: r?.targets?.find(x => x.name === "Cible"), rolled, lost };
    };

    // 2. Advantage against magic.
    let r = await throwAt("fireball", "save", { sequence: [1, 20] });
    ctx.expect(r.t?.save?.success === true, `Advantage against the Fireball: dice [1, 20], the 20 counts (${JSON.stringify(r.t?.save)})`);
    // 3. Success takes nothing; failure takes everything.
    r = await throwAt("fireball", "save", { face: 20, count: 2 });
    ctx.expect(r.t?.save?.success === true && r.lost === 0, `success: no damage (${r.rolled} rolled, ${r.lost} lost)`);
    r = await throwAt("fireball", "save", { face: 1, count: 2 });
    ctx.expect(r.t?.save?.success === false && r.lost === r.rolled && r.rolled > 0, `failure: the whole damage (${r.rolled} rolled, ${r.lost} lost)`);
    // 4. Non-magical: no Advantage.
    r = await throwAt("plain-blast", "save", { sequence: [1, 20] });
    ctx.expect(r.t?.save?.success === false, `no Advantage against a non-magical effect: the 1 counts (${JSON.stringify(r.t?.save)})`);
    // 5. Without the effect: no Advantage against the Fireball either.
    await ctx.removeEffectsFrom(target, "elusion");
    await pause(1000);
    r = await throwAt("fireball", "save", { sequence: [1, 20] });
    ctx.expect(r.t?.save?.success === false, `without the effect, no Advantage: the 1 counts (${JSON.stringify(r.t?.save)})`);
  }
};
