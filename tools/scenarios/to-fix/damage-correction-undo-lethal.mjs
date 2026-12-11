/**
 * Damage spec DAM-55 (journal §396 bis), engine differs: undoing a GM correction that dropped a creature to 0 Hit Points. Arène de
 * test, Magicien and Bandit (an ordinary NPC). Ray of Frost corrected as a hit at maximum on a Bandit left with fewer Hit Points:
 * it drops to 0, Dead; « Annuler la correction » must answer, give the Hit Points back, take Dead and Ray of Frost's effect off, and
 * mark the card undone.
 * Written before a fix (expected failures, seen three times on the bench 2026-12-11): the Hit Points written back make the engine
 * take its Dead off (`clearDeathMarks`) while the undo toggles it off too; the second deletion throws (« ActiveEffect
 * "dnd5edead0000000" does not exist »), the effect stays and the card is not marked undone. Guard: tests/damage-spec-guards.test.mjs.
 * The Bandit gets 200 more maximum HP while the scenario runs. Put back: Hit Points, maximum HP, effects.
 */
const MODULE_ID = "dnd5e-combat";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  name: "damage — undoing a correction that dropped a creature to 0 gives everything back (DAM-55, to fix)",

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

    const activity = await script(`const item = canvas.tokens.get(args.t).actor.items.find(i => i.system.identifier === "ray-of-frost");
      return item?.system.activities.find(a => a.type === "attack")?.uuid ?? null;`, { t: mage.id });
    if ( !ctx.expect(!!activity, "Ray of Frost on the Magicien") ) return;
    const target = await script("return canvas.tokens.get(args.t).document.uuid;", { t: bandit.id });

    await script(`await canvas.tokens.get(args.t).actor.update({ "system.attributes.hp.tempmax": 200 }); return true;`, { t: bandit.id });
    await ctx.setHp(bandit, 3);
    await pause(400);
    const lethal = await script(`return game.modules.get("dnd5e-combat").api.correction.apply(args.input);`,
      { input: { activity, targets: [target], attack: "hit", damage: "max", effects: true } });
    let down = await state();
    for ( let i = 0; (i < 20) && !down.statuses.includes("dead"); i++ ) { await pause(250); down = await state(); }
    ctx.expect(lethal?.ok && (down.hp === 0) && down.statuses.includes("dead"), `the correction drops the Bandit to 0, Dead (${JSON.stringify(down)})`);

    const undone = await script(`try { return { ok: await game.modules.get("dnd5e-combat").api.correction.undo(args.m) }; }
      catch(err) { return { ok: false, error: err.message }; }`, { m: lethal?.message });
    await pause(1500);
    const back = await state();
    const marked = await script(`return !!game.messages.get(args.m)?.getFlag(args.mod, "correctionUndone");`, { m: lethal?.message, mod: MODULE_ID });
    ctx.expect(undone.ok === true, `« Annuler la correction » answers without an error (${JSON.stringify(undone)})`);
    ctx.expect((back.hp === 3) && !back.statuses.includes("dead"), `Hit Points back (${back.hp}), no longer Dead (${back.statuses.join(", ") || "no state"})`);
    ctx.expect(down.effects.length && !back.effects.length, `the effect the correction set is gone (after: ${back.effects.join(", ") || "none"})`);
    ctx.expect(marked, "the correction card is marked undone");
  }
};
