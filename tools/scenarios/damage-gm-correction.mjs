/**
 * Damage spec DAM-54, DAM-55 (journal §396, §396 bis): the GM's correction, through the public `api.correction`, in the Arène de
 * test (Magicien, Bandit). The window (`api.correction.open`) is not driven: `apply` and `undo` are what its buttons call.
 *  1. Ray of Frost: hit, maximum → the maximum; minimum → the minimum; Critical Hit, maximum → more than the maximum; miss and
 *     damage none → nothing; the Bandit resistant to cold, hit, maximum → half.
 *  2. A save with damage (Thunderwave, else Acid Splash): failed → the maximum; succeeded → what its onSave says (half or none).
 *  3. Undo: a correction that took the Temporary Hit Points is undone: HP and Temporary HP back, Ray of Frost's effect gone;
 *     opposite: a second undo changes nothing. Hold Person (lent, save failed): its effect and the Magicien's concentration, then
 *     undone.
 * Engine differs, guarded in tests/damage-spec-guards.test.mjs: the Critical Hit outcome rolls ordinary damage (DAM-54, logged here,
 * not expected); the undo of a correction that dropped a creature to 0 stops on an error (DAM-55, scenario
 * to-fix/damage-correction-undo-lethal).
 * The Bandit (an ordinary NPC: the Zombi's Undead Fortitude could keep it at 1 HP) gets 200 more maximum HP while the scenario
 * runs, so that no correction drops it to 0 unless meant to.
 * Put back: Hit Points, Temporary HP, maximum HP, resistances, effects, concentration.
 */
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const STATES = ["unconscious", "incapacitated", "prone", "dead", "paralyzed", "bloodied"];

export default {
  name: "damage — the GM's correction replays an outcome (hit, Critical Hit, miss, save, max/min/none) and undoes it",

  async run(ctx) {
    const { tokens } = await ctx.scene();
    if ( ["Magicien", "Bandit"].some(n => !tokens.some(t => t.name === n)) ) { ctx.log("Magicien and Bandit needed: not applicable"); return; }
    const mage = await ctx.token("Magicien");
    const bandit = await ctx.token("Bandit");
    const script = async (code, args) => (await ctx.call("run-script", { code, args }))?.result;

    const original = await script(`const a = canvas.tokens.get(args.t).actor;
      return { hp: a.system.attributes.hp.value, temp: a.system.attributes.hp.temp ?? 0, tempmax: a.system.attributes.hp.tempmax ?? 0, dr: [...(a.system.traits.dr.value ?? [])],
        effects: a.effects.map(e => e.id) };`, { t: bandit.id });
    ctx.restore(async () => {
      await script(`const a = canvas.tokens.get(args.t).actor;
        await a.update({ "system.attributes.hp.temp": args.temp, "system.attributes.hp.tempmax": args.tempmax, "system.traits.dr.value": args.dr });
        const extra = a.effects.filter(e => !args.effects.includes(e.id) && !e.statuses.has("bloodied") && !e.statuses.has("dead")).map(e => e.id);
        if ( extra.length ) await a.deleteEmbeddedDocuments("ActiveEffect", extra);
        return true;`, { t: bandit.id, ...original });
      await ctx.setHp(bandit, original.hp);
      await pause(500);
      for ( const s of STATES ) await ctx.removeStatusEffects(bandit, s);
    });
    ctx.restore(() => script("const a = canvas.tokens.get(args.t).actor; if ( a.concentration?.effects?.size ) await a.endConcentration(); return true;",
      { t: mage.id }));

    /** The activity's uuid, its onSave rule and its damage at maximum, minimum and as a Critical Hit at maximum. */
    const activityOf = identifier => script(`
      const item = canvas.tokens.get(args.t).actor.items.find(i => i.system.identifier === args.id);
      const activity = item?.system.activities.find(a => ["attack", "save"].includes(a.type));
      if ( !activity ) return null;
      const total = async (critical, how) => {
        const config = activity.getDamageConfig({ isCritical: critical });
        let sum = 0;
        for ( const r of config.rolls ?? [] ) {
          // Marked critical on the roll itself, as dnd5e's roll process does (roll.options.isCritical).
          const roll = CONFIG.Dice.DamageRoll.fromConfig({ ...r, options: { ...(r.options ?? {}), isCritical: critical } }, config);
          await roll.evaluate({ [how]: true, allowInteractive: false });
          sum += roll.total;
        }
        return sum;
      };
      return { uuid: activity.uuid, type: activity.type, onSave: activity.damage?.onSave ?? null, parts: activity.damage?.parts?.length ?? 0,
        max: await total(false, "maximize"), min: await total(false, "minimize"), critMax: await total(true, "maximize") };`,
    { t: mage.id, id: identifier });
    const targetUuid = await script("return canvas.tokens.get(args.t).document.uuid;", { t: bandit.id });
    const correct = input => script(`return game.modules.get("dnd5e-combat").api.correction.apply(args.input);`,
      { input: { targets: [targetUuid], concentration: true, effects: true, ...input } });
    const undo = messageId => script(`return game.modules.get("dnd5e-combat").api.correction.undo(args.m);`, { m: messageId });
    const bState = () => script(`const a = canvas.tokens.get(args.t).actor;
      return { hp: a.system.attributes.hp.value, temp: a.system.attributes.hp.temp ?? 0, statuses: [...a.statuses],
        effects: a.effects.filter(e => !args.effects.includes(e.id) && !e.statuses.has("bloodied") && !e.statuses.has("dead")).map(e => e.name) };`, { t: bandit.id, effects: original.effects });
    const fresh = async () => {
      await script(`const a = canvas.tokens.get(args.t).actor;
        const extra = a.effects.filter(e => !args.effects.includes(e.id) && !e.statuses.has("bloodied") && !e.statuses.has("dead")).map(e => e.id);
        if ( extra.length ) await a.deleteEmbeddedDocuments("ActiveEffect", extra);
        await a.update({ "system.attributes.hp.temp": 0, "system.attributes.hp.tempmax": 200 }); return true;`, { t: bandit.id, effects: original.effects });
      await ctx.setHp(bandit, 200);
      await pause(400);
    };
    const loss = async input => {
      await fresh();
      const r = await correct(input);
      await pause(600);
      return { ok: r?.ok === true, lost: 200 - (await bState()).hp, r };
    };

    // 1. Attack outcomes and damage modes.
    const ray = await activityOf("ray-of-frost");
    if ( !ctx.expect(!!ray && (ray.type === "attack") && (ray.max > ray.min), `Ray of Frost on the Magicien (${JSON.stringify(ray)})`) ) return;
    const base = { activity: ray.uuid };
    const hitMax = await loss({ ...base, attack: "hit", damage: "max" });
    ctx.expect(hitMax.ok && (hitMax.lost === ray.max), `hit, maximum: ${hitMax.lost} HP lost, expected ${ray.max}`);
    const hitMin = await loss({ ...base, attack: "hit", damage: "min" });
    ctx.expect(hitMin.lost === ray.min, `hit, minimum: ${hitMin.lost} HP lost, expected ${ray.min}`);
    const crit = await loss({ ...base, attack: "critical", damage: "max" });
    // DAM-54 engine differs: the correction's Critical Hit rolls ordinary damage (guard in tests/damage-spec-guards.test.mjs).
    ctx.expect(crit.ok && (crit.lost >= ray.max), `Critical Hit, maximum: ${crit.lost} HP lost, at least the ordinary maximum ${ray.max}`);
    ctx.log(`DAM-54: a Critical Hit at maximum would be ${ray.critMax}; the correction dealt ${crit.lost}`);
    const miss = await loss({ ...base, attack: "miss", damage: "max" });
    ctx.expect(miss.ok && (miss.lost === 0), `opposite, miss: ${miss.lost} HP lost`);
    const none = await loss({ ...base, attack: "hit", damage: "none" });
    ctx.expect(none.ok && (none.lost === 0), `opposite, hit with damage « none »: ${none.lost} HP lost`);
    await script(`await canvas.tokens.get(args.t).actor.update({ "system.traits.dr.value": [...args.dr, "cold"] }); return true;`,
      { t: bandit.id, dr: original.dr });
    const resisted = await loss({ ...base, attack: "hit", damage: "max" });
    ctx.expect(resisted.lost === Math.floor(ray.max / 2), `resistant to cold, hit, maximum: ${resisted.lost} HP lost, expected ${Math.floor(ray.max / 2)}`);
    await script(`await canvas.tokens.get(args.t).actor.update({ "system.traits.dr.value": args.dr }); return true;`, { t: bandit.id, dr: original.dr });

    // 2. Save outcomes.
    const save = (await activityOf("thunderwave")) ?? (await activityOf("acid-splash"));
    if ( ctx.expect(!!save && (save.type === "save") && (save.parts > 0), `a save spell with damage on the Magicien (${JSON.stringify(save)})`) ) {
      const failed = await loss({ activity: save.uuid, save: "failed", damage: "max" });
      ctx.expect(failed.lost === save.max, `save failed, maximum: ${failed.lost} HP lost, expected ${save.max}`);
      const succeeded = await loss({ activity: save.uuid, save: "success", damage: "max" });
      const expected = { half: Math.floor(save.max / 2), full: save.max }[save.onSave ?? "half"] ?? 0;
      ctx.expect(succeeded.lost === expected, `save succeeded, onSave « ${save.onSave} »: ${succeeded.lost} HP lost, expected ${expected}`);
    }

    // 3. Undo: Hit Points, Temporary Hit Points, the effect set.
    const safeUndo = messageId => script(`try { return { ok: await game.modules.get("dnd5e-combat").api.correction.undo(args.m) }; }
      catch(err) { return { ok: false, error: err.message }; }`, { m: messageId });
    await fresh();
    await script(`await canvas.tokens.get(args.t).actor.update({ "system.attributes.hp.temp": 3 }); return true;`, { t: bandit.id });
    await pause(400);
    const hit = await correct({ ...base, attack: "hit", damage: "max" });
    await pause(800);
    const hurt = await bState();
    ctx.expect(hit?.ok && (hurt.hp === 200 - (ray.max - 3)) && (hurt.temp === 0),
      `the correction takes the 3 Temporary HP first (${JSON.stringify(hurt)})`);
    const undone = await safeUndo(hit?.message);
    await pause(1200);
    const back = await bState();
    ctx.expect(undone.ok === true, `« Annuler la correction » answers (${JSON.stringify(undone)})`);
    ctx.expect((back.hp === 200) && (back.temp === 3), `undone: ${back.hp} HP and ${back.temp} Temporary HP, expected 200 and 3`);
    ctx.expect(hurt.effects.length && !back.effects.length,
      `undone: the effect the correction set is gone (before ${hurt.effects.join(", ") || "none"}, after ${back.effects.join(", ") || "none"})`);
    const again = await safeUndo(hit?.message);
    await pause(500);
    const still = await bState();
    ctx.expect(!again.ok && !again.error && (still.hp === 200), `opposite: a second undo changes nothing (${JSON.stringify(again)}, ${still.hp} HP)`);

    // 3 bis. Undo: an effect and the caster's concentration.
    await ctx.ensureItem(mage, "Compendium.dnd5e.spells24.Item.phbsplHoldPerson");
    const hold = await activityOf("hold-person");
    if ( !ctx.expect(!!hold, "Hold Person lent to the Magicien") ) return;
    await fresh();
    const concentrating = () => script("return canvas.tokens.get(args.t).actor.concentration?.effects?.size ?? 0;", { t: mage.id });
    const held = await correct({ activity: hold.uuid, save: "failed", damage: "none" });
    await pause(800);
    const holdOn = await bState();
    const conc = await concentrating();
    ctx.expect(held?.ok && (holdOn.effects.length > 0) && (conc > 0),
      `Hold Person corrected (save failed): an effect on the Bandit (${holdOn.effects.join(", ")}), the Magicien concentrates (${conc})`);
    await undo(held?.message);
    await pause(1200);
    const holdOff = await bState();
    ctx.expect(!holdOff.effects.length && ((await concentrating()) === 0),
      `undone: the effect is gone (${holdOff.effects.join(", ") || "none"}) and so is the concentration`);
  }
};
