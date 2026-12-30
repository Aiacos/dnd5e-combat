/**
 * Shared by the scenarios of the automatic roll table (#455): attacks made on the GM's client or a player's while a watcher on that
 * client notes every roll window dnd5e opens (attack or damage), what was already rolled at that moment, and presses « Normal ». The
 * stage is the one of the Luck Point scenarios (tools/lib/luck-window.mjs): two characters with the Lucky feat and a Club.
 */
import { luckStage, pause, show } from "./luck-window.mjs";

export { pause, show };
export const CORE = "dnd5e-combat";
/** The two personal settings that used to beat the table: gone, but a browser may still hold their value. */
export const RETIRED = ["quickRolls", "fastAttack"];

const TOOLS = `
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const until = async (test, ms) => { for ( const end = Date.now() + ms; !test() && (Date.now() < end); ) await wait(50); return !!test(); };
  await until(() => game.scenes.has(args.scene), 10000);
  if ( canvas.scene?.id !== args.scene ) await game.scenes.get(args.scene).view();
  await until(() => canvas.ready && (canvas.scene?.id === args.scene), 10000);
`;

/** Starts one attack and its watcher, without waiting for it. `args.path`: sheet, mouse, hud or card; `args.item`: an identifier (default: the Club). */
const START = `${TOOLS}
  globalThis.dasTable?.stop();
  const actor = game.actors.get(args.actor), me = canvas.tokens.get(args.token).document, foe = canvas.tokens.get(args.target).document;
  const item = args.item ? actor.items.find(i => i.system.identifier === args.item) : actor.items.find(i => i.type === "weapon");
  const activity = item.system.activities.getByType("attack")[0];
  const known = new Set(game.messages.keys()), seen = new Set(foundry.applications.instances.keys()), dice = CONFIG.Dice.randomUniform;
  const rolled = type => game.messages.contents.filter(m => !known.has(m.id) && (m.type === type) && m.rolls.length).length;
  const journal = { gm: game.user.isGM, windows: [], error: null };
  const look = () => { for ( const [id, app] of foundry.applications.instances ) {
    if ( seen.has(id) || !app.rendered ) continue;
    const normal = app.element?.querySelector('button[data-action="normal"]');
    if ( !normal ) continue;
    seen.add(id);
    const kind = (/Damage/.test(app.constructor.name) || app.config?.["${CORE}"]?.dialog) ? "damage" : "attack";
    const luck = app.element.querySelector("button.dnd5e-combat-luck");
    journal.windows.push({ kind, luck: !!luck, before: rolled(kind) });
    // The author's time to look: a roll wrongly gone alone would show in « before » of nothing, but in the count of rolls.
    setTimeout(() => ((args.luck && luck) ? luck : normal).click(), 500);
  } };
  const timer = setInterval(look, 100);
  CONFIG.Dice.randomUniform = () => args.dice ?? 0.2;
  globalThis.dasTable = {
    read: () => ({ ...journal, attacks: rolled("attack"), damages: rolled("damage"),
      formula: game.messages.contents.find(m => !known.has(m.id) && (m.type === "attack") && m.rolls.length)?.rolls[0].formula ?? null }),
    stop: () => { clearInterval(timer); CONFIG.Dice.randomUniform = dice; canvas.tokens.setTargets([], { mode: "replace" }); delete globalThis.dasTable; }
  };
  canvas.tokens.setTargets([foe.id], { mode: "replace" });
  const fail = err => { journal.error = err.message; };
  const free = { "${CORE}": { confirmed: true, autoReact: args.gate ? false : "none", cost: "free" }, ...(args.item ? { consume: false } : {}) };
  if ( args.path === "mouse" ) import("/modules/${CORE}/scripts/ui/engage-with.mjs").then(m => m.engageWith(me, foe, activity)).catch(fail);
  else if ( args.path === "card" ) {
    // The usage card alone, then its own Attack button, as a player who comes back to it.
    const used = await activity.use({ ...free, subsequentActions: false }, { configure: false }, {});
    const button = () => ui.chat.element.querySelector('[data-message-id="' + used?.message?.id + '"] [data-action="rollAttack"]');
    if ( await until(button, 6000) ) button().click(); else journal.error = "no Attack button on the card";
  }
  // The combat bar uses the item, the sheet its activity: neither says anything about the window.
  else Promise.resolve((args.path === "hud") ? item.use(free) : activity.use(free)).catch(fail);
  return true;`;

const READ = "return globalThis.dasTable?.read() ?? null;";
const STOP = "globalThis.dasTable?.stop(); return true;";
/** Every value a browser may still hold for a retired setting: text for one, null for none. */
const STORE = `const client = game.settings.storage.get("client");
  const before = Object.fromEntries(args.keys.map(k => [k, client.getItem("${CORE}." + k)]));
  for ( const [k, v] of Object.entries(args.values) ) if ( v === null ) client.removeItem("${CORE}." + k); else client.setItem("${CORE}." + k, JSON.stringify(v));
  return before;`;
const VALIDATION = `const app = [...foundry.applications.instances.values()].find(a => a.options?.classes?.includes("dnd5e-combat-damage-validate"));
  if ( app && args.press ) app.element.querySelector('button[data-action="' + args.press + '"]').click(); return !!app;`;

/** The stage, or null when it cannot be played here. Everything it changes is put back. */
export async function tableStage(ctx, sceneName) {
  const stage = await luckStage(ctx, sceneName);
  if ( !stage ) return null;
  const { s, gm } = stage;
  const on = (side, code, args={}) => (side === "GM") ? gm(code, { ...s.own, scene: s.scene, target: s.target, ...args })
    : ctx.asPlayer(code, { ...s.pc, scene: s.scene, target: s.target, ...args });
  await gm(`await game.actors.get(args.foe).update({ "system.attributes.ac": { calc: "flat", flat: 10 } }); return true;`, { foe: s.foe.actor });
  for ( const key of ["autoRollAttackPlayers", "autoRollAttackNpc", "damageFlow", "luckyAttackWindow", "luckBeforeRoll", "successAtCost", "clickToAttack"] ) {
    const now = (await ctx.engine("setting", { key }))?.now;
    ctx.restore(() => ctx.engine("setting", { key, value: now }));
  }
  const store = (side, values) => on(side, STORE, { keys: RETIRED, values });
  for ( const side of ["GM", "player"] ) {
    const before = await store(side, {});
    const back = Object.fromEntries(Object.entries(before ?? {}).map(([k, v]) => [k, (v === null) ? null : JSON.parse(v)]));
    if ( side === "GM" ) { ctx.restore(() => store("GM", back)); ctx.restore(() => gm(STOP)); }
    else { ctx.restorePlayer(STORE, { keys: RETIRED, values: back }); ctx.restorePlayer(STOP, {}); }
  }
  const hp = () => gm(`return game.actors.get(args.foe).system.attributes.hp.value;`, { foe: s.foe.actor });
  return {
    ...stage, on, store, hp,
    set: (key, value) => ctx.engine("setting", { key, value }),
    heal: () => gm(`await game.actors.get(args.foe).update({ "system.attributes.hp.value": 200 }); return true;`, { foe: s.foe.actor }),
    /** Is the GM's « Apply? » window open? `press`: its button ("apply", "refuse"). */
    validation: press => gm(VALIDATION, { press }),
    /** One attack, followed until its damage is rolled (or `done(state)`), then two more seconds: what comes late counts. */
    attack: async (side, args={}, { done=r => r.damages > 0, limit=20000, settle=2000 }={}) => {
      await on(side, START, { path: "sheet", ...args });
      let state = null;
      for ( const end = Date.now() + limit; Date.now() < end; await pause(300) ) {
        state = await on(side, READ);
        if ( state?.error || (state && done(state)) ) break;
      }
      await pause(settle);
      state = await on(side, READ);
      await on(side, STOP);
      return state ?? {};
    }
  };
}

/** The windows of one kind that a state shows. */
export const windowsOf = (state, kind) => (state.windows ?? []).filter(w => w.kind === kind);
