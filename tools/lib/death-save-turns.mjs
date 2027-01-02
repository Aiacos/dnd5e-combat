/**
 * Stage and helpers of the `death-save-once*` scenarios (PR #517): the Magicien, owned by the connected player (« claude player »), at
 * 0 Hit Points in a fight with the Zombi. The player's roll window and the GM's page both may roll the same Death Saving Throw.
 */
import { script } from "./faerun-f8.mjs";
import { WATCH, SEEN, UNWATCH, pause, savesSince, prepare } from "./gm-save-window.mjs";

const QUERY = "dnd5e-combat.deathSave";

/** On the player's page: every warning shown is noted (`window.__dasWarnings`). */
const LISTEN = `
  if ( !window.__dasWarn ) { window.__dasWarn = ui.notifications.warn; ui.notifications.warn = function(text, ...rest) { window.__dasWarnings.push(String(text)); return window.__dasWarn.call(this, text, ...rest); }; }
  window.__dasWarnings = [];
  return true;`;
const UNLISTEN = `if ( window.__dasWarn ) { delete ui.notifications.warn; if ( ui.notifications.warn !== window.__dasWarn ) ui.notifications.warn = window.__dasWarn; delete window.__dasWarn; } return true;`;

/** On the player's page: the next die shows `args.face`, then « Normal » is clicked in the open roll window. */
const CLICK = `
  const app = [...foundry.applications.instances.values()].find(a => a.rendered && (a instanceof dnd5e.applications.dice.RollConfigurationDialog));
  if ( !app ) return null;
  const draw = CONFIG.Dice.randomUniform;
  let thrown = false;
  CONFIG.Dice.randomUniform = () => { thrown = true; CONFIG.Dice.randomUniform = draw; return 1 - ((args.face - 0.5) / 20); };
  app.element.querySelector('button[data-action="normal"]').click();
  await new Promise(r => setTimeout(r, 2000));
  CONFIG.Dice.randomUniform = draw;
  return { thrown };`;

/** On the player's page: the next die drawn within `args.ms` shows `args.face` (the roll their window makes alone when its delay ends). */
const NEXT_DIE = `
  const draw = window.__dasDraw ??= CONFIG.Dice.randomUniform;
  const back = () => { CONFIG.Dice.randomUniform = draw; };
  CONFIG.Dice.randomUniform = () => { back(); return 1 - ((args.face - 0.5) / 20); };
  setTimeout(back, args.ms);
  return true;`;

/** The stage, or null when it cannot be set (the reason is said). */
export async function deathSaveStage(ctx, { seconds }) {
  const { tokens } = await ctx.scene();
  if ( !["Magicien", "Zombi"].every(n => tokens.some(t => t.name === n)) ) { ctx.log("Magicien or Zombi absent: not applicable"); return null; }
  const mage = await ctx.token("Magicien");
  const zombi = await ctx.token("Zombi");
  const who = await ctx.asPlayer(`return { gm: game.user.isGM, owner: !!game.actors.get(args.a)?.isOwner, name: game.user.name, id: game.user.id };`, { a: mage.actorId });
  if ( !ctx.expect(!who.gm && who.owner, `a player client that owns the Magicien (${JSON.stringify(who)})`) ) return null;
  await prepare(ctx, { seconds });
  ctx.restorePlayer(UNWATCH);
  ctx.restorePlayer(UNLISTEN);
  const hp0 = await ctx.hp(mage);
  const reset = () => ctx.call("update-actor", { actorId: mage.actorId, actorData: { "system.attributes.death.success": 0, "system.attributes.death.failure": 0 } });
  ctx.restore(async () => {
    await ctx.setHp(mage, hp0);
    await pause(1500);
    await reset();
    for ( const s of ["unconscious", "incapacitated", "prone", "dead", "stable", "bloodied"] ) await ctx.removeStatusEffects(mage, s).catch(() => {});
  });
  const c = await ctx.startCombat([mage, zombi]);
  const state = async () => { const s = await ctx.combat(); return s.combat ?? s.combats?.[0] ?? s; };
  for ( const [t, value] of [[mage, 20], [zombi, 10]] ) {
    await ctx.call("set-initiative", { combatId: c.id, combatantId: (await state()).combatants.find(x => x.tokenId === t.id).id, value });
  }
  const current = async () => { const s = await state(); return s.combatants.find(x => x.id === s.currentCombatantId)?.tokenId; };

  const stage = {
    mage, zombi, player: who.name,
    script: (code, args={}) => script(ctx, code, { id: mage.actorId, ...args }),
    counts: () => script(ctx, `const d = game.actors.get(args.id).system.attributes.death; return { failure: d.failure, success: d.success };`, { id: mage.actorId }),
    saves: since => savesSince(ctx, since),
    /** The player clicks « Normal »: 15, a success, unlike the 7 of the GM's page — dnd5e counts two equal results rolled at once as one. */
    click: (face=15) => ctx.asPlayer(CLICK, { face }),
    /** The player's own page rolls 15 by itself, within `ms`. */
    playerSucceeds: (ms=15000) => ctx.asPlayer(NEXT_DIE, { face: 15, ms }),
    /** The GM's page rolls 7, a failure, within the minute. */
    gmFails: () => ctx.engine("rigD20", { face: 7, count: 1, ms: 60000 }),
    warnings: () => ctx.asPlayer(`return window.__dasWarnings ?? [];`, {}),
    /** The roll window open on the player's page, waited for (`ms` at most), or null. */
    async window(ms=10000) {
      for ( const stop = Date.now() + ms; Date.now() < stop; await pause(300) ) {
        const open = (await ctx.asPlayer(SEEN, {}))?.windows?.find(w => !w.closed);
        if ( open ) return open;
      }
      return null;
    },
    /** Waits until `n` death saves were rolled after `since` (`ms` at most), and gives them. */
    async waitSaves(since, n, ms) {
      let list = [];
      for ( const stop = Date.now() + ms; Date.now() < stop; await pause(400) ) if ( (list = await savesSince(ctx, since)).length >= n ) break;
      return list;
    },
    /** The GM's page waits `ms` for the player's Death Saving Throw instead of the window's delay and its margin (null: the real wait again). */
    engineWaits: ms => script(ctx, `const user = game.users.get(args.user); delete user.query;
      if ( args.ms ) user.query = function(name, data, options) { return Object.getPrototypeOf(this).query.call(this, name, data, name === args.query ? { ...options, timeout: args.ms } : options); };
      return true;`, { user: who.id, query: QUERY, ms }),
    /** The Zombi's turn; the Magicien at 0 Hit Points with no save counted; then his turn starts. Gives the last message before it. */
    async begin() {
      for ( let i = 0; (i < 3) && ((await current()) !== zombi.id); i++ ) { await ctx.nextTurn(); await ctx.quiet("a turn passed on the way to the Zombi's"); }
      await ctx.setHp(mage, 0);
      await reset();
      await pause(1200);
      await ctx.asPlayer(WATCH, { act: "none" });
      await ctx.asPlayer(LISTEN, {});
      const since = await ctx.lastMessageId();
      await ctx.nextTurn();
      return since;
    }
  };
  ctx.restore(() => stage.engineWaits(null));
  return stage;
}

/** The race of the Unconscious condition at 0 HP (« dnd5eunconscious already exists ») is older than this rule and seen in other scenarios. */
export async function noOtherErrors(ctx) {
  const errors = (await ctx.clientErrors()).filter(e => !/dnd5eunconscious\] already exists/.test(e.message ?? e.text ?? ""));
  ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
}

export const total = c => (c?.failure ?? 0) + (c?.success ?? 0);
