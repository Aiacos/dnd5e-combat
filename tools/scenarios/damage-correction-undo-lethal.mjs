/**
 * Damage spec DAM-55 (journal §396 bis, issue #397): undoing a GM correction that dropped a creature to 0 Hit Points. Arène de test,
 * Magicien and Bandit (an ordinary NPC).
 *  1. Ray of Frost corrected as a hit at maximum on a Bandit left with 3 Hit Points: it drops to 0, Dead. « Annuler la correction »
 *     answers without an error, gives the Hit Points back, Dead and Ray of Frost's effect are gone, the card is marked undone.
 *  2. Opposite: a Bandit already Dead at 0 Hit Points before the correction stays Dead at 0 after the undo; Ray of Frost's effect is
 *     gone and the card is marked undone.
 * The other opposite (a correction that did not drop the creature is undone as before) is in `damage-gm-correction`.
 * Before the fix the undo deleted Dead itself while the Hit Points written back made its owners take it off too (the engine's
 * `clearDeathMarks`, dnd5e's `updateDowned`); the second deletion threw and skipped the rest. Guard: tests/damage-spec-guards.test.mjs.
 * The Bandit gets 200 more maximum HP while the scenario runs. Put back: Hit Points, maximum HP, effects.
 */
const MODULE_ID = "dnd5e-combat";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  name: "damage — undoing a correction that dropped a creature to 0 gives everything back; one already Dead stays Dead (DAM-55)",

  async run(ctx) {
    const { tokens } = await ctx.scene();
    if ( ["Magicien", "Bandit"].some(n => !tokens.some(t => t.name === n)) ) { ctx.log("Magicien and Bandit needed: not applicable"); return; }
    const mage = await ctx.token("Magicien");
    const bandit = await ctx.token("Bandit");
    const script = async (code, args) => (await ctx.call("run-script", { code, args }))?.result;

    const original = await script(`const a = canvas.tokens.get(args.t).actor;
      return { hp: a.system.attributes.hp.value, tempmax: a.system.attributes.hp.tempmax ?? 0, effects: a.effects.map(e => e.id) };`,
    { t: bandit.id });
    ctx.restore(async () => {
      await ctx.setHp(bandit, original.hp);
      await script(`const a = canvas.tokens.get(args.t).actor;
        await a.update({ "system.attributes.hp.tempmax": args.o.tempmax });
        await new Promise(r => setTimeout(r, 500));
        const extra = a.effects.filter(e => !args.o.effects.includes(e.id) && !e.statuses.has("bloodied")).map(e => e.id);
        if ( extra.length ) await a.deleteEmbeddedDocuments("ActiveEffect", extra);
        return true;`, { t: bandit.id, o: original });
    });
    const state = () => script(`const a = canvas.tokens.get(args.t).actor;
      return { hp: a.system.attributes.hp.value, statuses: [...a.statuses],
        effects: a.effects.filter(e => !args.effects.includes(e.id) && !e.statuses.has("bloodied") && !e.statuses.has("dead")).map(e => e.name) };`,
    { t: bandit.id, effects: original.effects });
    const waitFor = async test => {
      let s = await state();
      for ( let i = 0; (i < 20) && !test(s); i++ ) { await pause(250); s = await state(); }
      return s;
    };

    const activity = await script(`const item = canvas.tokens.get(args.t).actor.items.find(i => i.system.identifier === "ray-of-frost");
      return item?.system.activities.find(a => a.type === "attack")?.uuid ?? null;`, { t: mage.id });
    if ( !ctx.expect(!!activity, "Ray of Frost on the Magicien") ) return;
    const target = await script("return canvas.tokens.get(args.t).document.uuid;", { t: bandit.id });
    const correct = () => script(`return game.modules.get("dnd5e-combat").api.correction.apply(args.input);`,
      { input: { activity, targets: [target], attack: "hit", damage: "max", effects: true } });
    const undo = messageId => script(`try { return { ok: await game.modules.get("dnd5e-combat").api.correction.undo(args.m) }; }
      catch(err) { return { ok: false, error: err.message }; }`, { m: messageId });
    const marked = messageId => script(`return !!game.messages.get(args.m)?.getFlag(args.mod, "correctionUndone");`,
      { m: messageId, mod: MODULE_ID });

    await script(`await canvas.tokens.get(args.t).actor.update({ "system.attributes.hp.tempmax": 200 }); return true;`, { t: bandit.id });

    // 1. The correction drops the Bandit to 0, Dead; the undo gives everything back.
    await ctx.setHp(bandit, 3);
    await pause(400);
    const lethal = await correct();
    const down = await waitFor(s => s.statuses.includes("dead"));
    ctx.expect(lethal?.ok && (down.hp === 0) && down.statuses.includes("dead"), `the correction drops the Bandit to 0, Dead (${JSON.stringify(down)})`);
    const undone = await undo(lethal?.message);
    const back = await waitFor(s => !s.statuses.includes("dead") && !s.effects.length);
    ctx.expect(undone.ok === true, `« Annuler la correction » answers without an error (${JSON.stringify(undone)})`);
    ctx.expect((back.hp === 3) && !back.statuses.includes("dead"), `Hit Points back (${back.hp}), no longer Dead (${back.statuses.join(", ") || "no state"})`);
    ctx.expect(down.effects.length && !back.effects.length, `the effect the correction set is gone (after: ${back.effects.join(", ") || "none"})`);
    ctx.expect(await marked(lethal?.message), "the correction card is marked undone");

    // 2. Opposite: already Dead at 0 before the correction, still Dead at 0 after the undo.
    await ctx.setHp(bandit, 0);
    const dead = await waitFor(s => s.statuses.includes("dead"));
    if ( !ctx.expect(dead.statuses.includes("dead"), `the Bandit at 0 HP is Dead before the correction (${JSON.stringify(dead)})`) ) return;
    await pause(1000);
    const before = await state();
    const again = await correct();
    await pause(800);
    const hit = await state();
    const undoneAgain = await undo(again?.message);
    // Effects already there once Dead (Loot & Trade marks a corpse lootable) are not the correction's.
    const extra = s => s.effects.filter(name => !before.effects.includes(name));
    const after = await waitFor(s => !extra(s).length);
    await pause(800);
    const settled = await state();
    ctx.expect(again?.ok && extra(hit).length > 0, `the correction on a Dead Bandit sets its effect (${extra(hit).join(", ") || "none"})`);
    ctx.expect(undoneAgain.ok === true, `the undo answers without an error (${JSON.stringify(undoneAgain)})`);
    ctx.expect((settled.hp === 0) && settled.statuses.includes("dead"),
      `opposite: the Bandit already Dead stays Dead at 0 HP (${settled.hp} HP, ${settled.statuses.join(", ") || "no state"})`);
    ctx.expect(!extra(after).length, `the effect is gone (${extra(after).join(", ") || "none"})`);
    ctx.expect(await marked(again?.message), "the correction card is marked undone");
  }
};
