/**
 * Issue #441 (PR #448): a size limit written mid-sentence is read by `sizeGateOf` (core/monsters/riders.mjs `TARGET_CLAUSE`).
 * The "Warp" action of the Cthulhu creature of the Ravenloft premium module writes it after the damage, ", and if the target is
 * a Large or smaller creature, it has the Prone condition", not as a sentence of its own. Real installed item, borrowed by
 * identifier (`warp`) from the creature cast on the scene; nothing of its text is copied here.
 *  1. Warp's plan carries the size gate `{ "target.sizeAtMost": "lg" }` on its effect.
 *  2. Against a Large target (an Ogre) a failed save leaves it Prone.
 *  3. Against the same target made Gargantuan (its actor's size is changed, restored at the end) the gate holds: no Prone.
 * Saves are random: the Warp is replayed until the target fails its save (20 tries at most).
 */
const CTHULHU = "Compendium.dnd-ravenloft-horrors-within.actors.Actor.rhwCthulhu000000";
const sleep = ms => new Promise(r => setTimeout(r, ms));

export default {
  name: "issue #441 — size limit written mid-sentence: Warp's Prone applies to a Large target, not to a Gargantuan one",

  async run(ctx) {
    const cast = await ctx.cast({ "Abomination": CTHULHU, "Ogre": "mmOgre0000000000" }, { near: "Zombi" });
    if ( !cast.Abomination || !cast.Ogre ) { ctx.log("Ravenloft or Monster Manual sheet missing: not applicable"); return; }
    const caster = await ctx.token("Abomination");
    const ogre = await ctx.token("Ogre");
    const warp = await ctx.itemId(caster.id, "warp");
    const grid = await ctx.gridSize();
    const at = await ctx.position(ogre);
    await ctx.call("move-token", { tokenId: caster.id, x: at.x - 8 * grid, y: at.y, elevation: at.elevation });
    ctx.restore(() => ctx.removeStatusEffects(ogre, "prone"));
    await sleep(800);

    const prone = async () => (await ctx.effects(ogre)).some(e => !e.disabled && (e.statuses ?? []).includes("prone"));
    const play = async () => {
      let last = null;
      for ( let i = 0; i < 20; i++ ) {
        await ctx.removeStatusEffects(ogre, "prone");
        await ctx.setHp(ogre, 200);
        const box = await ctx.box(ogre);
        const used = await ctx.use({ tokenId: caster.id, itemId: warp, activityType: "save", targetTokenIds: [ogre.id],
          area: { shape: "circle", x: box.x + box.width / 2, y: box.y + box.height / 2, radius: grid / 2 } });
        last = await ctx.settle(used.usageMessageId).catch(() => null);
        const t = last?.targets?.find(x => x.token?.endsWith(ogre.id) || (x.name === "Ogre"));
        await sleep(800);
        if ( t && (t.save?.success === false) ) return { r: last, failed: true };
      }
      return { r: last, failed: false };
    };
    const gateOf = r => { const gate = r?.plan?.effects?.find(e => e.if)?.if ?? null; return (typeof gate === "string") ? gate : JSON.stringify(gate); };

    // 1 and 2. Large target.
    const large = await play();
    ctx.expect(/"target\.sizeAtMost":"lg"/.test(gateOf(large.r)), `Warp's plan carries the size gate "Large or smaller" (${gateOf(large.r)})`);
    if ( ctx.expect(large.failed, "the Ogre (Large) fails its save within 20 tries") ) ctx.expect(await prone(), "Large target, failed save: Prone applies");

    // 3. The same target, Gargantuan.
    const size0 = (await ctx.call("get-actor", { actorId: ogre.actorId }))?.system?.traits?.size ?? "lg";
    ctx.restore(() => ctx.call("update-actor", { actorId: ogre.actorId, actorData: { "system.traits.size": size0 } }).catch(() => {}));
    await ctx.call("update-actor", { actorId: ogre.actorId, actorData: { "system.traits.size": "grg" } });
    await sleep(500);
    const huge = await play();
    if ( ctx.expect(huge.failed, "the Gargantuan target fails its save within 20 tries") ) ctx.expect(!(await prone()), "Gargantuan target, failed save: no Prone");
  }
};
