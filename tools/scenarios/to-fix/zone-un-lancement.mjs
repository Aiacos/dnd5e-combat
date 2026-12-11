/**
 * Core#358 — the later damage of a lasting area belongs to the cast that made it (DAMAGE.md DAM-05): a once-per-cast bonus is not
 * added again, nor offered again, on each tick of the area.
 * Spell arena: the Lanceur (an NPC: its windows open on the GM's client) and the Cible (999 HP), in combat. The Lanceur gets
 * Intelligence 18 (+4), Charisma 20 (+5), Empowered Evocation, Elemental Affinity with its Fire feature (dnd5e's rule bonus) and — with
 * Arcana Unleashed active in the bench world (ACTIVER=dnd-arcana-unleashed) — Arcane Overload, its uses raised to 3 for the test.
 *  1. Wall of Fire as a Wizard spell, a straight wall just west of the Cible (its burning side, away from the Lanceur, covers the Cible):
 *     the first damage holds Empowered Evocation and the +5 of Elemental Affinity; Power Surge is offered, ticked, one use spent.
 *  2. The Cible ends its turn on the burning side (another creature's turn): the tick's damage asks nothing, holds neither Empowered
 *     Evocation, nor Power Surge, nor the +5; no use spent.
 *  3. Back to the Lanceur's turn, a second Wall of Fire: a new cast — Empowered Evocation and the +5 on its first damage, Power Surge
 *     offered again.
 * Lent items, abilities, positions, HP, regions, combat and settings restored.
 */
import { ARENE_SORTS } from "../../lib/stages.mjs";
import { aun, available } from "../../lib/arcana.mjs";

const MODULE_ID = "dnd5e-combat";
const SRD = "Compendium.dnd5e";
const PHB = "Compendium.dnd-players-handbook";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  name: "zone-un-lancement — a lasting area's later damage belongs to its cast: no once-per-cast bonus again on a tick (Core#358)",
  scene: ARENE_SORTS.name,

  async run(ctx) {
    const { tokens } = await ctx.scene();
    if ( !["Lanceur", "Cible"].every(n => tokens.some(t => t.name === n)) ) { ctx.log("Lanceur and Cible required (tools/arene-sorts.mjs): not applicable"); return; }
    const caster = await ctx.token("Lanceur");
    const target = await ctx.token("Cible");
    const grid = ARENE_SORTS.grid;
    const P = (gx, gy) => ({ x: gx * grid, y: gy * grid });
    const script = async (code, args={}) => (await ctx.call("run-script", { code, args, waitMs: 20000 }))?.result;
    for ( const [key, value] of [["combatWindowUnlimited", false], ["combatWindowSeconds", 4]] ) {
      const { before } = await ctx.engine("setting", { key, value });
      ctx.restore(() => ctx.engine("setting", { key, value: before }).catch(() => {}));
    }
    const casterData = await ctx.call("get-actor", { actorId: caster.actorId });
    const abilities = casterData?.system?.abilities ?? {};
    const homes = new Map();
    for ( const t of [caster, target] ) homes.set(t.id, await ctx.position(t));
    const regions = [];
    ctx.restore(async () => {
      for ( const id of regions ) await ctx.call("delete-scene-object", { type: "Region", objectId: id }).catch(() => {});
      await pause(1000);
      for ( const t of [caster, target] ) {
        const h = homes.get(t.id);
        await ctx.call("move-token", { tokenId: t.id, x: h.x, y: h.y, elevation: h.elevation ?? 0 }).catch(() => {});
      }
      await ctx.call("update-actor", { actorId: caster.actorId, actorData: { "system.abilities.int.value": abilities.int?.value ?? 10,
        "system.abilities.cha.value": abilities.cha?.value ?? 10 } }).catch(() => {});
      await ctx.setHp(target, 999).catch(() => {});
    });
    await ctx.call("update-actor", { actorId: caster.actorId, actorData: { "system.abilities.int.value": 18, "system.abilities.cha.value": 20 } });
    await ctx.call("move-token", { tokenId: caster.id, ...P(5, 10), elevation: 0 });
    await ctx.call("move-token", { tokenId: target.id, ...P(9, 10), elevation: 0 });
    await ctx.setHp(target, 999);

    const arcana = await available(ctx);
    if ( !arcana ) ctx.log("dnd-arcana-unleashed inactive: Power Surge not played (ACTIVER=dnd-arcana-unleashed)");
    await ctx.ensureItem(caster, `${SRD}.classes24.Item.phbwzdEmpoweredE`);
    const probe = await ctx.call("get-compendium-entry", { uuid: `${SRD}.classes24.Item.phbscrElemAffFir` }).catch(() => null);
    const affinity = !!probe?.data?.effects?.length;
    if ( affinity ) {
      await ctx.ensureItem(caster, `${SRD}.classes24.Item.phbscrElementalA`);
      await ctx.ensureItem(caster, `${SRD}.classes24.Item.phbscrElemAffFir`);
    } else ctx.log("no \"Elemental Affinity: Fire\" with an effect in dnd5e (before 6.1): Elemental Affinity not played");
    const overload = arcana ? await ctx.ensureItem(caster, aun("feats", "aunArcaneOverlB1")) : null;
    const usesLeft = () => script(`return canvas.tokens.get(args.t)?.actor?.items.get(args.i)?.system.uses.value ?? null;`, { t: caster.id, i: overload });
    if ( overload ) await ctx.call("upsert-actor-item", { actorId: caster.actorId, itemData: { "system.uses.max": "3", "system.uses.spent": 0 }, match: { path: "_id", value: overload } });
    const wall = await ctx.ensureItem(caster, `${PHB}.spells.Item.phbsplWallofFire`, { system: { method: "atwill", sourceItem: "class:wizard" } });
    await pause(800);

    const bonusNames = d => (d.flags?.[MODULE_ID]?.bonuses ?? []).map(b => b.name ?? b.key ?? "");
    const has = (d, re) => bonusNames(d).some(n => re.test(n));
    const SURGE = /Overload|Surge/i;
    const EMPOWERED = /Empowered|améliorée/i;
    /** The +5 of Charisma as its own term of a roll's formula. */
    const holdsCha = d => (d.rolls ?? []).some(r => /(^|\+\s*)5(\s*$|\s*\+)/.test(String(r.formula ?? "").trim()));
    const describe = d => `${bonusNames(d).join(", ") || "no part"}; ${(d.rolls ?? []).map(r => r.formula).join(" | ")}`;
    const boxes = d => (d.fields ?? []).filter(f => (f.type === "checkbox") && String(f.name ?? "").startsWith("bonus-"));
    const boxLike = (d, re) => boxes(d).find(f => re.test(`${f.label ?? ""} ${f.name ?? ""}`)) ?? null;
    const tickSurge = d => (boxLike(d, SURGE) ? { fields: { [boxLike(d, SURGE).name]: true }, button: "strike" } : null);

    /** Runs `action`, answering each new GM window with `answer(dialog)`, until a damage card appears (or `waitMs`): cards and windows. */
    const watch = async (action, answer, { waitMs=20000 }={}) => {
      const known = new Set(((await ctx.call("list-dialogs", {}).catch(() => null))?.windows ?? []).map(w => w.id));
      const since = await ctx.lastMessageId();
      const seen = [];
      const result = action().catch(err => ({ error: err.message }));
      let damages = [];
      for ( const until = Date.now() + waitMs; Date.now() < until; ) {
        const r = await ctx.call("list-dialogs", { dialogsOnly: true, excludeIds: [...known], waitMs: 1000, details: true }).catch(() => null);
        for ( const d of r?.windows ?? [] ) {
          known.add(d.id);
          seen.push(d);
          const params = answer(d);
          if ( params ) await ctx.call("answer-dialog", { id: d.id, ...params }).catch(() => {});
        }
        damages = (await ctx.messagesSince(since)).filter(m => m.type === "damage");
        if ( damages.length ) break;
      }
      const value = await result;
      await pause(2500);
      damages = (await ctx.messagesSince(since)).filter(m => m.type === "damage");
      ctx.log(`watch: ${JSON.stringify({ error: value?.error ?? null, windows: seen.map(d => d.title), damages: damages.map(describe) })}`);
      return { value, damages, seen };
    };
    const current = async () => { const s = await ctx.combat(); const c = s.combat ?? s.combats?.[0] ?? s; return c.combatants?.find(x => x.id === c.currentCombatantId)?.tokenId ?? null; };
    const turnOf = async token => {
      for ( let i = 0; (i < 3) && ((await current()) !== token.id); i++ ) { await ctx.nextTurn(); await pause(1500); }
      return (await current()) === token.id;
    };
    const castWall = () => watch(() => ctx.engine("wall", { tokenId: caster.id, itemId: wall, points: [P(9, 7), P(9, 14)] }), tickSurge);

    await ctx.startCombat([caster, target]);
    if ( !ctx.expect(await turnOf(caster), "the Lanceur's turn") ) return;

    // --- 1. The cast: the first damage ---------------------------------------------------------------------------------------------------
    const u0 = overload ? await usesLeft() : null;
    const first = await castWall();
    if ( first.value?.regionId ) regions.push(first.value.regionId);
    if ( !ctx.expect(!!first.value?.regionId, "Wall of Fire: area placed") ) return;
    const d1 = first.damages[0];
    if ( !ctx.expect(!!d1, "Wall of Fire: the first damage roll (the Cible on its burning side)") ) return;
    ctx.expect(has(d1, EMPOWERED), `first damage: Empowered Evocation (${describe(d1)})`);
    if ( affinity ) ctx.expect(holdsCha(d1), `first damage: the +5 of Elemental Affinity (${describe(d1)})`);
    if ( overload ) {
      ctx.expect(first.seen.some(d => boxLike(d, SURGE)), "first damage: Power Surge offered");
      ctx.expect(has(d1, SURGE), "first damage: Power Surge ticked, its part on the roll");
      ctx.expect((await usesLeft()) === u0 - 1, `first damage: one use spent (${u0} → ${await usesLeft()})`);
    }

    // --- 2. A tick on the Cible's turn ---------------------------------------------------------------------------------------------------
    if ( !ctx.expect(await turnOf(target), "the Cible's turn") ) return;
    const u1 = overload ? await usesLeft() : null;
    const tick = await watch(() => ctx.nextTurn(), tickSurge, { waitMs: 25000 });
    const d2 = tick.damages[0];
    if ( ctx.expect(!!d2, "the Cible ends its turn on the burning side: the tick's damage") ) {
      ctx.expect(!tick.seen.length, `tick: no window (${tick.seen.map(d => d.title).join(", ") || "none"})`);
      ctx.expect(!has(d2, EMPOWERED), `tick: no Empowered Evocation (${describe(d2)})`);
      if ( affinity ) ctx.expect(!holdsCha(d2), `tick: no +5 of Elemental Affinity (${describe(d2)})`);
      if ( overload ) {
        ctx.expect(!has(d2, SURGE), "tick: no Power Surge part");
        ctx.expect((await usesLeft()) === u1, `tick: no use spent (${u1} → ${await usesLeft()})`);
      }
    }

    // --- 3. A second cast is a new cast ----------------------------------------------------------------------------------------------------
    if ( !ctx.expect(await turnOf(caster), "the Lanceur's turn again") ) return;
    for ( const id of regions.splice(0) ) await ctx.call("delete-scene-object", { type: "Region", objectId: id }).catch(() => {});
    await pause(1500);
    await ctx.setHp(target, 999);
    const again = await castWall();
    if ( again.value?.regionId ) regions.push(again.value.regionId);
    const d3 = again.damages[0];
    if ( ctx.expect(!!d3, "second Wall of Fire: a first damage roll") ) {
      ctx.expect(has(d3, EMPOWERED), `second cast: Empowered Evocation again (${describe(d3)})`);
      if ( affinity ) ctx.expect(holdsCha(d3), `second cast: the +5 of Elemental Affinity again (${describe(d3)})`);
      if ( overload ) ctx.expect(again.seen.some(d => boxLike(d, SURGE)), "second cast: Power Surge offered again");
    }
    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
