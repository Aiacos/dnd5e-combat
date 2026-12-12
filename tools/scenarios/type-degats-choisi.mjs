/**
 * The chosen damage type is the one that counts — spell arena (Lanceur, Cible). `PART=<word>` plays only the parts whose name holds it.
 *  - adept: Discord report "Elemental Adept on spells with multiple damage types". The Lanceur gets Elemental Adept (thunder) and a test
 *    spell whose damage offers fire or thunder (like Chromatic Orb, Sorcerous Burst). Rolled as fire → no die treats a 1 as a 2 (no
 *    `min2`); rolled as thunder → every die does.
 *  - elementals: Core#321. The Lanceur casts Conjure Minor Elementals (Player's Handbook), then hits the Cible (AC 1, next to him) with a
 *    test spell attack: the engine asks the type of the bonus 2d8 (acid, cold, fire or lightning) — answered "lightning" — and the 2d8
 *    deals lightning, not the first type (acid). With Elemental Adept (lightning), the 2d8 treats 1s as 2s, the attack's own force die
 *    does not. Not applicable without the Handbook module.
 * Test items, Elemental Adept, the Cible's AC and HP, positions and the spell's effects restored.
 */
import { ARENE_SORTS } from "../lib/stages.mjs";

const MODULE_ID = "dnd5e-combat";
const PHB = id => `Compendium.dnd-players-handbook.spells.Item.${id}`;
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const only = (process.env.PART ?? "").toLowerCase();
const wanted = name => !only || name.toLowerCase().includes(only);

/** Runs `use` and answers the windows that open on the GM's screen meanwhile; `tail`: polls after `use` ended. */
async function usingWith(ctx, use, answer, { tail=3 }={}) {
  const seen = [];
  const known = new Set(((await ctx.call("list-dialogs", {}).catch(() => null))?.windows ?? []).map(w => w.id));
  let done = false;
  const using = use().catch(err => ({ used: false, reason: err.message })).finally(() => { done = true; });
  for ( let after = 0; after < tail; ) {
    const r = await ctx.call("list-dialogs", { dialogsOnly: true, excludeIds: [...known], waitMs: 1500, details: true }).catch(() => null);
    for ( const d of r?.windows ?? [] ) {
      known.add(d.id);
      seen.push(d);
      const params = answer(d);
      if ( params ) await ctx.call("answer-dialog", { id: d.id, ...params }).catch(() => {});
    }
    if ( done ) after++;
  }
  return { used: await using, seen };
}

export default {
  name: "type-degats-choisi — the chosen damage type counts: Elemental Adept, Conjure Minor Elementals' 2d8 (Core#321)",
  scene: ARENE_SORTS.name,

  async run(ctx) {
    const { tokens } = await ctx.scene();
    if ( !["Lanceur", "Cible"].every(n => tokens.some(t => t.name === n)) ) { ctx.log("Lanceur and Cible required (tools/arene-sorts.mjs): not applicable"); return; }
    const caster = await ctx.token("Lanceur");
    const target = await ctx.token("Cible");
    const grid = ARENE_SORTS.grid;
    const homes = new Map();
    for ( const t of [caster, target] ) homes.set(t.id, await ctx.position(t));
    const script = async (code, args={}) => (await ctx.call("run-script", { code, args }))?.result;

    // Test items, created on the Lanceur's actor and removed at the end.
    const made = [];
    const make = async data => {
      const id = await script(`const a = canvas.tokens.get(args.t).actor; const [i] = await a.createEmbeddedDocuments("Item", [args.data]); return i.id;`,
        { t: caster.id, data });
      if ( id ) made.push(id);
      return id;
    };
    ctx.restore(async () => {
      if ( made.length ) await script(`const a = canvas.tokens.get(args.t).actor; await a.deleteEmbeddedDocuments("Item", args.ids.filter(id => a.items.has(id)));`,
        { t: caster.id, ids: made }).catch(() => {});
    });
    const adeptId = await make({ name: "Elemental Adept (test)", type: "feat", system: { identifier: "elemental-adept", type: { value: "feat" } },
      flags: { [MODULE_ID]: { elementalType: "thunder" } } });
    const adeptAs = type => script(`await canvas.tokens.get(args.t).actor.items.get(args.i).setFlag(args.m, "elementalType", args.type); return true;`,
      { t: caster.id, i: adeptId, m: MODULE_ID, type });
    const part = async (name, fn) => {
      try { await fn(); } catch ( err ) { ctx.expect(false, `${name}: ${err.message}`); }
      const errors = await ctx.clientErrors();
      ctx.expect(!errors.length, `${name}: no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
    };

    // ---- Elemental Adept reads the chosen type, not every type the part could deal ----
    if ( wanted("adept") ) await part("adept", async () => {
      const spellId = await make({ name: "Prismatic Test Bolt", type: "spell", system: { level: 0, school: "evo",
        activities: { dasTestBolt00000: { _id: "dasTestBolt00000", type: "damage",
          damage: { parts: [{ number: 8, denomination: 8, types: ["fire", "thunder"] }] } } } } });
      await adeptAs("thunder");
      /** The test spell's damage, rolled through dnd5e's pipeline (engine type `chosen`, no dialog, no message). */
      const roll = chosen => script(`const item = canvas.tokens.get(args.t).actor.items.get(args.i);
        const rolls = await item.system.activities.get("dasTestBolt00000").rollDamage({ [args.m]: { damageType: args.chosen } },
          { configure: false }, { create: false });
        return (rolls ?? []).map(r => ({ formula: r.formula, type: r.options.type, types: r.options.types }));`,
        { t: caster.id, i: spellId, m: MODULE_ID, chosen });
      const fire = await roll("fire");
      ctx.log(`rolled as fire: ${JSON.stringify(fire)}`);
      ctx.expect(fire?.[0]?.type === "fire", `the roll deals fire (${fire?.[0]?.type})`);
      ctx.expect(!!fire?.length && !fire.some(r => /min2/.test(r.formula)),
        `Elemental Adept (thunder) leaves a fire roll alone, though thunder was offered (${fire?.map(r => r.formula).join(" + ")})`);
      const thunder = await roll("thunder");
      ctx.log(`rolled as thunder: ${JSON.stringify(thunder)}`);
      ctx.expect(thunder?.[0]?.type === "thunder", `the roll deals thunder (${thunder?.[0]?.type})`);
      ctx.expect(/8d8min2/.test(thunder?.[0]?.formula ?? ""), `Elemental Adept (thunder): each die of a thunder roll treats a 1 as a 2 (${thunder?.[0]?.formula})`);
    });

    // ---- Conjure Minor Elementals: the caster chooses the 2d8's type ----
    if ( wanted("elementals") ) await part("elementals", async () => {
      const cme = await ctx.call("get-compendium-entry", { uuid: PHB("phbsplConjureMin") }).catch(() => null);
      if ( !cme?.data ) { ctx.log("Player's Handbook (dnd-players-handbook) absent: elementals not applicable"); return; }
      const targetData = await ctx.call("get-actor", { actorId: target.actorId });
      const ac = { calc: targetData?.system?.attributes?.ac?.calc ?? "default", flat: targetData?.system?.attributes?.ac?.flat ?? null };
      ctx.restore(async () => {
        await ctx.call("update-actor", { actorId: target.actorId, actorData: { "system.attributes.ac.calc": ac.calc, "system.attributes.ac.flat": ac.flat } }).catch(() => {});
        await script(`const ids = canvas.scene.regions.filter(r => /Conjure Minor|élémentaires mineurs/i.test(r.name)).map(r => r.id); await canvas.scene.deleteEmbeddedDocuments("Region", ids);`).catch(() => {});
        await ctx.removeEffectsFrom(caster, "conjure-minor-elementals").catch(() => {});
        await ctx.setHp(target, 999).catch(() => {});
        for ( const t of [caster, target] ) {
          const h = homes.get(t.id);
          await ctx.call("move-token", { tokenId: t.id, x: h.x, y: h.y, elevation: 0 }).catch(() => {});
        }
      });
      await ctx.call("update-actor", { actorId: target.actorId, actorData: { "system.attributes.ac.calc": "flat", "system.attributes.ac.flat": 1 } });
      const h = homes.get(target.id);
      await ctx.call("move-token", { tokenId: caster.id, x: h.x - grid, y: h.y, elevation: 0 });
      await pause(800);
      await ctx.ensureItem(caster, PHB("phbsplConjureMin"));
      await ctx.use({ tokenId: caster.id, identifier: "conjure-minor-elementals", activityId: "VSwMJFQoi3KU3Ais", consume: false });
      await pause(2500);
      const strikeId = await make({ name: "Force Test Strike", type: "spell", system: { level: 0, school: "evo", range: { value: 30, units: "ft" },
        activities: { dasTestStrike000: { _id: "dasTestStrike000", type: "attack", attack: { type: { value: "ranged", classification: "spell" } },
          damage: { parts: [{ number: 1, denomination: 4, types: ["force"] }] } } } } });
      await adeptAs("lightning");

      let damage = null;
      let asked = [];
      for ( let i = 0; (i < 4) && !damage; i++ ) {
        await ctx.setHp(target, 999);
        const since = await ctx.lastMessageId();
        const run = await usingWith(ctx, async () => {
          const used = await ctx.use({ tokenId: caster.id, itemId: strikeId, activityType: "attack", consume: false, targetTokenIds: [target.id] });
          if ( used?.usageMessageId ) await ctx.settle(used.usageMessageId, { timeoutMs: 60000 }).catch(() => null);
          return used;
        }, d => ((d.buttons ?? []).some(b => b.action === "lightning") ? { button: "lightning" } : null), { tail: 3 });
        asked = run.seen.filter(d => (d.buttons ?? []).some(b => b.action === "lightning"));
        await pause(1500);
        damage = (await ctx.messagesSince(since)).find(m => m.type === "damage") ?? null;
        ctx.log(`attack ${i + 1}: ${damage ? "hit" : "no damage roll"} — windows: ${run.seen.map(d => d.title).join(" | ") || "none"}`);
      }
      ctx.expect(!!damage, "the test strike hits the Cible (AC 1)");
      if ( !damage ) return;
      const rolls = (damage.rolls ?? []).map(r => ((typeof r === "string") ? JSON.parse(r) : r));
      const summary = rolls.map(r => ({ formula: r.formula, type: r.options?.type, types: r.options?.types }));
      ctx.log(`damage rolls: ${JSON.stringify(summary)}`);
      ctx.expect(asked.length === 1, `one window asks the type of Conjure Minor Elementals' 2d8 (${asked.map(d => d.title).join(" | ") || "none"})`);
      const bonus = summary.find(r => /2d8/.test(r.formula ?? ""));
      ctx.expect(!!bonus, "the Conjure Minor Elementals 2d8 is on the roll");
      ctx.expect(bonus?.type === "lightning", `the 2d8 deals the chosen lightning, not acid (${bonus?.type})`);
      ctx.expect(/2d8min2/.test(bonus?.formula ?? ""), `Elemental Adept (lightning) on the lightning 2d8 (${bonus?.formula})`);
      const own = summary.find(r => r.type === "force");
      ctx.expect(!!own && !/min2/.test(own.formula ?? ""), `the strike's own force die is left alone (${own?.formula})`);
    });
  }
};
