/**
 * PR #526, GM side: a save with Advantage from one side and Disadvantage from the other is a plain roll, and dnd5e's roll window must open
 * on « Normal ». The sheet's mode (Danger Sense, Restrained) and the engine's (Magic Resistance, Heightened Spell) used to live in two
 * places, and the window looked at the sheet's alone. « Arène de test »: the Ensorceleur casts a Dexterity save spell on the Zombi, NPC
 * switch of the saves row off (`autoRollSavesNpc`); the button the window opens on is pressed.
 *  1. Danger Sense: Advantage. 2. Danger Sense + Heightened Spell: Normal, one d20.
 *  3. The same, window left unanswered: opens on Normal, one plain d20 after the delay.
 *  4. Magic Resistance: Advantage. 5. Magic Resistance + Restrained: Normal, one d20.
 *  6. Restrained: Disadvantage. 7. Heightened Spell: Disadvantage. 8. Nothing: Normal.
 *  9. Switch on, Magic Resistance + Restrained: no window, one d20.
 * Every save carries the Zombi's own modifier, not the caster's.
 */
import { pause, watch, seen, prepare, asPerson, noErrors } from "../lib/gm-save-window.mjs";
import { DANGER_SENSE, MAGIC_RESISTANCE, lendTo, lendSpell, lendHeightened, restrain, numbersOf, rolledSaves, wasHeightened } from "../lib/save-mode.mjs";

export default {
  name: "save with Advantage from the sheet and Disadvantage from the engine, or the reverse — the GM's window opens on Normal (#526)",

  async run(ctx) {
    const sorcerer = await ctx.token("Ensorceleur");
    const target = await ctx.token("Zombi");
    const { auto } = await prepare(ctx);
    const { before } = await ctx.engine("setting", { key: "heroicInspiration", value: "off" });
    ctx.restore(() => ctx.engine("setting", { key: "heroicInspiration", value: before }));
    const heighten = await lendHeightened(ctx, sorcerer);
    const spell = await lendSpell(ctx, sorcerer);
    const own = (await numbersOf(ctx, target)).dexSave;
    const caster = (await numbersOf(ctx, sorcerer, spell)).mod;
    ctx.expect(own !== caster, `the Zombi's Dexterity save (${own}) differs from the caster's modifier (${caster})`);

    const save = async (label, { act="default", heightened=false, opens, mode }) => {
      if ( heightened ) await heighten();
      await watch(ctx, act);
      const since = await ctx.lastMessageId();
      const used = await ctx.use({ tokenId: sorcerer.id, itemId: spell, activityType: "save", targetTokenIds: [target.id], consume: false, usageConfig: asPerson });
      await ctx.settle(used.usageMessageId, { timeoutMs: 40000 });
      await pause(800);
      if ( heightened ) ctx.expect(await wasHeightened(ctx, used.usageMessageId), `${label}: cast with Heightened Spell`);
      const { windows } = await seen(ctx);
      const saves = await rolledSaves(ctx, since, target);
      if ( opens ) ctx.expect((windows.length === 1) && (windows[0].preselected === opens), `${label}: the window opens on « ${opens} » (${JSON.stringify(windows.map(w => [w.preselected, w.formula]))})`);
      else ctx.expect(!windows.length, `${label}: no window (${windows.length})`);
      const dice = mode ? 2 : 1;
      ctx.expect((saves.length === 1) && (saves[0].mode === mode) && (saves[0].dice === dice), `${label}: one save, ${dice} d20, mode ${mode} (${JSON.stringify(saves)})`);
      ctx.expect(saves[0]?.modifier === own, `${label}: the Zombi's own modifier, ${own} (${saves[0]?.modifier})`);
    };

    await auto(false);
    const calm = await lendTo(ctx, target, DANGER_SENSE);
    await save("1. Danger Sense", { opens: "advantage", mode: 1 });
    await save("2. Danger Sense + Heightened Spell", { heightened: true, opens: "normal", mode: 0 });
    await save("3. the same, unanswered", { act: "none", heightened: true, opens: "normal", mode: 0 });
    await calm();
    const yielding = await lendTo(ctx, target, MAGIC_RESISTANCE);
    await save("4. Magic Resistance", { opens: "advantage", mode: 1 });
    await restrain(ctx, target, true);
    await save("5. Magic Resistance + Restrained", { opens: "normal", mode: 0 });
    await auto(true);
    await save("9. Magic Resistance + Restrained, switch on", { opens: null, mode: 0 });
    await auto(false);
    await yielding();
    await save("6. Restrained", { opens: "disadvantage", mode: -1 });
    await restrain(ctx, target, false);
    await save("7. Heightened Spell", { heightened: true, opens: "disadvantage", mode: -1 });
    await save("8. nothing", { opens: "normal", mode: 0 });
    await noErrors(ctx);
  }
};
