/**
 * Helpers of the `save-mode-*` scenarios (PR #526): a Dexterity save asked by a spell, whose Advantage and Disadvantage come one from the
 * sheet (Danger Sense, Restrained), the other from the engine (Magic Resistance, Heightened Spell).
 */
import { script } from "./faerun-f8.mjs";
import { MODULE_ID, pause } from "./gm-save-window.mjs";

const SPELL_ID = "test-dex-save-spell";
const ACTIVITY = "testDexSaveSpl01";
export const DANGER_SENSE = "Compendium.dnd5e.classes24.Item.phbbrbDangerSens";
export const MAGIC_RESISTANCE = "Compendium.dnd5e.monsterfeatures24.Item.mmMagicResistanc";

/** On the creature itself (its token's own items): lends a compendium item. Returns what takes it back, also done at the end. */
export async function lendTo(ctx, token, uuid) {
  const id = await script(ctx, `const { _id, folder, ownership, ...data } = (await fromUuid(args.uuid)).toObject();
    const [item] = await canvas.tokens.get(args.t).actor.createEmbeddedDocuments("Item", [data]);
    return item.id;`, { t: token.id, uuid });
  let there = true;
  const takeBack = async () => {
    if ( !there ) return;
    there = false;
    await script(ctx, `await canvas.tokens.get(args.t).actor.items.get(args.id)?.delete(); return true;`, { t: token.id, id });
  };
  ctx.restore(takeBack);
  await pause(400);
  return takeBack;
}

/** Restrained set or removed; removed at the end. */
export async function restrain(ctx, token, active) {
  const set = on => ctx.call("set-status", { tokenId: token.id, statusId: "restrained", active: on });
  if ( active ) ctx.restore(() => set(false).catch(() => {}));
  await set(active);
  await pause(400);
}

/** A cantrip with a Dexterity save that targets one creature, without an area nor damage. `bonus`: the save bonus of its activity. */
export async function lendSpell(ctx, caster, { bonus="" }={}) {
  const id = await script(ctx, `const actor = canvas.tokens.get(args.t).actor;
    const [item] = await actor.createEmbeddedDocuments("Item", [{ name: "Test: Dexterity save spell", type: "spell", img: "icons/svg/upgrade.svg",
      system: { identifier: args.identifier, level: 0, method: "atwill", prepared: 1, school: "evo", range: { value: 120, units: "ft" },
        target: { affects: { type: "creature", count: "1" } },
        activities: { [args.activity]: { _id: args.activity, type: "save", name: "Save", activation: { type: "action", value: 1 },
          save: { ability: ["dex"], bonus: args.bonus, dc: { calculation: "", formula: "13" } }, damage: { parts: [] } } } } }]);
    return item.id;`, { t: caster.id, identifier: SPELL_ID, activity: ACTIVITY, bonus });
  ctx.restore(() => script(ctx, `await canvas.tokens.get(args.t).actor.items.get(args.id)?.delete(); return true;`, { t: caster.id, id }));
  return id;
}

/** The Ensorceleur at level 5 with Font of Magic and Heightened Spell. Returns what holds Heightened Spell for the next spell. */
export async function lendHeightened(ctx, sorcerer) {
  const cls = await ctx.itemId(sorcerer.id, "sorcerer");
  const level0 = (await ctx.call("get-actor", { actorId: sorcerer.actorId })).items.find(i => i._id === cls)?.system?.levels ?? 1;
  const setLevel = levels => ctx.call("upsert-actor-item", { actorId: sorcerer.actorId, itemData: { "system.levels": levels }, match: { path: "_id", value: cls } });
  ctx.restore(() => setLevel(level0));
  await setLevel(5);
  const lend = id => ctx.ensureItem(sorcerer, `Compendium.dnd-players-handbook.classes.Item.${id}`, { byUuid: true });
  await lend("phbscrFontOfMagi");
  const itemId = await lend("phbmmoHeightened");
  const forget = () => script(ctx, `await canvas.tokens.get(args.t).actor.unsetFlag("${MODULE_ID}", "metamagic"); return true;`, { t: sorcerer.id });
  ctx.restore(forget);
  return async () => {
    await ctx.use({ tokenId: sorcerer.id, itemId, consume: false });
    await pause(1200);
  };
}

/** Sheet numbers of a creature: its Dexterity save (modifier and Proficiency), and the `mod` its spells carry in their roll data. */
export const numbersOf = (ctx, token, spellId=null) => script(ctx, `const actor = canvas.tokens.get(args.t).actor;
  const data = args.spell ? actor.items.get(args.spell).system.activities.contents[0].getRollData() : {};
  return { dexSave: actor.system.abilities.dex.save.value, mod: data.mod ?? null };`, { t: token.id, spell: spellId });

/** The saves posted after `since` for one creature: mode, formula, dice thrown, and the modifier (total minus the d20 kept). */
export const rolledSaves = (ctx, since, token) => script(ctx, `
  const list = game.messages.contents;
  return list.slice(list.findIndex(m => m.id === args.since) + 1).filter(m => (m.type === "save") && (m.speaker?.token === args.t)).map(m => {
    const roll = m.rolls[0], d20 = roll.dice[0];
    return { author: m.author?.name ?? null, formula: roll.formula, mode: roll.options.advantageMode ?? 0, dice: d20.results.length, d20: d20.total,
      modifier: roll.total - d20.total };
  });`, { since, t: token.id });

/** Was the last use of the spell made with Heightened Spell? (its card carries the option) */
export const wasHeightened = (ctx, messageId) => script(ctx,
  `return (game.messages.get(args.id)?.getFlag("${MODULE_ID}", "metamagic") ?? []).includes("heightened");`, { id: messageId });
