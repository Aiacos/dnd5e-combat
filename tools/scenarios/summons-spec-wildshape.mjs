/**
 * Summons spec (prive/specs/SUMMONS.md), how a Wild Shape form ends, GM side. Sylaene (druid, Circle of the Moon) on her scene; the
 * form is given directly (`wildForm`), without the known-forms window. Wild Shape's uses are put back before each form.
 *  1. Wolf: a Bonus Action item to return (SUM-109); the form's temporary Hit Points; "Return to your form" removes the form actor and the temporary Hit Points stay on the
 *     druid (SUM-110).
 *  2. Wolf, then Incapacitated: the form ends (SUM-112).
 *  3. Wolf, then the clock past the form's end time: the form ends (SUM-113).
 *  4. Wolf, then Brown Bear (Wild Shape again) while in it: the wolf actor is removed, the bear's return leads to Sylaene (SUM-114).
 *  5. Wolf, then damage beyond the druid's Hit Points: the form ends (SUM-111), no Unconscious condition is put on the form actor
 *     (SUM-119); what the druid is left with (Hit Points, Unconscious) is written to the log (spec T1, T2).
 *  6. Wolf, in the Magicien's Moonbeam, its save failed: back to Sylaene (SUM-123).
 * Fixed: NPC saves ("best"), Legendary Resistance ("never"). Restored: form left, Hit Points, temporary Hit Points, statuses, Wild Shape's uses, the hook watching conditions.
 */
const MODULE_ID = "dnd5e-combat";
const BEAR = "Compendium.dnd-monster-manual.actors.mmBrownBear00000";
const WOLF = "Compendium.dnd-monster-manual.actors.mmWolf0000000000";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

/** GM page: watches the Unconscious condition created on any actor (ids kept in `globalThis.__sumUnconscious`). */
const WATCH = `globalThis.__sumUnconscious = [];
if ( globalThis.__sumWatch ) Hooks.off("createActiveEffect", globalThis.__sumWatch);
globalThis.__sumWatch = Hooks.on("createActiveEffect", e => { if ( e.statuses?.has("unconscious") ) globalThis.__sumUnconscious.push(e.parent?.id); });
return true;`;
const UNWATCH = `if ( globalThis.__sumWatch ) Hooks.off("createActiveEffect", globalThis.__sumWatch); delete globalThis.__sumWatch; return true;`;

export default {
  name: "summons spec — Wild Shape's ends: temporary HP kept, Incapacitated, duration, new form, 0 HP (SUM-110…114, 119, 123, T1, T2)",

  async run(ctx) {
    const { tokens } = await ctx.scene();
    if ( !tokens.some(t => t.name === "Sylaene") ) { ctx.log("Sylaene required: not applicable"); return; }
    const druid = await ctx.token("Sylaene");
    const original = druid.actorId;
    const gm = async (code, args={}) => (await ctx.call("run-script", { code, args, waitMs: 20000 })).result;
    const tokenData = async () => (await ctx.call("get-scene-object", { type: "Token", objectId: druid.id })).data;
    const grid = await ctx.gridSize();
    const actorOf = id => ctx.call("get-actor", { actorId: id }).catch(() => null);
    const start = await actorOf(original);
    const hp0 = start.system.attributes.hp.value;
    const temp0 = start.system.attributes.hp.temp ?? null;
    const usesOf = identifier => (start.items ?? []).filter(i => i.system?.identifier === identifier).map(i => ({ id: i._id, spent: i.system?.uses?.spent ?? 0 }));
    const uses0 = [...usesOf("wild-shape"), ...usesOf("circle-forms")];
    const revertItemOf = actor => (actor?.items ?? []).find(i => i.flags?.[MODULE_ID]?.revertForm);
    const leave = async () => {
      const t = await tokenData();
      if ( t.actorId === original ) return;
      const item = revertItemOf(await actorOf(t.actorId));
      if ( item ) await ctx.use({ tokenId: druid.id, itemId: item._id, activityType: "utility" });
      for ( let i = 0; (i < 10) && ((await tokenData()).actorId !== original); i++ ) await pause(1000);
    };
    const refill = () => gm(`const a = game.actors.get(args.a); for ( const u of args.uses ) await a.items.get(u.id)?.update({ "system.uses.spent": 0 }); return true;`,
      { a: original, uses: uses0 });
    ctx.restore(async () => {
      await gm(UNWATCH).catch(() => {});
      await leave();
      for ( const s of ["unconscious", "prone", "incapacitated"] ) await ctx.removeStatusEffects(druid, s).catch(() => {});
      await ctx.call("update-actor", { actorId: original, actorData: { "system.attributes.hp.value": hp0, "system.attributes.hp.temp": temp0 } });
      await gm(`const a = game.actors.get(args.a); for ( const u of args.uses ) await a.items.get(u.id)?.update({ "system.uses.spent": u.spent }); return true;`,
        { a: original, uses: uses0 }).catch(() => {});
    });
    for ( const [key, value] of [["npcSaveChoice", "best"], ["legendaryResistance", "never"]] ) {
      const was = await ctx.engine("setting", { key, value });
      ctx.restore(() => ctx.engine("setting", { key, value: was?.before ?? value }));
    }
    const reset = async () => {
      await leave();
      for ( const s of ["unconscious", "incapacitated"] ) await ctx.removeStatusEffects(druid, s).catch(() => {});
      await ctx.call("update-actor", { actorId: original, actorData: { "system.attributes.hp.value": hp0, "system.attributes.hp.temp": 0 } });
      await refill();
      await pause(800);
    };
    const shape = async (identifier, form) => {
      const was = (await tokenData()).actorId;
      const used = await ctx.use({ tokenId: druid.id, identifier, activityType: "transform",
        usageConfig: { transform: { profile: MODULE_ID }, [MODULE_ID]: { wildForm: form } } });
      // A new form taken in a form goes back to the druid first (SUM-114): the druid's own actor in between is not the new form yet.
      // Returning on it left the bear to arrive after the next step had begun (bench pass of 2026-12-15).
      const pending = id => (id === was) || (id === original);
      for ( let i = 0; (i < 15) && pending((await tokenData()).actorId); i++ ) await pause(1000);
      const t = await tokenData();
      if ( pending(t.actorId) ) ctx.log(`${identifier}: no new form (${JSON.stringify(used).slice(0, 300)})`);
      return { used: !!used.used, id: t.actorId, actor: (t.actorId !== original) ? await actorOf(t.actorId) : null };
    };
    const statuses = id => gm(`return Array.from(game.actors.get(args.id)?.statuses ?? []);`, { id });
    const back = async () => { for ( let i = 0; (i < 10) && ((await tokenData()).actorId !== original); i++ ) await pause(1000); return (await tokenData()).actorId === original; };

    // 1. SUM-110: the temporary Hit Points stay after returning.
    await reset();
    const wolf = await shape("wild-shape", WOLF);
    if ( !ctx.expect(!!wolf.actor, `Wild Shape into a Wolf (${wolf.actor?.name ?? "no form"})`) ) return;
    const revert = revertItemOf(wolf.actor);
    const activations = Object.values(revert?.system?.activities ?? {}).map(a => a.activation?.type);
    ctx.expect(activations.includes("bonus"), `SUM-109: the form has a Bonus Action item to return (${revert?.name ?? "none"}: ${activations.join(", ")})`);
    const temp = wolf.actor.system.attributes.hp.temp ?? 0;
    ctx.log(`form: HP ${wolf.actor.system.attributes.hp.value}/${wolf.actor.system.attributes.hp.max}, temporary ${temp}`);
    await leave();
    let after = (await actorOf(original)).system.attributes.hp;
    for ( let i = 0; (i < 6) && (after.temp !== temp); i++ ) { await pause(1000); after = (await actorOf(original)).system.attributes.hp; }
    ctx.expect((temp > 0) && !(await actorOf(wolf.id)) && (after.temp === temp),
      `SUM-110: returning removes the form actor; the temporary HP stay (form ${temp}, druid after ${after.temp})`);

    // 2. SUM-112: Incapacitated ends the form.
    await reset();
    const w2 = await shape("wild-shape", WOLF);
    if ( ctx.expect(!!w2.actor, "Wolf again") ) {
      await ctx.call("set-status", { tokenId: druid.id, statusId: "incapacitated", active: true });
      ctx.expect(await back(), "SUM-112: Incapacitated in the form, the druid returns");
      ctx.log(`after: Sylaene's statuses ${JSON.stringify(await statuses(original))}`);
    }

    // 3. SUM-113: past the end time, the form ends.
    await reset();
    const w3 = await shape("wild-shape", WOLF);
    if ( ctx.expect(!!w3.actor, "Wolf again") ) {
      const ends = w3.actor.flags?.[MODULE_ID]?.wildShape?.expiresAt;
      const now = await gm(`return game.time.worldTime;`);
      ctx.expect(Number.isFinite(ends) && (ends > now), `the form's end time is noted (${ends - now} s from now)`);
      await ctx.engine("advanceTime", { seconds: (ends - now) - 60 });
      await pause(2500);
      ctx.expect((await tokenData()).actorId === w3.id, "SUM-113 contrary: a minute before its end, the form is still on");
      await ctx.engine("advanceTime", { seconds: 61 });
      ctx.expect(await back(), "SUM-113: past its end time, the form ends");
    }

    // 4. SUM-114: a new form while in one goes back to the druid first.
    await reset();
    const w4 = await shape("wild-shape", WOLF);
    if ( ctx.expect(!!w4.actor, "Wolf again") ) {
      const bear = await shape("wild-shape", BEAR);
      ctx.expect(!!bear.actor && (bear.id !== w4.id) && !(await actorOf(w4.id)),
        `SUM-114: the Brown Bear form replaces the wolf, whose actor is removed (${bear.actor?.name ?? "no bear"})`);
      await leave();
      ctx.expect((await tokenData()).actorId === original, "SUM-114: returning from the bear leads to Sylaene, not to the wolf");
    }

    // 5. SUM-111, SUM-119, T1, T2: damage beyond the druid's Hit Points while in the form.
    await reset();
    await gm(WATCH);
    const w5 = await shape("wild-shape", WOLF);
    if ( ctx.expect(!!w5.actor, "Wolf again") ) {
      const hp = w5.actor.system.attributes.hp;
      const blow = hp.value + (hp.temp ?? 0) + 20;
      await ctx.engine("hurt", { tokenId: druid.id, amount: blow, type: "force" });
      ctx.expect(await back(), `SUM-111: ${blow} damage in the form (HP ${hp.value} + temporary ${hp.temp ?? 0}): the form ends`);
      await pause(2500);
      const marked = (await gm(`return globalThis.__sumUnconscious ?? [];`)) ?? [];
      ctx.expect(!marked.includes(w5.id), `SUM-119: the form actor at 0 HP is not marked Unconscious (marked: ${marked.join(", ") || "none"})`);
      const end = await actorOf(original);
      ctx.log(`T1/T2: Sylaene after the form: HP ${end.system.attributes.hp.value}/${end.system.attributes.hp.max}, temporary ${end.system.attributes.hp.temp ?? 0}, `
        + `statuses ${JSON.stringify(await statuses(original))}, Unconscious put on Sylaene: ${marked.includes(original)}`);
    }
    await gm(UNWATCH);

    // 6. SUM-123: in the wolf form, a failed save in the Magicien's Moonbeam — back to Sylaene. The form's Constitution saves get -40
    // (a failure whatever the roll; the form actor goes away with the form).
    await reset();
    const mage = tokens.some(t => t.name === "Magicien") ? await ctx.token("Magicien") : null;
    const w6 = mage ? await shape("wild-shape", WOLF) : null;
    if ( mage && ctx.expect(!!w6?.actor, "Wolf again, the Magicien on the scene") ) {
      await ctx.ensureItem(mage, "Compendium.dnd-players-handbook.spells.Item.phbsplMoonbeam00");
      ctx.restore(async () => {
        await gm(`const ids = canvas.scene.regions.filter(r => /Moonbeam|Rayon de lune/i.test(r.name)).map(r => r.id);
          await canvas.scene.deleteEmbeddedDocuments("Region", ids); const a = canvas.scene.tokens.get(args.id)?.actor;
          if ( a?.concentration?.effects?.size ) await a.endConcentration(); return ids.length;`, { id: mage.id }).catch(() => {});
      });
      await ctx.call("update-actor", { actorId: w6.id, actorData: { "system.abilities.con.bonuses.save": "-40" } });
      const at = await ctx.position(druid);
      const used = await ctx.use({ tokenId: mage.id, identifier: "moonbeam", activityType: "save", consume: false,
        area: { shape: "circle", x: at.x + (grid / 2), y: at.y + (grid / 2), radius: grid } });
      if ( used.usageMessageId ) await ctx.settle(used.usageMessageId, { timeoutMs: 45000 }).catch(() => null);
      ctx.expect(await back(), `SUM-123: the wolf fails its save in Moonbeam — back to Sylaene (${(await tokenData()).actorId === original ? "Sylaene" : "still the wolf"})`);
    }

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
