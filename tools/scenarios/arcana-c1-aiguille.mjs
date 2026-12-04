/**
 * Arcana Unleashed, bench campaign C1 (family 5): Namer's Needle, Named Target (`triggers` preDamageRoll, step `crit`, paid with the
 * "Named Target" activity's use).
 *  1. The Guerrier hits the Zombi with the needle → the hit window offers "Namer's Needle — Critical Hit, 1 left"; checked → the damage
 *     roll is critical, the needle's use spent.
 *  2. Another hit with the needle → no Named Target any more (no use left).
 *  3. Use back: a hit with the flail → no Named Target (another weapon).
 *  4. The Bandit in adamantine armour (a chain mail enchanted with the DMG's Adamantine Armor) hit with the needle → no Named Target
 *     (a hit against it can't become a Critical Hit).
 * Not played: a natural 20 (a critical can't be forced in a scenario) and the use coming back at dawn (dnd5e's recovery).
 * Arène de test: Guerrier, Zombi, Bandit. Needs the module active in the bench's world copy, and the DMG for the adamantine armour (case 4
 * skipped without it): `ACTIVER=dnd-arcana-unleashed`. Remis en état : items prêtés, enchantement, PV.
 */
import { answerChoice, aun, available, lend, openDialogs, readItem } from "../lib/arcana.mjs";

const DMG = "Compendium.dnd-dungeon-masters-guide.equipment.Item.";
const PHB = "Compendium.dnd-players-handbook.equipment.Item.";
const NEEDLE_ATTACK = "1dtpibOzLkKSeZjc";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

/** The hit window's Named Target box, checked, then "Strike". */
const named = (buttons, d) => {
  const box = (d?.fields ?? []).find(f => (f.type === "checkbox") && /^bonus-/.test(f.name ?? ""));
  return box ? { fields: { [box.name]: true }, button: "strike" } : null;
};

export default {
  name: "Arcana Unleashed C1 — Namer's Needle : Named Target rend le coup critique, une fois, avec l'aiguille, pas contre l'adamantium",

  async run(ctx) {
    if ( !(await available(ctx)) ) { ctx.log("dnd-arcana-unleashed inactif : non applicable (ACTIVER=dnd-arcana-unleashed)"); return; }
    const { tokens } = await ctx.scene();
    if ( !["Guerrier", "Zombi", "Bandit"].every(n => tokens.some(t => t.name === n)) ) { ctx.log("Guerrier, Zombi ou Bandit absent : non applicable"); return; }
    const fighter = await ctx.token("Guerrier");
    const zombi = await ctx.token("Zombi");
    const bandit = await ctx.token("Bandit");
    const needle = await lend(ctx, fighter, aun("items", "aunNamersNeedlzm"), { ready: true });
    const setNeedle = spent => ctx.call("upsert-actor-item", { actorId: fighter.actorId, itemData: { "system.uses.spent": spent }, match: { path: "_id", value: needle.itemId } });
    const damageOf = async id => (await ctx.call("run-script", { code: `const m = game.messages.get(args.id);
      return m ? m.rolls.map(r => ({ formula: r.formula, critical: !!r.options?.isCritical, total: r.total })) : null;`, args: { id } }))?.result ?? null;

    /** Hits `target` with `itemId` (12 tries); the window with Named Target answered with `pick`. Rend { asked, damage } or null. */
    const hit = async (target, itemId, activityId, pick) => {
      for ( let n = 0; n < 12; n++ ) {
        const known = await openDialogs(ctx);
        const since = await ctx.lastMessageId();
        const used = await ctx.use({ tokenId: fighter.id, itemId, ...(activityId ? { activityId } : { activityType: "attack" }), consume: false, targetTokenIds: [target.id] });
        const asked = await answerChoice(ctx, /Namer's Needle/, pick, { ms: 15000, known });
        const r = await ctx.settle(used.usageMessageId, { timeoutMs: 45000 }).catch(() => null);
        if ( r?.targets?.find(t => t.name === target.name)?.hit !== true ) continue;
        if ( r.targets.find(t => t.name === target.name)?.critical ) { ctx.log("20 naturel : coup rejoué"); continue; }
        await pause(2500);
        const damage = (await ctx.messagesSince(since)).find(m => m.type === "damage");
        return { asked, damage: damage ? await damageOf(damage.id ?? damage._id) : null };
      }
      return null;
    };

    // 1. Named Target on the Zombi.
    const first = await hit(zombi, needle.itemId, NEEDLE_ATTACK, named);
    if ( ctx.expect(!!first, "l'aiguille touche le Zombi") ) {
      ctx.log(`fenêtre : ${JSON.stringify(first.asked)} ; dégâts : ${JSON.stringify(first.damage)}`);
      ctx.expect(/Namer's Needle/.test(first.asked?.text ?? "") && /Critical|critique/i.test(first.asked?.text ?? ""), "la fenêtre au toucher propose Named Target — coup critique");
      ctx.expect((first.damage ?? []).some(r => r.critical), `le jet de dégâts est critique (${JSON.stringify(first.damage)})`);
      ctx.expect((await readItem(ctx, fighter, needle.itemId))?.uses?.spent === 1, "l'utilisation de l'aiguille dépensée");
    }
    // 2. No use left.
    const second = await hit(zombi, needle.itemId, NEEDLE_ATTACK, named);
    if ( ctx.expect(!!second, "l'aiguille touche de nouveau") ) ctx.expect(!second.asked, "plus d'utilisation : Named Target n'est plus proposé");
    // 3. Another weapon.
    await setNeedle(0);
    const flail = await ctx.itemId(fighter.id, "flail");
    const other = await hit(zombi, flail, null, named);
    if ( ctx.expect(!!other, "le fléau touche le Zombi") ) ctx.expect(!other.asked, "avec une autre arme : pas de Named Target");
    // 4. Adamantine armour.
    if ( !JSON.stringify((await ctx.call("list-compendiums", {}).catch(() => null)) ?? "").includes("dnd-dungeon-masters-guide.equipment") ) {
      ctx.log("Guide du maître absent : cas de l'adamantium non joué");
    } else {
      const ada = await ctx.ensureItem(bandit, `${DMG}dmgAdamantineArm`);
      const mail = await ctx.ensureItem(bandit, `${PHB}phbarmChainMail0`);
      const done = await ctx.engine("enchant", { tokenId: bandit.id, itemId: ada, activityId: "C5NIsXGUzK4QmD9U", targetItemId: mail }).catch(err => ({ error: err.message }));
      const { data: tok } = await ctx.call("get-scene-object", { type: "Token", objectId: bandit.id });
      if ( done?.effectId ) ctx.restore(() => ctx.engine("removeItemEffect", { actorId: tok.actorId, tokenId: bandit.id, itemId: mail, effectId: done.effectId }).catch(() => {}));
      if ( ctx.expect(!!done?.effectId, `l'adamantium posé sur la cotte de mailles du Bandit (${done?.error ?? "ok"})`) ) {
        await ctx.call("run-script", { code: `await canvas.tokens.get(args.t)?.actor?.items.get(args.i)?.update({ "system.equipped": true });`, args: { t: bandit.id, i: mail } });
        await setNeedle(0);
        const ada4 = await hit(bandit, needle.itemId, NEEDLE_ATTACK, named);
        if ( ctx.expect(!!ada4, "l'aiguille touche le Bandit en adamantium") ) {
          ctx.expect(!ada4.asked, `contre l'adamantium : pas de Named Target (${JSON.stringify(ada4.asked)})`);
          ctx.expect(!(ada4.damage ?? []).some(r => r.critical), `contre l'adamantium : dégâts normaux (${JSON.stringify(ada4.damage)})`);
        }
      }
    }

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `aucune erreur dans la console du MJ${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
