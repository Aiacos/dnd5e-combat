/**
 * Combat UI#53: a spell granted with a free casting (Hellish Rebuke of an Infernal Tiefling, Magic Initiate) was greyed out in the action
 * bar of a character without spell slots, though the free casting was available. Two causes: the Bar judged the spell's first activity
 * only; the engine said "no spell slot" of dnd5e's "forward" activity itself (`missingResources`). Out of combat, on the « Arène de
 * test », on the Roublard (no spell slot), whose token the GM controls. Lent: Hellish Rebuke (1 free casting), Cure Wounds (3), Hunter's
 * Mark (prepared, no free casting).
 *  1. Free castings available: both cells active, no reason told, the engine says nothing against the "forward" activity; the same when
 *     only the reasons are judged again, as after a step of the token.
 *  2. The free casting used as from the sheet: no legality window, one use less.
 *  3. A click on the active cell: the free casting, without any window (no activity to choose, no slot asked), one use less.
 *  4. Opposite: free castings spent, no slot: greyed out for the slot. Then a slot given: active again.
 *  5. Hunter's Mark: greyed out without a slot; active while its concentration runs (moving the mark takes no slot).
 * Puts back: the lent spells, the slot, Hit Points, effects, control and targets. Plays nothing without Combat UI or the Player's Handbook.
 */
import { UI, GRANT, LOOK, CLICK } from "../lib/free-casting-bar.mjs";

const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  name: "Combat UI#53 — a spell with a free casting is active in the bar of a character without spell slots, and a click makes it",

  async run(ctx) {
    const rogue = await ctx.token("Roublard");
    const gm = async (code, args={}) => (await ctx.call("run-script", { code, args: { t: rogue.id, actorId: rogue.actorId, ...args }, waitMs: 25000 }))?.result;
    if ( !(await gm(`return !!game.modules.get("${UI}")?.api?.bar;`)) ) { ctx.log("Combat UI not active: not applicable"); return; }
    const hp = await ctx.hp(rogue);
    const had = await gm(`return game.actors.get(args.actorId).effects.map(e => e.id);`);
    const made = await gm(GRANT, { spells: [{ id: "phbsplHellishReb", max: 1 }, { id: "phbsplCureWounds", max: 3 }, { id: "phbsplHuntersMar" }] });
    if ( made?.length !== 3 ) { ctx.log("Player's Handbook absent: not applicable"); }
    const ids = (made ?? []).map(s => s.id);
    ctx.restore(async () => {
      await gm(`const a = game.actors.get(args.actorId);
        // The effects first, one by one: a concentration takes its own dependents with it, and goes with its spell.
        for ( const e of a.effects.filter(e => !args.had.includes(e.id)) ) if ( a.effects.has(e.id) ) await e.delete();
        await a.deleteEmbeddedDocuments("Item", args.ids.filter(i => a.items.has(i)));
        await a.update({ "system.spells.spell1": { override: null, value: 0 } });
        canvas.tokens.get(args.t)?.setTarget(false, { releaseOthers: true }); canvas.tokens.releaseAll(); return true;`, { ids, had });
      await ctx.setHp(rogue, hp);
    });
    if ( made?.length !== 3 ) return;
    ctx.log(JSON.stringify(made));
    const [rebuke, cure, mark] = made;
    const none = await gm(`return Object.values(game.actors.get(args.actorId).system.spells).every(s => !(s.max > 0));`);
    ctx.expect(none, "the Roublard has no spell slot");
    ctx.expect([rebuke, cure].every(s => s.activities.includes("forward")) && (rebuke.uses === 1) && (cure.uses === 3), "each granted spell has dnd5e's free casting, available");
    const look = async (label, extra={}) => { const r = await gm(LOOK, { ids, ...extra }); ctx.log(`${label}: ${JSON.stringify(r)}`); return r?.cells ?? {}; };
    const uses = id => gm(`return game.actors.get(args.actorId).items.get(args.i).system.uses.value;`, { i: id });
    const slots = n => gm(`await game.actors.get(args.actorId).update({ "system.spells.spell1": { override: 1, value: args.n } });
      return game.actors.get(args.actorId).system.spells.spell1.value;`, { n });

    // 1.
    let cells = await look("1. available");
    for ( const s of [rebuke, cure] ) {
      const c = cells[s.id];
      ctx.expect(!!c?.tab, `1. ${s.name}: its cell is in the Bar (tab ${c?.tab})`);
      ctx.expect(c?.engine?.forward?.length === 0, `1. ${s.name}: the engine has nothing against the free casting (${(c?.engine?.forward ?? []).join(" | ") || "no reason"})`);
      ctx.expect((c?.greyed === false) && !c.tip.length, `1. ${s.name}: the cell is active, no reason told (${c?.tip?.join(" | ") || "none"})`);
    }
    ctx.expect(cells[mark.id]?.greyed === true, "1. Hunter's Mark, no slot and no free casting: greyed out");
    cells = await look("1. after a step", { step: true });
    ctx.expect([rebuke, cure].every(s => cells[s.id]?.greyed === false), "1. reasons judged again, as after a step: both still active");

    // 2.
    const known = new Set(((await ctx.call("list-dialogs", {}).catch(() => null))?.windows ?? []).map(w => w.id));
    await gm(`canvas.tokens.get(args.t).setTarget(true, { releaseOthers: true });
      void game.actors.get(args.actorId).items.get(args.i).system.activities.contents.find(a => a.type === "forward").use({}, { configure: false }); return true;`, { i: cure.id });
    const open = ((await ctx.call("list-dialogs", { details: true, waitMs: 4000, excludeIds: [...known] }).catch(() => null))?.windows ?? []).filter(w => !known.has(w.id));
    const stop = open.find(w => (w.buttons ?? []).some(b => b.action === "go"));
    ctx.expect(!stop, `2. ${cure.name}, free casting from the sheet: no legality window (${stop?.title ?? "none"})`);
    if ( stop ) await ctx.call("answer-dialog", { id: stop.id, button: "cancel" }).catch(() => {});
    await pause(2500);
    ctx.expect((await uses(cure.id)) === 2, `2. ${cure.name}: one free casting less (${await uses(cure.id)} left)`);

    // 3.
    const click = await gm(CLICK, { id: cure.id, tab: cells[cure.id]?.tab ?? "class" });
    ctx.log(`3. click: ${JSON.stringify(click)}`);
    ctx.expect(click?.clicked && !!click.card, "3. a click on the cell casts the spell (usage card)");
    ctx.expect(click?.windows?.length === 0, `3. no window: no activity to choose, no slot asked (${click?.windows?.join(" | ") || "none"})`);
    await pause(1500);
    ctx.expect((await uses(cure.id)) === 1, `3. one free casting less (${await uses(cure.id)} left)`);

    // 4.
    await gm(`await game.actors.get(args.actorId).updateEmbeddedDocuments("Item", args.g.map(([_id, n]) => ({ _id, "system.uses.spent": n }))); return true;`,
      { g: [[rebuke.id, 1], [cure.id, 3]] });
    cells = await look("4. spent");
    for ( const s of [rebuke, cure] ) ctx.expect((cells[s.id]?.greyed === true) && (cells[s.id].tip.length === 1) && /slot/i.test(cells[s.id].tip[0]),
      `4. ${s.name}: free castings spent and no slot, greyed out for the slot (${cells[s.id]?.tip?.join(" | ")})`);
    ctx.expect((await slots(1)) === 1, "4. one level 1 slot given");
    cells = await look("4. a slot");
    for ( const s of [rebuke, cure] ) ctx.expect(cells[s.id]?.greyed === false, `4. ${s.name}: free castings spent but a slot left, active`);

    // 5.
    await slots(0);
    cells = await look("5. not running");
    ctx.expect(cells[mark.id]?.greyed === true, `5. Hunter's Mark, no slot left: greyed out (${cells[mark.id]?.tip?.join(" | ")})`);
    await gm(`const a = game.actors.get(args.actorId); await a.beginConcentrating(a.items.get(args.i).system.activities.contents[0]); return true;`, { i: mark.id });
    cells = await look("5. running");
    ctx.expect(cells[mark.id]?.greyed === false, `5. Hunter's Mark running: active, moving the mark takes no slot (${cells[mark.id]?.tip?.join(" | ") || "no reason"})`);

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
