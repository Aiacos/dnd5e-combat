/**
 * Healing potions (SPEC §51). Items lent from the Player's Handbook and Dungeon Master's Guide compendiums.
 *  1. In combat, on the Fighter's turn: he drinks the Player's Handbook potion — 2d4 + 2 HP, Bonus Action spent, potion consumed.
 *  2. Out of combat: he gives it to the wounded Cleric, in contact — the Cleric is the one healed.
 *  3. Out of combat: the Cleric at 0 HP (Unconscious) — the potion raises him (no longer Unconscious).
 *  4. The Dungeon Master's Guide potion ("personal" range), with no designated target: the one who drinks it is healed.
 * Restores HP, conditions, positions (safety net); removes the lent potions. The `potionHealing` house rule is off for the run.
 */
import { RESTORED_KEEP } from "../lib/stages.mjs";

const PHB = "Compendium.dnd-players-handbook.equipment.Item.phbagPotionofHea";
const DMG = "Compendium.dnd-dungeon-masters-guide.equipment.Item.dmgPotionOfHeali";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  name: "potions de guérison — boire, donner, relever, version du Guide",

  async run(ctx) {
    const { tokens } = await ctx.scene();
    if ( ["Guerrier", "Clerc"].some(n => !tokens.some(t => t.name === n)) ) { ctx.log("Guerrier and Clerc required: not applicable"); return; }
    const packs = JSON.stringify(await ctx.call("list-compendiums", {}).catch(() => null) ?? "");
    if ( !packs.includes("dnd-players-handbook.equipment") ) { ctx.log("Player's Handbook missing: not applicable"); return; }
    await ctx.stage(RESTORED_KEEP);
    const guerrier = await ctx.token("Guerrier");
    const clerc = await ctx.token("Clerc");
    const before = { g: await ctx.hp(guerrier), c: await ctx.hp(clerc) };
    const actorOf = async t => (await ctx.call("get-scene-object", { type: "Token", objectId: t.id })).data.actorId;
    const gActor = await actorOf(guerrier);
    const statuses = async t => (await ctx.effects(t)).flatMap(e => e.statuses ?? []);
    const potions = new Set();
    // Issue #31: the 2024 rule, whatever the world's house rule says — with `potionHealing` on, the engine would ask
    // « Bonus Action or action? » in combat and hold the use until answered (no card to roll). Its own scenario: potions-action.
    const rule = await ctx.engine("setting", { key: "potionHealing", value: false });
    ctx.restore(async () => {
      if ( ctx.ownCombat ) { await ctx.call("end-combat", { combatId: ctx.ownCombat }).catch(() => {}); ctx.ownCombat = null; }
      await ctx.engine("setting", { key: "potionHealing", value: rule.before });
      for ( const t of [guerrier, clerc] ) for ( const s of ["stable", "unconscious", "prone"] ) await ctx.removeStatusEffects(t, s);
      if ( before.g !== null ) await ctx.setHp(guerrier, before.g);
      if ( before.c !== null ) await ctx.setHp(clerc, before.c);
      for ( const id of potions ) await ctx.call("remove-embedded-item", { documentType: "Actor", id: gActor, itemId: id }).catch(() => {});
    });

    /** A fresh potion on the Fighter (the previous one is destroyed on use), from the given compendium. */
    const fresh = async (uuid, name) => {
      const { data } = await ctx.call("get-compendium-entry", { uuid });
      const { _id, folder, ownership, _stats, ...itemData } = data;
      itemData.name = name;
      const r = await ctx.call("upsert-embedded-item", { documentType: "Actor", id: gActor, itemData, match: { path: "name", value: name } });
      potions.add(r.itemId);
      return r.itemId;
    };
    const drink = async (itemId, targets) => {
      const used = await ctx.use({ tokenId: guerrier.id, itemId, activityType: "heal", targetTokenIds: targets.map(t => t.id), consume: true });
      // The connector's use-activity cuts dnd5e's chaining (`subsequentActions: false`): the healing roll is launched through the
      // card, like a player's click (api.mcp.rollCard) — the potion is then already destroyed, dnd5e re-reads it from the message.
      await pause(1000);
      await ctx.engine("rollCard", { messageId: used.usageMessageId });
      const r = await ctx.settle(used.usageMessageId, { timeoutMs: 45000 }).catch(() => null);
      await pause(1500);
      return r;
    };
    const exists = async itemId => ((await ctx.call("get-actor", { actorId: gActor })).items ?? []).some(i => (i._id ?? i.id) === itemId);
    const healed = (from, to) => ((to - from) >= 4) && ((to - from) <= 10);

    // 1. Drinking, in combat, on the Fighter's turn.
    await ctx.setHp(guerrier, Math.max(1, before.g - 15));
    await ctx.startCombat([guerrier, clerc]);
    const state = async () => { const s = await ctx.combat(); return s.combat ?? s.combats?.[0] ?? s; };
    const current = async () => { const c = await state(); return c.combatants?.find(x => x.id === c.currentCombatantId)?.tokenId ?? null; };
    const combat = await state();
    for ( const [t, v] of [[guerrier, 20], [clerc, 10]] ) await ctx.call("set-initiative", { combatantId: combat.combatants.find(x => x.tokenId === t.id).id, value: v, combatId: ctx.ownCombat });
    for ( let i = 0; (i < 3) && ((await current()) !== guerrier.id); i++ ) { await ctx.call("previous-turn", { combatId: ctx.ownCombat }); await pause(1500); }
    if ( ctx.expect((await current()) === guerrier.id, "combat: the Guerrier's turn") ) {
      const potion = await fresh(PHB, "Potion de guérison (scénario)");
      const hp0 = await ctx.hp(guerrier);
      await drink(potion, [guerrier]);
      const hp1 = await ctx.hp(guerrier);
      ctx.expect(healed(hp0, hp1), `drinks: ${hp1 - hp0} HP (2d4 + 2) — ${hp0} → ${hp1}`);
      ctx.expect((await ctx.engine("budget", { tokenId: guerrier.id }))?.bonus === 0, "the Bonus action is spent");
      ctx.expect(!(await exists(potion)), "the potion is consumed");
    }
    await ctx.call("end-combat", { combatId: ctx.ownCombat }).catch(() => {});
    ctx.ownCombat = null;
    await pause(1500);

    // 2. Giving it to the Clerc, in contact.
    const spot = await ctx.position(guerrier);
    const grid = await ctx.gridSize();
    await ctx.call("move-token", { tokenId: clerc.id, x: spot.x + grid, y: spot.y, elevation: spot.elevation ?? 0 });
    await ctx.setHp(clerc, Math.max(1, before.c - 15));
    await pause(1500);
    {
      const potion = await fresh(PHB, "Potion de guérison (scénario)");
      const g0 = await ctx.hp(guerrier), c0 = await ctx.hp(clerc);
      await drink(potion, [clerc]);
      const g1 = await ctx.hp(guerrier), c1 = await ctx.hp(clerc);
      ctx.expect(healed(c0, c1) && (g1 === g0), `given to the Clerc: they regain ${c1 - c0} HP, the Guerrier nothing (${g1 - g0})`);
    }

    // 3. Raising the Cleric at 0 HP.
    await ctx.setHp(clerc, 0);
    await pause(2500);
    ctx.expect((await statuses(clerc)).includes("unconscious"), "the Clerc at 0 HP is Inconscient");
    {
      const potion = await fresh(PHB, "Potion de guérison (scénario)");
      await drink(potion, [clerc]);
      await pause(1500);
      const c1 = await ctx.hp(clerc);
      ctx.expect((c1 >= 4) && !(await statuses(clerc)).includes("unconscious"), `back up: ${c1} HP, no longer Inconscient (statuses: ${(await statuses(clerc)).join(", ")})`);
    }

    // 4. The Dungeon Master's Guide potion, with no target: the one who drinks it.
    if ( !packs.includes("dnd-dungeon-masters-guide.equipment") ) { ctx.log("Dungeon Master's Guide missing: part 4 not applicable"); return; }
    await ctx.setHp(guerrier, Math.max(1, before.g - 15));
    await pause(1000);
    {
      const potion = await fresh(DMG, "Potion de guérison (Guide, scénario)");
      const g0 = await ctx.hp(guerrier);
      await drink(potion, []);
      const g1 = await ctx.hp(guerrier);
      ctx.expect(healed(g0, g1), `the Guide's version, without a target: the drinker regains ${g1 - g0} HP — ${g0} → ${g1}`);
    }
  }
};
