/**
 * User's decision (2026-12-19): "for the javelin, the click must throw beyond reach", then "only in the targeting". A click on a creature in
 * an open targeting (True Strike's enchanted weapon: verif-drafts-b-true-strike-javelin), with a melee weapon that has the Thrown property
 * (javelin, dagger, handaxe), throws it from where the character stands when the creature is beyond the weapon's reach but within its long
 * range (ui/pointer-mouse.mjs `clickAttackMode` / `targetingEngage`); beyond long range the melee approach of §16.29 stays. The plain click
 * on an enemy (no targeting open) keeps walking up to strike. "Arène des refus", the Guerrier des refus (javelin; a dagger and a handaxe
 * lent), out of combat:
 *  1. For each weapon, the Mannequin 20 ft away: the targeting's choice is "thrown"; the plain click, as `onPointerUp` plays it with that
 *     weapon as the basic attack, walks the Guerrier up and strikes in melee, no weapon spent;
 *  2. The targeting's choice against the Cible lointaine (155 ft, beyond every long range): no throw (the approach stays).
 * Put back: settings, both positions, the weapons' quantities and dnd5e's remembered attack mode, the Mannequin's HP and inventory, the
 * lent weapons.
 */
const MODULE_ID = "dnd5e-combat";
const EQUIPMENT = "dnd-players-handbook.equipment";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  name: "thrown weapon click beyond reach — thrown in a targeting, walked up to with the plain click (javelin, dagger, handaxe)",
  scene: "Arène des refus",

  async run(ctx) {
    const packs = await ctx.call("list-compendiums", {}).catch(() => null);
    if ( !JSON.stringify(packs ?? "").includes(EQUIPMENT) ) { ctx.log("Player's Handbook absent: not applicable"); return; }
    const fighter = await ctx.token("Guerrier des refus");
    const dummy = await ctx.token("Mannequin des refus");
    const far = await ctx.token("Cible lointaine des refus");
    const gm = async (code, args) => (await ctx.call("run-script", { code, ...(args ? { args } : {}), waitMs: 30000 }))?.result;
    const show = x => JSON.stringify(x);
    const { data: ftok } = await ctx.call("get-scene-object", { type: "Token", objectId: fighter.id });

    // The weapons: the Guerrier's javelin, a dagger and a handaxe lent from the Player's Handbook.
    const weapons = [];
    const javelin = await ctx.itemId(fighter.id, "javelin").catch(() => null);
    if ( javelin ) weapons.push({ label: "javelin", id: javelin });
    for ( const name of ["Dagger", "Handaxe"] ) {
      const uuid = await gm(`return game.packs.get(args.p)?.index.find(i => i.name === args.n)?.uuid ?? null;`, { p: EQUIPMENT, n: name });
      if ( uuid ) weapons.push({ label: name.toLowerCase(), id: await ctx.ensureItem(fighter, uuid) });
    }
    ctx.expect(weapons.length === 3, `the javelin, the dagger and the handaxe are on the Guerrier (${weapons.map(w => w.label).join(", ")})`);
    for ( const w of weapons ) {
      w.uuid = `Actor.${ftok.actorId}.Item.${w.id}`;
      const before = await gm(`const i = fromUuidSync(args.u); return { quantity: i.system.quantity, last: i.flags?.dnd5e?.last ?? null };`, { u: w.uuid });
      // dnd5e remembers the last attack mode (`flags.dnd5e.last`): put back with the quantity (the lent weapons are removed anyway).
      ctx.restore(() => gm(`const i = fromUuidSync(args.u); if ( !i ) return false;
        await i.update({ "system.quantity": args.q, ...(args.l ? { "flags.dnd5e.last": args.l } : {}) }); return true;`,
        { u: w.uuid, q: before.quantity, l: before.last }));
      await gm(`await fromUuidSync(args.u).update({ "system.quantity": 3 }); return true;`, { u: w.uuid });
    }

    for ( const [key, value] of [["refusalMode", "window"], ["autoUsage", false], ["savageAttackerMode", "auto"], ["sneakAttackMode", "auto"],
      ["heroicInspiration", "off"], ["successAtCost", false]] ) {
      const before = await ctx.engine("setting", { key }).catch(() => null);
      if ( !before || !("now" in before) ) continue;
      ctx.restore(() => ctx.engine("setting", { key, value: before.now }));
      await ctx.engine("setting", { key, value });
    }
    const hp0 = await ctx.hp(dummy);
    ctx.restore(() => ctx.setHp(dummy, hp0));
    // A thrown weapon can land in its target's inventory (Loot & Trade's thrown weapons): what the Mannequin gains is removed.
    const dummyItems = await gm(`return canvas.scene.tokens.get(args.d).actor.items.map(i => i.id);`, { d: dummy.id });
    if ( Array.isArray(dummyItems) ) ctx.restore(() => gm(`const actor = canvas.scene.tokens.get(args.d).actor; const ids = actor.items.filter(i => !args.ids.includes(i.id)).map(i => i.id);
      if ( ids.length ) await actor.deleteEmbeddedDocuments("Item", ids); return ids.length;`, { d: dummy.id, ids: dummyItems }));
    const grid = await ctx.gridSize();
    const fHome = await ctx.position(fighter);
    const dHome = await ctx.position(dummy);
    ctx.restore(() => ctx.call("move-token", { tokenId: dummy.id, x: dHome.x, y: dHome.y, elevation: dHome.elevation }).catch(() => {}));
    ctx.restore(() => ctx.call("move-token", { tokenId: fighter.id, x: fHome.x, y: fHome.y, elevation: fHome.elevation }).catch(() => {}));

    /** Answers the windows that can open during the attack: a mastery question (the second choice), legality ("go", recorded). */
    const windowsSeen = [];
    const answerWindows = async ms => {
      for ( const stop = Date.now() + ms; Date.now() < stop; ) {
        const r = await ctx.call("list-dialogs", { dialogsOnly: true, waitMs: 800 }).catch(() => null);
        for ( const w of r?.windows ?? [] ) {
          const actions = (w.buttons ?? []).map(b => b.action);
          if ( actions.join() === "pick0,pick1" ) { windowsSeen.push(`mastery question: ${w.title}`); await ctx.call("answer-dialog", { id: w.id, button: "pick1" }).catch(() => {}); }
          else if ( actions.includes("go") ) { windowsSeen.push(`legality: ${w.title}`); await ctx.call("answer-dialog", { id: w.id, button: "go" }).catch(() => {}); }
        }
      }
    };

    // 1. The Mannequin 20 ft away (4 squares): within every weapon's normal range (javelin 30 ft, dagger and handaxe 20 ft).
    for ( const w of weapons ) {
      await ctx.call("move-token", { tokenId: fighter.id, x: fHome.x, y: fHome.y, elevation: fHome.elevation });
      await ctx.call("move-token", { tokenId: dummy.id, x: fHome.x + (4 * grid), y: fHome.y, elevation: fHome.elevation ?? 0 });
      await pause(1200);
      await ctx.setHp(dummy, hp0);
      const held = await gm(`return fromUuidSync(args.u).system.quantity;`, { u: w.uuid });
      const since = await ctx.lastMessageId();
      // The targeting's choice for this creature; then the plain click on an enemy, as ui/pointer-mouse.mjs `onPointerUp` plays it with
      // this weapon as the basic attack (`engageWith`, no attack mode).
      const click = await gm(`
        const mm = await import("/modules/${MODULE_ID}/scripts/ui/pointer-mouse.mjs");
        const m = await import("/modules/${MODULE_ID}/scripts/ui/pointer.mjs");
        const token = canvas.scene.tokens.get(args.f), hover = canvas.scene.tokens.get(args.d);
        const activity = fromUuidSync(args.u).system.activities.find(a => a.type === "attack");
        const targetingMode = mm.clickAttackMode(token, hover, activity);
        m.exclusive(() => m.engageWith(token, hover, activity, {}));
        return { targetingMode };`, { f: fighter.id, d: dummy.id, u: w.uuid });
      const answering = answerWindows(12000);
      let attack = null;
      for ( const stop = Date.now() + 20000; (Date.now() < stop) && !attack; await pause(500) ) {
        attack = (await ctx.messagesSince(since)).find(m => m.type === "attack") ?? null;
      }
      await answering;
      await pause(1500);
      const roll = attack ? await gm(`const r = game.messages.get(args.id)?.rolls?.[0]; return { attackMode: r?.options?.attackMode ?? null, formula: r?.formula ?? null };`,
        { id: attack.id }) : null;
      const after = await gm(`return fromUuidSync(args.u)?.system.quantity ?? null;`, { u: w.uuid });
      const at = await ctx.position(fighter);
      const moved = (at.x !== fHome.x) || (at.y !== fHome.y);
      ctx.log(`${w.label} at 20 ft: click ${show(click)}, roll ${show(roll)}, moved ${moved}, ${held} → ${after}, windows ${show(windowsSeen.splice(0))}`);
      ctx.expect(click?.targetingMode === "thrown", `${w.label} at 20 ft: a click in a targeting would throw it (${show(click)})`);
      ctx.expect(!!roll && !String(roll.attackMode ?? "").startsWith("thrown") && moved && (after === held),
        `${w.label} at 20 ft, plain click: the Guerrier walks up and strikes in melee, nothing thrown (mode ${roll?.attackMode}, moved ${moved}, ${held} → ${after})`);
      if ( attack ) await ctx.settle(attack.id).catch(() => null);
    }

    // 2. Beyond every long range (the Cible lointaine, 155 ft): a click in a targeting does not throw.
    const beyond = await gm(`
      const mm = await import("/modules/${MODULE_ID}/scripts/ui/pointer-mouse.mjs");
      const token = canvas.scene.tokens.get(args.f), hover = canvas.scene.tokens.get(args.t);
      return args.u.map(u => mm.clickAttackMode(token, hover, fromUuidSync(u).system.activities.find(a => a.type === "attack")));`,
      { f: fighter.id, t: far.id, u: weapons.map(w => w.uuid) });
    ctx.expect(Array.isArray(beyond) && beyond.every(m => m === null), `at 155 ft, beyond every long range: no throw chosen by a targeting click (${show(beyond)})`);

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM's console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
