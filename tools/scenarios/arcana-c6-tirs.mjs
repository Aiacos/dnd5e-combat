/**
 * Arcana Unleashed, bench campaign C6: Arcane Archer shots — summary G, checks 38 and 43.
 *  38. Curving Shot (`attackMisses`, an attack firing ammunition; `use` at Bonus Action cost, then `retarget` within 60 feet): in combat,
 *      on the Guerrier's turn, his shortbow misses the Bandit (d20 forced to 2) → the Bonus Action is spent and the same attack is made
 *      again against the Zombi, 15 feet from the Bandit (the attacker picks among the creatures within 60 feet of the one missed).
 *  43. `weaponDamage` (Piercing Shot, Seeking Shot): the save that replaces the attack roll also rolls the shortbow's damage; a made
 *      save halves both rolls, a failed one takes both in full.
 * Arène de test: Guerrier (shortbow), Bandit, Zombi. Needs the module active in the bench's world copy: `ACTIVER=dnd-arcana-unleashed`.
 * Remis en état : aptitudes prêtées, positions, PV, combat.
 */
import { answerChoice, aun, available, buttonLike, lend, openDialogs } from "../lib/arcana.mjs";

const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const AUTO = { "dnd5e-combat": { autoReact: "first" } };
const PIERCING = "4T2fd50VRxYAoUdm";
const SEEKING = "Bfjr6gQxrMknU9yG";

export default {
  name: "Arcana Unleashed C6 — tirs arcaniques : Curving Shot (action bonus, nouvelle cible), dégâts de l'arme dans Piercing / Seeking Shot",

  async run(ctx) {
    if ( !(await available(ctx)) ) { ctx.log("dnd-arcana-unleashed inactif : non applicable (ACTIVER=dnd-arcana-unleashed)"); return; }
    const { tokens } = await ctx.scene();
    const need = ["Guerrier", "Bandit", "Zombi"];
    if ( !need.every(n => tokens.some(t => t.name === n)) ) { ctx.log(`${need.join(", ")} requis : non applicable`); return; }
    const fighter = await ctx.token("Guerrier");
    const bandit = await ctx.token("Bandit");
    const zombi = await ctx.token("Zombi");
    const grid = await ctx.gridSize();
    const all = [fighter, bandit, zombi];
    const script = async (code, args={}) => (await ctx.call("run-script", { code, args, waitMs: 20000 }))?.result;
    const homes = new Map();
    for ( const t of all ) homes.set(t.id, { ...(await ctx.position(t)), hp: await ctx.hp(t) });
    const unrig = () => script(`CONFIG.Dice.randomUniform = foundry.dice.MersenneTwister.random; return true;`).catch(() => {});
    const rig = async (face, count=1) => { await unrig(); await ctx.engine("rigD20", { face, count }); };
    ctx.restore(async () => {
      await unrig();
      for ( const t of all ) {
        const h = homes.get(t.id);
        await ctx.call("move-token", { tokenId: t.id, x: h.x, y: h.y, elevation: h.elevation }).catch(() => {});
        await ctx.setHp(t, h.hp).catch(() => {});
      }
    });
    const rect = await script(`const r = canvas.dimensions.sceneRect; return { x: r.x, y: r.y };`);
    const anchor = { x: rect.x + (14 * grid), y: rect.y + (30 * grid) };
    const place = (t, dx, dy=0) => ctx.call("move-token", { tokenId: t.id, x: anchor.x + (dx * grid), y: anchor.y + (dy * grid), elevation: 0 });
    await place(fighter, 0); await place(bandit, 6, 0); await place(zombi, 9, 0);
    await pause(1200);
    const bow = await ctx.itemId(fighter.id, "shortbow");
    const equipped = await script(`return canvas.tokens.get(args.t)?.actor?.items.get(args.i)?.system.equipped ?? null;`, { t: fighter.id, i: bow });
    if ( !equipped ) {
      await script(`await canvas.tokens.get(args.t)?.actor?.items.get(args.i)?.update({ "system.equipped": true });`, { t: fighter.id, i: bow });
      ctx.restore(() => script(`await canvas.tokens.get(args.t)?.actor?.items.get(args.i)?.update({ "system.equipped": false });`, { t: fighter.id, i: bow }).catch(() => {}));
    }

    // --- 38. Curving Shot ------------------------------------------------------------------------------------------------------------------
    await lend(ctx, fighter, aun("subclasses", "aunCurvingShot00"));
    await ctx.startCombat(all);
    const state = async () => { const s = await ctx.combat(); return s.combat ?? s.combats?.[0] ?? s; };
    const combat = await state();
    for ( const [tok, init] of [[fighter, 20], [bandit, 10], [zombi, 5]] ) {
      const c = combat.combatants.find(x => x.tokenId === tok.id);
      if ( c ) await ctx.call("set-initiative", { combatantId: c.id, value: init, combatId: ctx.ownCombat });
    }
    const current = async () => { const c = await state(); return c.combatants?.find(x => x.id === c.currentCombatantId)?.tokenId ?? null; };
    for ( let i = 0; (i < 4) && ((await current()) !== fighter.id); i++ ) { await ctx.call("next-turn", { combatId: ctx.ownCombat }); await pause(1300); }
    if ( ctx.expect((await current()) === fighter.id, "le tour du Guerrier") ) {
      await ctx.setHp(bandit, 300); await ctx.setHp(zombi, 100);
      const before = await ctx.engine("budget", { tokenId: fighter.id }).catch(() => null);
      const known = await openDialogs(ctx);
      await rig(2, 4);
      const since = await ctx.lastMessageId();
      const u = await ctx.use({ tokenId: fighter.id, itemId: bow, activityType: "attack", targetTokenIds: [bandit.id], usageConfig: AUTO });
      const r = await ctx.settle(u.usageMessageId, { timeoutMs: 45000 }).catch(() => null);
      // Several creatures within 60 feet of the Bandit: the archer is asked which one — the Zombi.
      const choice = await answerChoice(ctx, /./, buttonLike(/Zombi/), { ms: 15000, known });
      await pause(6000);
      await unrig();
      const after = await ctx.engine("budget", { tokenId: fighter.id }).catch(() => null);
      const msgs = await ctx.messagesSince(since);
      const attacks = msgs.filter(m => m.type === "attack");
      const second = attacks.find(m => (m.targets ?? []).some(t => t.name === "Zombi"));
      const retargeted = msgs.some(m => m.flags?.["dnd5e-combat"]?.retargeted);
      if ( process.env.ARCANA_LOG ) ctx.log((await ctx.engineLog()).filter(l => /Curving|retarget|missed attack|miss/i.test(l)).join(" | "));
      ctx.log(`Curving Shot : ${JSON.stringify({ hit: r?.targets?.[0]?.hit ?? null, choice: choice && { title: choice.title, buttons: choice.buttons, options: choice.options },
        attacks: attacks.map(m => ({ alias: m.alias, targets: (m.targets ?? []).map(t => t.name) })), retargeted,
        bonus: [before?.bonus ?? null, after?.bonus ?? null], budget: after })}`);
      ctx.expect(r?.targets?.[0]?.hit === false, "l'arc court rate le Bandit");
      ctx.expect(retargeted && !!second, `la même attaque est refaite contre le Zombi (${attacks.length} jet(s) d'attaque)`);
      ctx.expect(JSON.stringify(after?.bonus) !== JSON.stringify(before?.bonus), `l'action bonus est décomptée (${JSON.stringify(before?.bonus)} → ${JSON.stringify(after?.bonus)})`);
    }
    await ctx.call("end-combat", { combatId: ctx.ownCombat }).catch(() => {});
    ctx.ownCombat = null;
    await pause(1500);

    // --- 43. Piercing Shot, Seeking Shot: the shortbow's damage in the save ---------------------------------------------------------------
    const piercing = (await lend(ctx, fighter, aun("subclasses", "aunPiercingShot0"))).itemId;
    const seeking = (await lend(ctx, fighter, aun("subclasses", "aunSeekingShot00"))).itemId;
    await pause(1000);
    /** The option on the Bandit alone, every die forced to `face`: the save, the damage rolls, the damage applied. */
    const shoot = async (itemId, activityId, face) => {
      await ctx.setHp(bandit, 300);
      const hp0 = await ctx.hp(bandit);
      const box = await ctx.box(bandit);
      await rig(face, 20);
      const since = await ctx.lastMessageId();
      const used = await ctx.use({ tokenId: fighter.id, itemId, activityId, consume: false, targetTokenIds: [bandit.id],
        ...(activityId === PIERCING ? { area: { shape: "rectangle", ...box } } : {}) }).catch(err => ({ error: err.message }));
      const r = used?.usageMessageId ? await ctx.settle(used.usageMessageId, { timeoutMs: 45000 }).catch(() => null) : null;
      await unrig();
      await pause(1500);
      if ( used?.regionId ) await ctx.call("delete-scene-object", { type: "Region", objectId: used.regionId }).catch(() => {});
      const damage = (await ctx.messagesSince(since)).find(m => m.type === "damage");
      const rolls = (damage?.rolls ?? []).map(roll => ({ total: roll.total, formula: roll.formula }));
      const total = rolls.reduce((s, x) => s + (x.total ?? 0), 0);
      const target = r?.targets?.find(x => x.name === "Bandit");
      return { error: used?.error ?? null, success: target?.save?.success ?? null, rolls, total, applied: target?.damage?.applied ?? (hp0 - (await ctx.hp(bandit))) };
    };
    for ( const [label, itemId, activityId] of [["Piercing Shot", piercing, PIERCING], ["Seeking Shot", seeking, SEEKING]] ) {
      const failed = await shoot(itemId, activityId, 1);
      const made = await shoot(itemId, activityId, 20);
      ctx.log(`${label} : ${JSON.stringify({ failed, made })}`);
      ctx.expect((failed.rolls.length >= 2) || failed.rolls.some(x => /\+/.test(x.formula ?? "")), `${label} : le jet de dégâts porte aussi les dégâts de l'arc court (${failed.rolls.map(x => x.formula).join(" | ")})`);
      ctx.expect((failed.success === false) && (failed.applied === failed.total), `${label}, sauvegarde ratée : tout (${failed.applied} sur ${failed.total})`);
      ctx.expect((made.success === true) && (made.applied === Math.floor(made.total / 2)), `${label}, sauvegarde réussie : la moitié des deux jets (${made.applied} sur ${made.total})`);
    }

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `aucune erreur dans la console du MJ${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
