/**
 * Damage spec DAM-94, DAM-93 (journal §210): a knocked-out creature, in the Arène de test (Paladin, Bandit).
 * The Bandit is put in the knocked-out state directly (1 HP, Unconscious, the engine's flag): the scenario `assommer` already
 * plays the non-lethal blow that leads there.
 *  1. First Aid from the token menu: offered to an adjacent creature only (opposite: the entry is absent at a distance); the
 *     Paladin's Medicine check, d20 forced: a 1 fails and the Bandit stays knocked out, a 20 wakes him.
 *  2. New damage to a knocked-out creature drops it to 0 under the ordinary rules: no more knocked-out flag, Dead (an NPC).
 * Put back: flag, Hit Points, states, positions.
 */
const MODULE_ID = "dnd5e-combat";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const STATES = ["unconscious", "incapacitated", "prone", "dead", "stable", "bloodied"];

export default {
  name: "damage — First Aid wakes a knocked-out creature (Medicine DC 10), new damage drops it to 0",

  async run(ctx) {
    const { tokens } = await ctx.scene();
    if ( ["Paladin", "Bandit"].some(n => !tokens.some(t => t.name === n)) ) { ctx.log("Paladin and Bandit needed: not applicable"); return; }
    const pal = await ctx.token("Paladin");
    const bandit = await ctx.token("Bandit");
    const grid = await ctx.gridSize();
    const script = async (code, args) => (await ctx.call("run-script", { code, args }))?.result;
    const homes = new Map();
    for ( const t of [pal, bandit] ) homes.set(t.id, { pos: await ctx.position(t), hp: await ctx.hp(t) });
    const g = homes.get(pal.id).pos;

    const setFlag = value => ctx.call("update-scene-object", { type: "Token", objectId: bandit.id,
      data: { [`delta.flags.${MODULE_ID}.knockedOut`]: value } });
    const clear = async () => {
      for ( const s of STATES ) {
        await ctx.removeStatusEffects(bandit, s);
        if ( s !== "bloodied" ) await ctx.call("set-status", { tokenId: bandit.id, statusId: s, active: false }).catch(err => ctx.log(`${s}: ${err.message}`));
      }
    };
    ctx.restore(async () => {
      await setFlag(null);
      for ( const [id, h] of homes ) {
        await ctx.call("move-token", { tokenId: id, x: h.pos.x, y: h.pos.y, elevation: h.pos.elevation ?? 0 });
        await ctx.setHp(tokens.find(t => t.id === id), h.hp);
      }
      await pause(500);
      await clear();
    });
    ctx.restore(() => script("CONFIG.Dice.randomUniform = foundry.dice.MersenneTwister.random; return true;"));

    const stateOf = () => script(`
      const actor = canvas.tokens.get(args.t)?.actor;
      return { hp: actor.system.attributes.hp.value, statuses: [...actor.statuses], knockedOut: !!actor.getFlag(args.m, "knockedOut") };`,
    { t: bandit.id, m: MODULE_ID });
    const knockOut = async () => {
      await clear();
      await ctx.setHp(bandit, 1);
      await ctx.call("set-status", { tokenId: bandit.id, statusId: "unconscious", active: true });
      await setFlag(true);
      await pause(600);
      return stateOf();
    };
    const placeAt = async squares => {
      await ctx.call("move-token", { tokenId: bandit.id, x: g.x + (squares * grid), y: g.y, elevation: g.elevation ?? 0 });
      await pause(700);
    };
    const aidEntry = async () => {
      const menu = await ctx.engine("menu", { tokenId: pal.id, targetId: bandit.id });
      return (menu.labels ?? []).find(l => /Medicine|Médecine/.test(l)) ?? null;
    };

    // 1. First Aid.
    const ko = await knockOut();
    if ( !ctx.expect(ko.knockedOut && ko.statuses.includes("unconscious") && (ko.hp === 1),
      `the Bandit is knocked out: 1 HP, Unconscious, the engine's flag (${JSON.stringify(ko)})`) ) return;
    await placeAt(3);
    ctx.expect(!(await aidEntry()), "opposite: three squares away, the Paladin's menu offers no First Aid");
    await placeAt(1);
    const entry = await aidEntry();
    if ( !ctx.expect(!!entry, `adjacent, the Paladin's menu offers First Aid (${entry})`) ) return;

    /** First Aid with the d20 forced; returns the check's total and the Bandit's state after it. */
    const aid = async face => {
      const known = (await ctx.call("list-dialogs", {})).windows.map(w => w.id);
      const since = await ctx.lastMessageId();
      await ctx.engine("rigD20", { face, count: 1 });
      await ctx.engine("menu", { tokenId: pal.id, targetId: bandit.id, run: entry });
      // dnd5e's roll window is not a DialogV2: every new window is listed, the one with a « normal » button is answered.
      const dialog = await ctx.call("list-dialogs", { excludeIds: known, waitMs: 4000 });
      const rollWindows = (dialog?.windows ?? []).filter(w => (w.buttons ?? []).some(b => b.action === "normal"));
      for ( const w of rollWindows ) await ctx.call("answer-dialog", { id: w.id, button: "normal" });
      let total = null;
      for ( const until = Date.now() + 15000; (total === null) && (Date.now() < until); await pause(500) ) {
        const roll = (await ctx.messagesSince(since)).flatMap(m => m.rolls ?? []).find(r => /d20/.test(r.formula ?? ""));
        if ( roll ) total = roll.total ?? null;
      }
      await script("CONFIG.Dice.randomUniform = foundry.dice.MersenneTwister.random; return true;");
      await pause(2500);
      return { total, dialogs: rollWindows.length, after: await stateOf() };
    };
    const failed = await aid(1);
    ctx.expect(Number.isFinite(failed.total) && (failed.total < 10),
      `a 1 on the Medicine check: total ${failed.total}, under DC 10 (${failed.dialogs} roll window answered)`);
    ctx.expect(failed.after.knockedOut && failed.after.statuses.includes("unconscious"),
      `a failed check leaves the Bandit knocked out (${JSON.stringify(failed.after)})`);
    const success = await aid(20);
    ctx.expect(Number.isFinite(success.total) && (success.total >= 10), `a 20 on the Medicine check: total ${success.total}, DC 10 reached`);
    ctx.expect(!success.after.knockedOut && !success.after.statuses.includes("unconscious"),
      `a successful check wakes the Bandit: no longer Unconscious nor knocked out (${JSON.stringify(success.after)})`);

    // 2. New damage to a knocked-out creature.
    await knockOut();
    await ctx.engine("hurt", { tokenId: bandit.id, amount: 5, type: "slashing" });
    let hit = await stateOf();
    for ( let i = 0; (i < 20) && !(hit.statuses.includes("dead") && !hit.knockedOut); i++ ) { await pause(250); hit = await stateOf(); }
    ctx.expect(hit.hp === 0, `new damage drops the knocked-out Bandit to 0 HP (${hit.hp})`);
    ctx.expect(!hit.knockedOut && hit.statuses.includes("dead"),
      `the ordinary rules take over: no more knocked-out flag, Dead (${JSON.stringify(hit)})`);
  }
};
