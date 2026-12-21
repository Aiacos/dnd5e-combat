/**
 * Heroes of Faerun F8-A: Aura of Elemental Shielding (`aura-of-elemental-shielding`, Noble Genies) and Crown of Spellfire (`crown-of-spellfire`),
 * premium module `dnd-heroes-faerun` 2.1.1. « Arène des sorts »: the Lanceur stands for the Paladin (Paladin level 7) then for the Sorcerer
 * (Sorcerer level 7); the Allié is a creature next to him, the Cible lointaine is 150 feet away.
 *  - Aura of Elemental Shielding: out of combat the feature's activity asks the type (acid, cold, fire, lightning, thunder); fire chosen: the
 *    Allié next to him has Resistance to fire (and not to cold), and the Cible lointaine none; in combat the activity is refused: no window;
 *    at the start of his next turn the question comes with "Keep fire" first, and another type replaces it;
 *  - Crown of Spellfire: using Innate Sorcery offers "Activate Spellfire"; declined: nothing; accepted: the feature's use is spent and the
 *    enchantment is on; ending Innate Sorcery ends it. No Innate Sorcery: nothing offered.
 * Not played: Burning Life Force and Spell Avoidance (by hand, partial).
 * Restores: lent items, class levels, positions, effects, combat.
 */
import { answerChoice, buttonLike, lend } from "../lib/arcana.mjs";
import { HOF, pause, hasHeroes, combatWith, unrig } from "../lib/faerun-f3.mjs";
import { flushLog, offersSettled } from "../lib/faerun-f4.mjs";
import { ARENE_SORTS } from "../lib/stages.mjs";

const TYPE = /Resistance does your aura|Résistance votre aura/i;
const SPELLFIRE = /Spellfire|feu-de-sort/i;
const APPLY = "FhUfg55W7NaY6q2y";

export default {
  name: "faerun F8-A — Aura of Elemental Shielding (chosen Resistance) and Crown of Spellfire (form with Innate Sorcery)",
  scene: ARENE_SORTS.name,

  async run(ctx) {
    if ( !(await hasHeroes(ctx)) ) return;
    const lead = await ctx.token("Lanceur"); const ally = await ctx.token("Allié"); const far = await ctx.token("Cible lointaine");
    const grid = await ctx.gridSize();
    const page = async (code, args={}) => (await ctx.call("run-script", { code, args, waitMs: 30000 }))?.result;
    const homes = new Map();
    for ( const t of [lead, ally] ) {
      homes.set(t.id, { ...(await ctx.position(t)), hp: await ctx.hp(t) });
      ctx.restore(async () => { const h = homes.get(t.id); await ctx.call("move-token", { tokenId: t.id, x: h.x, y: h.y, elevation: h.elevation }).catch(() => {}); await ctx.setHp(t, h.hp).catch(() => {}); });
    }
    ctx.restore(() => unrig(ctx));
    const home = homes.get(lead.id);
    await ctx.call("move-token", { tokenId: ally.id, x: home.x + grid, y: home.y, elevation: 0 });
    const classOf = async (identifier, levels) => {
      const id = await page(`const a = canvas.tokens.get(args.t).actor; const [c] = await a.createEmbeddedDocuments("Item", [{ name: args.n, type: "class", system: { identifier: args.n.toLowerCase(), levels: args.l } }]); return c.id;`, { t: lead.id, n: identifier, l: levels });
      ctx.restore(() => page(`await canvas.tokens.get(args.t).actor.items.get(args.c)?.delete(); return true;`, { t: lead.id, c: id }));
    };
    const resistances = t => page(`return [...canvas.tokens.get(args.t).actor.system.traits.dr.value];`, { t: t.id });
    const settle = async () => { await pause(2500); };

    // ---- Aura of Elemental Shielding -------------------------------------------------------------------------------------
    await classOf("Paladin", 7);
    const shield = (await lend(ctx, lead, HOF("hofOngAuraofElem"))).itemId;
    await pause(1500);
    ctx.expect(!(await resistances(ally)).includes("fire"), "before any choice: no Resistance, no aura");
    const use = () => ctx.use({ tokenId: lead.id, itemId: shield, activityId: APPLY, consume: false }).catch(err => ({ error: err.message }));
    await use();
    let ask = await answerChoice(ctx, TYPE, buttons => buttons.find(b => /fire|feu/i.test(b.label ?? ""))?.action ?? null, { ms: 12000 });
    ctx.expect(!!ask && ask.buttons.length + ask.options.length >= 5, `out of combat the type is asked (${ask ? [...ask.options, ...ask.buttons].join(" | ") : "no window"})`);
    await settle();
    ctx.expect((await resistances(ally)).includes("fire"), `the Allié next to the Paladin resists fire (${JSON.stringify(await resistances(ally))})`);
    ctx.expect(!(await resistances(ally)).includes("cold") && !(await resistances(far)).includes("fire"), "not cold, and not the creature 150 feet away");

    const fight = await combatWith(ctx, [[lead, 20], [ally, 10]]);
    if ( !ctx.expect(await fight.turnOf(lead), "combat: the Paladin's turn") ) return;
    // The turn-start question comes first (the type is already chosen): keep it, then use the activity.
    await answerChoice(ctx, TYPE, buttons => buttons.find(b => /keep|garder/i.test(b.label ?? ""))?.action ?? null, { ms: 8000 });
    await use();
    ask = await answerChoice(ctx, TYPE, () => null, { ms: 4000 });
    ctx.expect(!ask, "in combat the activity is refused: no window");
    ctx.expect(await fight.turnOf(ally), "combat: the Allié's turn");
    ask = await answerChoice(ctx, TYPE, () => null, { ms: 2500 });
    ctx.expect(!ask, "no question at the start of another creature's turn");
    ctx.expect(await fight.turnOf(lead), "combat: the Paladin's next turn");
    ask = await answerChoice(ctx, TYPE, buttons => buttons.find(b => /cold|froid/i.test(b.label ?? ""))?.action ?? null, { ms: 12000 });
    ctx.expect(!!ask, `the question comes at the start of his turn (${ask ? [...ask.options, ...ask.buttons].join(" | ") : "no window"})`);
    ctx.expect(!!ask && /keep|garder/i.test([...ask.options, ...ask.buttons][0] ?? ""), "\"Keep\" is first");
    await settle();
    ctx.expect((await resistances(ally)).includes("cold") && !(await resistances(ally)).includes("fire"), `cold replaces fire (${JSON.stringify(await resistances(ally))})`);
    await ctx.call("end-combat", { combatId: ctx.ownCombat }).catch(() => {}); ctx.ownCombat = null;

    // ---- Crown of Spellfire ----------------------------------------------------------------------------------------------
    await classOf("Sorcerer", 7);
    const innate = (await lend(ctx, lead, "Compendium.dnd-players-handbook.classes.Item.phbscrInnateSorc")).itemId;
    const crown = (await lend(ctx, lead, HOF("hofSpfCrownofSpe"))).itemId;
    await pause(1500);
    const form = () => page(`const i = canvas.tokens.get(args.t).actor.items.get(args.c); return { on: i.effects.some(e => e.type === "enchantment" && !e.disabled && (e.flags?.dnd5e?.enchantmentProfile === e.id)), left: i.system.uses.max - i.system.uses.spent };`, { t: lead.id, c: crown });
    const activate = async answer => {
      await flushLog(ctx);
      await ctx.use({ tokenId: lead.id, itemId: innate, consume: false }).catch(err => ({ error: err.message }));
      const w = await answerChoice(ctx, SPELLFIRE, answer, { ms: 12000 });
      await offersSettled(ctx, /Innate Sorcery|Sorcellerie/i, { ms: 25000 });
      await pause(1500);
      return w;
    };
    let w = await activate(buttonLike(/^(No|Non)$/i));
    ctx.expect(!!w, "Innate Sorcery offers Activate Spellfire");
    ctx.expect(!(await form()).on && (await form()).left === 1, "declined: no form, the use kept");
    await ctx.removeEffectsNamed(lead, /Innate Sorcery|Sorcellerie innée/i).catch(() => {});
    await pause(1500);
    w = await activate(b => b.find(x => !/^(no|non)$/i.test(x.label ?? ""))?.action ?? null);
    const f = await form();
    ctx.expect(f.on && f.left === 0, `accepted: the enchantment is on and the use spent (${JSON.stringify(f)})`);
    await ctx.removeEffectsNamed(lead, /Innate Sorcery|Sorcellerie innée/i).catch(() => {});
    await pause(3500);
    ctx.expect(!(await form()).on, "Innate Sorcery ended: the enchantment ends with it");
  }
};
