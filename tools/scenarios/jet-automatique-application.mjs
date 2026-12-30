/**
 * #455: the row « Damage and healing applied » of the automatic roll table (`damageFlow`), one switch per side. On the GM's client, then
 * a player's, both attack and damage rolls automatic:
 *  1. off for this side: the GM's « Apply? » window opens with the damage already rolled and the target untouched; refused, no hit point
 *     is lost; accepted, they are;
 *  2. off for the other side only: no window, the damage is applied;
 *  3. the values a world may already hold (`validate`, `clickValidate`) still validate for both sides, and are still what is stored.
 */
import { tableStage, windowsOf, show, pause } from "../lib/auto-table.mjs";
import { noErrors } from "../lib/luck-window.mjs";

export default {
  name: "automatic roll table — damage applied or validated by the GM, side by side, older values kept (#455)",
  players: true,

  async run(ctx) {
    const stage = await tableStage(ctx, "DAS automatic application (test)");
    if ( !stage ) return;
    const { set, attack, heal, hp, validation, gm } = stage;
    await set("luckyAttackWindow", false);
    await set("successAtCost", false);
    for ( const key of ["autoRollAttackPlayers", "autoRollAttackNpc"] ) await set(key, true);
    ctx.restore(async () => { for ( let i = 0; (i < 4) && (await validation("refuse")); i++ ) await pause(800); });

    /** One attack; what the GM's window shows, the target's hit points before it is answered and after. */
    const play = async (side, press) => {
      await heal();
      const r = await attack(side, {}, { settle: 500 });
      let asked = false;
      for ( const end = Date.now() + 7000; !asked && (Date.now() < end); await pause(300) ) asked = await validation(null);
      const before = await hp();
      if ( asked ) await validation(press);
      await pause(2500);
      const out = { asked, damages: r.damages, windows: windowsOf(r, "damage").length, before, after: await hp(), again: await validation(null) };
      ctx.log(`${side}, ${press}: ${show(out)}`);
      return out;
    };
    for ( const [side, mine, other] of [["GM", "validateNpc", "validatePlayers"], ["player", "validatePlayers", "validateNpc"]] ) {
      await set("damageFlow", mine);
      await pause(700);
      let r = await play(side, "refuse");
      ctx.expect(r.asked && (r.damages === 1) && (r.before === 200), `${side}, 1. off: the GM is asked, damage rolled, target untouched (${show(r)})`);
      ctx.expect((r.after === 200) && !r.again, `${side}, 1. refused: nothing applied (${r.after})`);
      r = await play(side, "apply");
      ctx.expect(r.asked && (r.after < 200), `${side}, 1. accepted: applied (${r.after})`);
      await set("damageFlow", other);
      await pause(700);
      r = await play(side, "apply");
      ctx.expect(!r.asked && (r.after < 200), `${side}, 2. off for the other side only: applied at once (${show(r)})`);
      for ( const [mode, clicks] of [["validate", 0], ["clickValidate", 1]] ) {
        await set("damageFlow", mode);
        await pause(700);
        r = await play(side, "apply");
        ctx.expect(r.asked && (r.before === 200) && (r.after < 200) && (r.windows === clicks), `${side}, 3. « ${mode} »: validated as before, ${clicks} damage window (${show(r)})`);
        ctx.expect((await gm(`return game.settings.get("dnd5e-combat", "damageFlow");`)) === mode, `${side}, 3. « ${mode} » is still the stored value`);
      }
    }
    await noErrors(ctx);
  }
};
