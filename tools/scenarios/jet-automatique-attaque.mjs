/**
 * #455: the automatic roll table decides alone whether the attack and damage windows open. Played on the GM's client, then on a player's:
 *  1. attack and damage switches, each on and off, for an attack from the sheet, the mouse, the combat bar and the usage card's button;
 *  2. the other side's switches change nothing (the side is the computer that rolls);
 *  3. a value left in the browser by the two retired settings (`quickRolls`, `fastAttack`), true or false, changes nothing — among them
 *     the pair that hid the defect: `fastAttack` true alone, attack switch off, attack with the mouse.
 * Scene, actors, messages, settings and stored values are put back.
 */
import { tableStage, windowsOf, show, pause } from "../lib/auto-table.mjs";
import { noErrors } from "../lib/luck-window.mjs";

const PATHS = ["sheet", "mouse", "hud", "card"];
const SIDES = [["GM", "autoRollAttackNpc", "autoRollAttackPlayers", "clickNpc", "clickPlayers"],
  ["player", "autoRollAttackPlayers", "autoRollAttackNpc", "clickPlayers", "clickNpc"]];

export default {
  name: "automatic roll table — each attack and damage switch is obeyed, on and off, whatever the browser had stored (#455)",
  players: true,

  async run(ctx) {
    const stage = await tableStage(ctx, "DAS automatic roll table (test)");
    if ( !stage ) return;
    const { set, store, attack, heal } = stage;
    await set("luckyAttackWindow", false);
    await set("successAtCost", false);
    for ( const [side, mine, other, clickMine, clickOther] of SIDES ) {
      const check = async (label, args, wanted) => {
        await heal();
        const r = await attack(side, args);
        ctx.log(`${side}, ${label}: ${show(r)}`);
        const count = [windowsOf(r, "attack").length, windowsOf(r, "damage").length];
        ctx.expect((r.gm === (side === "GM")) && !r.error && (count[0] === Number(wanted.attack)) && (count[1] === Number(wanted.damage)),
          `${side}, ${label}: attack window ${wanted.attack ? "opens" : "stays away"}, damage window ${wanted.damage ? "opens" : "stays away"} (${count}${r.error ? `, ${r.error}` : ""})`);
        ctx.expect((r.attacks === 1) && (r.damages === 1) && (r.windows ?? []).every(w => w.before === 0),
          `${side}, ${label}: one attack roll, one damage roll, none before its window was answered (${r.attacks}, ${r.damages})`);
      };
      const table = async (attackOn, damageOn) => { await set(mine, attackOn); await set("damageFlow", damageOn ? "auto" : clickMine); await pause(700); };
      await store(side, { quickRolls: null, fastAttack: null });
      await set(other, true);

      // 1. The switches of this side.
      for ( const attackOn of [true, false] ) for ( const damageOn of [true, false] ) {
        await table(attackOn, damageOn);
        for ( const path of PATHS ) await check(`1. attack ${attackOn ? "on" : "off"}, damage ${damageOn ? "on" : "off"}, ${path}`, { path }, { attack: !attackOn, damage: !damageOn });
      }

      // 2. The other side's switches.
      await set(mine, true);
      await set(other, false);
      await set("damageFlow", clickOther);
      await pause(700);
      await check("2. only the other side's switches off", { path: "sheet" }, { attack: false, damage: false });
      await set(other, true);

      // 3. What the browser had stored.
      for ( const values of [{ quickRolls: true, fastAttack: true }, { quickRolls: false, fastAttack: false }, { quickRolls: null, fastAttack: true }] ) {
        await store(side, values);
        for ( const on of [true, false] ) {
          await table(on, on);
          for ( const path of ["sheet", "mouse"] ) await check(`3. stored ${show(values)}, switches ${on ? "on" : "off"}, ${path}`, { path }, { attack: !on, damage: !on });
        }
      }
      await store(side, { quickRolls: null, fastAttack: null });
      await table(true, true);
    }
    await noErrors(ctx);
  }
};
