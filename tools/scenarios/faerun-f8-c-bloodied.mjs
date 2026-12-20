/**
 * Heroes of Faerun F8 lot C: « Bloodied counts at 0 Hit Points everywhere » (user's decision of 2026-12-20), « Arène des sorts ».
 * The one actor reader (`adapter/characters/bloodied.mjs`) is read on the Lanceur's Hit Points: 100, 51: no; 50, 1, 0: yes; and the
 * `hasStatus: "bloodied"` fact follows the Hit Points, not the dnd5e status (which the world setting may switch off).
 * Restores: Hit Points.
 */
import { ARENE_SORTS } from "../lib/stages.mjs";

export default {
  name: "faerun F8 C — Bloodied counts at 0 Hit Points (one reader for facts, pick-targets, variants, self-care)",
  scene: ARENE_SORTS.name,

  async run(ctx) {
    const lead = await ctx.token("Lanceur");
    const script = async (code, args={}) => (await ctx.call("run-script", { waitMs: 20000, args, code }))?.result;
    const h = await script(`const h = canvas.tokens.get(args.t).actor.system.attributes.hp; return { value: h.value, max: h.max };`, { t: lead.id });
    ctx.restore(() => script(`await canvas.tokens.get(args.t).actor.update({ "system.attributes.hp.max": args.max, "system.attributes.hp.value": args.value }); return true;`, { t: lead.id, ...h }));
    const read = async value => script(`const a = canvas.tokens.get(args.t).actor;
      await a.update({ "system.attributes.hp.max": 100, "system.attributes.hp.value": args.v });
      const { isBloodiedActor, hasStatusRead } = await import("/modules/dnd5e-combat/scripts/adapter/characters/bloodied.mjs");
      return { bloodied: isBloodiedActor(a), status: hasStatusRead(a, "bloodied"), other: hasStatusRead(a, "prone") };`, { t: lead.id, v: value });
    for ( const [value, want] of [[100, false], [51, false], [50, true], [1, true], [0, true]] ) {
      const r = await read(value);
      ctx.expect(r.bloodied === want && r.status === want, `${value} of 100: Bloodied is ${want} (reader ${r.bloodied}, status fact ${r.status})`);
    }
    const r = await read(0);
    ctx.expect(r.other === false, "another status is still read on the statuses (prone: false)");

    // Contrary case: a corpse (Dead status) at 0 Hit Points is not Bloodied; unconscious at 0 Hit Points, not dead, is.
    ctx.restore(() => script(`const a = canvas.tokens.get(args.t).actor; await a.toggleStatusEffect("dead", { active: false }); await a.toggleStatusEffect("unconscious", { active: false }); return true;`, { t: lead.id }));
    const state = async status => script(`const a = canvas.tokens.get(args.t).actor;
      await a.update({ "system.attributes.hp.max": 100, "system.attributes.hp.value": 0 });
      await a.toggleStatusEffect("dead", { active: false });
      await a.toggleStatusEffect("unconscious", { active: false });
      await a.toggleStatusEffect(args.s, { active: true });
      const { isBloodiedActor } = await import("/modules/dnd5e-combat/scripts/adapter/characters/bloodied.mjs");
      return { bloodied: isBloodiedActor(a), dead: a.statuses.has("dead") };`, { t: lead.id, s: status });
    const dead = await state("dead");
    ctx.expect(dead.dead && dead.bloodied === false, `dead at 0 HP: not Bloodied (dead ${dead.dead}, reader ${dead.bloodied})`);
    const down = await state("unconscious");
    ctx.expect(!down.dead && down.bloodied === true, `unconscious at 0 HP, not dead: Bloodied (dead ${down.dead}, reader ${down.bloodied})`);
  }
};
