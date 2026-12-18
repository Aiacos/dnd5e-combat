/**
 * Heroes of Faerun F2, step 1: the « magic evasion » brick (`magicEvasion`, Circle of Power today, Elusion next). Played in the
 * « Arène des sorts » with Circle of Power's effect on the Cible and a Fireball (Dexterity save, half on a success):
 *  - a SUCCESSFUL save against the magic: no damage at all;
 *  - a FAILED save: the whole damage (the defect of lot F2: the brick halved a failure like true Evasion does);
 *  - the contrary: without the effect, a successful save still takes half.
 * The save die is forced (`rigD20`), and retried while chance (a bonus, Advantage from the effect) gives the other outcome.
 */
import { ARENE_SORTS } from "../lib/stages.mjs";

const PHB = id => `Compendium.dnd-players-handbook.spells.Item.${id}`;
const pause = ms => new Promise(r => setTimeout(r, ms));

export default {
  name: "faerun F2 — magic evasion: a failed save is not halved (Circle of Power)",
  scene: ARENE_SORTS.name,

  async run(ctx) {
    const caster = await ctx.token("Lanceur");
    const target = await ctx.token("Cible");
    const circleId = await ctx.ensureItem(caster, PHB("phbsplCircleofPo"));
    await ctx.ensureItem(caster, PHB("phbsplFireball00"));
    ctx.restore(() => ctx.removeEffectsFrom(target, "circle-of-power"));
    const grid = await ctx.gridSize();

    const placeEffect = async () => {
      const circle = ((await ctx.call("get-actor", { actorId: caster.actorId })).items ?? []).find(i => i._id === circleId);
      const remote = Object.values(circle?.system?.activities ?? {}).flatMap(a => (a.behaviors ?? []).flatMap(b => b.config?.effects ?? []))
        .find(u => /ActiveEffect/.test(u ?? ""));
      if ( (circle?.effects ?? []).some(e => e._id === "WuYsg2mftQltuDIK") || !remote ) {
        await ctx.engine("placeItemEffect", { tokenId: target.id, casterId: caster.id, itemId: circleId, effectId: "WuYsg2mftQltuDIK" });
      } else {
        await ctx.engine("placeItemEffect", { tokenId: target.id, casterId: caster.id, itemId: circleId, uuid: remote });
      }
    };

    /** One Fireball on the Cible until its save ends as wanted (`success`); returns the damage rolled and the damage applied. */
    const fireball = async success => {
      for ( let i = 0; i < 12; i++ ) {
        const p = await ctx.position(target);
        const before = await ctx.hp(target);
        await ctx.engine("rigD20", { face: success ? 20 : 1, count: 1 });
        const u = await ctx.use({ tokenId: caster.id, identifier: "fireball", activityType: "save", area: { shape: "circle", x: p.x + grid / 2, y: p.y + grid / 2, radius: grid / 2 } });
        const r = await ctx.settle(u.usageMessageId, { timeoutMs: 45000 }).catch(() => null);
        const t = r?.targets?.find(x => x.name === "Cible");
        await pause(1200);
        const damage = (await ctx.messagesSince(u.usageMessageId)).find(m => m.type === "damage");
        const rolled = (damage?.rolls ?? []).reduce((sum, roll) => sum + (roll.total ?? 0), 0);
        const lost = before - (await ctx.hp(target));
        await ctx.setHp(target, before);
        if ( t?.save && (t.save.success === success) ) return { rolled, applied: t.damage?.applied ?? lost, lost, save: t.save };
      }
      return null;
    };

    await placeEffect();
    const ok = await fireball(true);
    ctx.log(`success: ${JSON.stringify(ok)}`);
    ctx.expect(!!ok && (ok.applied === 0) && (ok.lost === 0), `Circle of Power: a successful save against the Fireball takes no damage (${ok?.rolled} rolled, ${ok?.applied} applied)`);
    const ko = await fireball(false);
    ctx.log(`failure: ${JSON.stringify(ko)}`);
    ctx.expect(!!ko && (ko.rolled > 0) && (ko.applied === ko.rolled), `Circle of Power: a FAILED save takes the whole damage, not half (${ko?.rolled} rolled, ${ko?.applied} applied)`);

    // The contrary: the effect gone, a successful save takes half (the ordinary rule).
    await ctx.removeEffectsFrom(target, "circle-of-power");
    await pause(800);
    const plain = await fireball(true);
    ctx.log(`without the effect: ${JSON.stringify(plain)}`);
    ctx.expect(!!plain && (plain.applied === Math.floor(plain.rolled / 2)), `without the effect, a successful save takes half (${plain?.rolled} rolled, ${plain?.applied} applied)`);
  }
};
