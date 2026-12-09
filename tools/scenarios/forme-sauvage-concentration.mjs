/**
 * Issue #370: Concentration across a Wild Shape (PHB 2024: shape-shifting does not break it; a Moon druid casts her circle spells
 * in the form). Sylaene (druid 5, Circle of the Moon). A spell's dependent is played by a test effect on a target that carries
 * `flags.dnd5e.dependentOn` = the concentration effect's uuid, as dnd5e links a spell's effects and summons.
 *  1. Held through the form: Faerie Fire's concentration and its dependent survive the shape and the revert, still linked.
 *  2. Broken in the form: its dependent goes at once; Conjure Animals started in the form is the druid's concentration after the
 *     revert (not the old spell), and its dependent survives the deletion of the form actor, linked to the druid.
 */
const MODULE_ID = "dnd5e-combat";
const WOLF = "Compendium.dnd-monster-manual.actors.mmWolf0000000000";
const MARK = "das-test-wildshape-concentration";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

/** Page-side helpers, prepended to every script. */
const LIB = `
const tok = id => canvas.scene.tokens.get(id);
const concOf = actor => Array.from(actor?.concentration?.effects ?? []);
const spellActivity = (actor, identifier) => actor.items.find(i => i.system.identifier === identifier)?.system.activities.contents[0];
const dependent = (actor, effect) => actor.createEmbeddedDocuments("ActiveEffect", [{ name: "${MARK}", img: "icons/svg/aura.svg",
  flags: { dnd5e: { dependentOn: effect.uuid } } }]).then(r => r[0]);
const marks = actor => actor.effects.filter(e => e.name === "${MARK}").map(e => e.getFlag("dnd5e", "dependentOn"));
`;

export default {
  name: "forme-sauvage-concentration — concentration held, broken and started in a Wild Shape follows the druid on revert (#370)",

  async run(ctx) {
    const { tokens } = await ctx.scene();
    const find = name => tokens.find(t => t.name === name);
    if ( !find("Sylaene") || !find("Mage") || !find("Bandit") ) { ctx.log("Sylaene, Mage or Bandit missing: not applicable"); return; }
    const druid = await ctx.token("Sylaene");
    const mage = await ctx.token("Mage");
    const bandit = await ctx.token("Bandit");
    const original = druid.actorId;
    const run = async code => (await ctx.call("run-script", { code: LIB + code })).result;
    const tokenActor = () => run(`return tok("${druid.id}").actor.id;`);
    const state = () => run(`const a = tok("${druid.id}").actor;
      return { actor: a.id, conc: concOf(a).map(e => ({ id: e.id, uuid: e.uuid, item: e.name })),
        mage: marks(tok("${mage.id}").actor), bandit: marks(tok("${bandit.id}").actor) };`);

    const leave = async () => {
      if ( (await tokenActor()) === original ) return;
      const id = await run(`return tok("${druid.id}").actor.items.find(i => i.flags?.["${MODULE_ID}"]?.revertForm)?.id ?? null;`);
      if ( id ) await ctx.use({ tokenId: druid.id, itemId: id, activityType: "utility" });
      for ( let i = 0; i < 10; i++ ) { await pause(1000); if ( (await tokenActor()) === original ) break; }
    };
    const shape = async () => {
      const used = await ctx.use({ tokenId: druid.id, identifier: "wild-shape", activityType: "transform",
        usageConfig: { transform: { profile: MODULE_ID }, [MODULE_ID]: { wildForm: WOLF } } });
      ctx.expect(used.used, "Wild Shape used");
      for ( let i = 0; i < 10; i++ ) { await pause(1000); if ( (await tokenActor()) !== original ) break; }
      return (await tokenActor()) !== original;
    };
    const cleanup = () => run(`for ( const t of [tok("${mage.id}"), tok("${bandit.id}")] ) {
        const ids = t.actor.effects.filter(e => e.name === "${MARK}").map(e => e.id);
        if ( ids.length ) await t.actor.deleteEmbeddedDocuments("ActiveEffect", ids);
      }
      await tok("${druid.id}").actor.endConcentration(); await game.actors.get("${original}").endConcentration(); return true;`);
    ctx.restore(async () => { await leave(); await cleanup(); });
    await cleanup();

    // 1. Held through the form.
    await run(`const a = game.actors.get("${original}"); const e = await a.beginConcentrating(spellActivity(a, "faerie-fire"));
      await dependent(tok("${mage.id}").actor, e); return e.id;`);
    let s = await state();
    const held = s.conc[0];
    ctx.expect(held && s.mage[0] === held.uuid, `Faerie Fire's dependent hangs on the druid's concentration (${s.mage[0]})`);
    if ( !(await shape()) ) return;
    s = await state();
    ctx.expect(s.conc.length === 1 && s.conc[0].id === held.id, "the form holds the same concentration");
    ctx.expect(s.mage[0] === s.conc[0]?.uuid, `the dependent now hangs on the form's copy (${s.mage[0]})`);
    await leave();
    s = await state();
    ctx.expect(s.actor === original && s.conc.map(e => e.id).join() === held.id, "back: the druid still concentrates on Faerie Fire");
    ctx.expect(s.mage.length === 1 && s.mage[0] === held.uuid, `back: the dependent survives, linked to the druid (${s.mage[0]})`);

    // 2. Broken in the form, then Conjure Animals started in it.
    if ( !(await shape()) ) return;
    await run(`await tok("${druid.id}").actor.endConcentration(); return true;`);
    await pause(1500);
    s = await state();
    ctx.expect(s.conc.length === 0, "the concentration ends in the form");
    ctx.expect(s.mage.length === 0, "its dependent on the target goes with it, in the form");
    const started = await run(`const a = tok("${druid.id}").actor; const e = await a.beginConcentrating(spellActivity(a, "conjure-animals"));
      await dependent(tok("${bandit.id}").actor, e); return e.id;`);
    s = await state();
    ctx.expect(s.conc[0]?.id === started && s.bandit[0] === s.conc[0].uuid, "Conjure Animals concentrated in the form, its dependent linked");
    await leave();
    s = await state();
    ctx.expect(s.actor === original, "back to the druid");
    ctx.expect(s.conc.map(e => e.id).join() === started, `back: the druid concentrates on Conjure Animals, not the old spell (${s.conc.map(e => e.item)})`);
    ctx.expect(s.bandit.length === 1 && s.bandit[0] === s.conc[0]?.uuid, `back: Conjure Animals' dependent survives, linked to the druid (${s.bandit[0]})`);
    await run(`await game.actors.get("${original}").endConcentration(); return true;`);
    await pause(1500);
    ctx.expect((await state()).bandit.length === 0, "ending the druid's concentration removes that dependent");
  }
};
