/**
 * Shared by the `reglages-imposes*` scenarios (settings the GM imposes on players, spec SETTINGS.md §4): the code run on the
 * player's page and on the GM's, and the put-back of both. Players are played on a real player client (`players: true`).
 */
export const MODULE_ID = "dnd5e-combat";
export const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

/** Player page: reads one setting (stored or not, value, default), the kept-aside memory and the notices caught since `watch`. */
export const READ = `
  const s = game.settings.settings.get("${MODULE_ID}." + args.key);
  return { value: game.settings.get("${MODULE_ID}", args.key), stored: s.id in game.settings.storage.get("client"), default: s.default,
    aside: game.settings.get("${MODULE_ID}", "imposedAside"), notes: window.__dasNotes ?? [], isGM: game.user.isGM };`;

/** Player page: records the notices (a test-only wrapper of the notification function, removed with the page's next load). */
export const WATCH = `
  window.__dasNotes = [];
  if ( !window.__dasNotesWrapped ) {
    const info = ui.notifications.info.bind(ui.notifications);
    ui.notifications.info = (message, ...rest) => { window.__dasNotes.push(String(message)); return info(message, ...rest); };
    window.__dasNotesWrapped = true;
  }
  return true;`;

/** Player page: stores `args.value` for a setting, or removes the stored value (`args.value === undefined`). */
export const PUT = `
  const id = "${MODULE_ID}." + args.key;
  if ( args.value === undefined ) game.settings.storage.get("client").removeItem(id);
  else await game.settings.set("${MODULE_ID}", args.key, args.value);
  return true;`;

/** Player page: back to nothing kept aside, then each key as it was (`args.state`: key → { stored, value }). */
export const PUT_BACK = `
  await game.settings.set("${MODULE_ID}", "imposedAside", {});
  for ( const [key, st] of Object.entries(args.state) ) {
    if ( st.stored ) await game.settings.set("${MODULE_ID}", key, st.value);
    else game.settings.storage.get("client").removeItem("${MODULE_ID}." + key);
  }
  return true;`;

/** GM page: writes the world's imposed map. */
export const IMPOSE = `await game.settings.set("${MODULE_ID}", "imposedSettings", args.map); return true;`;

/** GM page: reads a setting's value and whether the world's map holds anything. */
export const GM_READ = `return { value: game.settings.get("${MODULE_ID}", args.key), map: game.settings.get("${MODULE_ID}", "imposedSettings") };`;

/** The helpers of one scenario run: `gm(code, args)`, `player(code, args)`, `impose(map)` (waits for the player's client to follow). */
export function helpers(ctx) {
  const gm = async (code, args) => (await ctx.call("run-script", { code, ...(args ? { args } : {}), waitMs: 30000 }))?.result;
  const player = (code, args) => ctx.asPlayer(code, args);
  const impose = async map => { await gm(IMPOSE, { map }); await pause(2500); };
  return { gm, player, impose };
}
