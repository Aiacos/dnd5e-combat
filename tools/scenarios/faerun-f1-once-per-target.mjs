/**
 * Heroes of Faerun F1, part A, piece 3: "once per turn and per target" for a bonus damage part (`oncePerTurn: "target"`), here
 * Dreadful Strikes (Fey Wanderer: its bonus damage is limited for each target, one time a turn). "Arène de test", in combat; the
 * Rôdeur and the Guerrier carry the feature (lent from the Player's Handbook), the Bandit and the Mage are the targets
 * (300 Hit Points):
 *  - the Rôdeur hits the Bandit on his turn: the extra psychic damage is on the roll;
 *  - he hits the Bandit again the same turn: none;
 *  - he hits the Mage the same turn (another target): the extra damage is there — the defect: the part was limited once per turn
 *    for the attacker, whoever the target;
 *  - the Guerrier, with his own copy of the feature, hits the Bandit the same turn: his own count, the extra damage is there;
 *  - on the Bandit's turn the Rôdeur hits the Bandit again (an attack outside his own turn, as an Opportunity Attack would be): the
 *    extra damage is there; a second hit on that turn: none.
 * Restores lent items, combat, positions, HP.
 */
import { lend } from "../lib/arcana.mjs";

const MODULE_ID = "dnd5e-combat";
const DREADFUL = "Compendium.dnd-players-handbook.classes.Item.phbrgrDreadfulSt";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  name: "faerun F1 — Frappes effroyables : une fois par tour et par cible (oncePerTurn: \"target\")",

  async run(ctx) {
    const { tokens } = await ctx.scene();
    const need = ["Rôdeur", "Bandit", "Mage", "Guerrier"];
    if ( need.some(n => !tokens.some(t => t.name === n)) ) { ctx.log(`${need.join(", ")} requis : non applicable`); return; }
    const packs = await ctx.call("list-compendiums", {}).catch(() => null);
    if ( !JSON.stringify(packs ?? "").includes("dnd-players-handbook") ) { ctx.log("Manuel des joueurs absent : non applicable"); return; }
    const ranger = await ctx.token("Rôdeur");
    const bandit = await ctx.token("Bandit");
    const mage = await ctx.token("Mage");
    const fighter = await ctx.token("Guerrier");
    const grid = await ctx.gridSize();
    const all = [ranger, bandit, mage, fighter];
    const homes = new Map();
    for ( const t of all ) homes.set(t.id, { pos: await ctx.position(t), hp: await ctx.hp(t) });
    const r0 = homes.get(ranger.id).pos;
    const tough = t => ctx.call("update-scene-object", { type: "Token", objectId: t.id, data: { "delta.system.attributes.hp.max": 300, "delta.system.attributes.hp.value": 300 } });
    for ( const t of [bandit, mage] ) {
      const { data } = await ctx.call("get-scene-object", { type: "Token", objectId: t.id });
      const max0 = data.delta?.system?.attributes?.hp?.max ?? null;
      ctx.restore(() => ctx.call("update-scene-object", { type: "Token", objectId: t.id,
        data: max0 === null ? { "delta.system.attributes.hp.-=max": null } : { "delta.system.attributes.hp.max": max0 } }).catch(() => {}));
    }
    ctx.restore(async () => {
      if ( ctx.ownCombat ) { await ctx.call("end-combat", { combatId: ctx.ownCombat }).catch(() => {}); ctx.ownCombat = null; }
      for ( const [id, h] of homes ) {
        const t = tokens.find(x => x.id === id);
        await ctx.call("move-token", { tokenId: id, x: h.pos.x, y: h.pos.y, elevation: h.pos.elevation ?? 0 }).catch(() => {});
        if ( (t !== bandit) && (t !== mage) ) await ctx.setHp(t, h.hp);
      }
    });

    // The feature on the two attackers; their weapon (any weapon with an attack, the first one equipped).
    await lend(ctx, ranger, DREADFUL);
    await lend(ctx, fighter, DREADFUL);
    const weaponOf = async t => {
      const r = await ctx.call("run-script", { code: `const a = canvas.tokens.get(args.t)?.actor;
        const list = a.items.filter(i => (i.type === "weapon") && i.system.activities.some(x => x.type === "attack") && (i.system.quantity > 0));
        const best = list.find(i => i.system.equipped) ?? list[0]; return best ? best.id : null;`, args: { t: t.id } });
      return r?.result ?? null;
    };
    const rangerWeapon = await weaponOf(ranger);
    const fighterWeapon = await weaponOf(fighter);
    if ( !ctx.expect(!!rangerWeapon && !!fighterWeapon, `une arme à attaque sur le Rôdeur et le Guerrier (${rangerWeapon} / ${fighterWeapon})`) ) return;

    // The Rôdeur between the Bandit and the Mage, the Guerrier next to the Bandit.
    await ctx.call("move-token", { tokenId: bandit.id, x: r0.x - grid, y: r0.y, elevation: 0 });
    await ctx.call("move-token", { tokenId: mage.id, x: r0.x + grid, y: r0.y, elevation: 0 });
    await ctx.call("move-token", { tokenId: fighter.id, x: r0.x - grid, y: r0.y + grid, elevation: 0 });
    await tough(bandit); await tough(mage);
    await pause(800);

    const state = async () => { const s = await ctx.combat(); return s.combat ?? s.combats?.[0] ?? s; };
    const current = async () => { const c = await state(); return c.combatants?.find(x => x.id === c.currentCombatantId)?.tokenId ?? null; };
    await ctx.startCombat([ranger, bandit, mage, fighter]);
    const combat = await state();
    for ( const [t, n] of [[ranger, 20], [bandit, 15], [mage, 10], [fighter, 5]] ) {
      await ctx.call("set-initiative", { combatantId: combat.combatants.find(x => x.tokenId === t.id).id, value: n, combatId: ctx.ownCombat });
    }
    for ( let i = 0; (i < 5) && ((await current()) !== ranger.id); i++ ) { await ctx.call("previous-turn", { combatId: ctx.ownCombat }).catch(() => ctx.nextTurn()); await pause(1500); }
    if ( !ctx.expect((await current()) === ranger.id, "combat : au tour du Rôdeur") ) return;

    /** The parts of the last damage roll of an attack by `attacker` on `target`: [{ formula, type, part }], or null when it did not hit. */
    const strike = async (attacker, weapon, target) => {
      const since = await ctx.lastMessageId();
      await ctx.engine("rigD20", { sequence: [19, 19] });
      const u = await ctx.use({ tokenId: attacker.id, itemId: weapon, activityType: "attack", targetTokenIds: [target.id], usageConfig: { [MODULE_ID]: { confirmed: true } } });
      await ctx.settle(u.usageMessageId, { timeoutMs: 45000 }).catch(() => null);
      await pause(1800);
      const damage = (await ctx.messagesSince(since)).find(m => m.type === "damage");
      if ( !damage ) return null;
      const r = await ctx.call("run-script", { code: `return game.messages.get(args.id)?.rolls.map(r => ({ formula: r.formula.replace(/\\s+/g, ""), type: r.options?.type ?? null, part: r.options?.["dnd5e-combat"]?.bonusPart ?? null })) ?? null;`, args: { id: damage.id } });
      return r?.result ?? null;
    };
    /** Did the roll carry Dreadful Strikes' extra damage (a 1d4 or 1d6 psychic part)? */
    const extra = parts => !!parts?.some(p => /^1d[46]$/.test(p.formula) && (p.type === "psychic"));
    const label = parts => (parts ?? []).map(p => `${p.formula} ${p.type ?? ""}${p.part ? ` [${p.part}]` : ""}`).join(" | ") || "aucun jet de dégâts";

    // 1-2. The same target twice on the Rôdeur's turn.
    const first = await strike(ranger, rangerWeapon, bandit);
    ctx.expect(!!first && extra(first), `1er coup sur le Bandit : les dégâts psychiques en plus (${label(first)})`);
    const again = await strike(ranger, rangerWeapon, bandit);
    ctx.expect(!!again && !extra(again), `2e coup sur le Bandit au même tour : rien en plus (${label(again)})`);
    // 3. Another target, the same turn.
    const other = await strike(ranger, rangerWeapon, mage);
    ctx.expect(!!other && extra(other), `un autre coup sur le Mage au même tour : les dégâts en plus (${label(other)})`);
    const otherAgain = await strike(ranger, rangerWeapon, mage);
    ctx.expect(!!otherAgain && !extra(otherAgain), `2e coup sur le Mage au même tour : rien en plus (${label(otherAgain)})`);
    // 4. Another attacker with the feature, the same turn, the same target: his own count.
    const second = await strike(fighter, fighterWeapon, bandit);
    ctx.expect(!!second && extra(second), `le Guerrier, avec sa propre aptitude, frappe le Bandit au même tour : les dégâts en plus (${label(second)})`);

    // 5. On someone else's turn (the Bandit's): the Rôdeur hits the Bandit again — a new turn.
    await ctx.nextTurn();
    await pause(2000);
    ctx.expect((await current()) === bandit.id, "combat : au tour du Bandit");
    const offTurn = await strike(ranger, rangerWeapon, bandit);
    ctx.expect(!!offTurn && extra(offTurn), `un coup du Rôdeur sur le Bandit pendant le tour du Bandit : les dégâts en plus (${label(offTurn)})`);
    const offAgain = await strike(ranger, rangerWeapon, bandit);
    ctx.expect(!!offAgain && !extra(offAgain), `un second coup sur lui à ce tour-là : rien en plus (${label(offAgain)})`);

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `aucune erreur dans la console du MJ${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
