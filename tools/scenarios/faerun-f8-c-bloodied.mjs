/**
 * Heroes of Faerun F8 lot C: « Bloodied counts at 0 Hit Points everywhere » (user's decision of 2026-12-20), « Arène des sorts ».
 * The one actor reader (`adapter/characters/bloodied.mjs`) is read on the Lanceur's Hit Points: 100, 51: no; 50, 1, 0: yes; and the
 * `hasStatus: "bloodied"` fact follows the Hit Points, not the dnd5e status (which the world setting may switch off).
 * The Lanceur is an NPC: an ordinary one dies at 0 Hit Points, the engine marks it Dead some 15 ms after the write, and a corpse is not
 * Bloodied — read a moment too late, the « 0 of 100 » check failed. It is made « important » for the scenario (it makes Death Saving
 * Throws): at 0 it falls Unconscious instead, and the check waits for that state before reading.
 * Restores: Hit Points, the « important » trait, the states.
 */
import { ARENE_SORTS } from "../lib/stages.mjs";

export default {
  name: "faerun F8 C — Bloodied counts at 0 Hit Points (one reader for facts, pick-targets, variants, self-care)",
  scene: ARENE_SORTS.name,

  async run(ctx) {
    const lead = await ctx.token("Lanceur");
    const script = async (code, args={}) => (await ctx.call("run-script", { waitMs: 20000, args, code }))?.result;
    const h = await script(`const s = canvas.tokens.get(args.t).actor.system; return { value: s.attributes.hp.value, max: s.attributes.hp.max, important: !!s.traits.important };`, { t: lead.id });
    ctx.restore(() => script(`await canvas.tokens.get(args.t).actor.update({ "system.traits.important": args.important,
      "system.attributes.hp.max": args.max, "system.attributes.hp.value": args.value }); return true;`, { t: lead.id, ...h }));
    await script(`await canvas.tokens.get(args.t).actor.update({ "system.traits.important": true }); return true;`, { t: lead.id });
    const read = async value => script(`const a = canvas.tokens.get(args.t).actor;
      await a.update({ "system.attributes.hp.max": 100, "system.attributes.hp.value": args.v });
      // At 0, wait for the engine's own mark (Unconscious here, Dead for a creature that makes no Death Saving Throws).
      for ( let i = 0; (args.v === 0) && (i < 100) && !["unconscious", "dead"].some(s => a.statuses.has(s)); i++ ) await new Promise(r => setTimeout(r, 50));
      const { isBloodiedActor, hasStatusRead } = await import("/modules/dnd5e-combat/scripts/adapter/characters/bloodied.mjs");
      return { bloodied: isBloodiedActor(a), status: hasStatusRead(a, "bloodied"), other: hasStatusRead(a, "poisoned"),
        down: a.statuses.has("unconscious"), dead: a.statuses.has("dead") };`, { t: lead.id, v: value });
    for ( const [value, want] of [[100, false], [51, false], [50, true], [1, true], [0, true]] ) {
      const r = await read(value);
      ctx.expect(r.bloodied === want && r.status === want, `${value} of 100: Bloodied is ${want} (reader ${r.bloodied}, status fact ${r.status})`);
    }
    const r = await read(0);
    ctx.expect(r.down && !r.dead, `at 0 the Lanceur is Unconscious, not Dead (unconscious ${r.down}, dead ${r.dead})`);
    ctx.expect(r.other === false, "another status is still read on the statuses (poisoned: false)");

    // Contrary case: a corpse (Dead status) at 0 Hit Points is not Bloodied; unconscious at 0 Hit Points, not dead, is.
    ctx.restore(() => script(`const a = canvas.tokens.get(args.t).actor; await a.toggleStatusEffect("dead", { active: false }); await a.toggleStatusEffect("unconscious", { active: false });
      await a.toggleStatusEffect("prone", { active: false }); return true;`, { t: lead.id }));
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
