/**
 * Arcana Unleashed, bench campaign C7: a bastion facility and a potion whose effect outlives its item.
 *  51. Heist Planning Chamber (`effectDurations`, lot 9 § 4): the facility, lent to Bramo, used on the Guerrier ("Heist Preparations",
 *      six remote effects of dnd5e's effects compendium, all six placed together by the activity) — each effect placed on the Guerrier
 *      carries `_stats.compendiumSource` (one of the six `dnd5e.effects` ids the rule names, read by `comesFromItemEffect`), its origin
 *      leads back to the facility, and it lasts 7 days (604 800 s) where the data says nothing.
 *  Potion of Tirelessness (lot 9, `target.hasEffect` by the kept identifier): the Guerrier drinks his only potion — the potion is gone,
 *  the "Tireless" effect stays and carries `flags.dnd5e-combat.originIdentifier` ("potion-of-tirelessness"); the Mage's Sleep (lent, a
 *  hostile caster: the spell spares the caster's allies) then leaves him unaffected (no save) while the Paladin, in the same sphere,
 *  saves as usual; the effect removed, Sleep reaches him again.
 * Arène de test: Bramo, Guerrier, Mage, Paladin. Needs the module active in the bench's world copy: `ACTIVER=dnd-arcana-unleashed`.
 * Remis en état : items prêtés, effets posés, positions, PV, emplacements.
 */
import { answerChoice, aun, available, lend, openDialogs } from "../lib/arcana.mjs";

const MODULE_ID = "dnd5e-combat";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const HEIST_ACTIVITY = "NJ36qzYQ6eznN8P8";
const HEIST_EFFECTS = ["5HlJv9a1SWS0VAgk", "7JnP4TMIbonHe8bY", "1KYRLxls2nXAaKPk", "diFA6M9qKuhlvR1S", "DSYSCP3ffRtZLezA", "s4VzIMyPYq0UNmbB"];
const DRINK = "6Q9zegBOZ7y7bKiu";
const SLEEP = "Compendium.dnd-players-handbook.spells.Item.phbsplSleep00000";

export default {
  name: "Arcana Unleashed C7 — bastion et potion : Heist Planning Chamber (7 jours), Potion of Tirelessness (Sommeil sans effet)",

  async run(ctx) {
    if ( !(await available(ctx)) ) { ctx.log("dnd-arcana-unleashed inactif : non applicable (ACTIVER=dnd-arcana-unleashed)"); return; }
    const { tokens } = await ctx.scene();
    const need = ["Bramo", "Guerrier", "Mage", "Paladin"];
    if ( !need.every(n => tokens.some(t => t.name === n)) ) { ctx.log(`${need.join(", ")} requis : non applicable`); return; }
    const bramo = await ctx.token("Bramo");
    const fighter = await ctx.token("Guerrier");
    const mage = await ctx.token("Mage");
    const bandit = await ctx.token("Paladin");
    const grid = await ctx.gridSize();
    const all = [bramo, fighter, mage, bandit];
    const script = async (code, args={}) => (await ctx.call("run-script", { code, args, waitMs: 20000 }))?.result;
    const homes = new Map();
    for ( const t of all ) homes.set(t.id, { ...(await ctx.position(t)), hp: await ctx.hp(t) });
    const unrig = () => script(`CONFIG.Dice.randomUniform = foundry.dice.MersenneTwister.random; return true;`).catch(() => {});
    const rig = async (face, count=1) => { await unrig(); await ctx.engine("rigD20", { face, count }); };
    /** Effects of a token's actor placed during the scenario, removed at the end. */
    const placed = new Set();
    const effectsOf = t => script(`const a = canvas.tokens.get(args.t)?.actor;
      return (a?.effects ?? []).map(e => ({ id: e.id, name: e.name, disabled: e.disabled, origin: e.origin, source: e._stats?.compendiumSource ?? null,
        duplicate: e._stats?.duplicateSource ?? null, kept: e.flags?.["${MODULE_ID}"]?.originIdentifier ?? null,
        duration: { seconds: e.duration?.seconds ?? null, value: e.duration?.value ?? null, units: e.duration?.units ?? null },
        changes: (e.system?.changes ?? e.changes ?? []).map(c => c.key + " " + c.type + " " + c.value) }));`, { t: t.id });
    ctx.restore(async () => {
      await unrig();
      for ( const [tokenId, ids] of [...placed].map(p => p.split("|")).reduce((m, [t, e]) => m.set(t, [...(m.get(t) ?? []), e]), new Map()) ) {
        await script(`const a = canvas.tokens.get(args.t)?.actor; for ( const id of args.ids ) await a?.effects.get(id)?.delete();`, { t: tokenId, ids }).catch(() => {});
      }
      for ( const t of all ) {
        const h = homes.get(t.id);
        await ctx.call("move-token", { tokenId: t.id, x: h.x, y: h.y, elevation: h.elevation }).catch(() => {});
        await ctx.setHp(t, h.hp).catch(() => {});
      }
    });
    const rect = await script(`const r = canvas.dimensions.sceneRect; return { x: r.x, y: r.y };`);
    const anchor = { x: rect.x + (24 * grid), y: rect.y + (36 * grid) };
    const place = (t, dx, dy=0) => ctx.call("move-token", { tokenId: t.id, x: anchor.x + (dx * grid), y: anchor.y + (dy * grid), elevation: 0 });
    await place(bramo, 0, 0); await place(fighter, 4, 0); await place(bandit, 5, 0); await place(mage, 4, 5);
    await pause(1500);
    const errorsOf = async () => { const e = await ctx.clientErrors(); return e.map(x => x.message ?? x.text).join(" | ").slice(0, 300); };

    // --- 51. Heist Planning Chamber --------------------------------------------------------------------------------------------------------
    const facility = await lend(ctx, bramo, aun("bastions", "aunHeistPlanning"));
    const before = new Set((await effectsOf(fighter)).map(e => e.id));
    const known = await openDialogs(ctx);
    const used = ctx.use({ tokenId: bramo.id, itemId: facility.itemId, activityId: HEIST_ACTIVITY, consume: false, targetTokenIds: [fighter.id] })
      .catch(err => ({ error: err.message }));
    // Six effects on the activity: whatever asks which one (the engine's choice, or nothing) — the first offered is taken.
    const asked = await answerChoice(ctx, /Heist|Advantage|effect|effet/i, buttons => buttons[0]?.action ?? null, { ms: 8000, known });
    const u = await used;
    if ( u?.usageMessageId ) await ctx.settle(u.usageMessageId, { timeoutMs: 30000 }).catch(() => null);
    const now = (await effectsOf(fighter)).filter(e => !before.has(e.id));
    for ( const e of now ) placed.add(`${fighter.id}|${e.id}`);
    ctx.log(`Heist Preparations : ${JSON.stringify({ error: u?.error ?? null, asked: asked && { title: asked.title, buttons: asked.buttons, options: asked.options }, effects: now })}`);
    const heist = now.filter(e => HEIST_EFFECTS.some(id => String(e.source ?? e.duplicate ?? "").endsWith(`.ActiveEffect.${id}`)));
    ctx.expect(heist.length === 6, `51 — les six effets posés viennent de dnd5e.effects (${now.map(e => e.source ?? e.duplicate).join(", ") || "aucun"})`);
    ctx.expect(heist.length && heist.every(e => String(e.origin ?? "").includes(facility.itemId)), `leur origine renvoie à l'installation (${heist[0]?.origin})`);
    const seconds = e => e.duration.seconds ?? ((e.duration.units === "seconds") ? e.duration.value : null);
    ctx.expect(heist.length && heist.every(e => seconds(e) === 604800), `chacun dure 7 jours (${JSON.stringify(heist.map(e => e.duration))})`);

    // --- Potion of Tirelessness --------------------------------------------------------------------------------------------------------------
    const potion = await lend(ctx, fighter, aun("items", "aunPotionofTiraT"), { system: { quantity: 1 } });
    ctx.log(`potion : ${JSON.stringify(potion)}`);
    const before2 = new Set((await effectsOf(fighter)).map(e => e.id));
    const drunk = await ctx.use({ tokenId: fighter.id, itemId: potion.itemId, activityId: DRINK, consume: true }).catch(err => ({ error: err.message }));
    if ( drunk?.usageMessageId ) await ctx.settle(drunk.usageMessageId, { timeoutMs: 20000 }).catch(() => null);
    await pause(2500);
    const gone = await script(`return !canvas.tokens.get(args.t)?.actor?.items.get(args.i);`, { t: fighter.id, i: potion.itemId });
    const tireless = (await effectsOf(fighter)).filter(e => !before2.has(e.id));
    for ( const e of tireless ) placed.add(`${fighter.id}|${e.id}`);
    ctx.log(`Potion bue : ${JSON.stringify({ error: drunk?.error ?? null, gone, effects: tireless })}`);
    ctx.expect(gone, "la dernière potion bue disparaît de la fiche");
    const kept = tireless.find(e => /Tireless/i.test(e.name));
    ctx.expect(kept?.kept?.id === "potion-of-tirelessness", `l'effet « Tireless » garde l'identifiant de la potion (${JSON.stringify(kept?.kept ?? null)})`);

    // Sleep (lent to the Mage) on the Guerrier and the Paladin.
    const sleep = (await lend(ctx, mage, SLEEP)).itemId;
    const sleepOn = async () => {
      for ( const t of [fighter, bandit] ) await ctx.removeEffectsNamed(t, /Sleep|Sommeil|Incapacitated|Unconscious|Neutralis|Inconscient/i).catch(() => {});
      const box = await ctx.box(fighter);
      await rig(1, 2);
      const r = await ctx.use({ tokenId: mage.id, itemId: sleep, consume: false, targetTokenIds: [fighter.id, bandit.id],
        area: { shape: "rectangle", x: box.x - grid, y: box.y - grid, width: 3 * grid, height: 3 * grid } }).catch(err => ({ error: err.message }));
      const res = r?.usageMessageId ? await ctx.settle(r.usageMessageId, { timeoutMs: 30000 }).catch(() => null) : null;
      if ( r?.regionId ) await ctx.call("delete-scene-object", { type: "Region", objectId: r.regionId }).catch(() => {});
      await unrig();
      await pause(1500);
      const line = n => (res?.targets ?? []).find(x => x.name === n) ?? null;
      const out = { error: r?.error ?? null, fighter: line("Guerrier"), bandit: line("Paladin") };
      for ( const t of [fighter, bandit] ) await ctx.removeEffectsNamed(t, /Sleep|Sommeil|Incapacitated|Unconscious|Neutralis|Inconscient/i).catch(() => {});
      return out;
    };
    const s1 = await sleepOn();
    ctx.log(`Sommeil, potion bue : ${JSON.stringify({ error: s1.error, fighter: s1.fighter && { save: s1.fighter.save, unaffected: s1.fighter.unaffected },
      bandit: s1.bandit && { save: s1.bandit.save, unaffected: s1.bandit.unaffected } })}`);
    ctx.expect(!!s1.fighter?.unaffected, `le Guerrier (potion bue, potion disparue) n'est pas affecté par Sommeil (${JSON.stringify(s1.fighter?.unaffected ?? null)})`);
    ctx.expect(!s1.bandit?.unaffected && (s1.bandit?.save?.success === false), `le Paladin, dans la même sphère, rate sa sauvegarde (${JSON.stringify(s1.bandit?.save ?? null)})`);
    if ( kept ) await script(`await canvas.tokens.get(args.t)?.actor?.effects.get(args.e)?.delete();`, { t: fighter.id, e: kept.id });
    await pause(800);
    const s2 = await sleepOn();
    ctx.expect(!s2.fighter?.unaffected && (s2.fighter?.save?.success === false), `l'effet retiré : Sommeil l'atteint de nouveau (${JSON.stringify(s2.fighter?.save ?? null)})`);

    const errors = await errorsOf();
    ctx.expect(!errors, `aucune erreur dans la console du MJ${errors ? ` — ${errors}` : ""}`);
  }
};
