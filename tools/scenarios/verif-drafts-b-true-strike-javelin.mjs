/**
 * Draft check B (Discord reply, 2026-12-18): "Cast True Strike and choose the javelin: the targeting for its attack opens right after.
 * Click a target beyond your melee reach and DAS should throw the javelin by itself; a target within reach gets a melee attack."
 * True Strike (PHB 2024) enchants the caster's weapon for one attack (content `true-strike`: `enchantTarget: "ownWeapon"`, `oneAttack`);
 * the engine then opens the targeting for that weapon's attack (ui/pointer-offers.mjs `offerEnchantedAttack`), and a click on a creature
 * goes through `targetingEngage` (ui/pointer-mouse.mjs `onPointerUp`), which throws a Thrown weapon at a creature beyond its reach and
 * within its long range (user's decision, 2026-12-19: "for the javelin, the click must throw beyond reach", "only in the targeting"; the
 * plain click still walks up: scenario thrown-click-beyond-reach). "Arène des refus", the Guerrier des refus (owned by the test player, who is not connected: the GM's client
 * gets the targeting), out of combat:
 *  1. Mannequin 30 ft away: True Strike on the javelin, the targeting opens, the click on the Mannequin is replayed as the mouse does:
 *     a thrown attack, the Guerrier does not move, one javelin spent, the enchantment present before the attack and gone after it;
 *  2. Mannequin adjacent: same, expected melee, the Guerrier does not move;
 *  3. Mannequin at 30 ft, the targeting cancelled and the javelin's attack used from the sheet with the Mannequin targeted: thrown.
 * Put back: settings, both positions, the javelin's quantity and enchantments, the Mannequin's HP and inventory, the lent spell.
 */
const MODULE_ID = "dnd5e-combat";
const PHB = "dnd-players-handbook.spells";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  name: "draft check B — True Strike with a javelin: what a click on a far and on an adjacent target does",
  scene: "Arène des refus",

  async run(ctx) {
    const packs = await ctx.call("list-compendiums", {}).catch(() => null);
    if ( !JSON.stringify(packs ?? "").includes(PHB) ) { ctx.log("Player's Handbook absent: not applicable"); return; }
    const fighter = await ctx.token("Guerrier des refus");
    const dummy = await ctx.token("Mannequin des refus");
    const javelin = await ctx.itemId(fighter.id, "javelin").catch(() => null);
    if ( !ctx.expect(!!javelin, "the Guerrier des refus has a javelin") ) return;
    const gm = async (code, args) => (await ctx.call("run-script", { code, ...(args ? { args } : {}), waitMs: 30000 }))?.result;
    const show = x => JSON.stringify(x);
    const { data: ftok } = await ctx.call("get-scene-object", { type: "Token", objectId: fighter.id });
    const javUuid = `Actor.${ftok.actorId}.Item.${javelin}`;
    const strike = await ctx.ensureItem(fighter, `Compendium.${PHB}.Item.phbsplTrueStrike`);

    for ( const [key, value] of [["refusalMode", "window"], ["autoUsage", false], ["savageAttackerMode", "auto"], ["sneakAttackMode", "auto"],
      ["heroicInspiration", "off"], ["successAtCost", false]] ) {
      const before = await ctx.engine("setting", { key }).catch(() => null);
      if ( !before || !("now" in before) ) continue;
      ctx.restore(() => ctx.engine("setting", { key, value: before.now }));
      await ctx.engine("setting", { key, value });
    }
    const hp0 = await ctx.hp(dummy);
    ctx.restore(() => ctx.setHp(dummy, hp0));
    // A thrown javelin can land in its target's inventory (Loot & Trade's thrown weapons): what the Mannequin gains is removed.
    const dummyItems = await gm(`return canvas.scene.tokens.get(args.d).actor.items.map(i => i.id);`, { d: dummy.id });
    if ( Array.isArray(dummyItems) ) ctx.restore(() => gm(`const actor = canvas.scene.tokens.get(args.d).actor; const ids = actor.items.filter(i => !args.ids.includes(i.id)).map(i => i.id);
      if ( ids.length ) await actor.deleteEmbeddedDocuments("Item", ids); return ids.length;`, { d: dummy.id, ids: dummyItems }));
    const quantity = await gm(`return fromUuidSync(args.j).system.quantity;`, { j: javUuid });
    ctx.restore(() => gm(`await fromUuidSync(args.j).update({ "system.quantity": args.q }); return true;`, { j: javUuid, q: quantity }));
    ctx.restore(() => gm(`const w = fromUuidSync(args.j); const ids = w.effects.filter(e => e.type === "enchantment").map(e => e.id);
      if ( ids.length ) await w.deleteEmbeddedDocuments("ActiveEffect", ids); return true;`, { j: javUuid }));
    const grid = await ctx.gridSize();
    const fHome = await ctx.position(fighter);
    const dHome = await ctx.position(dummy);
    ctx.restore(() => ctx.call("move-token", { tokenId: dummy.id, x: dHome.x, y: dHome.y, elevation: dHome.elevation }).catch(() => {}));
    ctx.restore(() => ctx.call("move-token", { tokenId: fighter.id, x: fHome.x, y: fHome.y, elevation: fHome.elevation }).catch(() => {}));
    const inCombat = await gm(`return !!game.combat?.combatants.some(c => c.tokenId === args.t);`, { t: fighter.id });
    ctx.log(`Guerrier in a combat: ${inCombat}`);

    /** Answers the windows that can open during the attack: Slow mastery ("don't slow"), legality ("go", recorded). */
    const windowsSeen = [];
    const answerWindows = async ms => {
      for ( const stop = Date.now() + ms; Date.now() < stop; ) {
        const r = await ctx.call("list-dialogs", { dialogsOnly: true, waitMs: 800 }).catch(() => null);
        for ( const w of r?.windows ?? [] ) {
          const actions = (w.buttons ?? []).map(b => b.action);
          if ( actions.join() === "pick0,pick1" ) { windowsSeen.push(`mastery question: ${w.title}`); await ctx.call("answer-dialog", { id: w.id, button: "pick1" }).catch(() => {}); }
          else if ( actions.includes("go") ) { windowsSeen.push(`legality: ${w.title} — ${String(w.content ?? "").replace(/<[^>]+>/g, " ").slice(0, 200)}`); await ctx.call("answer-dialog", { id: w.id, button: "go" }).catch(() => {}); }
        }
      }
    };

    const play = async (label, squares, how="click") => {
      await ctx.call("move-token", { tokenId: fighter.id, x: fHome.x, y: fHome.y, elevation: fHome.elevation });
      await ctx.call("move-token", { tokenId: dummy.id, x: fHome.x + (squares * grid), y: fHome.y, elevation: fHome.elevation ?? 0 });
      await pause(1200);
      await ctx.setHp(dummy, hp0);
      const held = await gm(`return fromUuidSync(args.j).system.quantity;`, { j: javUuid });
      const since = await ctx.lastMessageId();
      // True Strike cast on the javelin, as the sheet does with the weapon picked.
      const cast = await gm(`
        const item = fromUuidSync(args.j).actor.items.get(args.s);
        const activity = item.system.activities.find(a => a.type === "enchant") ?? item.system.activities.contents[0];
        try { await activity.use({ "${MODULE_ID}": { confirmed: true, autoReact: "none", enchantItem: args.j } }, { configure: false }, {}); return { ok: true }; }
        catch(err) { return { error: String(err?.message ?? err) }; }`, { j: javUuid, s: strike });
      if ( !ctx.expect(!cast?.error, `${label}: True Strike cast (${show(cast)})`) ) return null;
      // The targeting the engine opens for the enchanted weapon's attack.
      let pending = null, enchant = null;
      for ( const stop = Date.now() + 10000; (Date.now() < stop) && !pending; await pause(300) ) {
        pending = await gm(`const m = await import("/modules/${MODULE_ID}/scripts/ui/pointer.mjs"); return m.pendingTargeting();`);
      }
      enchant = await gm(`const w = fromUuidSync(args.j); const a = w.system.activities.find(x => x.type === "attack");
        return { enchantments: w.effects.filter(e => e.type === "enchantment").map(e => e.name), ability: a?.ability ?? null,
          attackAbility: a?.attack?.ability ?? null, types: [...(a?.damage?.parts?.[0]?.types ?? w.system.damage?.base?.types ?? [])] };`, { j: javUuid });
      ctx.log(`${label}: targeting ${show(pending)}, javelin while enchanted ${show(enchant)}`);
      ctx.expect(!!pending && /javelin|javeline/i.test(pending.item ?? ""), `${label}: the targeting of the javelin's attack opens right after the cast (${show(pending)})`);
      ctx.expect(enchant?.enchantments?.length > 0, `${label}: the javelin carries True Strike's enchantment (${show(enchant?.enchantments)})`);
      if ( !pending ) return null;
      // The click on the Mannequin, as ui/pointer-mouse.mjs `onPointerUp` does it during a targeting; or (how = "sheet") the targeting
      // cancelled (right-click), the Mannequin targeted, and the javelin's attack used from the sheet.
      const click = (how === "sheet") ? await gm(`
        const m = await import("/modules/${MODULE_ID}/scripts/ui/pointer.mjs");
        m.stopTargeting();
        canvas.tokens.get(args.d).setTarget(true, { releaseOthers: true });
        fromUuidSync(args.j).system.activities.find(a => a.type === "attack").use();
        return { sheet: true };`, { d: dummy.id, j: javUuid }) : await gm(`
        const m = await import("/modules/${MODULE_ID}/scripts/ui/pointer.mjs");
        const mm = await import("/modules/${MODULE_ID}/scripts/ui/pointer-mouse.mjs");
        const t = m.targeting;
        if ( !t ) return { open: false };
        const hover = canvas.scene.tokens.get(args.d);
        const { token, activity, usage } = t;
        const mode = mm.clickAttackMode(token, hover, activity, usage?.[0]);
        m.stopTargeting();
        m.exclusive(() => mm.targetingEngage(token, hover, activity, { usage }));
        return { open: true, mode };`, { d: dummy.id });
      ctx.log(`${label}: click ${show(click)}`);
      const answering = answerWindows(15000);
      let attack = null;
      for ( const stop = Date.now() + 20000; (Date.now() < stop) && !attack; await pause(500) ) {
        attack = (await ctx.messagesSince(since)).find(m => m.type === "attack") ?? null;
      }
      await answering;
      await pause(1500);
      const roll = attack ? await gm(`const m = game.messages.get(args.id); const r = m?.rolls?.[0];
        return { attackMode: r?.options?.attackMode ?? null, formula: r?.formula ?? null, total: r?.total ?? null, mode: m?.system?.mode ?? null, dnd5e: m?.flags?.dnd5e?.roll ?? null };`, { id: attack.id }) : null;
      const after = await gm(`const w = fromUuidSync(args.j); return { quantity: w?.system.quantity ?? null,
        enchantments: (w?.effects ?? []).filter(e => e.type === "enchantment").length };`, { j: javUuid });
      const at = await ctx.position(fighter);
      const out = { roll, held, after, moved: (at.x !== fHome.x) || (at.y !== fHome.y), from: fHome, to: at, windows: windowsSeen.splice(0) };
      ctx.log(`${label}: ${show(out)}`);
      return out;
    };

    // 1. A target 30 ft away (6 squares), within the javelin's normal range: the click throws it (until 2026-12-19 the Guerrier walked up and
    // struck in melee, the javelin kept).
    const far = await play("Mannequin at 30 ft", 6);
    if ( far ) {
      ctx.expect(!!far.roll, `30 ft: an attack is rolled after the click (${show(far.roll)})`);
      ctx.expect(String(far.roll?.attackMode ?? "").startsWith("thrown") && !far.moved && (far.after.quantity === far.held - 1),
        `30 ft, click in True Strike's targeting: the javelin is thrown from where the Guerrier stands (mode ${far.roll?.attackMode}, moved ${far.moved}, javelins ${far.held} → ${far.after.quantity})`);
      ctx.expect(far.after.enchantments === 0, `30 ft: True Strike's enchantment ends after the attack (${far.after.enchantments} left)`);
    }

    // 2. An adjacent target.
    const near = await play("Mannequin adjacent", 1);
    if ( near ) {
      ctx.expect(!!near.roll && !String(near.roll.attackMode ?? "").startsWith("thrown") && !near.moved && (near.after.quantity === near.held),
        `adjacent: a melee attack where the Guerrier stands, the javelin kept (mode ${near.roll?.attackMode}, moved ${near.moved}, javelins ${near.held} → ${near.after.quantity})`);
      ctx.expect(near.after.enchantments === 0, `adjacent: True Strike's enchantment ends after the attack (${near.after.enchantments} left)`);
    }
    // 3. 30 ft again, True Strike's targeting cancelled, the Mannequin targeted and the javelin's attack used from the sheet: the engine
    // preselects "thrown" when every target is beyond reach (runtime/turn/turn.mjs, `throwableAttackMode`). Out of combat only.
    const sheet = await play("Mannequin at 30 ft, attack from the sheet", 6, "sheet");
    if ( sheet ) {
      ctx.expect(!!sheet.roll && !sheet.moved && (sheet.after.quantity === sheet.held - 1),
        `30 ft, targeting cancelled and the javelin's attack used from the sheet: thrown from where the Guerrier stands (moved ${sheet.moved}, javelins ${sheet.held} → ${sheet.after.quantity})`);
      ctx.log(`30 ft from the sheet: True Strike's enchantment ${sheet.after.enchantments ? "still there" : "used by that attack"} (${sheet.after.enchantments} left), formula ${sheet.roll?.formula}`);
    }
    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM's console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
