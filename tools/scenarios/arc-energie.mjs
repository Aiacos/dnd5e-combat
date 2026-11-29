/**
 * `hitInstead`, Energy Bow (SRD 5.2), Arrow of Restraint: "Whenever you make a ranged attack with this weapon against a creature,
 * you can choose to restrain the target instead of dealing damage. If the arrow hits, the target must succeed on a DC 15 Strength
 * saving throw or have the Restrained condition for 1 minute." Spell Arena (Lanceur shoots Cible). The Energy Bow is placed on a
 * Longbow lent to the caster; the choice is given in advance (`usageConfig["dnd5e-combat"].hitInstead`), as the window would give it.
 *  1. Arrow of Restraint, the target at AC 5: the arrow hits — no damage roll, no Hit Points lost, the sibling save is played;
 *     Restrained if and only if the save failed.
 *  2. Arrow of Restraint, the target at AC 30: the arrow misses — no save, no effect, no Hit Points lost.
 *  3. Damage chosen, the target at AC 5: the attack as it always was — a damage roll, Hit Points lost, no save.
 * A natural 1 or 20 goes against the Armor Class set: such a shot is taken again (five at most per case).
 */
import { ARENE_SORTS } from "../lib/stages.mjs";

const MODULE_ID = "dnd5e-combat";
const SRD = "Compendium.dnd5e.equipment24.Item.";
const ENCHANT = "chvrwNIzOx8rq5fE";
const RESTRAINED = /Restrained|Entravé|Trattenuto|Impedido/i;
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  name: "arc-energie — Energy Bow: Arrow of Restraint instead of the damage, chosen before the attack roll",
  scene: ARENE_SORTS.name,

  async run(ctx) {
    const { tokens } = await ctx.scene();
    if ( !["Lanceur", "Cible"].every(n => tokens.some(t => t.name === n)) ) { ctx.log("Lanceur or Cible missing: not applicable"); return; }
    const archer = await ctx.token("Lanceur");
    const target = await ctx.token("Cible");
    const hp0 = await ctx.hp(target);
    ctx.restore(() => ctx.setHp(target, hp0));
    ctx.restore(() => ctx.removeEffectsNamed(target, RESTRAINED));
    // The target's Armor Class decides the attack: forced on its actor (a linked token) or on the token's delta. dnd5e 6.1 forces
    // it with `ac.override`, dnd5e 6.0 with the "flat" calculation.
    const { data: tdata } = await ctx.call("get-scene-object", { type: "Token", objectId: target.id });
    const linked = tdata.actorLink === true;
    const ac0 = (await ctx.call("get-actor", { actorId: tdata.actorId })).system?.attributes?.ac ?? {};
    const forced = flat => ("calc" in ac0) ? { calc: "flat", flat } : { override: flat };
    const writeAc = values => {
      const data = Object.fromEntries(Object.entries(values).map(([k, v]) => [`${linked ? "" : "delta."}system.attributes.ac.${k}`, v]));
      return linked ? ctx.call("update-actor", { actorId: tdata.actorId, actorData: data })
        : ctx.call("update-scene-object", { type: "Token", objectId: target.id, data });
    };
    const back = Object.fromEntries(Object.keys(forced(0)).map(k => [k, ac0[k] ?? null]));
    ctx.restore(() => writeAc(back).catch(() => {}));
    const armor = flat => writeAc(forced(flat));

    const source = await ctx.ensureItem(archer, `${SRD}dmgEnergyBow0000`, { ready: true });
    const bow = await ctx.ensureItem(archer, `${SRD}phbwepLongbow000`, { ready: true });
    const done = await ctx.engine("enchant", { tokenId: archer.id, itemId: source, activityId: ENCHANT, targetItemId: bow })
      .catch(err => ({ error: err.message }));
    ctx.expect(!!done?.effectId, `the Energy Bow is placed on the Longbow (${done?.error ?? "ok"})`);
    if ( !done?.effectId ) return;
    await pause(800);

    const restrained = async () => (await ctx.effects(target)).filter(e => RESTRAINED.test(e.name ?? "")).length;
    /** One shot with the choice given in advance; what the engine resolved, and what it changed on the target. */
    const shoot = async choice => {
      await ctx.removeEffectsNamed(target, RESTRAINED);
      await ctx.setHp(target, hp0);
      const before = await ctx.hp(target);
      const use = await ctx.use({ tokenId: archer.id, itemId: bow, activityType: "attack", targetTokenIds: [target.id],
        usageConfig: { [MODULE_ID]: { hitInstead: choice } } });
      const r = use.usageMessageId ? await ctx.settle(use.usageMessageId).catch(() => null) : null;
      await pause(1500);
      const t = (r?.targets ?? []).find(x => x.token?.endsWith(target.id)) ?? r?.targets?.[0] ?? null;
      return { hit: t?.hit ?? null, save: t?.save ?? null, damageRoll: r?.damageRoll ?? null, lost: before - (await ctx.hp(target)),
        restrained: await restrained(), step: r?.step ?? null };
    };
    /** Shoots until the attack does what the Armor Class set asks for (a natural 1 or 20 goes against it). */
    const until = async (choice, wantHit) => {
      let shot = null;
      for ( let n = 0; n < 5; n++ ) { shot = await shoot(choice); if ( shot.hit === wantHit ) break; }
      return shot;
    };

    // 1. The arrow, and it hits.
    await armor(5);
    let s = await until("instead", true);
    ctx.log(`arrow, AC 5: ${JSON.stringify(s)}`);
    ctx.expect(s.hit === true, "1. Arrow of Restraint at AC 5: the arrow hits");
    ctx.expect(!s.damageRoll && (s.lost === 0), `1. no damage roll and no Hit Points lost (lost ${s.lost})`);
    ctx.expect(!!s.save, "1. the sibling save is played against the target");
    ctx.expect((s.restrained > 0) === (s.save?.success === false), `1. Restrained if and only if the save failed (${s.restrained}, save ${s.save?.success})`);

    // 2. The arrow, and it misses.
    await armor(30);
    s = await until("instead", false);
    ctx.log(`arrow, AC 30: ${JSON.stringify(s)}`);
    ctx.expect(s.hit === false, "2. Arrow of Restraint at AC 30: the arrow misses");
    ctx.expect(!s.save && !s.damageRoll && (s.lost === 0) && (s.restrained === 0), "2. nothing: no save, no damage, no effect");

    // 3. The damage.
    await armor(5);
    s = await until("damage", true);
    ctx.log(`damage, AC 5: ${JSON.stringify(s)}`);
    ctx.expect(s.hit === true, "3. damage chosen at AC 5: the attack hits");
    ctx.expect(!!s.damageRoll && (s.lost > 0), `3. a damage roll and Hit Points lost (lost ${s.lost})`);
    ctx.expect(!s.save && (s.restrained === 0), "3. no save and no Restrained");
  }
};
