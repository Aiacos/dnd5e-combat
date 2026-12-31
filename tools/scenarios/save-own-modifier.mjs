/**
 * PR #526: a save asked by the engine is rolled with the modifier of the creature that saves, never the caster's, whatever the engine adds
 * to it. « Arène de test »: the Ensorceleur casts a Dexterity save spell on the Zombi, rolled without a window; each of these alone and
 * together: Magic Resistance (the engine's Advantage), a d20 foretold by the Magicien (Portent, 7), Half Cover from the Guerrier (+2).
 * Each combination twice: without and with a save bonus of +1 on the activity (PR #534, issue #528).
 * Put back: the Guerrier's place, the lent items, the noted d20s.
 */
import { MODULE_ID, pause, prepare, noErrors } from "../lib/gm-save-window.mjs";
import { MAGIC_RESISTANCE, lendTo, lendSpell, numbersOf, rolledSaves } from "../lib/save-mode.mjs";
import { coveringCell } from "./abri.mjs";

export default {
  name: "a save asked by the engine keeps the saver's own modifier — with Advantage, Portent and cover, alone and together, with and without an activity bonus (#526, #528)",

  async run(ctx) {
    const { tokens } = await ctx.scene();
    const [sorcerer, target, fighter, mage] = [await ctx.token("Ensorceleur"), await ctx.token("Zombi"), await ctx.token("Guerrier"), await ctx.token("Magicien")];
    await prepare(ctx);
    const home = await ctx.position(fighter);
    const place = ({ x, y }) => ctx.call("move-token", { tokenId: fighter.id, x, y });
    ctx.restore(() => place(home));
    const cell = coveringCell({ sorc: sorcerer, zombi: target, guerrier: fighter, tokens, size: await ctx.gridSize() });
    if ( !ctx.expect(!!cell, "a cell where the Guerrier gives the Zombi Half Cover") ) return;
    await ctx.ensureItem(mage, "Compendium.dnd-players-handbook.classes.Item.phbwzdPortent000", { byUuid: true });
    ctx.restore(() => ctx.engine("portent", { tokenId: mage.id, clear: true }));
    const spell = await lendSpell(ctx, sorcerer);
    const own = (await numbersOf(ctx, target)).dexSave;
    const caster = (await numbersOf(ctx, sorcerer, spell)).mod;
    ctx.expect(own !== caster, `the Zombi's Dexterity save (${own}) differs from the caster's modifier (${caster})`);

    const roll = async (itemId, foretold) => {
      await ctx.engine("portent", { tokenId: mage.id, ...(foretold ? { rolls: [7] } : { clear: true }) });
      const since = await ctx.lastMessageId();
      const used = await ctx.use({ tokenId: sorcerer.id, itemId, activityType: "save", targetTokenIds: [target.id], consume: false,
        usageConfig: { [MODULE_ID]: { confirmed: true, autoReact: foretold ? "first" : "none" } } });
      await ctx.settle(used.usageMessageId, { timeoutMs: 40000 });
      await pause(600);
      return rolledSaves(ctx, since, target);
    };
    const row = async (cover, itemId, bonus) => {
      for ( const resists of [false, true] ) {
        const takeBack = resists ? await lendTo(ctx, target, MAGIC_RESISTANCE) : null;
        for ( const foretold of [false, true] ) {
          const label = [bonus && "activity bonus +1", resists && "Magic Resistance", foretold && "Portent", cover && "Half Cover"].filter(Boolean).join(" + ") || "nothing added";
          const saves = await roll(itemId, foretold);
          const expected = own + bonus + (cover ? 2 : 0);
          ctx.expect((saves.length === 1) && (saves[0].modifier === expected), `${label}: modifier ${expected} (${JSON.stringify(saves)})`);
          ctx.expect((saves[0]?.mode === (resists ? 1 : 0)) && (!foretold || (saves[0]?.d20 === 7)), `${label}: mode ${resists ? 1 : 0}${foretold ? ", 7 on the d20" : ""}`);
        }
        await takeBack?.();
      }
    };
    const withBonus = await lendSpell(ctx, sorcerer, { bonus: "1" });
    await row(false, spell, 0);
    await row(false, withBonus, 1);
    await place(cell);
    await pause(800);
    await row(true, spell, 0);
    await row(true, withBonus, 1);
    await noErrors(ctx);
  }
};
