/**
 * Arcana Unleashed, bench campaign C5 (family 4): Spell Subterfuge — Shrouding Spells (`afterCast` slot + casting time Action,
 * `basicActions` Dash and Hide) and Sneaky Casting (`hiddenCasting`). In combat, the Magicien's turn, the Bandit 30 feet away.
 *  Shrouding Spells:
 *  - Magic Missile (Action, a level 1 slot) → the question comes; "yes" → the feature's card, one use spent, Dash taken (the turn's
 *    budget) and the Hide action played (every d20 forced to 20: hidden);
 *  - Ray of Frost (a cantrip, no slot) → no question.
 *  Sneaky Casting:
 *  - hidden, Ray of Frost on the Bandit (a spell attack, Verbal component) → still hidden after the cast;
 *  - the turn ends in the Bandit's sight (no cover) → the hidden state ends;
 *  - hidden again, Mage Armor (Verbal) behind a wall between him and the Bandit (Total Cover) → still hidden after the cast and after the
 *    turn's end;
 *  - without the feature, hidden, Mage Armor → the hidden state ends at once.
 * Arène de test: Magicien, Bandit. Needs the module active in the bench's world copy: `ACTIVER=dnd-arcana-unleashed`.
 * Remis en état : aptitude prêtée, emplacements, état caché, effets de Mage Armor, mur, positions, PV, combat.
 */
import { answerChoice, aun, available, buttonLike, lend, openDialogs, readItem, setSlots } from "../lib/arcana.mjs";

const MODULE_ID = "dnd5e-combat";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  name: "Arcana Unleashed C5 — Spell Subterfuge : Shrouding Spells (Foncer et se Cacher après un sort), Sneaky Casting (caché en lançant)",

  async run(ctx) {
    if ( !(await available(ctx)) ) { ctx.log("dnd-arcana-unleashed inactif : non applicable (ACTIVER=dnd-arcana-unleashed)"); return; }
    const { tokens } = await ctx.scene();
    if ( !["Magicien", "Bandit"].every(n => tokens.some(t => t.name === n)) ) { ctx.log("Magicien ou Bandit absent : non applicable"); return; }
    const mage = await ctx.token("Magicien");
    const bandit = await ctx.token("Bandit");
    const grid = await ctx.gridSize();
    const script = async (code, args={}) => (await ctx.call("run-script", { code, args, waitMs: 20000 }))?.result;
    const homes = new Map();
    for ( const t of [mage, bandit] ) homes.set(t.id, { ...(await ctx.position(t)), hp: await ctx.hp(t) });
    const unrig = () => script(`CONFIG.Dice.randomUniform = foundry.dice.MersenneTwister.random; return true;`).catch(() => {});
    const rig = async (face, count=1) => { await unrig(); await ctx.engine("rigD20", { face, count }); };
    const hidden = async () => (await script(`return canvas.tokens.get(args.t)?.actor?.effects.filter(e => e.getFlag("${MODULE_ID}", "hidden"))
      .map(e => ({ id: e.id, kept: !!e.getFlag("${MODULE_ID}", "stealthAttack") })) ?? [];`, { t: mage.id })) ?? [];
    const unhide = () => script(`const a = canvas.tokens.get(args.t)?.actor;
      await a?.deleteEmbeddedDocuments("ActiveEffect", a.effects.filter(e => e.getFlag("${MODULE_ID}", "hidden")).map(e => e.id)); return true;`, { t: mage.id });
    const hide = () => script(`const { hiddenEffectData } = await import("/modules/${MODULE_ID}/scripts/adapter/vision/hide.mjs");
      const a = canvas.tokens.get(args.t)?.actor; await a.createEmbeddedDocuments("ActiveEffect", [hiddenEffectData(18, "Hidden")]); return true;`, { t: mage.id });
    const walls = [];
    ctx.restore(async () => {
      await unrig();
      await unhide().catch(() => {});
      for ( const id of walls ) await ctx.call("delete-scene-object", { type: "Wall", objectId: id }).catch(() => {});
      await ctx.removeEffectsFrom(mage, "mage-armor").catch(() => {});
      for ( const t of [mage, bandit] ) {
        const h = homes.get(t.id);
        await ctx.call("move-token", { tokenId: t.id, x: h.x, y: h.y, elevation: h.elevation }).catch(() => {});
        await ctx.setHp(t, h.hp).catch(() => {});
      }
    });
    await setSlots(ctx, mage, { spell1: 4 });
    const rect = await script(`const r = canvas.dimensions.sceneRect; return { x: r.x, y: r.y };`);
    const anchor = { x: rect.x + (4 * grid), y: rect.y + (32 * grid) };
    await ctx.call("move-token", { tokenId: mage.id, x: anchor.x, y: anchor.y, elevation: 0 });
    await ctx.call("move-token", { tokenId: bandit.id, x: anchor.x + (6 * grid), y: anchor.y, elevation: 0 });
    await ctx.setHp(bandit, 300);
    const feat = (await lend(ctx, mage, aun("feats", "aunSpellSubterfu"))).itemId;
    const missile = await ctx.itemId(mage.id, "magic-missile");
    const ray = await ctx.itemId(mage.id, "ray-of-frost");
    const armor = await ctx.itemId(mage.id, "mage-armor");
    await pause(1000);

    await ctx.startCombat([mage, bandit]);
    const state = async () => { const s = await ctx.combat(); return s.combat ?? s.combats?.[0] ?? s; };
    const combat = await state();
    for ( const [tok, init] of [[mage, 20], [bandit, 5]] ) {
      const c = combat.combatants.find(x => x.tokenId === tok.id);
      if ( c ) await ctx.call("set-initiative", { combatantId: c.id, value: init, combatId: ctx.ownCombat });
    }
    const current = async () => { const c = await state(); return c.combatants?.find(x => x.id === c.currentCombatantId)?.tokenId ?? null; };
    const turnOf = async token => {
      for ( let i = 0; (i < 5) && ((await current()) !== token.id); i++ ) { await ctx.call("next-turn", { combatId: ctx.ownCombat }); await pause(1300); }
      return (await current()) === token.id;
    };
    const endTurn = async () => { await ctx.call("next-turn", { combatId: ctx.ownCombat }); await pause(3000); };
    /** A spell of the Magicien (a level 1 slot when `slot`), the Shrouding Spells question answered with `answer` (a label or null). */
    const cast = async (itemId, { slot=false, targets=[], answer=null, ms=9000, face=null }={}) => {
      const known = await openDialogs(ctx);
      if ( face ) await rig(face, 6);
      const since = await ctx.lastMessageId();
      const used = await ctx.use({ tokenId: mage.id, itemId, consume: false, targetTokenIds: targets.map(t => t.id),
        ...(slot ? { usageConfig: { spell: { slot: "spell1" } } } : {}) }).catch(err => ({ error: err.message }));
      const asked = await answerChoice(ctx, /Shrouding|Subterfuge/i, answer ? buttonLike(answer) : () => null, { ms, known });
      if ( used?.usageMessageId ) await ctx.settle(used.usageMessageId, { timeoutMs: 30000 }).catch(() => null);
      await pause(4000);
      await unrig();
      return { asked, since, error: used?.error ?? null };
    };

    // --- Shrouding Spells --------------------------------------------------------------------------------------------------------------
    if ( !ctx.expect(await turnOf(mage), "tour du Magicien") ) return;
    const uses0 = (await readItem(ctx, mage, feat))?.uses;
    const s1 = await cast(missile, { slot: true, targets: [bandit], answer: /^Yes$|^Oui$/, face: 20 });
    const msgs1 = await ctx.messagesSince(s1.since);
    const budget = (await ctx.engine("budget", { tokenId: mage.id }).catch(() => null)) ?? {};
    const after = await hidden();
    const uses1 = (await readItem(ctx, mage, feat))?.uses;
    ctx.log(`Shrouding Spells : ${JSON.stringify({ asked: s1.asked && { title: s1.asked.title, buttons: s1.asked.buttons }, uses: [uses0, uses1],
      budget: { dashed: budget.dashed, dashes: budget.dashes, speed: budget.speed, stood: budget.stood }, hidden: after,
      cards: msgs1.map(m => `${m.type}:${m.alias}:${(m.flavor ?? "").slice(0, 30)}`) })}`);
    ctx.expect(!!s1.asked, "Projectile magique (Action, emplacement) : Shrouding Spells proposé");
    ctx.expect((uses1?.spent ?? 0) === (uses0?.spent ?? 0) + 1, `oui : une utilisation dépensée (${uses0?.spent} → ${uses1?.spent})`);
    ctx.expect(!!budget.dashed || (Number(budget.dashes) > 0), "Foncer pris (le budget du tour)");
    ctx.expect(msgs1.some(m => (m.type === "check") || /Stealth|Discrétion/i.test(m.flavor ?? "")) && (after.length > 0), "Se cacher joué : test de Discrétion, le Magicien caché (d20 forcé à 20)");
    const s2 = await cast(ray, { targets: [bandit], ms: 6000 });
    if ( s2.asked ) ctx.log(`après Rayon de givre : ${JSON.stringify({ title: s2.asked.title, text: s2.asked.text.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").slice(0, 200), buttons: s2.asked.buttons })}`);
    ctx.expect(!s2.asked, "Rayon de givre (tour de magie, sans emplacement) : aucune question");

    // --- Sneaky Casting ------------------------------------------------------------------------------------------------------------------
    if ( !(await hidden()).length ) await hide();
    await cast(ray, { targets: [bandit], face: 15, ms: 4000 });
    const h1 = await hidden();
    ctx.log(`caché, Rayon de givre lancé : ${JSON.stringify(h1)}`);
    ctx.expect(h1.length > 0, "caché, Rayon de givre (attaque de sort, composante verbale) : toujours caché après le sort");
    await endTurn();
    const h2 = await hidden();
    ctx.log(`fin du tour à découvert : ${JSON.stringify(h2)}`);
    ctx.expect(!h2.length, "le tour finit sous les yeux du Bandit (aucun abri) : plus caché");

    // Hidden again, a wall between the Magicien and the Bandit.
    const x = anchor.x + (3 * grid);
    const created = await ctx.call("create-walls", { walls: [{ c: [x, anchor.y - (4 * grid), x, anchor.y + (5 * grid)].map(Math.round) }] });
    const wallId = (created?.walls ?? []).map(w => w.id ?? w._id).find(Boolean);
    if ( wallId ) walls.push(wallId);
    await pause(1000);
    const cover = await ctx.engine("cover", { attackerId: bandit.id, targetId: mage.id }).catch(() => null);
    ctx.expect(cover?.degree === "total", `un mur entre eux : Abri total (${cover?.degree ?? "aucun"})`);
    if ( !ctx.expect(await turnOf(mage), "tour suivant du Magicien") ) return;
    await hide();
    const s3 = await cast(armor, { slot: true, answer: /^No$|^Non$/, ms: 6000 });
    const h3 = await hidden();
    ctx.log(`caché derrière le mur, Armure du mage : ${JSON.stringify({ hidden: h3, asked: !!s3.asked, error: s3.error })}`);
    ctx.expect(h3.length > 0, "caché, Armure du mage (composante verbale) : toujours caché après le sort");
    await endTurn();
    const h4 = await hidden();
    ctx.expect(h4.length > 0, `le tour finit derrière l'Abri total : toujours caché (${JSON.stringify(h4)})`);

    // Without the feature.
    await ctx.call("remove-embedded-item", { documentType: "Actor", id: mage.actorId, itemId: feat }).catch(() => {});
    await ctx.removeEffectsFrom(mage, "mage-armor").catch(() => {});
    if ( await turnOf(mage) ) {
      if ( !(await hidden()).length ) await hide();
      await cast(armor, { slot: true, ms: 4000 });
      const h5 = await hidden();
      ctx.expect(!h5.length, `sans Spell Subterfuge, Armure du mage : plus caché aussitôt (${JSON.stringify(h5)})`);
    }

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `aucune erreur dans la console du MJ${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
