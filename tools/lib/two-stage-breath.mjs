/**
 * Shared play of the two-stage breath scenarios (Silver Dragon's Paralyzing Breath, Brass Dragon's Sleep Breath): the first failure gives
 * a first condition until the end of the target's next turn, when the save is repeated; the second failure gives a second condition,
 * placed as the item's own effect (`tally.effect`, text layer `monsterStages`), and the first-stage effect ends.
 * Spell Arena: the Caster (NPC) borrows the breath; the "Ennemi au contact" fails or succeeds by a forced Constitution save modifier.
 * Each case restores everything it touched (effects, hit points, immunities, combat) before the next.
 */
import { ARENE_SORTS } from "./stages.mjs";

const MODULE_ID = "dnd5e-combat";
const MARK = "Scenario two-stage breath: forced Constitution save";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export const ARENA = ARENE_SORTS.name;

/**
 * @param {object} ctx                scenario context
 * @param {object} cfg
 * @param {string} cfg.breath         compendium UUID of the breath item (on its creature)
 * @param {string} cfg.first          first-stage condition
 * @param {string} cfg.second         second-stage condition
 * @param {string} cfg.firstEffect    id of the first-stage effect
 * @param {string} cfg.secondEffect   id of the second-stage effect
 * @param {number} cfg.seconds        the second-stage effect's own length, in seconds
 * @param {(h: object) => Promise<void>} cfg.stageTwoCases   checks only this breath has, played right after the second failure (helpers `h`)
 * @param {string} [cfg.targetName]  the target token (default: "Ennemi au contact", an NPC the GM client rolls for)
 * @param {boolean} [cfg.only]    play only `moreParts`, not the standard cases
 * @param {(h: object) => Promise<void>} [cfg.moreParts]     further cases only this breath has (each through `h.part`)
 */
export async function playTwoStageBreath(ctx, cfg) {
  const names = ["Lanceur", cfg.targetName ?? "Ennemi au contact"];
  const { tokens } = await ctx.scene();
  if ( !names.every(n => tokens.some(t => t.name === n)) ) { ctx.log(`${names.join(", ")} required (tools/arene-sorts.mjs): not applicable`); return; }
  if ( !JSON.stringify((await ctx.call("list-compendiums", {}).catch(() => null)) ?? "").includes("dnd-monster-manual.actors") ) { ctx.log("Monster Manual missing: not applicable"); return; }
  const [caster, target] = await Promise.all(names.map(n => ctx.token(n)));
  const sceneId = (await ctx.scene()).sceneId;
  const { data: tok } = await ctx.call("get-scene-object", { type: "Token", objectId: target.id });
  const where = tok.actorLink ? { documentType: "Actor", id: tok.actorId } : { uuid: `Scene.${sceneId}.Token.${target.id}.Actor.${tok.actorId}` };
  const script = code => ctx.call("run-script", { code }).then(r => r?.result);
  const actorOf = `canvas.scene.tokens.get("${target.id}").actor`;

  const { data } = await ctx.call("get-compendium-entry", { uuid: cfg.breath });
  const { _id, folder, ownership, _stats, ...itemData } = data;
  ((itemData.flags ??= {}).dnd5e ??= {}).sourceId = cfg.breath;
  const breath = (await ctx.call("upsert-actor-item", { actorId: caster.actorId, itemData, match: { path: "flags.dnd5e.sourceId", value: cfg.breath } })).id;

  let identifier = null;
  const breathEffects = async () => identifier ? ctx.effectsFrom(target, identifier) : [];
  const statuses = async () => (await script(`return [...(${actorOf}.statuses ?? [])];`)) ?? [];
  /** What the target carries from the breath: name, statuses, origin item, own length, suspended or not. */
  const carried = async () => (await script(`return ${actorOf}.effects.filter(e => (e.origin ?? "").includes(".Item.${breath}") || (e.system?.origin?.item ?? "").includes("${breath}"))
    .map(e => ({ id: e._source._id, name: e.name, statuses: [...e.statuses], duration: e._source.duration, suppressed: !!e.isSuppressed, from: e._stats?.compendiumSource ?? e._stats?.duplicateSource ?? null }));`)) ?? [];
  const removeMark = async () => {
    const marks = (await script(`return ${actorOf}.effects.filter(e => e.name === ${JSON.stringify(MARK)}).map(e => e.id);`)) ?? [];
    for ( const id of marks ) await ctx.call("remove-embedded-effect", { ...where, effectId: id }).catch(() => {});
  };
  const force = async bonus => {
    await removeMark();
    await ctx.call("upsert-embedded-effect", { ...where, effectData: { name: MARK, img: "icons/svg/downgrade.svg", transfer: false, disabled: false,
      changes: [{ key: "system.abilities.con.bonuses.save", mode: 2, value: String(bonus) }] } });
    await pause(500);
  };
  const clear = async () => {
    for ( const e of await breathEffects() ) await ctx.call("remove-embedded-effect", { ...where, effectId: e.id }).catch(() => {});
    for ( const s of [cfg.first, cfg.second, "prone"] ) await ctx.removeStatusEffects(target, s).catch(() => {});
    await pause(400);
  };
  const ciBefore = await script(`return [...${actorOf}.system.traits.ci.value];`);
  const setImmune = async list => { await script(`await ${actorOf}.update({ "system.traits.ci.value": ${JSON.stringify(list)} }); return true;`); await pause(300); };
  const reset = async () => {
    if ( ctx.ownCombat ) { await ctx.call("end-combat", { combatId: ctx.ownCombat }).catch(() => {}); ctx.ownCombat = null; }
    await clear();
    await setImmune(ciBefore ?? []);
    await ctx.setHp(target, 999).catch(() => {});
    await pause(600);
  };
  const hp0 = await ctx.hp(target);
  ctx.restore(async () => {
    await reset();
    await removeMark();
    await ctx.setHp(target, hp0).catch(() => {});
    await ctx.call("remove-embedded-item", { documentType: "Actor", id: caster.actorId, itemId: breath }).catch(() => {});
  });

  // What the engine reads from the item.
  const layer = await script(`const it = canvas.scene.tokens.get("${caster.id}").actor.items.get("${breath}");
    const c = game.modules.get("${MODULE_ID}").api.content.of(it); const trig = c?.entry?.triggers ?? [];
    return { id: c?.identifier ?? null, tally: trig.flatMap(t => t.do ?? []).find(d => d.type === "resave" && d.tally)?.tally ?? null,
      secondResave: trig.some(t => t.fromEffect === "${cfg.secondEffect}" && (t.do ?? []).some(d => d.type === "resave")),
      secondRemoves: trig.some(t => t.on === "isDamaged" && (t.do ?? []).some(d => d.type === "remove") && t.fromEffect === "${cfg.secondEffect}"),
      firstRemoves: trig.some(t => t.on === "isDamaged" && t.fromEffect === "${cfg.firstEffect}"),
      ends: c?.entry?.effectEnds ?? null, wake: c?.entry?.actionEnds ?? null };`);
  identifier = layer?.id ?? null;
  ctx.expect(!!identifier, `identifier of the breath (${identifier})`);
  ctx.expect(layer?.tally?.status === cfg.second && layer?.tally?.effect === cfg.secondEffect && !layer?.tally?.replaces,
    `the counted save places the second stage's effect (${JSON.stringify(layer?.tally)})`);
  ctx.expect(!layer?.ends, `the first stage has no length in turns: its save ends it (${JSON.stringify(layer?.ends)})`);
  ctx.expect(!layer?.firstRemoves, "damage is not read as ending the first stage");

  const state = async () => { const s = await ctx.combat(); return s.combat ?? s.combats?.[0] ?? s; };
  const current = async () => { const c = await state(); return c.combatants?.find(x => x.id === c.currentCombatantId)?.tokenId ?? null; };
  const fight = async () => {
    await ctx.startCombat([caster, target]);
    const combat = await state();
    for ( const [t, v] of [[caster, 20], [target, 10]] ) await ctx.call("set-initiative", { combatantId: combat.combatants.find(x => x.tokenId === t.id).id, value: v, combatId: ctx.ownCombat });
    for ( let i = 0; (i < 3) && ((await current()) !== caster.id); i++ ) { await ctx.call("previous-turn", { combatId: ctx.ownCombat }); await ctx.quiet("back to the Caster's turn"); }
    return (await current()) === caster.id;
  };
  const resavesSince = async since => (await ctx.messagesSince(since)).filter(m => (m.type === "usage") && m.flags?.[MODULE_ID]?.resave);
  const box = await ctx.box(target);
  /** The breath on the target with a failed save; returns the usage message id. */
  const breathe = async () => {
    await force(-40);
    const used = await ctx.use({ tokenId: caster.id, itemId: breath, activityType: "save", targetTokenIds: [target.id], consume: false,
      area: { shape: "rectangle", ...box } });
    const r = await ctx.settle(used.usageMessageId, { timeoutMs: 45000 }).catch(() => null);
    await pause(1500);
    ctx.expect(r?.targets?.find(t => t.name === target.name)?.save?.success === false, "the Enemy fails the first save");
    return used.usageMessageId;
  };
  /** Passes turns until a repeated-save card appears after `since`; settles it. `turns`: how many it took. */
  const repeat = async (since, label, max=3) => {
    let resave = null, turns = 0;
    for ( ; (turns < max) && !resave; ) {
      await ctx.nextTurn(); turns++;
      // The card as soon as it is there; the turn that brings none keeps its 3 s.
      for ( const stop = Date.now() + 3000; !resave && (Date.now() < stop); ) { await pause(200); resave = (await resavesSince(since))[0] ?? null; }
    }
    if ( !ctx.expect(!!resave, `${label}: the save is repeated at the end of the Enemy's turn`) ) return null;
    const r = await ctx.settle(resave.id, { timeoutMs: 45000 }).catch(() => null);
    await pause(1500);
    return { id: resave.id, turns, save: r?.targets?.find(t => t.name === target.name)?.save ?? null, counted: !!resave.flags[MODULE_ID].resave.tally };
  };
  const part = async (name, fn) => {
    try { await fn(); } catch ( err ) { ctx.expect(false, `${name}: ${err.message}`); }
    await reset();
  };
  const std = (name, fn) => cfg.only ? null : part(name, fn);
  const startFight = async () => ctx.expect(await fight(), "combat: on the Caster's turn");
  /** Plays to the second stage: the breath, a failed repeated save. Rends the card id of that save, or null. */
  const toSecondStage = async () => {
    if ( !await startFight() ) return null;
    const since = await breathe();
    const r = await repeat(since, "to the second stage");
    if ( !r ) return null;
    ctx.expect(r.save?.success === false && (await statuses()).includes(cfg.second), `the second stage is placed (${(await statuses()).join(", ") || "none"})`);
    return r.id;
  };
  const h = { ctx, cfg, toSecondStage, identifier: () => identifier, messagesSince: id => ctx.messagesSince(id), caster, target, breath, script, actorOf, statuses, carried, force, breathe, repeat, resavesSince, part, startFight, setImmune, nextTurn: () => ctx.nextTurn(), pause, layer, breathEffects };

  // 1. First failure only: first condition alone; the repeated save succeeds: nothing is left.
  await std("first failure, then a success", async () => {
    if ( !await startFight() ) return;
    const since = await breathe();
    const first = await statuses();
    ctx.expect(first.includes(cfg.first) && !first.includes(cfg.second), `first failure: ${cfg.first} only (${first.join(", ") || "none"})`);
    ctx.expect((await carried()).some(e => e.statuses.includes(cfg.first)), "the first-stage effect is carried");
    await force(40);
    const r = await repeat(since, "success case");
    if ( !r ) return;
    ctx.expect(r.counted, "a counted save (second failure ends the first stage)");
    ctx.expect(r.save?.success === true, `the repeated save succeeds (${r.save?.total})`);
    const after = await statuses();
    ctx.expect(!after.includes(cfg.first) && !after.includes(cfg.second), `success on the repeat: nothing left (${after.join(", ") || "none"})`);
    ctx.expect(!(await breathEffects()).length, "no effect of the breath is left on the Enemy");
  });

  // 2. Two failures: the second stage's effect is placed, the first stage's effect is gone.
  await std("two failures", async () => {
    if ( !await startFight() ) return;
    const since = await breathe();
    const r = await repeat(since, "failure case");
    if ( !r ) return;
    ctx.expect(r.save?.success === false, `the repeated save fails (${r.save?.total})`);
    const now = await statuses();
    ctx.expect(now.includes(cfg.second) && !now.includes(cfg.first), `second failure: ${cfg.second}, no longer ${cfg.first} (${now.join(", ") || "none"})`);
    const fx = await carried();
    const two = fx.filter(e => e.statuses.includes(cfg.second));
    ctx.expect(two.length === 1 && !two[0].suppressed, `one effect of the item carries ${cfg.second} (${JSON.stringify(two.map(e => e.name))})`);
    ctx.expect(!fx.some(e => e.statuses.includes(cfg.first)), "the first-stage effect is gone");
    ctx.expect(two[0]?.duration?.units === "seconds" && two[0]?.duration?.value === cfg.seconds, `its own length: ${cfg.seconds} s (${JSON.stringify(two[0]?.duration)})`);
    await cfg.stageTwoCases({ ...h, secondId: r.id });
  });

  await cfg.moreParts?.(h);

  // 3. A target immune to the second condition: the first stage ends, nothing is placed.
  await std("immune to the second condition", async () => {
    if ( !await startFight() ) return;
    const since = await breathe();
    await setImmune([...(ciBefore ?? []), cfg.second]);
    const r = await repeat(since, "immune case");
    if ( !r ) return;
    const now = await statuses();
    ctx.expect(!now.includes(cfg.second) && !now.includes(cfg.first), `immune: nothing placed, the first stage ended (${now.join(", ") || "none"})`);
    ctx.expect(!(await breathEffects()).length, "no effect of the breath is left on the Enemy");
  });
}
