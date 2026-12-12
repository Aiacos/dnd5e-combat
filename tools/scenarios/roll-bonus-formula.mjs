/**
 * `rollBonus.formula` (issue #354): a die the creature adds to its failed roll, when the activity that pays the use carries no roll.
 * D&D Beyond Importer builds Favored by the Gods (Xanathar's, Divine Soul 1) that way: one utility activity `utilityFBTGclNe0` that
 * spends the item's one use, `roll` without a formula. With `rollBonus: { activity, on }` alone nothing was offered.
 * Both items are built here (no premium module, no entry added to the Core): the Guerrier gets the importer-shaped feature, carrying
 * its rule in its own flags; the Magicien gets a plain Wisdom save to make him roll. The Guerrier's d20 is forced to 1.
 *  1. Rule without `formula`: the save fails, no question, no use spent (as before).
 *  2. Rule with `formula: "2d4"`: the question comes, "keep the roll" first; "add" → 2d4 rolled (2 to 8), the save's total is the roll
 *     plus the dice, one use spent.
 *  3. Same rule, a missed attack (d20 forced to 2): the question comes, 2d4 added to the attack's total, one use spent.
 *  4. No use left: the save fails, no question.
 * Restores the items and the dice.
 */
const MODULE_ID = "dnd5e-combat";
const IDENTIFIER = "favored-by-the-gods";
const ACTIVITY = "utilityFBTGclNe0";
const SAVE = "dasBenchWisSave0";
// Item names as constants: the bench and the reference read the scenario's title from the first name key followed by a string.
const FEATURE_NAME = "Favored by the Gods";
const SAVE_NAME = "Bench Wisdom Save";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

const SETUP = `
const lend = async (tokenId, data) => {
  const actor = canvas.tokens.get(tokenId).actor;
  const had = actor.items.filter(i => i.system?.identifier === data.system.identifier).map(i => i.toObject());
  if ( had.length ) await actor.deleteEmbeddedDocuments("Item", had.map(i => i._id));
  const [item] = await actor.createEmbeddedDocuments("Item", [data]);
  return { itemId: item.id, had };
};
// The importer's feature: one use per rest, a utility activity that spends it and rolls nothing.
const feature = await lend(args.bearer, { name: args.featureName, type: "feat", img: "icons/magic/holy/prayer-hands-glowing-yellow.webp",
  flags: { ddbimporter: { dndbeyond: {}, is2014: true, is2024: false }, [args.module]: { rollBonus: args.rule } },
  system: { identifier: args.identifier, type: { value: "class", subtype: "" }, requirements: "Divine Soul 1",
    description: { value: "<p>Add 2d4 to a failed saving throw or a missed attack roll, once per rest.</p>" },
    uses: { max: "1", spent: 0, recovery: [{ period: "sr", type: "recoverAll" }] },
    activities: { [args.activity]: { _id: args.activity, type: "utility", activation: { type: "special" },
      consumption: { targets: [{ type: "itemUses", target: "", value: "1" }] }, roll: { prompt: false, visible: false } } } } });
const save = await lend(args.caster, { name: args.saveName, type: "feat", img: "icons/magic/control/hypnosis-mesmerism-eye.webp",
  system: { identifier: "das-bench-wisdom-save", type: { value: "class", subtype: "" },
    activities: { [args.save]: { _id: args.save, type: "save", activation: { type: "action" }, target: { affects: { type: "creature", count: "1" } },
      save: { ability: ["wis"], dc: { calculation: "", formula: "15" } }, damage: { parts: [] } } } } });
return { feature, save };
`;
const CLEANUP = `
for ( const [tokenId, identifier, had] of args.items ) {
  const actor = canvas.tokens.get(tokenId)?.actor;
  if ( !actor ) continue;
  const ids = actor.items.filter(i => i.system?.identifier === identifier).map(i => i.id);
  if ( ids.length ) await actor.deleteEmbeddedDocuments("Item", ids);
  if ( had?.length ) await actor.createEmbeddedDocuments("Item", had, { keepId: true });
}
return true;
`;

export default {
  name: "rollBonus.formula — a die added to a failed save when the paying activity has no roll (importer-shaped Favored by the Gods)",

  async run(ctx) {
    const { tokens } = await ctx.scene();
    const names = ["Magicien", "Guerrier"];
    if ( !names.every(n => tokens.some(t => t.name === n)) ) { ctx.log(`${names.join(", ")} required: not applicable`); return; }
    const [mage, fighter] = await Promise.all(names.map(n => ctx.token(n)));
    const script = (code, args={}) => ctx.call("run-script", { code, args, waitMs: 15000 }).then(r => r?.result);
    const unrig = () => script(`CONFIG.Dice.randomUniform = foundry.dice.MersenneTwister.random; return true;`).catch(() => {});
    const base = { activity: ACTIVITY, on: ["save", "attack"] };
    let made = null;
    ctx.restore(async () => {
      await unrig();
      await script(CLEANUP, { items: [[fighter.id, IDENTIFIER, made?.feature?.had ?? []], [mage.id, "das-bench-wisdom-save", made?.save?.had ?? []]] }).catch(() => {});
    });
    made = await script(SETUP, { bearer: fighter.id, caster: mage.id, module: MODULE_ID, identifier: IDENTIFIER, activity: ACTIVITY, save: SAVE,
      rule: base, featureName: FEATURE_NAME, saveName: SAVE_NAME });
    if ( !ctx.expect(!!made?.feature?.itemId && !!made?.save?.itemId, "the importer-shaped feature and the bench save are on the sheets") ) return;
    const item = code => script(`const i = canvas.tokens.get(args.t).actor.items.get(args.i); ${code}`, { t: fighter.id, i: made.feature.itemId });
    const spent = () => item(`return Number(i.system.uses.spent) || 0;`);
    const setRule = rule => script(`await canvas.tokens.get(args.t).actor.items.get(args.i).update({ "flags.${MODULE_ID}.rollBonus": args.rule, "system.uses.spent": 0 }); return true;`,
      { t: fighter.id, i: made.feature.itemId, rule });
    await pause(2000);

    /** One save forced to fail (d20 = 1). `answer`: the label to click if the question comes. Returns what was seen. */
    const failSave = async answer => {
      const known = (await ctx.call("list-dialogs", {})).windows.map(w => w.id);
      const since = await ctx.lastMessageId();
      await unrig(); await ctx.engine("rigD20", { face: 1, count: 1 });
      const used = await ctx.use({ tokenId: mage.id, itemId: made.save.itemId, activityId: SAVE, targetTokenIds: [fighter.id], consume: false });
      let dialog = null;
      for ( let k = 0; (k < 2) && !dialog; k++ ) {
        dialog = (await ctx.call("list-dialogs", { dialogsOnly: true, excludeIds: known, waitMs: 5000 })).windows.find(w => /2d4/.test(w.text ?? "")) ?? null;
      }
      const first = dialog?.buttons?.[0]?.label ?? null;
      if ( dialog ) await ctx.call("answer-dialog", { id: dialog.id, button: dialog.buttons.find(b => answer.test(b.label ?? ""))?.action ?? "pick1" });
      const r = await ctx.settle(used.usageMessageId, { timeoutMs: 45000 }).catch(() => null);
      await unrig();
      await pause(1500);
      const msgs = await ctx.messagesSince(since);
      const rolled = msgs.find(m => (m.type === "save") && (m.alias ?? "").includes(fighter.name));
      const raw = (rolled?.rolls ?? []).reduce((s, x) => s + (x.total ?? 0), 0);
      const added = msgs.find(m => m.flags?.[MODULE_ID]?.rollBonus)?.flags?.[MODULE_ID]?.rollBonus?.added ?? null;
      const save = (r?.targets ?? []).find(x => String(x?.token ?? "").endsWith(`.Token.${fighter.id}`))?.save ?? null;
      return { asked: !!dialog, first, raw, added, total: save?.total ?? null, success: save?.success ?? null };
    };

    /** One weapon attack by the Guerrier on the Magicien, d20 forced to 2: the attack misses before the question. */
    const missAttack = async answer => {
      const weapon = await script(`const a = canvas.tokens.get(args.t).actor;
        const w = a.items.find(i => (i.type === "weapon") && (i.system?.activities?.some?.(x => x.type === "attack") ?? false));
        return w?.id ?? null;`, { t: fighter.id });
      if ( !weapon ) return { asked: false, error: "no weapon" };
      const known = (await ctx.call("list-dialogs", {})).windows.map(w => w.id);
      const since = await ctx.lastMessageId();
      await unrig(); await ctx.engine("rigD20", { face: 2, count: 1 });
      const used = await ctx.use({ tokenId: fighter.id, itemId: weapon, activityType: "attack", targetTokenIds: [mage.id] });
      let dialog = null;
      for ( let k = 0; (k < 2) && !dialog; k++ ) {
        dialog = (await ctx.call("list-dialogs", { dialogsOnly: true, excludeIds: known, waitMs: 5000 })).windows.find(w => /2d4/.test(w.text ?? "")) ?? null;
      }
      if ( dialog ) await ctx.call("answer-dialog", { id: dialog.id, button: dialog.buttons.find(b => answer.test(b.label ?? ""))?.action ?? "pick1" });
      const r = await ctx.settle(used.usageMessageId, { timeoutMs: 45000 }).catch(() => null);
      await unrig();
      await pause(1500);
      const msgs = await ctx.messagesSince(since);
      const card = msgs.find(m => m.flags?.[MODULE_ID]?.rollBonus?.kind === "attack");
      const rolled = msgs.find(m => (m.type === "attack") && (m.alias ?? "").includes(fighter.name));
      const raw = (rolled?.rolls ?? []).reduce((s, x) => s + (x.total ?? 0), 0);
      const t = (r?.targets ?? []).find(x => String(x?.token ?? "").endsWith(`.Token.${mage.id}`)) ?? r?.targets?.[0] ?? null;
      return { asked: !!dialog, raw, added: card?.flags?.[MODULE_ID]?.rollBonus?.added ?? null, total: r?.attack?.roll?.total ?? null, ac: t?.ac ?? null, hit: t?.hit ?? null };
    };

    // 1. Without `formula`: nothing is offered, as before.
    const s0 = await spent();
    const plain = await failSave(/Ajouter|Add/i);
    ctx.log(`without formula: ${JSON.stringify(plain)}`);
    ctx.expect(!plain.asked && (plain.success === false) && ((await spent()) === s0), "1. rule without `formula`: the save fails, no question, no use spent");

    // 2. With `formula`: the question, the dice, the use.
    await setRule({ ...base, formula: "2d4" });
    await pause(2000);
    const withDice = await failSave(/Ajouter|Add/i);
    ctx.log(`with formula "2d4": ${JSON.stringify(withDice)}`);
    if ( ctx.expect(withDice.asked, "2. rule with `formula`: the question comes on the failed save") ) {
      ctx.expect(/Garder|Keep/i.test(withDice.first ?? ""), `the first option keeps the roll (« ${withDice.first} »)`);
      ctx.expect(Number.isInteger(withDice.added) && (withDice.added >= 2) && (withDice.added <= 8), `2d4 rolled: ${withDice.added}`);
      ctx.expect(withDice.total === withDice.raw + withDice.added, `the save's total ${withDice.total} = the roll ${withDice.raw} + the dice ${withDice.added}`);
      ctx.expect((await spent()) === 1, `one use spent (${await spent()})`);
      // 3. The same rule on a missed attack: the Guerrier's first weapon attack on the Magicien, d20 forced to 2 (not a natural 1).
      await setRule({ ...base, formula: "2d4" });
      await pause(2000);
      const missed = await missAttack(/Ajouter|Add/i);
      ctx.log(`attack with formula "2d4": ${JSON.stringify(missed)}`);
      if ( ctx.expect(missed.asked, "3. rule with `formula`: the question comes on the missed attack") ) {
        ctx.expect(Number.isInteger(missed.added) && (missed.added >= 2) && (missed.added <= 8), `attack: 2d4 rolled: ${missed.added}`);
        ctx.expect(Number.isFinite(missed.total) && (missed.total === missed.raw + missed.added), `attack: the total ${missed.total} = the roll ${missed.raw} + the dice ${missed.added}`);
        ctx.expect(Number.isFinite(missed.ac) && (missed.hit === (missed.total >= missed.ac)), `attack: total ${missed.total} against AC ${missed.ac}, ${missed.hit ? "hit" : "miss"}`);
        ctx.expect((await spent()) === 1, `attack: one use spent (${await spent()})`);
      }
      // 4. No use left: no question.
      const empty = await failSave(/Ajouter|Add/i);
      ctx.expect(!empty.asked && (empty.success === false), "4. no use left: the save fails, no question");
    }
  }
};
