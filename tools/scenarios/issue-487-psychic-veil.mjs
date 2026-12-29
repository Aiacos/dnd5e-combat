/**
 * Core#487 — Psychic Veil (Soulknife 13) in the Arène des sorts, lent to the Lanceur from the Player's Handbook; out of combat. The
 * feature names two endings only: damage dealt to a creature, and a saving throw forced on a creature.
 *  1. A longsword attack that misses the Ennemi au contact (natural 1): the veil stays.
 *  2. The same attack hits it, immune to the damage: nothing dealt, the veil stays.
 *  3. Damage the Lanceur deals to itself: the veil stays.
 *  4. Opposite: the attack hits and wounds: the veil ends.
 *  5. Opposite: a feature that deals damage with no attack roll and no saving throw: the veil ends.
 *  6. Opposite: a feature that only forces a saving throw (no damage in it), made: the veil ends.
 *  7. Opposite: Graze, a miss that wounds: the veil ends.
 *  8. Opposite: the attack wounds an unlinked token (an ordinary monster): the veil ends.
 *  9. Known gap, kept (the feature stays partial): a save activity used on nobody ends the veil too.
 * 10. The feature's own terms: one use spent, Invisible for an hour, a Psionic Energy Die spent to restore the use.
 * 11. Control, unchanged: Invisibility ends on an attack roll, even missed.
 * Put back: the lent items, the unlinked token, the effects, Hit Points, the immunity, the Strength, the world override of the greatsword.
 */
import { ARENE_SORTS } from "../lib/stages.mjs";
import { fixedBlast, script } from "../lib/faerun-f8.mjs";

const PHB = "Compendium.dnd-players-handbook.";
const VEIL_ACTIVITY = "sdpp0DBLyxWJjGO7";
const RESTORE = "bXZep9GyCmbdw7c0";
const POWER = "phbrgePsionicPow";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  name: "Core#487 — Psychic Veil: ends on damage really dealt or a forced save, not on a miss, an immune target or damage to oneself",
  scene: ARENE_SORTS.name,

  async run(ctx) {
    const caster = await ctx.token("Lanceur");
    const foe = await ctx.token("Ennemi au contact");
    const hp = await ctx.hp(foe);
    ctx.restore(() => ctx.setHp(foe, hp));
    ctx.restore(() => ctx.removeEffectsFrom(caster, "psychic-veil"));
    const veil = await ctx.ensureItem(caster, `${PHB}classes.Item.phbrgePsychicVei`);
    const sword = await ctx.ensureItem(caster, `${PHB}equipment.Item.phbwepLongsword0`, { ready: true });
    const blast = await fixedBlast(ctx, caster, "Issue 487 save", [], { dc: 1 });

    const veiled = async () => (await ctx.effectsFrom(caster, "psychic-veil")).length > 0;
    const putOn = async () => {
      await ctx.removeEffectsFrom(caster, "psychic-veil");
      await ctx.setHp(foe, hp);
      const used = await ctx.use({ tokenId: caster.id, itemId: veil, activityId: VEIL_ACTIVITY, consume: false, targetTokenIds: [caster.id] });
      if ( used?.usageMessageId ) await ctx.settle(used.usageMessageId).catch(() => null);
      await pause(1500);
      return ctx.expect(await veiled(), "the Lanceur carries the veil");
    };
    // Invisible: the attack is rolled with Advantage, so two d20s show the wanted face.
    const strike = async (face, itemId=sword) => {
      await ctx.engine("rigD20", { face, count: 2 });
      const used = await ctx.use({ tokenId: caster.id, itemId, activityType: "attack", targetTokenIds: [foe.id] });
      const r = await ctx.settle(used.usageMessageId);
      await pause(2500);
      return { hit: r.targets?.[0]?.hit === true, lost: hp - (await ctx.hp(foe)) };
    };

    /** Uses an item on a token and waits for what it did. Returns the Hit Points lost by the foe and by the Lanceur. */
    const own = await ctx.hp(caster);
    ctx.restore(() => ctx.setHp(caster, own));
    const useOn = async (itemId, target) => {
      await ctx.setHp(caster, own);
      const used = await ctx.use({ tokenId: caster.id, itemId, consume: false, targetTokenIds: [target.id], rollDamage: itemId !== blast });
      const r = await ctx.settle(used.usageMessageId).catch(() => null);
      await pause(2500);
      return { foe: hp - (await ctx.hp(foe)), self: own - (await ctx.hp(caster)), saved: r?.targets?.[0]?.save?.success ?? null };
    };
    const immune = types => script(ctx, `await canvas.tokens.get(args.t).actor.update({ "system.traits.di.value": args.types }); return true;`, { t: foe.id, types });
    const wasImmune = await script(ctx, `return [...canvas.tokens.get(args.t).actor.system._source.traits.di.value];`, { t: foe.id });
    ctx.restore(() => immune(wasImmune));

    if ( !(await putOn()) ) return;
    const miss = await strike(1);
    ctx.expect(!miss.hit && (miss.lost === 0), `the attack misses, no damage (${JSON.stringify(miss)})`);
    ctx.expect(await veiled(), "a missed attack: the veil stays");

    if ( !(await putOn()) ) return;
    await immune(["slashing"]);
    const nothing = await strike(20);
    await immune(wasImmune);
    ctx.expect(nothing.hit && (nothing.lost === 0), `the attack hits an immune creature, nothing dealt (${JSON.stringify(nothing)})`);
    ctx.expect(await veiled(), "a hit that deals nothing: the veil stays");

    const pulse = await script(ctx, `const [item] = await canvas.tokens.get(args.t).actor.createEmbeddedDocuments("Item", [{ name: "Issue 487 damage", type: "feat",
      system: { identifier: "issue-487-damage", activities: { issue487damage00: { _id: "issue487damage00", type: "damage", activation: { type: "action", value: 1 },
        range: { value: 60, units: "ft" }, target: { affects: { type: "creature", count: "1" } },
        damage: { parts: [{ custom: { enabled: true, formula: "6" }, types: ["force"] }] } } } } }]); return item.id;`, { t: caster.id });
    ctx.restore(() => script(ctx, `await canvas.tokens.get(args.t).actor.items.get(args.i)?.delete(); return true;`, { t: caster.id, i: pulse }));

    if ( !(await putOn()) ) return;
    const self = await useOn(pulse, caster);
    ctx.expect((self.self === 6) && (self.foe === 0), `the Lanceur deals 6 damage to itself (${JSON.stringify(self)})`);
    ctx.expect(await veiled(), "damage to oneself: the veil stays");

    if ( !(await putOn()) ) return;
    const hit = await strike(20);
    ctx.expect(hit.hit && (hit.lost > 0), `the attack hits and wounds (${JSON.stringify(hit)})`);
    ctx.expect(!(await veiled()), "opposite: damage dealt by a weapon attack ends the veil");

    if ( !(await putOn()) ) return;
    const other = await useOn(pulse, foe);
    ctx.expect(other.foe === 6, `a feature deals 6 damage with no roll to hit (${JSON.stringify(other)})`);
    ctx.expect(!(await veiled()), "opposite: that damage ends the veil");

    if ( !(await putOn()) ) return;
    await ctx.engine("rigD20", { face: 20, count: 1 });
    const saved = await useOn(blast, foe);
    ctx.expect((saved.saved === true) && (saved.foe === 0), `the saving throw is made, nothing lost (${JSON.stringify(saved)})`);
    ctx.expect(!(await veiled()), "opposite: a forced saving throw ends the veil, even made");

    // Graze: the Lanceur is an NPC, so the lent greatsword's mastery is made its own; Strength 18 for a modifier.
    const { before } = await ctx.engine("overrideContent", { identifier: "greatsword", entry: { ownMastery: true } });
    ctx.restore(() => ctx.engine("overrideContent", { identifier: "greatsword", entry: before }));
    const strength = value => script(ctx, `await canvas.tokens.get(args.t).actor.update({ "system.abilities.str.value": args.value }); return true;`, { t: caster.id, value });
    const str = await script(ctx, `return canvas.tokens.get(args.t).actor.system._source.abilities.str.value;`, { t: caster.id });
    ctx.restore(() => strength(str));
    await strength(18);
    const greatsword = await ctx.ensureItem(caster, `${PHB}equipment.Item.phbwepGreatsword`, { ready: true });
    if ( !(await putOn()) ) return;
    const graze = await strike(1, greatsword);
    ctx.expect(!graze.hit && (graze.lost === 4), `Graze: a miss that deals 4 (${JSON.stringify(graze)})`);
    ctx.expect(!(await veiled()), "opposite: the damage of Graze ends the veil");

    // An unlinked token of the same creature, on the Lanceur's other side.
    const at = await ctx.position(caster);
    const grid = await ctx.gridSize();
    const loose = { id: await script(ctx, `const data = canvas.tokens.get(args.t).document.toObject(); delete data._id;
      const [t] = await canvas.scene.createEmbeddedDocuments("Token", [{ ...data, name: "Issue 487 unlinked", actorLink: false, x: args.x, y: args.y }]); return t.id;`,
    { t: foe.id, x: at.x - grid, y: at.y }) };
    ctx.restore(() => script(ctx, `await canvas.scene.tokens.get(args.t)?.delete(); return true;`, { t: loose.id }));
    await pause(1500);
    if ( !(await putOn()) ) return;
    const full = await ctx.hp(loose);
    await ctx.engine("rigD20", { face: 20, count: 2 });
    const cut = await ctx.settle((await ctx.use({ tokenId: caster.id, itemId: sword, activityType: "attack", targetTokenIds: [loose.id] })).usageMessageId);
    await pause(2500);
    const wound = full - (await ctx.hp(loose));
    ctx.expect((cut.targets?.[0]?.hit === true) && (wound > 0), `the attack wounds an unlinked token (${wound})`);
    ctx.expect(!(await veiled()), "opposite: that damage ends the veil");

    if ( !(await putOn()) ) return;
    await ctx.use({ tokenId: caster.id, itemId: blast, consume: false, targetTokenIds: [] });
    await pause(2500);
    ctx.expect(!(await veiled()), "known gap, kept: a save activity used on nobody ends the veil");

    // The feature's own terms, with its real costs.
    await ctx.removeEffectsFrom(caster, "psychic-veil");
    const power = await ctx.ensureItem(caster, `${PHB}classes.Item.${POWER}`);
    const terms = () => script(ctx, `const a = canvas.tokens.get(args.t).actor; const e = a.effects.find(e => (e.origin ?? e.system?.origin?.item ?? "").includes(args.i));
      return { spent: a.items.get(args.i).system.uses.spent, dice: a.items.get(args.p).system.uses.spent, invisible: a.statuses.has("invisible"),
        action: a.items.get(args.i).system.activities.get(args.a).activation.type, duration: e ? { value: e.duration.value, units: e.duration.units } : null };`,
    { t: caster.id, i: veil, p: power, a: VEIL_ACTIVITY });
    await script(ctx, `await canvas.tokens.get(args.t).actor.items.get(args.p).update({ "system.uses.max": "4", "system.uses.spent": 0 }); return true;`, { t: caster.id, p: power });
    await ctx.use({ tokenId: caster.id, itemId: veil, activityId: VEIL_ACTIVITY, consume: true, targetTokenIds: [caster.id] });
    await pause(2500);
    const worn = await terms();
    ctx.expect((worn.spent === 1) && worn.invisible && (worn.action === "action"), `an action, the use spent, Invisible (${JSON.stringify(worn)})`);
    ctx.expect((worn.duration?.units === "hours" && worn.duration.value === 1) || (worn.duration?.units === "seconds" && worn.duration.value === 3600), `for an hour (${JSON.stringify(worn.duration)})`);
    await ctx.use({ tokenId: caster.id, itemId: veil, activityId: RESTORE, consume: true });
    await pause(2000);
    const back = await terms();
    ctx.expect((back.spent === 0) && (back.dice === 1), `a Psionic Energy Die spent, the use is back (${JSON.stringify(back)})`);
    await ctx.removeEffectsFrom(caster, "psychic-veil");

    // Control: Invisibility keeps its own rule.
    await ctx.setHp(foe, hp);
    const invisibility = await ctx.ensureItem(caster, `${PHB}spells.Item.phbsplInvisibili`, { system: { method: "atwill" } });
    ctx.restore(async () => { await ctx.removeEffectsFrom(caster, "invisibility"); await ctx.removeStatusEffects(caster, "concentrating"); });
    const unseen = async () => (await ctx.effectsFrom(caster, "invisibility")).some(e => (e.statuses ?? []).includes("invisible"));
    const cast = await ctx.use({ tokenId: caster.id, itemId: invisibility, targetTokenIds: [caster.id] });
    await ctx.settle(cast.usageMessageId).catch(() => null);
    await pause(1500);
    ctx.expect(await unseen(), "control: Invisibility is on the Lanceur");
    const plain = await strike(1);
    ctx.expect(!plain.hit && !(await unseen()), `control: Invisibility still ends on a missed attack (${JSON.stringify(plain)})`);
  }
};
