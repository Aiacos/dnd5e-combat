/**
 * Declarations see the picked damage type, not every type the activity lists (Core#356, point 1), §661 — spell arena (Lanceur, Cible).
 *
 * The Lanceur gets a test spell whose single damage part offers fire or thunder (like Chromatic Orb), a single-type fire spell, and a
 * test feat declaring two `preDamageRoll` bonus parts:
 *  - "+5 thunder if the activity deals thunder" (`activity.dealsType: "thunder"`);
 *  - "+3 of the weapon's type" (`damageType: "weapon"`, no condition).
 * Each spell's damage is rolled through dnd5e's pipeline with the type the engine's window picked (`damageType`, as rollDamageFor does
 * after asking), against the Cible:
 *  1. multi-type spell cast as thunder: +5 thunder, and the +3 deals thunder;
 *  2. contrary — cast as fire: no +5 (thunder was offered, not picked), and the +3 deals fire, not the first listed type by accident;
 *  3. contrary — the single-type fire spell: no +5, the +3 deals fire;
 *  4. order of the list — a spell listing thunder first, cast as fire: no +5, the +3 deals fire (not the first listed, thunder).
 * Test items and the overlay removed at the end.
 */
import { ARENE_SORTS } from "../lib/stages.mjs";

const MODULE_ID = "dnd5e-combat";

const spell = (name, id, types) => ({ name, type: "spell", system: { level: 0, school: "evo",
  activities: { [id]: { _id: id, type: "damage", damage: { parts: [{ number: 1, denomination: 4, types }] } } } } });

export default {
  name: "type-degats-choisi-declaration — activity.dealsType and damageType \"weapon\" read the picked type (Core#356, §661)",
  scene: ARENE_SORTS.name,

  async run(ctx) {
    const { tokens } = await ctx.scene();
    if ( !["Lanceur", "Cible"].every(n => tokens.some(t => t.name === n)) ) { ctx.log("Lanceur and Cible required (tools/arene-sorts.mjs): not applicable"); return; }
    const caster = await ctx.token("Lanceur");
    const target = await ctx.token("Cible");
    const script = async (code, args={}) => (await ctx.call("run-script", { code, args }))?.result;

    const made = [];
    const make = async data => {
      const id = await script(`const a = canvas.tokens.get(args.t).actor; const [i] = await a.createEmbeddedDocuments("Item", [args.data]); return i?.id ?? null;`,
        { t: caster.id, data });
      if ( !id ) throw new Error(`${data.name} not created`);
      made.push(id);
      return id;
    };
    ctx.restore(async () => {
      if ( made.length ) await script(`const a = canvas.tokens.get(args.t).actor; await a.deleteEmbeddedDocuments("Item", args.ids.filter(id => a.items.has(id)));`,
        { t: caster.id, ids: made }).catch(() => {});
    });

    // The test feat's rule, through the world overlay on its identifier (as faits-etat-liste does), restored at the end.
    const IDENTIFIER = "das-test-picked-type";
    const RULE = { triggers: [
      { on: "preDamageRoll", if: { "activity.dealsType": "thunder" }, do: [{ type: "damage", formula: "5", damageType: "thunder" }] },
      { on: "preDamageRoll", do: [{ type: "damage", formula: "3", damageType: "weapon" }] }
    ] };
    const { before } = await ctx.engine("overrideContent", { identifier: IDENTIFIER, entry: RULE });
    ctx.restore(() => ctx.engine("overrideContent", { identifier: IDENTIFIER, entry: before ?? null }).catch(() => {}));
    await make({ name: "Thunder Focus (test)", type: "feat", system: { identifier: IDENTIFIER, type: { value: "feat" } } });
    const multi = await make(spell("Prismatic Test Bolt", "dasTestPrism0000", ["fire", "thunder"]));
    const reversed = await make(spell("Reversed Test Bolt", "dasTestRevrs0000", ["thunder", "fire"]));
    const single = await make(spell("Fire Test Bolt", "dasTestFire00000", ["fire"]));

    /** A test spell's damage, rolled with the engine's picked type (none: null), no dialog, no message, against the Cible. */
    const roll = (itemId, activityId, chosen) => script(`const item = canvas.tokens.get(args.t).actor.items.get(args.i);
      const target = canvas.tokens.get(args.c).document;
      const rolls = await item.system.activities.get(args.a).rollDamage(args.chosen ? { [args.m]: { damageType: args.chosen } } : {},
        { configure: false }, { create: false, data: { system: { targets: [{ token: target.uuid, actor: target.actor.uuid, name: target.name }] } } });
      return (rolls ?? []).map(r => ({ formula: r.formula, type: r.options.type, types: r.options.types }));`,
      { t: caster.id, c: target.id, i: itemId, a: activityId, m: MODULE_ID, chosen });
    const part = (rolls, formula) => (rolls ?? []).slice(1).find(r => String(r.formula).trim() === formula) ?? null;

    const check = async (label, itemId, activityId, chosen, { five, weapon }) => {
      const rolls = await roll(itemId, activityId, chosen);
      ctx.log(`${label}: ${JSON.stringify(rolls)}`);
      ctx.expect(!!rolls?.length, `${label}: the damage is rolled`);
      const plus5 = part(rolls, "5");
      ctx.expect(five ? (plus5?.type === "thunder") : !plus5,
        five ? `${label}: +5 thunder (activity deals thunder) — ${plus5?.type ?? "absent"}` : `${label}: no +5 (thunder not picked) — ${plus5 ? plus5.type : "absent"}`);
      const plus3 = part(rolls, "3");
      ctx.expect(plus3?.type === weapon, `${label}: the +3 of the weapon's type deals ${weapon} (${plus3?.type ?? "absent"})`);
    };

    await check("multi-type cast as thunder", multi, "dasTestPrism0000", "thunder", { five: true, weapon: "thunder" });
    await check("multi-type cast as fire", multi, "dasTestPrism0000", "fire", { five: false, weapon: "fire" });
    await check("single fire spell", single, "dasTestFire00000", null, { five: false, weapon: "fire" });
    await check("thunder listed first, cast as fire", reversed, "dasTestRevrs0000", "fire", { five: false, weapon: "fire" });

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
