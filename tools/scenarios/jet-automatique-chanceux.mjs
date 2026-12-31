/**
 * #455: the Lucky box of the automatic roll table, the next rays of a spell, and an attack held by a question before its roll. On the
 * GM's client, then a player's; damage automatic, « Lucky before the roll » (`luckBeforeRoll`) off throughout.
 *  1. Attack switch on. Box off: no window, a Luck Point or not. Box on, a point left: the window opens from the sheet, the mouse, the
 *     combat bar and the card, with the Lucky button; the button pressed spends one point and rolls with Advantage. Box on, no point: no window.
 *  2. Scorching Ray, three rays on one target: no window with the switch on, three with it off.
 *  3. The target may impose Disadvantage (Lucky, a question before the roll): the attack that follows the answer obeys the switch.
 */
import { tableStage, windowsOf, show, pause } from "../lib/auto-table.mjs";
import { noErrors } from "../lib/luck-window.mjs";

export default {
  name: "automatic roll table — the Lucky box, every ray of a spell, an attack held by a question (#455)",
  players: true,

  async run(ctx) {
    const stage = await tableStage(ctx, "DAS automatic roll table, Lucky and rays (test)");
    if ( !stage ) return;
    const { set, attack, heal, points, gm, s } = stage;
    await set("successAtCost", false);
    await set("damageFlow", "auto");
    await set("luckBeforeRoll", false);
    // The ray's spell, and Lucky for the target (its question is the GM's).
    await gm(`const pack = game.packs.get("dnd5e.spells24"), entry = (await pack.getIndex({ fields: ["system.identifier"] })).find(e => e.system?.identifier === "scorching-ray");
      const ray = (await pack.getDocument(entry._id)).toObject();
      for ( const id of [args.pc, args.own] ) await game.actors.get(id).createEmbeddedDocuments("Item", [ray]);
      return true;`, { pc: s.pc.actor, own: s.own.actor });

    for ( const [side, who, mine] of [["GM", "own", "autoRollAttackNpc"], ["player", "pc", "autoRollAttackPlayers"]] ) {
      const play = async (label, args, options) => { await heal(); const r = await attack(side, args, options); ctx.log(`${side}, ${label}: ${show(r)}`); return r; };
      const opened = r => windowsOf(r, "attack");
      await set(mine, true);

      // 1. The box.
      await set("luckyAttackWindow", false);
      await points(who, 0);
      await pause(700);
      let r = await play("1. box off", {});
      ctx.expect(!opened(r).length && (r.attacks === 1), `${side}, 1. box off, points left: no window (${opened(r).length})`);
      await set("luckyAttackWindow", true);
      await pause(700);
      for ( const path of ["sheet", "mouse", "hud", "card"] ) {
        r = await play(`1. box on, ${path}`, { path });
        ctx.expect((opened(r).length === 1) && opened(r)[0].luck, `${side}, 1. box on, ${path}: the window opens with the Lucky button (${show(opened(r))})`);
      }
      r = await play("1. box on, button pressed", { luck: true });
      const spent = await points(who);
      ctx.expect(/^2d20(adv|kh)/.test(r.formula ?? "") && (spent === 1), `${side}, 1. the button: Advantage, one point (${r.formula}, ${spent})`);
      await points(who, 10);
      await pause(500);
      r = await play("1. box on, no point", {});
      ctx.expect(!opened(r).length && (r.attacks === 1), `${side}, 1. box on, no point left: no window (${opened(r).length})`);
      await points(who, 0);
      await set("luckyAttackWindow", false);

      // 2. The rays.
      for ( const on of [true, false] ) {
        await set(mine, on);
        await pause(700);
        r = await play(`2. rays, switch ${on ? "on" : "off"}`, { item: "scorching-ray" }, { done: x => (x.attacks >= 3) && (x.damages >= 3), limit: 90000 });
        ctx.expect((r.attacks === 3) && (opened(r).length === (on ? 0 : 3)), `${side}, 2. switch ${on ? "on" : "off"}: ${on ? "no window" : "a window for each of the three rays"} (${r.attacks} rolls, ${opened(r).length} windows)`);
      }
    }

    // 3. The question before the roll: asked of the GM for the target, answered « no ».
    await gm(`const foe = game.actors.get(args.foe), lucky = game.actors.get(args.own).items.find(i => i.system.identifier === "lucky").toObject();
      await foe.createEmbeddedDocuments("Item", [lucky]);
      globalThis.dasAsked = 0;
      const seen = new Set();
      globalThis.dasAnswer = setInterval(() => { for ( const [id, app] of foundry.applications.instances ) {
        const none = seen.has(id) ? null : app.element?.querySelector('button[data-action="none"]');
        if ( none ) { seen.add(id); globalThis.dasAsked++; none.click(); } } }, 200);
      return true;`, { foe: s.foe.actor, own: s.own.actor });
    ctx.restore(() => gm(`clearInterval(globalThis.dasAnswer); delete globalThis.dasAnswer; delete globalThis.dasAsked; return true;`));
    for ( const [side, mine] of [["GM", "autoRollAttackNpc"], ["player", "autoRollAttackPlayers"]] ) for ( const on of [true, false] ) {
      await set(mine, on);
      await pause(700);
      await gm("globalThis.dasAsked = 0; return true;");
      await heal();
      const r = await attack(side, { gate: true }, { limit: 30000 });
      const asked = await gm("return globalThis.dasAsked;");
      ctx.log(`3. ${side}, switch ${on ? "on" : "off"}: asked ${asked}, ${show(r)}`);
      ctx.expect(asked === 1, `${side}, 3. the target's question comes before the roll (${asked})`);
      ctx.expect((r.attacks === 1) && (windowsOf(r, "attack").length === (on ? 0 : 1)), `${side}, 3. switch ${on ? "on" : "off"}: ${on ? "no window" : "the window opens"} after the answer (${windowsOf(r, "attack").length})`);
    }
    await noErrors(ctx);
  }
};
