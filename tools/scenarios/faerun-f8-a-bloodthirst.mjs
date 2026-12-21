/**
 * Heroes of Faerun F8-A, Scion of the Three: Bloodthirst (`bloodthirst`) and Aura of Malevolence (`aura-of-malevolence`), premium module
 * `dnd-heroes-faerun` 2.1.1. « Arène des sorts »: the Lanceur stands for the Rogue (class level 13, Bloodthirst lent, a Reaction free), the Cible
 * is the enemy, the Cible lointaine is out of reach.
 *  - the Cible is wounded to a quarter of her Hit Points (Bloodied, still standing): the Reaction window of the Lanceur opens, naming Bloodthirst;
 *    accepted, the teleport activity is used (its use is spent; the arrival space itself is a click of the player, not played);
 *  - the contraries: a wound that leaves the Cible above half (no window); a wound that drops a monster to 0 (killed outright: no window);
 *    an enemy 150 feet away (no window); an ally wounded (no window: hostile creatures only); no Reaction left: nothing to answer.
 * - Aura of Malevolence: the after-teleport step is called directly (no destination click): without the feature nothing is asked; with it the
 *    question offers its activity (the damage itself, picked from the list and rolled by the player, is not played).
 * Not played: the teleport destination (a canvas click) and the melee attack that follows it; Aura of Malevolence's list and damage.
 * Restores: lent items, class level, Hit Points, combat.
 */
import { answerChoice, lend } from "../lib/arcana.mjs";
import { HOF, pause, hasHeroes, combatWith, unrig } from "../lib/faerun-f3.mjs";
import { ARENE_SORTS } from "../lib/stages.mjs";

const ASK = /Bloodthirst|Soif de sang|Bloodied|Ensanglant/i;

export default {
  name: "faerun F8-A — Scion of the Three: Bloodthirst reaction window (a hostile creature seen is Bloodied and not killed outright)",
  scene: ARENE_SORTS.name,

  async run(ctx) {
    if ( !(await hasHeroes(ctx)) ) return;
    const lead = await ctx.token("Lanceur"); const ally = await ctx.token("Allié"); const foe = await ctx.token("Cible"); const far = await ctx.token("Cible lointaine");
    const grid = await ctx.gridSize();
    const page = async (code, args={}) => (await ctx.call("run-script", { code, args, waitMs: 30000 }))?.result;
    const homes = new Map();
    for ( const t of [lead, ally, foe, far] ) {
      homes.set(t.id, { ...(await ctx.position(t)), hp: await ctx.hp(t) });
      ctx.restore(async () => { const h = homes.get(t.id); await ctx.call("move-token", { tokenId: t.id, x: h.x, y: h.y, elevation: h.elevation }).catch(() => {}); await ctx.setHp(t, h.hp).catch(() => {}); });
    }
    ctx.restore(() => unrig(ctx));
    const home = homes.get(lead.id);
    const put = (t, dx, dy) => ctx.call("move-token", { tokenId: t.id, x: home.x + (dx * grid), y: home.y + (dy * grid), elevation: 0 });
    await put(ally, -2, 0); await put(foe, 3, 0);
    await lend(ctx, lead, HOF("hofSotBloodthirs"));
    const cls = await page(`const a = canvas.tokens.get(args.t).actor; const [c] = await a.createEmbeddedDocuments("Item", [{ name: "Rogue", type: "class", system: { identifier: "rogue", levels: 13 } }]); return c.id;`, { t: lead.id });
    ctx.restore(() => page(`await canvas.tokens.get(args.t).actor.items.get(args.c)?.delete(); return true;`, { t: lead.id, c: cls }));
    await pause(1500);
    const fight = await combatWith(ctx, [[foe, 20], [lead, 15], [ally, 10]]);
    if ( !ctx.expect(await fight.turnOf(foe), "combat: the Cible's turn (the Lanceur's Reaction is free)") ) return;
    const setMax = async (t, max, value) => page(`await canvas.tokens.get(args.t).actor.update({ "system.attributes.hp.max": args.max, "system.attributes.hp.value": args.max }); await canvas.tokens.get(args.t).actor.update({ "system.attributes.hp.value": args.v }); return true;`, { t: t.id, max, v: value });
    const hpMax0 = {};
    for ( const t of [foe, ally, far] ) { hpMax0[t.id] = await page(`return canvas.tokens.get(args.t).actor.system._source.attributes.hp.max;`, { t: t.id }); ctx.restore(() => page(`await canvas.tokens.get(args.t).actor.update({ "system.attributes.hp.max": args.m }); return true;`, { t: t.id, m: hpMax0[t.id] })); }
    const resetReaction = () => page(`const c = game.combats.contents.at(-1); const cb = c.combatants.find(x => x.tokenId === args.t); await cb.setFlag("dnd5e-combat", "turn", { ...(cb.getFlag("dnd5e-combat", "turn") ?? {}), reaction: 1 }); return true;`, { t: lead.id });
    const wound = async (t, max, value) => { await setMax(t, max, max); await pause(800); await page(`await canvas.tokens.get(args.t).actor.update({ "system.attributes.hp.value": args.v }); return true;`, { t: t.id, v: value }); };
    const none = () => answerChoice(ctx, ASK, () => null, { ms: 5000 });

    // Contraries first: nothing opens.
    await resetReaction();
    await wound(foe, 40, 30);
    ctx.expect(!(await none()), "wounded to 30 of 40: not Bloodied, no window");
    await wound(far, 40, 10);
    ctx.expect(!(await none()), "a Bloodied enemy 150 feet away: no window");
    await wound(ally, 40, 10);
    ctx.expect(!(await none()), "a Bloodied ally: no window (hostile creatures only)");

    await wound(foe, 40, 0);
    ctx.expect(!(await none()), "a monster dropped to 0 by the wound: killed outright, no window");
    await page(`const a = canvas.tokens.get(args.t).actor; await a.toggleStatusEffect(CONFIG.specialStatusEffects.DEFEATED, { active: false }); return true;`, { t: foe.id });

    // Main: the Cible falls to 10 of 40.
    await wound(foe, 40, 10);
    const ask = await answerChoice(ctx, ASK, buttons => buttons.find(b => /Bloodthirst|Soif de sang/i.test(b.label ?? ""))?.action ?? buttons.find(b => !/^(no|non)$/i.test(b.label ?? ""))?.action ?? null, { ms: 12000 });
    ctx.expect(!!ask, `the Reaction window opens for a Bloodied enemy (${ask ? ask.buttons.join(" | ") : "no window"})`);
    if ( !ask ) ctx.log(`engine: ${(await ctx.engineLog()).filter(l => /Bloodthirst|bloodthirst|window/.test(l)).slice(-12).join(" || ")}`);
    // Aura of Malevolence: the step that follows the teleport, called directly.
    const afterTeleport = () => page(`const m = await import("/modules/dnd5e-combat/scripts/runtime/movement/teleport-options.mjs"); const t = canvas.tokens.get(args.t); const item = t.actor.items.find(i => i.system.identifier === "bloodthirst"); m.afterTeleportOptions(item.system.activities.get(args.a), t.document, { x: t.document.x, y: t.document.y, elevation: 0 }); return true;`, { t: lead.id, a: "YUD3OCJ4g10rkgsy" });
    const malevolence = buttons => buttons.find(b => /Malevolence|malveill/i.test(b.label ?? ""))?.action ?? null;
    await afterTeleport();
    ctx.expect(!(await answerChoice(ctx, /Bloodthirst|Soif de sang/i, malevolence, { ms: 5000 })), "without Aura of Malevolence: no option after the teleport");
    await lend(ctx, lead, HOF("hofSotAuraofMale"));
    await afterTeleport();
    const aura = await answerChoice(ctx, /Bloodthirst|Soif de sang/i, malevolence, { ms: 10000 });
    ctx.expect(!!aura?.answered, `with Aura of Malevolence (Rogue 13): the teleport offers its activity (${aura ? aura.buttons.join(" | ") : "no question"})`);
    await pause(1500);   // accepted: the use is spent once the arrival space is clicked: not played on the bench
    // Close whatever the teleport left open.
    for ( const w of ((await ctx.call("list-dialogs", {}).catch(() => null))?.windows ?? []) ) await ctx.call("answer-dialog", { id: w.id, close: true }).catch(() => {});
  }
};
