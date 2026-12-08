/**
 * #349 (§655): Petrifying Breath of the Gorgon (Monster Manual). First failure: Restrained, and the save is repeated at the end of the
 * target's next turn; second failure: Petrified instead of Restrained; a success on the repeat ends the effect. The data lists both
 * effects (Restrained, Petrified) on its one save activity, and dnd5e applied both at the first failure.
 * Spell Arena: the Caster (NPC) borrows the breath; the "Ennemi au contact" fails or succeeds by a forced save modifier.
 *  - the text layer drops the Petrified effect and reads the tally with "replaces: restrained";
 *  - first failure: Restrained, not Petrified;
 *  - second failure (end of its next turn): Petrified, no longer Restrained;
 *  - first failure then a success on the repeat: the effect ends.
 * Restores the positions, hit points, effects, combat and the lent item.
 */
import { ARENE_SORTS } from "../lib/stages.mjs";

const MODULE_ID = "dnd5e-combat";
const BREATH = "Compendium.dnd-monster-manual.actors.Actor.mmGorgon00000000.Item.mmPetrifyingBrea";
const SAVE = "reU3RXAk0MdPmKCl";
const MARK = "Scenario #349: forced Constitution save";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  name: "issue-349 — Gorgon's Petrifying Breath: Restrained first, Petrified only on the second failure (Spell Arena)",
  scene: ARENE_SORTS.name,

  async run(ctx) {
    const names = ["Lanceur", "Ennemi au contact"];
    const { tokens } = await ctx.scene();
    if ( !names.every(n => tokens.some(t => t.name === n)) ) { ctx.log(`${names.join(", ")} required (tools/arene-sorts.mjs): not applicable`); return; }
    if ( !JSON.stringify((await ctx.call("list-compendiums", {}).catch(() => null)) ?? "").includes("dnd-monster-manual.actors") ) { ctx.log("Monster Manual missing: not applicable"); return; }
    const [caster, target] = await Promise.all(names.map(n => ctx.token(n)));
    const sceneId = (await ctx.scene()).sceneId;
    const { data: tok } = await ctx.call("get-scene-object", { type: "Token", objectId: target.id });
    const where = tok.actorLink ? { documentType: "Actor", id: tok.actorId } : { uuid: `Scene.${sceneId}.Token.${target.id}.Actor.${tok.actorId}` };
    const script = code => ctx.call("run-script", { code }).then(r => r?.result);

    const { data } = await ctx.call("get-compendium-entry", { uuid: BREATH });
    const { _id, folder, ownership, _stats, ...itemData } = data;
    ((itemData.flags ??= {}).dnd5e ??= {}).sourceId = BREATH;
    const breath = (await ctx.call("upsert-actor-item", { actorId: caster.actorId, itemData, match: { path: "flags.dnd5e.sourceId", value: BREATH } })).id;

    let identifier = null;
    const breathEffects = async () => identifier ? ctx.effectsFrom(target, identifier) : [];
    const statuses = async () => (await script(`return [...(canvas.scene.tokens.get("${target.id}").actor.statuses ?? [])];`)) ?? [];
    const removeMark = async () => {
      const marks = (await script(`return canvas.scene.tokens.get("${target.id}").actor.effects.filter(e => e.name === ${JSON.stringify(MARK)}).map(e => e.id);`)) ?? [];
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
      for ( const s of ["restrained", "petrified"] ) await ctx.removeStatusEffects(target, s).catch(() => {});
      await pause(400);
    };
    const reset = async () => {
      if ( ctx.ownCombat ) { await ctx.call("end-combat", { combatId: ctx.ownCombat }).catch(() => {}); ctx.ownCombat = null; }
      await clear();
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
      const c = game.modules.get("${MODULE_ID}").api.content.of(it); return { id: c?.identifier ?? null, drops: c?.entry?.dropsEffects ?? null,
      tally: (c?.entry?.triggers ?? []).flatMap(t => t.do ?? []).find(d => d.type === "resave")?.tally ?? null };`);
    identifier = layer?.id ?? null;
    ctx.expect(!!identifier, `identifier of the breath (${identifier})`);
    ctx.expect(JSON.stringify(layer?.drops) === JSON.stringify(["ggyTZHJj11jkOFlX"]), `the Petrified effect is left out of the first failure (${JSON.stringify(layer?.drops)})`);
    ctx.expect(layer?.tally?.status === "petrified" && layer?.tally?.replaces === "restrained", `second failure: Petrified instead of Restrained (${JSON.stringify(layer?.tally)})`);

    const state = async () => { const s = await ctx.combat(); return s.combat ?? s.combats?.[0] ?? s; };
    const current = async () => { const c = await state(); return c.combatants?.find(x => x.id === c.currentCombatantId)?.tokenId ?? null; };
    const fight = async () => {
      await ctx.startCombat([caster, target]);
      const combat = await state();
      for ( const [t, v] of [[caster, 20], [target, 10]] ) await ctx.call("set-initiative", { combatantId: combat.combatants.find(x => x.tokenId === t.id).id, value: v, combatId: ctx.ownCombat });
      for ( let i = 0; (i < 3) && ((await current()) !== caster.id); i++ ) { await ctx.call("previous-turn", { combatId: ctx.ownCombat }); await pause(1500); }
      return (await current()) === caster.id;
    };
    const resavesSince = async since => (await ctx.messagesSince(since)).filter(m => (m.type === "usage") && m.flags?.[MODULE_ID]?.resave);
    const box = await ctx.box(target);
    /** The breath on the target with a failed save; returns the usage message id. */
    const breathe = async () => {
      await force(-40);
      const used = await ctx.use({ tokenId: caster.id, itemId: breath, activityId: SAVE, activityType: "save", targetTokenIds: [target.id], consume: false,
        area: { shape: "rectangle", ...box } });
      const r = await ctx.settle(used.usageMessageId, { timeoutMs: 45000 }).catch(() => null);
      await pause(1500);
      ctx.expect(r?.targets?.find(t => t.name === target.name)?.save?.success === false, "the Enemy fails the first save");
      return used.usageMessageId;
    };
    /** Ends the target's next turn and settles the repeated save. */
    const repeat = async since => {
      let resave = null;
      for ( let turn = 0; (turn < 3) && !resave; turn++ ) {
        await ctx.nextTurn();
        await pause(3000);
        resave = (await resavesSince(since))[0] ?? null;
      }
      if ( !ctx.expect(!!resave, "the save is repeated at the end of the Enemy's turn") ) return null;
      ctx.expect(!!resave.flags[MODULE_ID].resave.tally, "a counted save (second failure)");
      const r = await ctx.settle(resave.id, { timeoutMs: 45000 }).catch(() => null);
      await pause(1500);
      return r?.targets?.find(t => t.name === target.name)?.save ?? null;
    };

    const part = async (name, fn) => {
      try { await fn(); } catch ( err ) { ctx.expect(false, `${name}: ${err.message}`); }
      await reset();
    };

    // 1. Two failures: Restrained, then Petrified instead.
    await part("two failures", async () => {
      if ( !ctx.expect(await fight(), "combat: on the Caster's turn") ) return;
      const since = await breathe();
      const first = await statuses();
      ctx.expect(first.includes("restrained") && !first.includes("petrified"), `first failure: Restrained, not Petrified (${first.join(", ") || "none"})`);
      const save = await repeat(since);
      if ( !save ) return;
      ctx.expect(save.success === false, `the repeated save fails (${save.total})`);
      const second = await statuses();
      ctx.expect(second.includes("petrified") && !second.includes("restrained"), `second failure: Petrified instead of Restrained (${second.join(", ") || "none"})`);
    });

    // 2. A failure, then a success on the repeat: the effect ends.
    await part("failure then success", async () => {
      if ( !ctx.expect(await fight(), "combat: on the Caster's turn") ) return;
      const since = await breathe();
      ctx.expect((await statuses()).includes("restrained"), "first failure: Restrained");
      await force(40);
      const save = await repeat(since);
      if ( !save ) return;
      ctx.expect(save.success === true, `the repeated save succeeds (${save.total})`);
      const after = await statuses();
      ctx.expect(!after.includes("restrained") && !after.includes("petrified"), `success on the repeat: the effect ends (${after.join(", ") || "none"})`);
      ctx.expect(!(await breathEffects()).length, "no effect of the breath is left on the Enemy");
    });
  }
};
