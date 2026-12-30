/**
 * #468 — Lucky: the Luck Point spent in dnd5e's roll window, before the d20 (setting `luckBeforeRoll`). Each point on the GM's client (a
 * character only the GM owns), then on a real player's (their own). Every die shows 2, so nothing succeeds.
 *  1. Switched off (the default): no button in the window of a skill, an ability check, a saving throw, a tool, an attack; Lucky after
 *     the roll as before.
 *  2. On: the button in each of the five; clicked (twice, as a double click): two d20s, the higher kept, one point, one line in the chat,
 *     Lucky not offered again after the roll.
 *  3. Disadvantage, asked by the caller or from a condition (Poisoned, Restrained): the point cancels it — one d20, one point.
 *  4. No button: Advantage already there, Advantage and Disadvantage both, no point left; Initiative, a death save, a Concentration save.
 *  5. Normal clicked: a plain d20, nothing spent, Lucky offered after the roll as before. Window closed: nothing rolled, nothing spent.
 * Scene, actors, messages and settings are put back.
 */
import { luckStage, noErrors, pause, show } from "../lib/luck-window.mjs";

const KINDS = ["skill", "ability", "save", "tool", "attack"];

export default {
  name: "Lucky before the roll: the button in dnd5e's roll window, GM's side and player's side (#468)",
  players: true,

  async run(ctx) {
    const stage = await luckStage(ctx, "DAS Lucky before the roll (test)");
    if ( !stage ) return;
    const { roll, on, points, status } = stage;
    for ( const [side, who] of [["GM", "own"], ["player", "pc"]] ) {
      const play = async (label, args) => {
        const r = await roll(side, args);
        ctx.log(`${side}, ${label}: ${show(r)}`);
        ctx.expect(!!r && !r.error && (r.gm === (side === "GM")), `${side}, ${label}: played on the right client (${r?.error ?? "ok"})`);
        return r ?? {};
      };

      // 1. Off.
      await on(false);
      for ( const kind of KINDS ) {
        const r = await play(`1. off, ${kind}`, { kind, act: "read" });
        ctx.expect((r.button === null) && (r.buttons === 3), `${side}, 1. off, ${kind}: dnd5e's three buttons only (${r.buttons})`);
      }
      let r = await play("1. off, skill rolled", { kind: "skill", act: "normal" });
      ctx.expect(/^1d20/.test(r.formula) && (r.spent === 0) && (r.questions?.length === 1), `${side}, 1. off: a plain roll, then Lucky as before (${show(r.questions)})`);

      // 2. On.
      await on(true);
      for ( const kind of KINDS ) {
        r = await play(`2. ${kind}, Luck Point`, { kind, act: "luck" });
        ctx.expect((r.button?.action === "advantage") && (r.buttons === 4), `${side}, 2. ${kind}: the button is there, for Advantage (${show(r.button)})`);
        ctx.expect(/^2d20(adv|kh)/.test(r.formula ?? ""), `${side}, 2. ${kind}: rolled with Advantage (${r.formula})`);
        ctx.expect((r.spent === 1) && (r.lines?.length === 1), `${side}, 2. ${kind}: one point, one line (${r.spent}, ${show(r.lines)})`);
        ctx.expect(r.questions?.length === 0, `${side}, 2. ${kind}: Lucky not offered a second time (${show(r.questions)})`);
        await points(who, 0);
      }

      // 3. Disadvantage.
      const cancelled = async (label, args) => {
        const c = await play(`3. ${label}`, { act: "luck", ...args });
        ctx.expect((c.button?.action === "normal") && /^1d20/.test(c.formula ?? "") && (c.spent === 1) && (c.questions?.length === 0),
          `${side}, 3. ${label}: one d20, one point, nothing offered again (${show([c.button, c.formula, c.spent, c.questions])})`);
        await points(who, 0);
      };
      await cancelled("save, Disadvantage asked", { kind: "save", mode: "disadvantage" });
      for ( const [condition, kinds] of [["poisoned", ["skill", "attack"]], ["restrained", ["save"]]] ) {
        await status(who, condition, true);
        for ( const kind of kinds ) await cancelled(`${kind}, ${condition}`, { kind });
        await status(who, condition, false);
      }

      // 4. No button.
      const without = async (label, args) => {
        const c = await play(`4. ${label}`, { act: "read", ...args });
        ctx.expect(c.button === null, `${side}, 4. ${label}: no button (${show(c.button)})`);
      };
      for ( const kind of ["skill", "save", "attack"] ) await without(`${kind}, Advantage already`, { kind, mode: "advantage" });
      await status(who, "poisoned", true);
      await without("skill, Advantage and Poisoned", { kind: "skill", mode: "advantage" });
      await status(who, "poisoned", false);
      await points(who, 10);
      await without("skill, no point left", { kind: "skill" });
      await points(who, 0);
      await without("Initiative", { kind: "initiative" });
      await without("Concentration", { kind: "concentration" });
      await stage.gm(`await game.actors.get(args.id).update({ "system.attributes.hp.value": 0 }); return true;`, { id: stage.s[who].actor });
      await without("death save", { kind: "death" });
      await stage.gm(`await game.actors.get(args.id).update({ "system.attributes.hp.value": 200 }); return true;`, { id: stage.s[who].actor });

      // Fallen at 0 hit points: Prone stays once healed (the engine removes Unconscious itself) and would give the attack below Disadvantage.
      await pause(1500);
      await status(who, "prone", false);

      // 5. The other ways out of the window.
      for ( const kind of ["skill", "attack"] ) {
        r = await play(`5. ${kind}, Normal`, { kind, act: "normal" });
        ctx.expect((r.button?.action === "advantage") && /^1d20/.test(r.formula ?? "") && (r.spent === 0) && (r.lines?.length === 0) && (r.questions?.length === 1),
          `${side}, 5. ${kind}, Normal: a plain roll, nothing spent, Lucky after the roll as before (${show([r.formula, r.spent, r.questions])})`);
      }
      r = await play("5. closed", { kind: "skill", act: "read" });
      ctx.expect(!!r.button && !r.formula && (r.spent === 0) && !r.lines?.length, `${side}, 5. closed: nothing rolled, nothing spent (${show([r.formula, r.spent])})`);
    }
    await noErrors(ctx);
  }
};
