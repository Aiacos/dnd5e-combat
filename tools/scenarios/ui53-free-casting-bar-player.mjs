/**
 * Combat UI#53, player side: the same bar from a real player client (« claude player », opened by the bench: `players: true`), in combat,
 * on the player's own character, the Magicien, whose spell slots are all set to 0. Lent: Cure Wounds (2 free castings) and Hellish Rebuke
 * (1 free casting, a Reaction). « Arène de test », with the Zombi.
 *  1. The Magicien's turn: both cells active on the player's client.
 *  2. The player clicks Cure Wounds: the free casting, no window at the player, one use less, still no slot, the action spent.
 *  3. Action used: Cure Wounds greyed out for that reason alone, the slot is not mentioned; Hellish Rebuke still active.
 *  4. Reaction used: Hellish Rebuke greyed out, for that reason alone.
 *  5. The Magicien's next turn: Cure Wounds active again (one free casting left).
 *  6. Opposite: free castings spent: greyed out for the slot.
 * Puts back: the lent spells, the slots, Hit Points, the player's targets and control.
 */
import { UI, GRANT, LOOK, CLICK } from "../lib/free-casting-bar.mjs";

const MODULE_ID = "dnd5e-combat";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  name: "Combat UI#53, player side — a spell with a free casting in the bar of a player without spell slots left, in combat",
  players: true,

  async run(ctx) {
    const { sceneId, tokens } = await ctx.scene();
    if ( ["Magicien", "Zombi"].some(n => !tokens.some(t => t.name === n)) ) { ctx.log("Magicien, Zombi required: not applicable"); return; }
    const mage = await ctx.token("Magicien");
    const zombi = await ctx.token("Zombi");
    const gm = async (code, args={}) => (await ctx.call("run-script", { code, args: { t: mage.id, actorId: mage.actorId, ...args }, waitMs: 25000 }))?.result;
    if ( !(await gm(`return !!game.modules.get("${UI}")?.active;`)) ) { ctx.log("Combat UI not active: not applicable"); return; }
    const who = await ctx.asPlayer(`const scene = game.scenes.get(args.scene);
      if ( canvas.scene?.id !== scene.id ) { await scene.view(); await new Promise(r => setTimeout(r, 4000)); }
      return { user: game.user.name, gm: game.user.isGM, owner: !!game.actors.get(args.actorId)?.isOwner, bar: !!game.modules.get("${UI}")?.api?.bar };`,
    { scene: sceneId, actorId: mage.actorId });
    ctx.log(`player client: ${JSON.stringify(who)}`);
    if ( !who?.owner || who.gm ) { ctx.log("the player does not own the Magicien: not applicable"); return; }
    if ( !ctx.expect(who.bar, `${who.user}'s client runs Combat UI's Bar`) ) return;
    ctx.restorePlayer(`for ( const t of Array.from(game.user.targets) ) t.setTarget(false, { releaseOthers: false }); canvas.tokens?.releaseAll(); return true;`);

    const hp = await ctx.hp(mage);
    const saved = await gm(`return Object.fromEntries(Object.entries(game.actors.get(args.actorId).system.spells).filter(([k, s]) => s.max > 0).map(([k, s]) => [k, s.value]));`);
    const setSlots = values => gm(`await game.actors.get(args.actorId).update(Object.fromEntries(Object.entries(args.v).map(([k, n]) => ["system.spells." + k + ".value", n]))); return true;`, { v: values });
    const made = await gm(GRANT, { spells: [{ id: "phbsplCureWounds", max: 2 }, { id: "phbsplHellishReb", max: 1 }] });
    ctx.restore(async () => {
      await gm(`const a = game.actors.get(args.actorId); await a.deleteEmbeddedDocuments("Item", args.ids.filter(i => a.items.has(i))); return true;`, { ids: (made ?? []).map(s => s.id) });
      await setSlots(saved);
      await ctx.setHp(mage, hp);
    });
    if ( made?.length !== 2 ) { ctx.log("Player's Handbook absent: not applicable"); return; }
    const [cure, rebuke] = made;
    await setSlots(Object.fromEntries(Object.keys(saved).map(k => [k, 0])));

    await ctx.startCombat([mage, zombi]);
    const toMage = async () => {
      for ( let i = 0; i < 3; i++ ) {
        const state = await ctx.combat();
        const combat = state.combat ?? state.combats?.[0] ?? state;
        if ( combat.combatants?.find(c => c.id === combat.currentCombatantId)?.tokenId === mage.id ) return true;
        await ctx.nextTurn();
        await pause(800);
      }
      return false;
    };
    const budget = () => ctx.engine("budget", { tokenId: mage.id });
    const ids = [cure.id, rebuke.id];
    const look = async label => { const r = await ctx.asPlayer(LOOK, { t: mage.id, ids }); ctx.log(`${label}: ${JSON.stringify(r)}`); return r?.cells ?? {}; };
    const uses = () => gm(`return game.actors.get(args.actorId).items.get(args.i).system.uses.value;`, { i: cure.id });
    const slotsLeft = () => gm(`return Object.values(game.actors.get(args.actorId).system.spells).reduce((n, s) => n + (Number(s.value) || 0), 0);`);
    const only = (cell, key) => (cell?.greyed === true) && (cell.tip.length === 1) && !/slot/i.test(cell.tip[0]) && (key.test(cell.tip[0]));

    // 1.
    if ( !ctx.expect(await toMage(), "the Magicien's turn") ) return;
    let cells = await look("1. his turn");
    ctx.expect((await slotsLeft()) === 0, "1. the Magicien has no slot left");
    for ( const s of made ) ctx.expect((cells[s.id]?.greyed === false) && !cells[s.id].tip.length, `1. ${s.name}: active on the player's client (${cells[s.id]?.tip?.join(" | ") || "no reason"})`);

    // 2.
    const click = await ctx.asPlayer(CLICK, { t: mage.id, id: cure.id, tab: cells[cure.id]?.tab ?? "class" });
    ctx.log(`2. click: ${JSON.stringify(click)}`);
    ctx.expect(click?.clicked && !!click.card, "2. the player's click casts the spell (usage card)");
    ctx.expect(click?.windows?.length === 0, `2. no window at the player: no activity to choose, no slot asked, no refusal (${click?.windows?.join(" | ") || "none"})`);
    if ( click?.card ) await ctx.settle(click.card, { timeoutMs: 20000 }).catch(() => null);
    await pause(1500);
    const b = await budget();
    ctx.expect(((await uses()) === 1) && ((await slotsLeft()) === 0), `2. one free casting less, no slot spent (uses ${await uses()}, slots ${await slotsLeft()})`);
    ctx.expect((b?.action === 0) && !b.slotCast, `2. the action is spent, the turn is not marked « slot spell cast » (action ${b?.action}, slotCast ${b?.slotCast})`);

    // 3.
    cells = await look("3. action used");
    ctx.expect(only(cells[cure.id], /action/i), `3. ${cure.name}: greyed out for the action alone (${cells[cure.id]?.tip?.join(" | ")})`);
    ctx.expect(cells[rebuke.id]?.greyed === false, `3. ${rebuke.name}: still active, the Reaction is there (${cells[rebuke.id]?.tip?.join(" | ") || "no reason"})`);

    // 4.
    await gm(`const c = game.combat.combatants.find(c => c.tokenId === args.t); await c.setFlag("${MODULE_ID}", "turn", { ...c.getFlag("${MODULE_ID}", "turn"), reaction: 0 }); return true;`);
    await pause(800);
    cells = await look("4. Reaction used");
    ctx.expect(only(cells[rebuke.id], /reaction/i), `4. ${rebuke.name}: greyed out for the Reaction alone (${cells[rebuke.id]?.tip?.join(" | ")})`);

    // 5.
    await ctx.nextTurn();
    await pause(800);
    if ( !ctx.expect(await toMage(), "5. the Magicien's next turn") ) return;
    cells = await look("5. next turn");
    for ( const s of made ) ctx.expect(cells[s.id]?.greyed === false, `5. ${s.name}: active again (${cells[s.id]?.tip?.join(" | ") || "no reason"})`);

    // 6.
    await gm(`await game.actors.get(args.actorId).updateEmbeddedDocuments("Item", args.g.map(([_id, n]) => ({ _id, "system.uses.spent": n }))); return true;`, { g: [[cure.id, 2], [rebuke.id, 1]] });
    await pause(800);
    cells = await look("6. spent");
    for ( const s of made ) ctx.expect((cells[s.id]?.greyed === true) && cells[s.id].tip.some(t => /slot/i.test(t)), `6. ${s.name}: free castings spent and no slot, greyed out for the slot (${cells[s.id]?.tip?.join(" | ")})`);
  }
};
