/**
 * #291 (§569) — Elemental Affinity adds the Charisma modifier to ONE damage roll of the spell (SRD 5.2), not to every ray of Scorching
 * Ray. Spell arena (Lanceur, Cible). The caster gets fire Resistance and Charisma 18 (+4), the target AC 1, and casts Scorching Ray
 * (dnd5e's SRD spell, 3 rays: the engine chains rays 2 and 3, runtime/spells/projectiles.mjs):
 *  1. engine's bonus: with the Elemental Affinity feature alone (no per-type feature), exactly one ray's damage carries the
 *     engine's "Elemental Affinity" part;
 *  2. dnd5e rule bonus: with "Elemental Affinity: Fire" (dnd5e 6.1 SRD or Player's Handbook 3.0.0, an effect whose `dnd5e.bonus`
 *     change adds the Charisma modifier to every fire damage roll), exactly one ray's damage holds the +4, and the engine adds
 *     nothing of its own. Not applicable without that feature (dnd5e 6.0).
 * A cast needs at least two rays that hit (else cast again, four tries). Lent items, Resistances, Charisma, AC and HP restored.
 */
import { ARENE_SORTS } from "../lib/stages.mjs";

const MODULE_ID = "dnd5e-combat";
const SRD = "Compendium.dnd5e";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

function setPath(obj, path, value) {
  const keys = path.split(".");
  let o = obj;
  for ( const k of keys.slice(0, -1) ) o = (o[k] ??= {});
  o[keys.at(-1)] = value;
}

export default {
  name: "elemental-affinity-once — Elemental Affinity: the Charisma modifier on one ray of Scorching Ray, not on each (#291, §569)",
  scene: ARENE_SORTS.name,

  async run(ctx) {
    const { tokens } = await ctx.scene();
    if ( !["Lanceur", "Cible"].every(n => tokens.some(t => t.name === n)) ) { ctx.log("Lanceur and Cible required (tools/arene-sorts.mjs): not applicable"); return; }
    const caster = await ctx.token("Lanceur");
    const target = await ctx.token("Cible");
    const grid = ARENE_SORTS.grid;
    const homes = new Map();
    for ( const t of [caster, target] ) homes.set(t.id, await ctx.position(t));

    const casterData = await ctx.call("get-actor", { actorId: caster.actorId });
    const targetData = await ctx.call("get-actor", { actorId: target.actorId });
    const before = {
      dr: casterData?.system?.traits?.dr?.value ?? [],
      cha: casterData?.system?.abilities?.cha?.value ?? 10,
      ac: { calc: targetData?.system?.attributes?.ac?.calc ?? "default", flat: targetData?.system?.attributes?.ac?.flat ?? null }
    };
    const restoreActors = async () => {
      await ctx.call("update-actor", { actorId: caster.actorId, actorData: { "system.traits.dr.value": before.dr, "system.abilities.cha.value": before.cha } }).catch(() => {});
      await ctx.call("update-actor", { actorId: target.actorId, actorData: { "system.attributes.ac.calc": before.ac.calc, "system.attributes.ac.flat": before.ac.flat } }).catch(() => {});
    };
    ctx.restore(restoreActors);

    const lent = [];
    const lend = async (uuid, extra={}) => {
      const { data } = await ctx.call("get-compendium-entry", { uuid });
      const { _id, folder, ownership, _stats, ...itemData } = data;
      setPath(itemData, "flags.dnd5e.sourceId", uuid);
      for ( const [k, v] of Object.entries(extra) ) setPath(itemData, k, v);
      const r = await ctx.call("upsert-actor-item", { actorId: caster.actorId, itemData, match: { path: "flags.dnd5e.sourceId", value: uuid } });
      lent.push(r.id);
      return r.id;
    };
    const giveBack = async () => {
      for ( const id of lent.splice(0) ) await ctx.call("remove-embedded-item", { documentType: "Actor", id: caster.actorId, itemId: id }).catch(() => {});
      for ( const t of [caster, target] ) {
        await ctx.setHp(t, 999).catch(() => {});
        const h = homes.get(t.id);
        await ctx.call("move-token", { tokenId: t.id, x: h.x, y: h.y, elevation: 0 }).catch(() => {});
      }
      await pause(800);
    };
    ctx.restore(giveBack);

    const part = async (name, fn) => {
      try { await fn(); } catch ( err ) { ctx.expect(false, `${name}: ${err.message}`); }
      await giveBack();
      const errors = await ctx.clientErrors();
      ctx.expect(!errors.length, `${name}: no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
    };

    /** One Scorching Ray at the target, waited until its three rays are settled: the damage cards of the cast. */
    const cast = async spell => {
      await ctx.setHp(target, 999);
      const since = await ctx.lastMessageId();
      const used = await ctx.use({ tokenId: caster.id, itemId: spell, activityType: "attack", consume: false, targetTokenIds: [target.id] });
      if ( used?.usageMessageId ) await ctx.settle(used.usageMessageId, { timeoutMs: 45000 }).catch(() => null);
      for ( const until = Date.now() + 60000; Date.now() < until; await pause(1000) ) {
        const chained = (await ctx.messagesSince(since)).filter(m => (m.type === "usage") && (m.flags?.[MODULE_ID]?.projectileOf ?? m.flags?.projectileOf));
        const steps = chained.map(m => (m.flags?.[MODULE_ID] ?? m.flags)?.resolution?.step);
        if ( (chained.length >= 2) && steps.every(s => ["done", "missed"].includes(s)) ) break;
      }
      await pause(2500);
      return (await ctx.messagesSince(since)).filter(m => m.type === "damage");
    };
    /** A cast with at least two damage rolls (two rays that hit), four tries. */
    const castHitting = async spell => {
      for ( let i = 0; i < 4; i++ ) {
        const damages = await cast(spell);
        ctx.log(`cast ${i + 1}: ${damages.length} damage roll(s) — ${damages.map(d => (d.rolls ?? []).map(r => r.formula).join(" + ")).join(" | ")}`);
        if ( damages.length >= 2 ) return damages;
      }
      return null;
    };
    const engineParts = d => (d.flags?.[MODULE_ID]?.bonuses ?? []).filter(b => /Elemental Affinity|Affinité/i.test(b.name ?? b.key ?? ""));
    /** The +4 of Charisma as its own term of a roll's formula ("2d6 + 4", or the engine's separate "4"). */
    const holdsCha = d => (d.rolls ?? []).some(r => /(^|\+\s*)4(\s*$|\s*\+)/.test(String(r.formula ?? "").trim()));

    await ctx.call("update-actor", { actorId: caster.actorId, actorData: { "system.traits.dr.value": [...new Set([...before.dr, "fire"])], "system.abilities.cha.value": 18 } });
    await ctx.call("update-actor", { actorId: target.actorId, actorData: { "system.attributes.ac.calc": "flat", "system.attributes.ac.flat": 1 } });
    await ctx.call("move-token", { tokenId: caster.id, x: homes.get(target.id).x - 3 * grid, y: homes.get(target.id).y, elevation: 0 });
    await pause(800);

    await part("engine's Elemental Affinity: once per cast", async () => {
      const ray = await lend(`${SRD}.spells24.Item.phbsplScorchingR`, { "system.method": "atwill" });
      await lend(`${SRD}.classes24.Item.phbscrElementalA`);
      await pause(800);
      const damages = await castHitting(ray);
      if ( !ctx.expect(!!damages, "Scorching Ray: at least two rays hit (4 casts)") ) return;
      const withBonus = damages.filter(d => engineParts(d).length);
      ctx.expect(withBonus.length === 1, `the engine's Elemental Affinity on exactly one of ${damages.length} ray damage rolls (${withBonus.length})`);
    });

    const probe = await ctx.call("get-compendium-entry", { uuid: `${SRD}.classes24.Item.phbscrElemAffFir` }).catch(() => null);
    if ( !probe?.data?.effects?.length ) { ctx.log("no \"Elemental Affinity: Fire\" with an effect in dnd5e (before 6.1): dnd5e rule bonus not applicable"); return; }

    await part("Elemental Affinity: Fire (dnd5e rule bonus): once per cast", async () => {
      const ray = await lend(`${SRD}.spells24.Item.phbsplScorchingR`, { "system.method": "atwill" });
      await lend(`${SRD}.classes24.Item.phbscrElementalA`);
      await lend(`${SRD}.classes24.Item.phbscrElemAffFir`);
      await pause(800);
      const damages = await castHitting(ray);
      if ( !ctx.expect(!!damages, "Scorching Ray: at least two rays hit (4 casts)") ) return;
      ctx.expect(!damages.some(d => engineParts(d).length), "with \"Elemental Affinity: Fire\": the engine adds nothing of its own");
      const withCha = damages.filter(holdsCha);
      ctx.expect(withCha.length === 1, `the +4 of Charisma on exactly one of ${damages.length} ray damage rolls (${withCha.length})`);
    });
  }
};
