/**
 * §572: Heroic Inspiration on a damage roll with many dice, world `dnd-6`, test arena. The Fighter (player character) gets Heroic
 * Inspiration and attacks the Zombie with a copy of his greatsword dealing 10d6. Nobody owns the Fighter online: the question opens on
 * the GM. Checks (user's request, 2026-11-29):
 *  - the damage question shows every die as its own clickable tile (ten numbered buttons + « Keep the roll »), never the dropdown that
 *    any question with more than six options used to get;
 *  - left unanswered until its delay runs out, the window keeps the dice: no reroll card, Heroic Inspiration not spent, the damage applied
 *    is the damage rolled;
 *  - clicking one tile still rerolls that die (the applied damage moves by the difference);
 *  - a Critical Hit doubles the dice: twenty tiles.
 * The d20 of every attack is forced (`api.mcp.rigD20`): a 15 (a hit, never critical), then a natural 20 for the last check. Left to chance,
 * one attack in twenty was a Critical Hit and showed twenty tiles where ten were expected (nights of 2026-12-02 and 2026-12-28).
 * Sets the GM's client setting `heroicInspiration` to « every roll », the combat windows to a 5 s delay and the critical hit rules to the
 * standard ones for the scenario, then restores them, the Zombie's HP, the Fighter's Inspiration and items.
 */
import { unrig } from "../lib/faerun-f3.mjs";

const MODULE_ID = "dnd5e-combat";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const DICE = 10;
/** The d20 forced on the attacks: a hit on the Zombie that is not critical, even with an extended critical range. */
const PLAIN_HIT = 15;

export default {
  name: "heroique-beaucoup-de-des — Heroic Inspiration, ten damage dice as tiles, timeout keeps",

  async run(ctx) {
    const { tokens } = await ctx.scene();
    if ( ["Guerrier", "Zombi"].some(n => !tokens.some(t => t.name === n)) ) { ctx.log("Guerrier and Zombi required: not applicable"); return; }
    const fighter = await ctx.token("Guerrier");
    const zombi = await ctx.token("Zombi");
    const zhp = await ctx.hp(zombi);
    const { before: mode } = await ctx.engine("setting", { key: "heroicInspiration", value: "on" });
    ctx.restore(() => ctx.engine("setting", { key: "heroicInspiration", value: mode }).catch(() => {}));
    // The house rules that decide what a Critical Hit is and how many dice it rolls.
    for ( const [key, value] of [["critMargin", 0], ["criticalMode", "standard"]] ) {
      const { before } = await ctx.engine("setting", { key, value });
      ctx.restore(() => ctx.engine("setting", { key, value: before }).catch(() => {}));
    }
    const maxDice = await ctx.engine("foreignSetting", { namespace: "dnd5e", key: "criticalDamageMaxDice", value: false });
    ctx.restore(() => ctx.engine("foreignSetting", { namespace: "dnd5e", key: "criticalDamageMaxDice", value: maxDice.before }).catch(() => {}));
    ctx.restore(() => unrig(ctx));
    const actorId = fighter.actorId;
    const a0 = await ctx.call("get-actor", { actorId });
    const was = !!a0?.system?.attributes?.inspiration;
    const baseItems = new Set((a0.items ?? []).map(i => i._id));
    const setInspiration = on => ctx.call("update-actor", { actorId, actorData: { "system.attributes.inspiration": on } });
    const inspiredNow = async () => !!(await ctx.call("get-actor", { actorId }))?.system?.attributes?.inspiration;
    const pos = await ctx.position(fighter);
    const zpos = await ctx.position(zombi);
    ctx.restore(async () => {
      await setInspiration(was);
      await ctx.setHp(zombi, zhp);
      const a = await ctx.call("get-actor", { actorId });
      for ( const i of a.items ?? [] ) if ( !baseItems.has(i._id) ) await ctx.call("remove-embedded-item", { documentType: "Actor", id: actorId, itemId: i._id }).catch(() => {});
      await ctx.call("move-token", { tokenId: fighter.id, x: pos.x, y: pos.y, elevation: pos.elevation ?? 0 }).catch(() => {});
    });

    // A greatsword dealing 10d6: the fighter's own, copied, base damage set to ten dice.
    const swordId = await ctx.itemId(fighter.id, "greatsword");
    const sword = (a0.items ?? []).find(i => i._id === swordId);
    const { _id, folder, ownership, _stats, sort, ...itemData } = foundry_clone(sword);
    itemData.name = "Heroic test blade (10d6)";
    itemData.system.damage.base.number = DICE;
    itemData.system.damage.base.denomination = 6;
    itemData.system.damage.base.bonus = "";
    const { itemId: blade } = await ctx.call("upsert-embedded-item", { documentType: "Actor", id: actorId, itemData, match: { path: "name", value: itemData.name } });

    const grid = await ctx.gridSize();
    await ctx.call("move-token", { tokenId: fighter.id, x: zpos.x - grid, y: zpos.y, elevation: 0 });
    await pause(800);

    const known = async () => (await ctx.call("list-dialogs", {})).windows.map(w => w.id);
    /** The heroic question that opens (`pick`: the button to click, null to leave it); returns what was seen, or null. */
    const watch = async (ids, pick, ms=15000) => {
      for ( const stop = Date.now() + ms; Date.now() < stop; ) {
        const r = await ctx.call("list-dialogs", { dialogsOnly: true, excludeIds: ids, waitMs: 1500, details: true }).catch(() => null);
        for ( const d of r?.windows ?? [] ) {
          const text = `${d.title ?? ""} ${d.content ?? d.text ?? ""}`;
          if ( !/h[ée]ro[iï]que|Heroic/i.test(text) ) continue;
          const buttons = (d.buttons ?? []).map(x => x.label ?? "");
          const b = pick ? (d.buttons ?? []).find(x => pick.test(x.label ?? "")) : null;
          if ( b ) await ctx.call("answer-dialog", { id: d.id, button: b.action ?? b.label }).catch(() => {});
          return { id: d.id, text, buttons, html: JSON.stringify(d) };
        }
      }
      return null;
    };
    const attack = () => ctx.use({ tokenId: fighter.id, itemId: blade, activityType: "attack", targetTokenIds: [zombi.id],
      usageConfig: { [MODULE_ID]: { confirmed: true } } });

    /**
     * One attack with its d20 forced to `face`, until a hit that is (or is not) critical: the attack question kept, then `onDamage` on
     * the damage question. One forced die only: the damage dice stay free.
     */
    const hitWith = async (onDamage, { face=PLAIN_HIT, critical=false }={}) => {
      for ( let n = 0; n < 12; n++ ) {
        await setInspiration(true);
        await ctx.setHp(zombi, 300);
        const ids = await known();
        const since = await ctx.lastMessageId();
        await ctx.engine("rigD20", { face, count: 1, ms: 60000 });
        const u = await attack();
        const kept = await watch(ids, /Garder|Keep/i);
        const dmg = onDamage([...ids, kept?.id].filter(Boolean));
        const r = await ctx.settle(u.usageMessageId, { timeoutMs: 60000 }).catch(() => null);
        const seen = await dmg;
        await unrig(ctx);
        const verdict = r?.targets?.[0];
        if ( !verdict?.hit || (!!verdict.critical !== critical) ) {
          ctx.log(`try ${n + 1}, d20 forced to ${face}: hit ${verdict?.hit}, critical ${verdict?.critical}; again`);
          continue;
        }
        await pause(1500);
        const msgs = await ctx.messagesSince(since);
        const rolled = msgs.find(m => m.type === "damage")?.rolls?.reduce((s, x) => s + (x.total ?? 0), 0);
        const card = msgs.find(m => m.flags?.[MODULE_ID]?.heroic?.kind === "damage")?.flags?.[MODULE_ID]?.heroic ?? null;
        return { seen, rolled, card, applied: r.targets[0].damage?.applied };
      }
      return null;
    };

    // 1. Left alone: ten tiles, no dropdown, and the delay keeps the dice.
    for ( const [key, value] of [["combatWindowUnlimited", false], ["combatWindowSeconds", 5]] ) {
      const { before } = await ctx.engine("setting", { key, value });
      ctx.restore(() => ctx.engine("setting", { key, value: before }).catch(() => {}));
    }
    {
      const res = await hitWith(ids => watch(ids, null, 20000));
      ctx.expect(!!res, "left alone: a hit in twelve tries");
      const numbered = (res?.seen?.buttons ?? []).filter(l => /^\d+$/.test(l.trim()));
      ctx.expect(numbered.length === DICE, `left alone: one tile per die (${numbered.length} numbered buttons of ${DICE}: ${res?.seen?.buttons?.join(" / ")})`);
      ctx.expect(!!res?.seen && !/<select|choice-list/.test(res.seen.html), "left alone: no dropdown in the window");
      ctx.expect(res && !res.card, `left alone: no reroll card when the delay runs out${res?.card ? ` (d${res.card.faces} ${res.card.old} → ${res.card.new})` : ""}`);
      ctx.expect(res && (res.applied === res.rolled), `left alone: damage applied ${res?.applied} = damage rolled ${res?.rolled}`);
      ctx.expect(await inspiredNow(), "left alone: Heroic Inspiration not spent");
    }

    // 2. One tile clicked: that die is rerolled.
    {
      const res = await hitWith(ids => watch(ids, /^\d+$/, 20000));
      ctx.expect(!!res, "clicked: a hit in twelve tries");
      ctx.expect(!!res?.card, `clicked: reroll card (d${res?.card?.faces} ${res?.card?.old} → ${res?.card?.new})`);
      const expected = res?.card ? res.rolled - res.card.old + res.card.new : NaN;
      ctx.expect(res && (res.applied === expected), `clicked: ${res?.rolled} − ${res?.card?.old} + ${res?.card?.new} = ${expected}, applied ${res?.applied}`);
      ctx.expect(!(await inspiredNow()), "clicked: Heroic Inspiration spent");
    }

    // 3. A Critical Hit: twice the dice, twice the tiles.
    {
      const res = await hitWith(ids => watch(ids, /Garder|Keep/i, 20000), { face: 20, critical: true });
      ctx.expect(!!res, "natural 20: a Critical Hit in twelve tries");
      const numbered = (res?.seen?.buttons ?? []).filter(l => /^\d+$/.test(l.trim()));
      ctx.expect(numbered.length === 2 * DICE, `natural 20: one tile per die, twice the dice (${numbered.length} numbered buttons of ${2 * DICE})`);
      ctx.expect(!!res?.seen && !/<select|choice-list/.test(res.seen.html), "natural 20: no dropdown in the window");
      ctx.expect(res && !res.card && (res.applied === res.rolled), `natural 20, dice kept: damage applied ${res?.applied} = damage rolled ${res?.rolled}`);
    }
    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};

/** A deep copy of plain item data from the connector. */
function foundry_clone(data) { return JSON.parse(JSON.stringify(data ?? {})); }
