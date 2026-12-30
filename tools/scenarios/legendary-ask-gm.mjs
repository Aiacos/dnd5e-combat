/**
 * Legendary actions between turns, the GM's side (PR #506, world setting `legendaryActions`). Test arena: Guerrier, Clerc, and two Death
 * Knights placed for the scenario, each lent a plain legendary action. "Next turn" is `combat.nextTurn()`, as the tracker's button.
 *  1. "As today": no window, one press moves one turn.
 *  2. "Ask": the Guerrier's turn is held with one question that names the creature and its actions; a second press opens nothing and moves
 *     nothing. "None", the cross, Escape and the window's delay each pass one turn, nothing spent.
 *  3. The plain action: one legendary action spent, the turn stays (8 s), the table sees that the GM is awaited; one press moves one turn
 *     and asks nothing; the end of the next turn is asked about again.
 *  4. Lunge, whose announced attack is still to make: a press during that wait moves one turn, not two.
 *  5. Fell Word, its aiming given up: asked again, once; given up again, the turn passes; nothing spent.
 *  6. Two creatures: both asked, one after the other. One acts, the other does not: one press. Both act: one press.
 *  7. Not asked: every legendary action spent, Stunned, 0 Hit Points, the end of the creature's own turn.
 *  8. Turns in a row (Time Stop): no question before the extra turn, one when the turn really passes.
 * Restored: settings, creatures, combat, windows.
 */
import { openLegendary, pause, PLAIN } from "../lib/legendary-ask-stage.mjs";

const MODULE_ID = "dnd5e-combat";
const one = "Legendary Knight", two = "Second Knight";

export default {
  name: "legendary actions asked after each turn: the GM's side",

  async run(ctx) {
    const { tokens } = await ctx.scene();
    if ( !["Guerrier", "Clerc"].every(n => tokens.some(t => t.name === n)) ) { ctx.log("Guerrier or Clerc absent: not applicable"); return; }
    const fighter = await ctx.token("Guerrier"), cleric = await ctx.token("Clerc");
    const stage = await openLegendary(ctx, { near: "Guerrier", names: [one, two] });
    if ( !stage ) return;
    const { gm, set, look, until, press, ask, answer, spent } = stage;
    const [knight, second] = stage.creatures;
    await stage.fight([fighter, cleric, knight, second]);
    const alone = [second];   // nothing left to it: only the first creature is asked about
    const still = s => (s.current === fighter.id) && !s.passed.length;
    const passed = s => (s.current === cleric.id) && (s.passed.length === 1);
    const say = s => `current ${s.current === fighter.id ? "Guerrier" : s.current === cleric.id ? "Clerc" : s.current}, ${s.passed.length} turn(s) passed, ${s.questions.length} question(s) ${s.questions.map(q => q.title).join(" | ")}, waits for the press: ${s.flag}`;

    // 1. As today.
    await set("legendaryActions", "auto");
    await stage.turnOf(fighter);
    let s = await press(2500);
    ctx.expect(passed(s) && !s.questions.length && !s.flag, `1. "auto": one press, one turn, no question (${say(s)})`);
    await set("legendaryActions", "ask");

    // 2. Asked, and every way to say no.
    for ( const how of ["none", "cross", "escape", "delay"] ) {
      if ( how === "delay" ) await set("combatWindowSeconds", 5);
      await stage.turnOf(fighter, { without: alone });
      s = await ask();
      ctx.expect(still(s) && (s.questions.length === 1), `2. ${how}: the turn is held, one question (${say(s)})`);
      if ( how === "none" ) {
        ctx.log(`question: ${JSON.stringify(s.questions[0])}`);
        ctx.expect(s.questions[0]?.title.includes(one) && s.questions[0].buttons.some(b => b.includes(PLAIN)), "2. it names the creature and its actions");
        s = await press(1500);
        ctx.expect(still(s) && (s.questions.length === 1), `2. a second press while it is open: nothing more (${say(s)})`);
      }
      if ( how !== "delay" ) await answer(how);
      s = await until(x => x.passed.length > 0, how === "delay" ? 12000 : 6000);
      await pause(1500);
      s = await look();
      ctx.expect(passed(s) && !s.questions.length && !s.flag && !s.waits.length && ((await spent(knight)) === 0), `2. ${how}: one turn passes at once, nothing spent (${say(s)})`);
    }
    await set("combatWindowSeconds", 60);

    // 3. An action.
    await stage.turnOf(fighter, { without: alone });
    await ask();
    await answer(PLAIN);
    s = await until(x => !!x.flag, 20000);
    ctx.expect(!!s.flag && ((await spent(knight)) === 1), `3. the action is done, one spent (${await spent(knight)}; ${say(s)})`);
    await pause(8000);
    s = await look();
    ctx.expect(still(s) && !s.questions.length, `3. 8 s later the turn has not passed by itself (${say(s)})`);
    ctx.expect(s.waits.length === 1, `3. the table sees that the GM is awaited (${s.waits.length})`);
    s = await press(2500);
    ctx.expect(passed(s) && !s.questions.length && !s.waits.length, `3. one press: one turn, nothing asked again (${say(s)})`);
    s = await ask();
    ctx.expect((s.current === cleric.id) && (s.questions.length === 1), `3. the end of the Clerc's turn is asked about (${say(s)})`);
    await answer("none");
    s = await until(x => x.passed.length > 1);
    ctx.expect((s.current === knight.id) && (s.passed.length === 2), `3. "None": the knight's turn (${say(s)})`);

    // 4. A press while the announced attack is awaited.
    await stage.turnOf(fighter, { without: alone });
    await ask();
    await answer("Lunge");
    for ( let i = 0; (i < 20) && !(await spent(knight)); i++ ) await pause(500);
    await pause(5000);
    s = await look();
    ctx.expect(still(s) && !s.flag && ((await spent(knight)) === 1), `4. Lunge: spent, its attack awaited, the turn held (${say(s)})`);
    await press(500);
    s = await until(x => x.passed.length > 0);
    await pause(3000);
    s = await look();
    ctx.expect(passed(s) && !s.flag, `4. pressed during the action: one turn, not two (${say(s)})`);

    // 5. An aiming given up.
    await stage.turnOf(fighter, { without: alone });
    await ask();
    const aim = async () => {
      await answer("Fell Word");
      const aimed = await gm(`const ui5 = game.modules.get("${MODULE_ID}").api.ui;
        for ( let i = 0; (i < 40) && !ui5.targeting(); i++ ) await new Promise(r => setTimeout(r, 200));
        const seen = !!ui5.targeting();
        document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", code: "Escape", bubbles: true, cancelable: true }));
        return seen;`);
      return aimed;
    };
    ctx.expect(await aim(), "5. Fell Word opens its aiming");
    s = await until(x => x.questions.length > 0, 12000);
    ctx.expect(still(s) && (s.questions.length === 1), `5. aiming given up: asked again (${say(s)})`);
    ctx.expect(await aim(), "5. the aiming again");
    s = await until(x => (x.passed.length > 0) || (x.questions.length > 0), 12000);
    await pause(1500);
    s = await look();
    ctx.expect(passed(s) && !s.questions.length && ((await spent(knight)) === 0), `5. given up twice: the turn passes, nothing spent (${say(s)})`);

    // 6. Two creatures.
    for ( const both of [false, true] ) {
      const label = both ? "both act" : "the first one acts";
      await stage.turnOf(fighter);
      s = await ask();
      ctx.expect((s.questions.length === 1) && s.questions[0].title.includes(one), `6. ${label}: the first one is asked first (${s.questions.map(q => q.title).join(" | ")})`);
      await answer(PLAIN);
      s = await until(x => x.questions.some(q => q.title.includes(two)), 20000);
      ctx.expect(still(s) && (s.questions.length === 1), `6. ${label}: then the second one (${say(s)})`);
      await answer(both ? PLAIN : "none");
      s = await until(x => !!x.flag, 20000);
      ctx.expect(still(s) && !!s.flag && ((await spent(knight)) === 1) && ((await spent(second)) === (both ? 1 : 0)), `6. ${label}: the turn waits for the press (${say(s)})`);
      s = await press(2500);
      ctx.expect(passed(s) && !s.questions.length, `6. ${label}: one press, one turn (${say(s)})`);
    }

    // 7. Nobody to ask.
    const quiet = async (label, from, without, before="") => {
      await stage.turnOf(from, { without });
      if ( before ) await gm(before, { t: knight.id });
      s = await press(2500);
      ctx.expect((s.passed.length === 1) && !s.questions.length && !s.flag, `7. ${label}: one press, one turn, no question (${say(s)})`);
    };
    await quiet("every legendary action spent", fighter, [knight, second]);
    await quiet("the creature's own turn", knight, alone);
    await quiet("Stunned", fighter, alone, `await canvas.tokens.get(args.t).actor.toggleStatusEffect("stunned", { active: true }); await new Promise(r => setTimeout(r, 800)); return true;`);
    await gm(`await canvas.tokens.get(args.t).actor.toggleStatusEffect("stunned", { active: false }); return true;`, { t: knight.id });

    // 8. Turns in a row.
    await stage.turnOf(fighter, { without: alone });
    await gm(`await canvas.tokens.get(args.t).actor.setFlag("${MODULE_ID}", "extraTurns", { combat: args.cid, left: 1, item: "Time Stop" }); return true;`, { t: fighter.id });
    ctx.restore(() => gm(`await canvas.tokens.get(args.t)?.actor?.unsetFlag("${MODULE_ID}", "extraTurns"); return true;`, { t: fighter.id }));
    s = await press(3500);
    ctx.expect((s.current === fighter.id) && !s.questions.length, `8. an extra turn: the Guerrier again, no question (${say(s)})`);
    s = await ask();
    ctx.expect((s.current === fighter.id) && (s.questions.length === 1), `8. the last of the turns in a row: asked (${say(s)})`);
    await answer("none");
    s = await until(x => x.current === cleric.id);
    ctx.expect(s.current === cleric.id, `8. "None": the Clerc's turn (${say(s)})`);

    // 7, continued: at 0 Hit Points (last: the creature may be marked defeated).
    await quiet("0 Hit Points", fighter, alone, `await canvas.tokens.get(args.t).actor.update({ "system.attributes.hp.value": 0 }); await new Promise(r => setTimeout(r, 1500)); return true;`);
  }
};
