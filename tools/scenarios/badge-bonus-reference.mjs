/**
 * Issue #537 (journal §882): the chance badge counts a bonus written with a reference (`@prof`) on the sheet of the creature that
 * rolls, as dnd5e's roll does. dnd5e carries such a bonus as one part (`@ruleBonus`) whose value is itself a formula; the badge read
 * the first level only and counted the rest as 0.
 * "Arène de test", no combat. The Zombi's sheet bonuses are written for the run and put back.
 *  1. Save badge: the Ensorceleur's Dexterity save spell at the Zombi, whose sheet bonus to saving throws is in turn a number, the
 *     Proficiency Bonus, a sum with it, a die: the bonus the badge counts is the modifier of the real roll.
 *  2. Attack badge: the Zombi's attack at the Guerrier, whose sheet bonus to attack rolls is a number then the Proficiency Bonus of the
 *     same value: the same chance to hit, higher than without a bonus.
 *  3. From the player's client, both badges computed there with the two sheet bonuses written as a number, then as the Proficiency
 *     Bonus: the same bonus on the save, the same chance to hit.
 */
import { pause, prepare, noErrors, MODULE_ID } from "../lib/gm-save-window.mjs";
import { script } from "../lib/faerun-f8.mjs";
import { lendSpell, rolledSaves } from "../lib/save-mode.mjs";

/** Writes one bonus field of the token's own sheet; returns what was stored. */
const WRITE = `const actor = canvas.tokens.get(args.t).actor;
  const before = foundry.utils.getProperty(actor._source, args.path) ?? "";
  await actor.update({ [args.path]: args.value });
  return before;`;

/** On the player's client: the bonus of the save badge (the caster's spell at the saver) and the chance to hit of the saver's attack. */
const PLAYER = `if ( game.user.isGM ) throw new Error("not a player");
  if ( canvas.scene?.id !== args.scene ) { await game.scenes.get(args.scene).view(); await new Promise(r => setTimeout(r, 4000)); }
  const { hitChanceOf, saveChanceOf } = await import("/modules/${MODULE_ID}/scripts/adapter/attack/hitchance.mjs");
  const tokens = canvas.scene.tokens, caster = tokens.get(args.caster), saver = tokens.get(args.saver);
  const save = saveChanceOf(caster, saver, caster.actor.items.get(args.spell).system.activities.find(a => a.type === "save"));
  const strike = saver.actor.items.find(i => i.system.activities?.some(a => a.type === "attack"))?.system.activities.find(a => a.type === "attack");
  const hit = strike ? hitChanceOf(saver, tokens.get(args.target), strike) : null;
  return { save: save ? { bonus: save.bonus, dice: save.dice.length } : null, hit: hit?.hit ?? null };`;

export default {
  name: "chance badge — a sheet bonus written with a reference (@prof) is counted, saves and attacks, GM and player (#537)",
  players: true,

  async run(ctx) {
    const sorcerer = await ctx.token("Ensorceleur");
    const zombie = await ctx.token("Zombi");
    const fighter = await ctx.token("Guerrier");
    await prepare(ctx);
    {
      const { before } = await ctx.engine("setting", { key: "heroicInspiration", value: "off" });
      ctx.restore(() => ctx.engine("setting", { key: "heroicInspiration", value: before }));
    }
    const write = (path, value) => script(ctx, WRITE, { t: zombie.id, path, value });
    const numbers = () => script(ctx, `const actor = canvas.tokens.get(args.t).actor;
      return { prof: actor.system.attributes.prof, dex: actor.system.abilities.dex.save.value };`, { t: zombie.id });

    // 1. The save badge against the real roll.
    const spell = await lendSpell(ctx, sorcerer);
    const SAVE = "system.rolls.ability.save.bonus";
    const save0 = await write(SAVE, "");
    ctx.restore(() => write(SAVE, save0));
    await pause(400);
    const { prof, dex: own } = await numbers();
    if ( !ctx.expect(Number.isInteger(prof) && (prof > 0) && Number.isInteger(own), `the Zombi: Proficiency Bonus +${prof}, Dexterity save ${own}`) ) return;
    const badge = () => ctx.engine("saveChance", { casterId: sorcerer.id, targetId: zombie.id, itemId: spell });
    const roll = async () => {
      const since = await ctx.lastMessageId();
      const used = await ctx.use({ tokenId: sorcerer.id, itemId: spell, activityType: "save", targetTokenIds: [zombie.id], consume: false,
        usageConfig: { [MODULE_ID]: { confirmed: true, autoReact: "none" } } });
      await ctx.settle(used.usageMessageId, { timeoutMs: 40000 });
      await pause(800);
      return (await rolledSaves(ctx, since, zombie))[0] ?? null;
    };
    for ( const [formula, value] of [["", 0], ["2", 2], ["@prof", prof], ["@prof + 1", prof + 1], ["1d4", null]] ) {
      await write(SAVE, formula);
      await pause(400);
      const chance = await badge();
      const rolled = await roll();
      const label = `1. sheet bonus « ${formula} »`;
      if ( !ctx.expect(!!chance && !!rolled, `${label}: the badge and the real roll are read (${rolled?.formula})`) ) continue;
      if ( value === null ) {
        ctx.expect((chance.bonus === own) && chance.dice.some(d => (d.faces === 4) && (d.sign === 1)), `${label}: the badge counts the Zombi's own ${own} and a d4 (${chance.bonus}, ${JSON.stringify(chance.dice)})`);
        ctx.expect(/1d4/.test(rolled.formula), `${label}: the roll throws the d4 (${rolled.formula})`);
        continue;
      }
      ctx.expect(rolled.modifier === own + value, `${label}: the roll adds ${own + value} (${rolled.modifier}, ${rolled.formula})`);
      ctx.expect(!chance.dice.length && (chance.bonus === rolled.modifier), `${label}: the badge counts what the roll adds (badge ${chance.bonus}, roll ${rolled.modifier})`);
    }
    await write(SAVE, save0);

    // 2. The attack badge: a number and the same value written as a reference.
    const ATTACK = "system.rolls.attack.bonus";
    const attack0 = await write(ATTACK, "");
    ctx.restore(() => write(ATTACK, attack0));
    const hit = () => script(ctx, `const { hitChanceOf } = await import("/modules/${MODULE_ID}/scripts/adapter/attack/hitchance.mjs");
      const tokens = canvas.scene.tokens, attacker = tokens.get(args.a);
      const item = attacker.actor.items.find(i => i.system.activities?.some(a => a.type === "attack"));
      const info = item ? hitChanceOf(attacker, tokens.get(args.d), item.system.activities.find(a => a.type === "attack")) : null;
      return info ? { hit: info.hit, ac: info.ac, item: item.name } : null;`, { a: zombie.id, d: fighter.id });
    const chances = {};
    for ( const formula of ["", String(prof), "@prof"] ) {
      await write(ATTACK, formula);
      await pause(400);
      chances[formula] = await hit();
    }
    await write(ATTACK, attack0);
    const [none, number, reference] = ["", String(prof), "@prof"].map(f => chances[f]);
    ctx.log(`2. ${none?.item} at the Guerrier (AC ${none?.ac}): ${JSON.stringify({ none: none?.hit, [String(prof)]: number?.hit, "@prof": reference?.hit })}`);
    if ( ctx.expect(!!none && !!number && !!reference, "2. the attack badge is read with each sheet bonus") ) {
      ctx.expect(number.hit > none.hit, `2. a sheet bonus of ${prof} raises the chance to hit (${none.hit} → ${number.hit})`);
      ctx.expect(reference.hit === number.hit, `2. « @prof » counts as « ${prof} » (${reference.hit} / ${number.hit})`);
    }

    // 3. The player's client computes both badges itself.
    const who = await ctx.asPlayer("return { gm: game.user.isGM, name: game.user.name };", {});
    if ( ctx.expect(!who.gm, `3. a player client (${JSON.stringify(who)})`) ) {
      const scene = await script(ctx, "return canvas.scene.id;");
      const seen = {};
      for ( const formula of [String(prof), "@prof"] ) {
        await write(SAVE, formula);
        await write(ATTACK, formula);
        await pause(800);
        seen[formula] = await ctx.asPlayer(PLAYER, { scene, caster: sorcerer.id, saver: zombie.id, target: fighter.id, spell });
      }
      await write(SAVE, save0);
      await write(ATTACK, attack0);
      const [asNumber, asReference] = [seen[String(prof)], seen["@prof"]];
      ctx.log(`3. on the player's client: ${JSON.stringify(seen)}`);
      if ( ctx.expect(!!asNumber?.save && (asNumber.hit !== null) && !!asReference?.save && (asReference.hit !== null), "3. both badges are computed on the player's client") ) {
        ctx.expect(asNumber.save.bonus === own + prof, `3. save badge, sheet bonus « ${prof} »: ${own + prof} (${asNumber.save.bonus})`);
        ctx.expect(asReference.save.bonus === asNumber.save.bonus, `3. save badge: « @prof » counts as « ${prof} » (${asReference.save.bonus} / ${asNumber.save.bonus})`);
        ctx.expect(asReference.hit === asNumber.hit, `3. attack badge: « @prof » counts as « ${prof} » (${asReference.hit} / ${asNumber.hit})`);
      }
    }

    await noErrors(ctx);
  }
};
