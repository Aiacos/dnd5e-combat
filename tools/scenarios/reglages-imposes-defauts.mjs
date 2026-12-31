/**
 * Settings the GM imposes on players: the default order (SET-40), played on a player's client. `clickToMove` at the Full level:
 *  1. nothing stored: the player reads the level's « off »;
 *  2. the GM imposes « always »: the player reads « always », above the level's default;
 *  3. the GM's own client is not affected (it reads the level's default or its own value);
 *  4. lifted: the player reads the level's default again.
 * Put back: the world's map, the player's value and memory.
 */
import { MODULE_ID, READ, PUT, PUT_BACK, helpers } from "../lib/settings-imposed.mjs";

const KEY = "clickToMove";
const ID = `${MODULE_ID}.${KEY}`;

export default {
  name: "settings imposed on players — the imposed value comes before the level's default (SET-40)",
  players: true,

  async run(ctx) {
    const { gm, player, impose } = helpers(ctx);
    const start = await player(READ, { key: KEY });
    const level = await gm(`return game.settings.get("${MODULE_ID}", "automationLevel");`);
    if ( !ctx.expect(!!start && !start.isGM && (level === "full"), `the player's client is readable, at the Full level (${JSON.stringify(start)}, ${level})`) ) return;
    ctx.restore(() => gm(`await game.settings.set("${MODULE_ID}", "imposedSettings", {}); return true;`));
    ctx.restorePlayer(PUT_BACK, { state: { [KEY]: { stored: start.stored, value: start.value } } });
    await impose({});
    await player(PUT_BACK, { state: {} });
    await player(PUT, { key: KEY, value: undefined });
    const own = await gm(`return game.settings.get("${MODULE_ID}", "${KEY}");`);

    // 1. The level's default.
    let p = await player(READ, { key: KEY });
    ctx.expect(p.value === "off" && !p.stored, `1. the level gives « off » (${JSON.stringify(p)})`);

    // 2. Imposed.
    await impose({ [ID]: "always" });
    p = await player(READ, { key: KEY });
    ctx.expect(p.value === "always" && !p.stored, `2. imposed « always » above the level (${JSON.stringify(p)})`);

    // 3. The GM is not affected.
    const g = await gm(`return game.settings.get("${MODULE_ID}", "${KEY}");`);
    ctx.expect(g === own, `3. the GM's client keeps its own value (${own} → ${g})`);

    // 4. Lifted.
    await impose({});
    p = await player(READ, { key: KEY });
    ctx.expect(p.value === "off", `4. lifted: the level's default again (${p.value})`);
  }
};
