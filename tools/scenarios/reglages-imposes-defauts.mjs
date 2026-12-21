/**
 * Settings the GM imposes on players: the default order (SET-40), played on a player's client. `quickRolls`:
 *  1. nothing stored, the « Automatic roll » table gives the players « on »: the player reads « on »;
 *  2. the GM imposes « off »: the player reads « off », above the table;
 *  3. the table's Players switch off and on again: the imposed « off » holds;
 *  4. the GM's own client is not affected (it reads its own default);
 *  5. lifted: the player reads the table's default again.
 * Put back: the world's map, the table's switch, the player's value and memory.
 */
import { MODULE_ID, pause, READ, PUT, PUT_BACK, helpers } from "../lib/settings-imposed.mjs";

const KEY = "quickRolls";
const ID = `${MODULE_ID}.${KEY}`;

export default {
  name: "settings imposed on players — the imposed value comes before the automatic roll table's default (SET-40)",
  players: true,

  async run(ctx) {
    const { gm, player, impose } = helpers(ctx);
    const start = await player(READ, { key: KEY });
    const table0 = await gm(`return game.settings.get("${MODULE_ID}", "autoRollAttackPlayers");`);
    if ( !ctx.expect(!!start && !start.isGM && (table0 !== undefined), `the player's client and the table are readable (${JSON.stringify(start)}, ${table0})`) ) return;
    ctx.restore(async () => {
      await gm(`await game.settings.set("${MODULE_ID}", "imposedSettings", {}); await game.settings.set("${MODULE_ID}", "autoRollAttackPlayers", args.table); return true;`, { table: table0 });
    });
    ctx.restorePlayer(PUT_BACK, { state: { [KEY]: { stored: start.stored, value: start.value } } });
    await impose({});
    await player(PUT_BACK, { state: {} });
    await player(PUT, { key: KEY, value: undefined });
    const setTable = async on => { await gm(`await game.settings.set("${MODULE_ID}", "autoRollAttackPlayers", args.on); return true;`, { on }); await pause(2000); };
    await setTable(true);

    // 1. The table's default.
    let p = await player(READ, { key: KEY });
    ctx.expect(p.value === true && !p.stored, `1. the table gives « on » (${JSON.stringify(p)})`);

    // 2. Imposed « off ».
    await impose({ [ID]: false });
    p = await player(READ, { key: KEY });
    ctx.expect(p.value === false && !p.stored, `2. imposed « off » above the table (${JSON.stringify(p)})`);

    // 3. The table moves, the imposition holds.
    await setTable(false);
    await setTable(true);
    p = await player(READ, { key: KEY });
    ctx.expect(p.value === false, `3. the table switched off and on again: still « off » (${p.value})`);

    // 4. The GM is not affected.
    const g = await gm(`return game.settings.get("${MODULE_ID}", "${KEY}");`);
    ctx.expect(g === true, `4. the GM's client keeps its own default (${g})`);

    // 5. Lifted.
    await impose({});
    p = await player(READ, { key: KEY });
    ctx.expect(p.value === true, `5. lifted: the table's default again (${p.value})`);
  }
};
