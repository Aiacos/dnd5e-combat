/**
 * PR #534 (issue #528), GM and player: a Save activity with a save bonus of its own. The bonus is the AUTHOR's (read with their roll
 * data), the modifier and the Proficiency Bonus stay those of the creature that saves. The Ensorceleur (level 9, Charisma 18: +4, +4)
 * casts a Wisdom save spell, its Wisdom save target held at 7 (-2), proficient or not: the Zombi (rolled by the GM, no window) and the
 * Magicien (rolled by « claude player », who presses the button their window opens on).
 *  1. Bonus « 2 ». 2. Bonus « @prof » (the author's). 3. Bonus « 2 » with a d20 foretold by the Magicien (Portent, 3): total = 3 + the rest.
 *  4. GM only, other formulas: « -1 », « @mod », « 1d4 », a reference that names nothing, no bonus.
 *  5. GM only, the reference: the card's own « Save » button of dnd5e adds the same as the engine for every formula without dice.
 * Every figure is logged (expected and rolled). Put back: the sheets, the level, the lent item, the noted d20s.
 */
import { WATCH, SEEN, UNWATCH, pause, watch, prepare, noErrors, MODULE_ID } from "../lib/gm-save-window.mjs";
import { script } from "../lib/faerun-f8.mjs";
import { rolledSaves } from "../lib/save-mode.mjs";

const ACTIVITY = "testWisSaveSpl01";
const PORTENT = "Compendium.dnd-players-handbook.classes.Item.phbwzdPortent000";

export default {
  name: "a Save activity with a bonus of its own: the saver's modifier and Proficiency, the author's bonus — GM and player (#528)",
  players: true,

  async run(ctx) {
    const sorcerer = await ctx.token("Ensorceleur");
    const zombie = await ctx.token("Zombi");
    const mage = await ctx.token("Magicien");
    const who = await ctx.asPlayer(`return { gm: game.user.isGM, owner: !!game.actors.get(args.a)?.isOwner, name: game.user.name };`, { a: mage.actorId });
    if ( !ctx.expect(!who.gm && who.owner, `a player client that owns the Magicien (${JSON.stringify(who)})`) ) return;
    await prepare(ctx);
    ctx.restorePlayer(UNWATCH);
    // `chatRows` off: the settled card keeps dnd5e's « Save » button, the reference of step 5.
    for ( const [key, value] of [["heroicInspiration", "off"], ["chatRows", false]] ) {
      const { before } = await ctx.engine("setting", { key, value });
      ctx.restore(() => ctx.engine("setting", { key, value: before }));
    }

    // The caster: level 9 (Proficiency Bonus +4) and Charisma 18 (+4), so that neither figure can be taken for a saver's.
    const cls = await ctx.itemId(sorcerer.id, "sorcerer");
    const level0 = (await ctx.call("get-actor", { actorId: sorcerer.actorId })).items.find(i => i._id === cls)?.system?.levels ?? 1;
    const setLevel = levels => ctx.call("upsert-actor-item", { actorId: sorcerer.actorId, itemData: { "system.levels": levels }, match: { path: "_id", value: cls } });
    ctx.restore(() => setLevel(level0));
    await setLevel(9);
    const ability = (token, key, data) => script(ctx, `const actor = canvas.tokens.get(args.t).actor, src = actor._source.system.abilities[args.key] ?? {};
      const before = { value: src.value ?? 10, proficient: src.proficient ?? 0 };
      await actor.update({ ["system.abilities." + args.key]: args.data });
      return before;`, { t: token.id, key, data });
    const cha0 = await ability(sorcerer, "cha", { value: 18 });
    ctx.restore(() => ability(sorcerer, "cha", cha0));
    for ( const token of [zombie, mage] ) {
      const wis0 = await ability(token, "wis", { value: 7 });
      ctx.restore(() => ability(token, "wis", wis0));
    }

    const spell = await script(ctx, `const actor = canvas.tokens.get(args.t).actor;
      const [item] = await actor.createEmbeddedDocuments("Item", [{ name: "Test: Wisdom save spell", type: "spell", img: "icons/svg/upgrade.svg",
        system: { identifier: "test-wis-save-spell", level: 0, method: "atwill", prepared: 1, ability: "cha", school: "enc", range: { value: 120, units: "ft" },
          target: { affects: { type: "creature", count: "1" } },
          activities: { [args.activity]: { _id: args.activity, type: "save", name: "Save", activation: { type: "action", value: 1 },
            save: { ability: ["wis"], bonus: "", dc: { calculation: "cha", formula: "" } }, damage: { parts: [] } } } } }]);
      return item.id;`, { t: sorcerer.id, activity: ACTIVITY });
    ctx.restore(() => script(ctx, `await canvas.tokens.get(args.t).actor.items.get(args.id)?.delete(); return true;`, { t: sorcerer.id, id: spell }));
    const bonus = value => script(ctx, `await canvas.tokens.get(args.t).actor.items.get(args.id).update({ ["system.activities." + args.activity + ".save.bonus"]: args.value });
      return true;`, { t: sorcerer.id, id: spell, activity: ACTIVITY, value });
    const author = await script(ctx, `const data = canvas.tokens.get(args.t).actor.items.get(args.id).system.activities.contents[0].getRollData();
      return { mod: data.mod, prof: canvas.tokens.get(args.t).actor.system.attributes.prof };`, { t: sorcerer.id, id: spell });
    ctx.expect((author.mod === 4) && (author.prof === 4), `the caster: modifier +4, Proficiency Bonus +4 (${JSON.stringify(author)})`);

    await ctx.ensureItem(mage, PORTENT, { byUuid: true });
    ctx.restore(() => ctx.engine("portent", { tokenId: mage.id, clear: true }));
    const saveOf = token => script(ctx, `return canvas.tokens.get(args.t).actor.system.abilities.wis.save.value;`, { t: token.id });

    /** One use of the spell on `target`, the save of the GM (Zombi) or of the player (Magicien). */
    const roll = async (target, foretold) => {
      const player = target.id === mage.id;
      await ctx.engine("portent", { tokenId: mage.id, ...(foretold ? { rolls: [3] } : { clear: true }) });
      await watch(ctx, "none");
      await ctx.asPlayer(WATCH, { act: "default" });
      const since = await ctx.lastMessageId();
      const used = await ctx.use({ tokenId: sorcerer.id, itemId: spell, activityType: "save", targetTokenIds: [target.id], consume: false,
        usageConfig: { [MODULE_ID]: { confirmed: true, autoReact: foretold ? "first" : "none" } } });
      await ctx.settle(used.usageMessageId, { timeoutMs: 40000 });
      await pause(800);
      const saves = await rolledSaves(ctx, since, target);
      if ( player ) ctx.expect((await ctx.asPlayer(SEEN, {})).windows.length === 1, "the player's roll window opened once");
      ctx.expect((saves.length === 1) && ((saves[0]?.author === who.name) === player), `one save, by the ${player ? "player" : "GM"} (${JSON.stringify(saves)})`);
      return { save: saves[0] ?? null, usage: used.usageMessageId };
    };

    for ( const [target, label] of [[zombie, "Zombi (GM)"], [mage, "Magicien (player)"]] ) {
      for ( const proficient of [0, 1] ) {
        await ability(target, "wis", { proficient });
        await pause(300);
        const own = await saveOf(target);
        const who_ = `${label}, ${proficient ? "proficient" : "not proficient"} (own save ${own})`;
        for ( const [name, formula, value, foretold] of [["1. bonus 2", "2", 2, false], ["2. bonus @prof", "@prof", author.prof, false], ["3. bonus 2 + Portent 3", "2", 2, true]] ) {
          await bonus(formula);
          const { save } = await roll(target, foretold);
          const expected = own + value;
          ctx.log(`${who_} — ${name}: expected modifier ${expected}, rolled ${save?.modifier} (${save?.formula}, d20 ${save?.d20}, total ${save ? save.d20 + save.modifier : "-"})`);
          ctx.expect(save?.modifier === expected, `${who_} — ${name}: modifier ${expected} (${save?.modifier})`);
          if ( foretold ) ctx.expect((save?.d20 === 3) && (save.d20 + save.modifier === 3 + expected), `${who_} — ${name}: 3 on the d20, total ${3 + expected}`);
        }
      }
    }

    // The other formulas, on the Zombi without Proficiency, each against dnd5e's own « Save » button of the same card.
    await ability(zombie, "wis", { proficient: 0 });
    await pause(300);
    const own = await saveOf(zombie);
    for ( const [formula, low, high] of [["2", 2, 2], ["@prof", author.prof, author.prof], ["-1", -1, -1], ["@mod", author.mod, author.mod],
      ["1d4", 1, 4], ["@no.such.reference", 0, 0], ["", 0, 0]] ) {
      await bonus(formula);
      const { save, usage } = await roll(zombie, false);
      const within = !!save && (save.modifier >= own + low) && (save.modifier <= own + high);
      ctx.log(`4. bonus « ${formula} »: expected ${own + low}${high === low ? "" : ` to ${own + high}`}, rolled ${save?.modifier} (${save?.formula})`);
      ctx.expect(within, `4. bonus « ${formula} »: the Zombi's own ${own} plus the author's bonus (${save?.modifier})`);
      if ( formula === "1d4" ) ctx.expect(/1d4/.test(save?.formula ?? ""), `4. bonus « 1d4 »: the die is rolled (${save?.formula})`);

      const since = await ctx.lastMessageId();
      await watch(ctx, "default");
      const clicked = await script(ctx, `const button = document.querySelector('[data-message-id="' + args.id + '"] [data-action="rollSave"]');
        button?.click();
        return !!button;`, { id: usage });
      if ( !ctx.expect(clicked, `5. bonus « ${formula} »: the card has its « Save » button`) ) continue;
      let theirs = null;
      for ( const stop = Date.now() + 15000; !theirs && (Date.now() < stop); await pause(500) ) theirs = (await rolledSaves(ctx, since, zombie))[0] ?? null;
      ctx.log(`5. bonus « ${formula} », dnd5e's button: ${theirs?.modifier} (${theirs?.formula})`);
      const same = !!theirs && !!save && (formula === "1d4" ? /1d4/.test(theirs.formula) : theirs.modifier === save.modifier);
      ctx.expect(same, `5. bonus « ${formula} »: dnd5e's button and the engine add the same (${theirs?.modifier} / ${save?.modifier})`);
    }
    await noErrors(ctx);
  }
};
