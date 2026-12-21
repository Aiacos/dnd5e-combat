/**
 * Settings the GM imposes on players (SET-35..41, step 1), played on a player's client. `clickToMove`:
 *  1. the player has « off » stored; the GM imposes « always »: the player reads « always », nothing stored, « off » kept aside, a
 *     notice names the setting; the GM's own value is unchanged;
 *  2. the GM changes the imposed value: the player follows, the memory still holds « off »;
 *  3. the GM lifts it: the player reads « off » again, stored, nothing aside, a notice;
 *  4. with nothing stored: imposed « combat » then lifted — the player reads the level's default again, nothing stored, nothing aside;
 *  5. contrary: a key outside the closed list written into the world's map changes nothing on the player's client.
 * Put back: the world's map, the player's stored value and memory.
 */
import { MODULE_ID, pause, READ, WATCH, PUT, PUT_BACK, helpers } from "../lib/settings-imposed.mjs";

const KEY = "clickToMove";
const ID = `${MODULE_ID}.${KEY}`;

export default {
  name: "settings imposed on players — kept aside, imposed, given back; the GM's value untouched (SET-37, SET-38)",
  players: true,

  async run(ctx) {
    const { gm, player, impose } = helpers(ctx);
    const read = () => player(READ, { key: KEY });
    const start = await read();
    const gm0 = await gm(`return { value: game.settings.get("${MODULE_ID}", "${KEY}") };`);
    if ( !ctx.expect(!!start && !start.isGM && !!gm0, `the player's client reads the setting (${JSON.stringify(start)})`) ) return;
    ctx.restore(() => gm(`await game.settings.set("${MODULE_ID}", "imposedSettings", {}); return true;`));
    ctx.restorePlayer(PUT_BACK, { state: { [KEY]: { stored: start.stored, value: start.value } } });
    await impose({});
    await player(PUT_BACK, { state: {} });
    await player(WATCH);

    // 1. Stored « off », imposed « always ».
    await player(PUT, { key: KEY, value: "off" });
    await impose({ [ID]: "always" });
    let p = await read();
    ctx.log(`imposed: ${JSON.stringify(p)}`);
    ctx.expect(p.value === "always", `1. the player reads the GM's value (${p.value})`);
    ctx.expect(!p.stored, "1. nothing stored on the player's browser any more");
    ctx.expect(p.aside?.[ID] === "off", `1. his « off » is kept aside (${JSON.stringify(p.aside)})`);
    ctx.expect(p.notes.some(n => n.length > 0), `1. a notice reached the player (${JSON.stringify(p.notes)})`);
    const g = await gm(`return { value: game.settings.get("${MODULE_ID}", "${KEY}") };`);
    ctx.expect(g.value === gm0.value, `1. the GM's own value did not move (${g.value})`);

    // 2. Another imposed value.
    await impose({ [ID]: "combat" });
    p = await read();
    ctx.expect(p.value === "combat" && p.aside?.[ID] === "off", `2. the player follows the new value, « off » still aside (${p.value}, ${JSON.stringify(p.aside)})`);

    // 3. Lifted.
    await player(WATCH);
    await impose({});
    p = await read();
    ctx.expect(p.value === "off" && p.stored, `3. lifted: « off » back, stored (${p.value}, stored ${p.stored})`);
    ctx.expect(!Object.hasOwn(p.aside ?? {}, ID), `3. nothing kept aside any more (${JSON.stringify(p.aside)})`);
    ctx.expect(p.notes.length > 0, `3. a notice says it was given back (${JSON.stringify(p.notes)})`);

    // 4. Nothing stored: the level's default comes back.
    await player(PUT, { key: KEY, value: undefined });
    const base = await read();
    await impose({ [ID]: "combat" });
    p = await read();
    ctx.expect(p.value === "combat" && !p.stored && !Object.hasOwn(p.aside ?? {}, ID), `4. imposed with nothing stored: « combat », nothing aside (${JSON.stringify(p)})`);
    await impose({});
    p = await read();
    ctx.expect(p.value === base.value && !p.stored && !Object.hasOwn(p.aside ?? {}, ID), `4. lifted: the default again (${p.value} = ${base.value}), nothing stored, nothing aside`);

    // 5. Contrary: a key outside the list is ignored.
    await impose({ [`${MODULE_ID}.heroicInspiration`]: "never" });
    const h = await player(READ, { key: "heroicInspiration" });
    ctx.expect(h.value !== "never" || h.default === "never", `5. a key outside the closed list is not imposed (${h.value})`);
    await pause(200);
  }
};
