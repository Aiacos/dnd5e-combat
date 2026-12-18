/**
 * Heroes of Faerun F5, brick 3b — one caster effect chosen as the spell is cast (Songal's Elemental Suffusion: the damage type it
 * resists, with its Fly Speed), never given to the targets; and an effect that ends when its bearer is Incapacitated (Boon of the Bright
 * Sun, Daylight Presence: `endsWhen.incapacitated`, §299).
 * Arène de test: the Magicien casts (at will), the Mage (enemy) stands 10 feet away, inside the 15-foot Emanation.
 *  1. cast, the area placed on the Magicien, Fire chosen: the Magicien has the Fire effect only (Resistance to Fire, Fly Speed 30 feet);
 *  2. the Mage bears none of the five effects (Prone if he failed);
 *  3. the concentration ended: the Fire effect leaves the Magicien;
 *  4. Bright Sun lent, Daylight Presence on: the Magicien gains the Incapacitated condition — Daylight Presence ends.
 * Puts back: lent items, effects, statuses, positions, Hit Points, combat.
 */
import { answerChoice, lend } from "../lib/arcana.mjs";

const HOF = id => `Compendium.dnd-heroes-faerun.options.Item.${id}`;
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const FIVE = /^(Acid|Cold|Fire|Lightning|Thunder) Suffusion/i;

/** Answers every question of the item until `ms` runs out: the area list as it is, Fire wherever it is offered. */
async function answering(ctx, ms) {
  const seen = [];
  const known = [];
  for ( const stop = Date.now() + ms; Date.now() < stop; ) {
    const r = await answerChoice(ctx, /Suffusion|Fusion/i, (buttons, d) => {
      known.push(d.id);
      if ( (d.fields ?? []).some(f => /^pick\d+$/.test(f.name ?? "")) ) return { button: "ok" };
      return buttons.find(b => /Fire|Feu/i.test(b.label ?? ""))?.action ?? buttons[0]?.action ?? null;
    }, { ms: Math.max(1000, stop - Date.now()), known }).catch(() => null);
    if ( r ) seen.push(r);
  }
  return seen;
}

export default {
  name: "faerun F5 — Elemental Suffusion: the resisted type chosen as it is cast, for the caster only; Bright Sun ends on Incapacitated",

  async run(ctx) {
    const present = (await ctx.call("run-script", { code: `return !!game.packs.get("dnd-heroes-faerun.options");` }))?.result;
    if ( !present ) { ctx.log("dnd-heroes-faerun absent: not applicable"); return; }
    const { tokens } = await ctx.scene();
    if ( !["Magicien", "Mage"].every(n => tokens.some(t => t.name === n)) ) { ctx.log("Magicien, Mage required: not applicable"); return; }
    const wizard = await ctx.token("Magicien");
    const mage = await ctx.token("Mage");
    const grid = await ctx.gridSize();
    const script = async (code, args) => (await ctx.call("run-script", { code, args, waitMs: 20000 }))?.result;
    const homes = new Map();
    for ( const t of [wizard, mage] ) homes.set(t.id, { ...(await ctx.position(t)), hp: await ctx.hp(t) });
    const home = homes.get(wizard.id);
    ctx.restore(async () => {
      await ctx.call("set-status", { tokenId: wizard.id, statusId: "incapacitated", active: false }).catch(() => {});
      for ( const t of [wizard, mage] ) {
        const h = homes.get(t.id);
        await ctx.call("move-token", { tokenId: t.id, x: h.x, y: h.y, elevation: h.elevation }).catch(() => {});
        await ctx.setHp(t, h.hp?.value ?? h.hp).catch(() => {});
        await ctx.removeEffectsNamed(t, /Suffusion|^(Prone|À terre|Daylight Presence|Concentrating|Concentration)/i).catch(() => {});
      }
    });
    await ctx.call("move-token", { tokenId: mage.id, x: home.x + (2 * grid), y: home.y, elevation: 0 });
    await pause(800);
    const state = t => script(`const a = canvas.tokens.get(args.t).actor;
      return { effects: a.effects.filter(e => !e.disabled).map(e => e.name), dr: [...(a.system.traits.dr.value ?? [])],
        fly: a.system.attributes.movement.fly ?? 0, concentrating: a.statuses.has("concentrating") };`, { t: t.id });

    // ---- 1-2. Elemental Suffusion, Fire chosen ----
    const suffusion = (await lend(ctx, wizard, HOF("hofSongalsElemen"), { system: { method: "atwill" } })).itemId;
    if ( !ctx.expect(!!suffusion, "Songal's Elemental Suffusion lent to the Magicien") ) return;
    const answers = answering(ctx, 30000);
    const at = { x: home.x + (grid / 2), y: home.y + (grid / 2) };
    const cast = await ctx.use({ tokenId: wizard.id, itemId: suffusion, activityId: "GbTUQsgsSpSvAz4F",
      area: { shape: "circle", x: at.x, y: at.y, radius: 3 * grid } }).catch(err => ({ error: err.message }));
    const r = cast?.usageMessageId ? await ctx.settle(cast.usageMessageId, { timeoutMs: 45000 }).catch(() => null) : null;
    const asked = await answers;
    await pause(1500);
    ctx.log(`questions: ${JSON.stringify(asked.map(a => ({ title: a.title, buttons: a.buttons })))}`);
    ctx.expect(asked.some(a => a.buttons.some(b => /Fire Suffusion/i.test(b))), "the caster is asked which of the five effects");
    const own = await state(wizard);
    ctx.log(`Magicien: ${JSON.stringify(own)}`);
    const mine = own.effects.filter(n => FIVE.test(n));
    ctx.expect((mine.length === 1) && /^Fire/i.test(mine[0]), `the Magicien bears the Fire effect only (${mine.join(", ") || "none"})`);
    ctx.expect(own.dr.includes("fire") && (Number(own.fly) >= 30), `Resistance to Fire, Fly Speed 30 feet (${own.dr.join(", ")}; fly ${own.fly})`);
    const target = (r?.targets ?? []).find(t => t.name === "Mage");
    const foe = await state(mage);
    ctx.expect(!!target, `the Mage saves against the cast's pulse (${(r?.targets ?? []).map(t => t.name).join(", ") || "nobody"})`);
    ctx.expect(!foe.effects.some(n => FIVE.test(n)), `the Mage bears none of the five effects (${foe.effects.join(", ") || "none"})`);
    if ( target?.save ) ctx.expect(foe.effects.some(n => /Prone|À terre/i.test(n)) === (target.save.success === false),
      `Prone ${target.save.success ? "absent (saved)" : "on a failed save"}`);

    // ---- 3. the concentration ends ----
    await script(`const a = canvas.tokens.get(args.t).actor; for ( const e of a.effects.filter(x => x.statuses.has("concentrating")) ) await a.endConcentration(e); return true;`,
      { t: wizard.id });
    await pause(2000);
    const after = await state(wizard);
    ctx.expect(!after.effects.some(n => FIVE.test(n)), `concentration ended: the Fire effect leaves the Magicien (${after.effects.join(", ") || "none"})`);
    await script(`await canvas.tokens.get(args.t).actor.items.get(args.i)?.delete(); return true;`, { t: wizard.id, i: suffusion });

    // ---- 4. Bright Sun ends on Incapacitated ----
    const boon = (await lend(ctx, wizard, HOF("hofBoonoftheBrig"))).itemId;
    if ( !ctx.expect(!!boon, "Boon of the Bright Sun lent to the Magicien") ) return;
    await script(`const item = canvas.tokens.get(args.t).actor.items.get(args.i);
      await item.system.activities.get("ZeKpRLJ6CYpvPNQf").use({ consume: false }, { configure: false }); return true;`, { t: wizard.id, i: boon });
    await pause(2000);
    const daylight = () => script(`const a = canvas.tokens.get(args.t).actor;
      return [...(a.appliedEffects ?? [])].filter(e => /Daylight/i.test(e.name) && !e.disabled && !e.isSuppressed).length;`, { t: wizard.id });
    ctx.expect((await daylight()) > 0, "Daylight Presence on");
    await ctx.call("set-status", { tokenId: wizard.id, statusId: "incapacitated", active: true });
    await pause(3000);
    ctx.expect((await daylight()) === 0, "the Magicien Incapacitated: Daylight Presence ends");
    await ctx.call("set-status", { tokenId: wizard.id, statusId: "incapacitated", active: false });
  }
};
