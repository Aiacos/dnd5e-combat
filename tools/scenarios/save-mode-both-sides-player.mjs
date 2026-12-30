/**
 * PR #526, player side: the same as `save-mode-both-sides`, the save asked of a connected player (« claude player », owner of the
 * Magicien) whose roll window opens on their own client. The Ensorceleur, hostile for the scenario, casts a Dexterity save spell on the
 * Magicien; the player presses the button their window opens on.
 *  1. Danger Sense: Advantage. 2. Danger Sense + Heightened Spell: Normal, one d20.
 *  3. The same, left unanswered: opens on Normal, one plain d20 after the delay, rolled on the player's client.
 *  4. Magic Resistance + Restrained: Normal, one d20. 5. Heightened Spell: Disadvantage.
 * Every save is made by the player, once, with the Magicien's own modifier (Dexterity 8 for the scenario: the sheet's equals the caster's).
 */
import { WATCH, SEEN, UNWATCH, pause, watch, seen, prepare, asPerson, noErrors } from "../lib/gm-save-window.mjs";
import { script } from "../lib/faerun-f8.mjs";
import { DANGER_SENSE, MAGIC_RESISTANCE, lendTo, lendSpell, lendHeightened, restrain, numbersOf, rolledSaves, wasHeightened } from "../lib/save-mode.mjs";

export default {
  name: "save with Advantage from the sheet and Disadvantage from the engine, or the reverse — the player's window opens on Normal (#526)",
  players: true,

  async run(ctx) {
    const sorcerer = await ctx.token("Ensorceleur");
    const mage = await ctx.token("Magicien");
    const who = await ctx.asPlayer(`return { gm: game.user.isGM, owner: !!game.actors.get(args.a)?.isOwner, name: game.user.name };`, { a: mage.actorId });
    if ( !ctx.expect(!who.gm && who.owner, `a player client that owns the Magicien (${JSON.stringify(who)})`) ) return;
    await prepare(ctx);
    ctx.restorePlayer(UNWATCH);
    const { before } = await ctx.engine("setting", { key: "heroicInspiration", value: "off" });
    ctx.restore(() => ctx.engine("setting", { key: "heroicInspiration", value: before }));
    // Heightened Spell goes to a hostile target: the caster changes sides for the scenario.
    const { data } = await ctx.call("get-scene-object", { type: "Token", objectId: sorcerer.id });
    const side = disposition => ctx.call("update-scene-object", { type: "Token", objectId: sorcerer.id, data: { disposition } });
    ctx.restore(() => side(data.disposition));
    await side(-1);
    const heighten = await lendHeightened(ctx, sorcerer);
    const spell = await lendSpell(ctx, sorcerer);
    const dexterity = value => script(ctx, `const actor = canvas.tokens.get(args.t).actor, before = actor._source.system.abilities.dex.value;
      await actor.update({ "system.abilities.dex.value": args.value });
      return before;`, { t: mage.id, value });
    const dex0 = await dexterity(8);
    ctx.restore(() => dexterity(dex0));
    const own = (await numbersOf(ctx, mage)).dexSave;
    const caster = (await numbersOf(ctx, sorcerer, spell)).mod;
    ctx.expect(own !== caster, `the Magicien's Dexterity save (${own}) differs from the caster's modifier (${caster})`);

    const save = async (label, { act="default", heightened=false, opens, mode }) => {
      if ( heightened ) await heighten();
      await watch(ctx, "none");
      await ctx.asPlayer(WATCH, { act });
      const since = await ctx.lastMessageId();
      const used = await ctx.use({ tokenId: sorcerer.id, itemId: spell, activityType: "save", targetTokenIds: [mage.id], consume: false, usageConfig: asPerson });
      await ctx.settle(used.usageMessageId, { timeoutMs: 40000 });
      await pause(800);
      if ( heightened ) ctx.expect(await wasHeightened(ctx, used.usageMessageId), `${label}: cast with Heightened Spell`);
      ctx.expect(!(await seen(ctx)).windows.length, `${label}: no window on the GM's client`);
      const { windows } = await ctx.asPlayer(SEEN, {});
      const saves = await rolledSaves(ctx, since, mage);
      ctx.expect((windows.length === 1) && (windows[0].preselected === opens), `${label}: the player's window opens on « ${opens} » (${JSON.stringify(windows.map(w => [w.preselected, w.formula]))})`);
      const dice = mode ? 2 : 1;
      ctx.expect((saves.length === 1) && (saves[0].mode === mode) && (saves[0].dice === dice) && (saves[0].author === who.name),
        `${label}: one save by the player, ${dice} d20, mode ${mode} (${JSON.stringify(saves)})`);
      ctx.expect(saves[0]?.modifier === own, `${label}: the Magicien's own modifier, ${own} (${saves[0]?.modifier})`);
    };

    const calm = await lendTo(ctx, mage, DANGER_SENSE);
    await save("1. Danger Sense", { opens: "advantage", mode: 1 });
    await save("2. Danger Sense + Heightened Spell", { heightened: true, opens: "normal", mode: 0 });
    await save("3. the same, unanswered", { act: "none", heightened: true, opens: "normal", mode: 0 });
    await calm();
    const yielding = await lendTo(ctx, mage, MAGIC_RESISTANCE);
    await restrain(ctx, mage, true);
    await save("4. Magic Resistance + Restrained", { opens: "normal", mode: 0 });
    await yielding();
    await restrain(ctx, mage, false);
    await save("5. Heightened Spell", { heightened: true, opens: "disadvantage", mode: -1 });
    await noErrors(ctx);
  }
};
