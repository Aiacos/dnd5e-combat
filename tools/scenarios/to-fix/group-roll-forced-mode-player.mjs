/**
 * A mode FORCED on a requested roll (`prompt.roll({ mode })`, what Combat UI's roll window calls) must win over the opposite mode of the
 * sheet: Advantage forced on a sheet that gives Disadvantage, and the reverse. « Arène des refus », the Mannequin on the GM's client, the
 * Guerrier on a real player's client (owner: « claude player »). For a save, an ability check, a skill and Initiative:
 *  1. control: nothing forced, the roll keeps the sheet's mode (two d20);
 *  2. forced, no window: the forced mode, two d20;
 *  3. forced, with dnd5e's roll window: it opens on the forced mode, and that button gives it.
 *  4. the Disadvantage of a Core rule (Frightened), Advantage forced;
 *  5. Combat UI's own window, on the player's client, when that module is on: « Disadvantage » clicked, then the dice.
 * Noted in the log, not checked: Disadvantage ASKED (not forced) against the sheet's Advantage — a plain roll; the button dnd5e's window opens on.
 * Written before its fix. Restores: the effect on both sheets, the cards and rolls, the settings, Combat UI's window, the hooks.
 */
const MODULE_ID = "dnd5e-combat";
const EFFECT = "Sheet mode (scenario)";
const TYPES = [["save", "dex"], ["check", "dex"], ["skill", "acr"], ["initiative", null]];
const NAMES = { 1: "Advantage", 0: "a plain roll", "-1": "Disadvantage" };
const BUTTONS = { 1: "advantage", 0: "normal", "-1": "disadvantage" };

/**
 * On the client that rolls: takes the requests of this scenario. Their label says how, `forced|<way>|<mode>|…`. The roll window's default
 * button (the one it opens on) is noted, then clicked.
 */
const LISTEN = `
  const had = game.settings.settings.has("darsh-dnd-ui.rollWindow");
  if ( had ) await game.settings.set("darsh-dnd-ui", "rollWindow", false);
  const w = window.__dasForced = { seen: {}, now: null, hooks: [] };
  const on = (h, fn) => w.hooks.push([h, Hooks.on(h, fn)]);
  on("${MODULE_ID}.groupRollPrompt", prompt => {
    const label = String(prompt.request.label ?? ""), [tag, way, mode] = label.split("|");
    if ( tag !== "forced" ) return;
    w.now = label;
    w.seen[label] = { sheet: prompt.mode, opens: null };
    if ( way !== "ui" ) prompt.result = prompt.roll({ mode: mode || null, configure: way === "window" });
  });
  on("renderRollConfigurationDialog", app => {
    const seen = w.seen[w.now];
    if ( !seen || seen.opens ) return;
    const button = app.element.querySelector("button[autofocus]");
    seen.opens = button?.dataset.action ?? "none";
    const click = setInterval(() => { if ( app.rendered ) app.element?.querySelector("button[autofocus]")?.click(); else clearInterval(click); }, 250);
  });
  return { had, gm: game.user.isGM, owner: !!game.actors.get(args.actor)?.isOwner };`;
const SEEN = `return window.__dasForced.seen;`;
const FORGET = `for ( const [h, id] of window.__dasForced?.hooks ?? [] ) Hooks.off(h, id);
  delete window.__dasForced;
  if ( game.settings.settings.has("darsh-dnd-ui.rollWindow") ) await game.settings.set("darsh-dnd-ui", "rollWindow", true);
  return true;`;

/** On the GM's client: the sheet's mode set, then each case asked and read on its message. The GM's own request opens on this client. */
const PLAY = `
  const { requestGroupRoll, requestOwnRoll } = await import("/modules/${MODULE_ID}/scripts/runtime/rolls/group-roll.mjs");
  const actor = canvas.scene.tokens.get(args.token).actor, wait = ms => new Promise(r => setTimeout(r, ms)), out = [];
  const clean = async () => { const ids = actor.effects.filter(e => e.name === "${EFFECT}").map(e => e.id); if ( ids.length ) await actor.deleteEmbeddedDocuments("ActiveEffect", ids); };
  for ( const sheet of args.sheets ) {
    await clean();
    if ( args.status ) await actor.toggleStatusEffect(args.status, { active: true });
    else await actor.createEmbeddedDocuments("ActiveEffect", [{ name: "${EFFECT}", img: "icons/svg/upgrade.svg", transfer: false,
      changes: ["check", "save"].map(k => ({ key: "system.abilities.dex." + k + ".roll.mode", value: sheet, type: "add", phase: "initial" })) }]);
    await wait(250);
    const forced = sheet > 0 ? "disadvantage" : "advantage";
    for ( const [way, mode, asked] of args.ways ) {
      const label = ["forced", way, mode ? forced : "", asked ? "asked" : "", args.type, sheet].join("|");
      const request = { actors: [actor], type: args.type, key: args.key, label, ...(asked ? { [forced]: true } : {}) };
      const view = await Promise.race([(args.gm ? requestOwnRoll : requestGroupRoll)(request), wait(4000)]);
      const left = view ? null : [...foundry.applications.instances.values()].filter(a => a.rendered && /Dialog/.test(a.constructor.name)).map(a => a.title);
      const m = view && game.messages.contents.findLast(m => m.getFlag("${MODULE_ID}", "groupRollResult") === view.id);
      const roll = m?.rolls?.[0];
      out.push({ label, way, sheet, asked: !!asked, forced: mode ? -sheet : null, byGM: m?.author?.isGM ?? null, said: m?.getFlag("${MODULE_ID}", "groupRollForced") ?? null,
        mode: roll ? (roll.options.advantageMode ?? 0) : null, dice: roll?.dice[0].results.length ?? 0, formula: roll?.formula ?? null, left });
    }
  }
  await clean();
  if ( args.status ) await actor.toggleStatusEffect(args.status, { active: false });
  return out;`;

export default {
  name: "requested roll: a forced Advantage or Disadvantage wins over the opposite mode of the sheet, GM side and player side",
  scene: "Arène des refus",
  players: true,

  async run(ctx) {
    const gm = async (code, args={}) => {
      const r = await ctx.call("run-script", { code, args, waitMs: 9000 });
      if ( r?.error ) ctx.expect(false, `script: ${JSON.stringify(r.error).slice(0, 300)}`);
      return r?.result;
    };
    /** Plays the cases one script at a time (the connector gives up after 10 s); the bench's GM page sometimes freezes that long: played again, and said. */
    const play = async ({ sheets, ways, ...args }) => {
      const rows = [];
      for ( const sheet of sheets ) for ( const way of ways ) {
        const one = () => gm(PLAY, { ...args, sheets: [sheet], ways: [way] });
        rows.push(...((await one().catch(async err => {
          ctx.log(`${args.type}, ${way.join(" ")}: ${err.message} — played again`);
          await new Promise(r => setTimeout(r, 5000));
          return one();
        })) ?? []));
      }
      return rows;
    };
    const [dummy, fighter] = await Promise.all(["Mannequin des refus", "Guerrier des refus"].map(n => ctx.token(n)));
    for ( const [key, value] of [["heroicInspiration", "off"], ["groupRollSeconds", 60]] ) {
      const { before } = await ctx.engine("setting", { key, value });
      ctx.restore(() => ctx.engine("setting", { key, value: before }));
    }
    ctx.restore(() => gm(`for ( const id of args.ids ) {
        const actor = canvas.scene.tokens.get(id).actor;
        if ( actor.statuses.has("frightened") ) await actor.toggleStatusEffect("frightened", { active: false });
        const own = actor.effects.filter(e => e.name === "${EFFECT}").map(e => e.id);
        if ( own.length ) await actor.deleteEmbeddedDocuments("ActiveEffect", own);
      }
      const cards = game.messages.filter(m => m.getFlag("${MODULE_ID}", "groupRoll")?.label?.startsWith("forced|")).map(m => m.id);
      await ChatMessage.implementation.deleteDocuments(game.messages.filter(m => cards.includes(m.id) || cards.includes(m.getFlag("${MODULE_ID}", "groupRollResult"))).map(m => m.id));
      return true;`, { ids: [dummy.id, fighter.id] }));
    ctx.restore(() => gm(FORGET));
    await gm(LISTEN, { actor: dummy.actorId });
    const who = await ctx.asPlayer(LISTEN, { actor: fighter.actorId });
    ctx.restorePlayer(FORGET);
    if ( !ctx.expect(who?.owner && !who.gm, `a player's client that owns the Guerrier (${JSON.stringify(who)})`) ) return;

    const ways = [["silent", false], ["silent", true], ["window", true], ["window", false, true]];
    const judge = (side, type, r, seen) => {
      const gives = `the sheet gives ${NAMES[r.sheet]}`, got = `mode ${r.mode}, ${r.dice} d20, ${r.formula}`;
      const opens = seen?.opens ?? null;
      const what = `${side}, ${type}, ${gives}`;
      if ( r.left ) { ctx.expect(false, `${what}, ${r.label}: not concluded after 4 s, windows left: ${JSON.stringify(r.left)}, seen ${JSON.stringify(seen)}`); return; }
      const ready = (seen?.sheet?.advantage === (r.sheet > 0)) && (seen?.sheet?.disadvantage === (r.sheet < 0)) && (r.byGM === (side === "GM"));
      if ( !ready ) ctx.expect(false, `${what}: setup, sheet ${JSON.stringify(seen?.sheet)}, rolled by the GM: ${r.byGM}`);
      if ( r.asked ) { ctx.log(`${what}, ${NAMES[-r.sheet]} asked: the window opens on "${opens}", that button gives ${got}`); return; }
      const wanted = r.forced ?? r.sheet;
      if ( r.way === "window" ) ctx.expect(opens === BUTTONS[wanted], `${what}, ${NAMES[wanted]} forced: the window opens on "${BUTTONS[wanted]}" (${opens})`);
      ctx.expect((r.mode === wanted) && (r.dice === 2), `${what}, ${r.forced ? `${NAMES[wanted]} forced, ${r.way === "window" ? "its button clicked" : "no window"}` : "nothing forced"}: `
        + `${NAMES[wanted]} (${got}${r.said ? `; the roll is noted « ${r.said} forced »` : ""})`);
    };
    for ( const [type, key] of TYPES ) {
      for ( const [side, token] of [["GM", dummy], ["player", fighter]] ) {
        const rows = await play({ token: token.id, type, key, gm: side === "GM", sheets: [1, -1], ways });
        const seen = await (side === "GM" ? gm(SEEN) : ctx.asPlayer(SEEN, {}));
        ctx.expect(rows.length === 8, `${side}, ${type}: every case played (${rows.length})`);
        for ( const r of rows ) judge(side, type, r, seen?.[r.label]);
      }
    }

    // 4. The Disadvantage comes from a rule of the Core (Frightened, no known source), not from the sheet: Advantage forced.
    for ( const [type, key] of [["check", "dex"], ["skill", "acr"], ["initiative", null]] ) {
      for ( const [side, token] of [["GM", dummy], ["player", fighter]] ) {
        const [plain, r] = await play({ token: token.id, type, key, gm: side === "GM", sheets: [-1], ways: [["silent", false], ["silent", true]], status: "frightened" });
        ctx.expect(plain?.mode === -1, `${side}, ${type}, Frightened, nothing forced: Disadvantage (mode ${plain?.mode}, ${plain?.formula})`);
        ctx.expect((r?.mode === 1) && (r.dice === 2), `${side}, ${type}, Frightened, Advantage forced: Advantage (mode ${r?.mode}, ${r?.dice} d20, ${r?.formula}; the roll is noted « ${r?.said} forced »)`);
      }
    }

    // 5. Combat UI's own window, clicked by the player.
    if ( !who.had ) { ctx.log("Combat UI is off: its window is not played"); return; }
    await ctx.asPlayer(`await game.settings.set("darsh-dnd-ui", "rollWindow", true);
      window.__dasForced.clicks = setInterval(() => {
        const el = document.querySelector('.ddu-roll[data-phase="ready"]');
        if ( !el ) return;
        const mode = window.__dasForced.now?.split("|")[2], force = el.querySelector('[data-force="' + mode + '"]');
        if ( force && !force.classList.contains("on") ) return force.click();
        window.__dasForced.dice = el.querySelectorAll(".ddu-roll__dice .ddu-roll__d20").length;
        el.querySelector('button[data-act="roll"]')?.click();
      }, 300); return true;`, {});
    ctx.restorePlayer(`clearInterval(window.__dasForced?.clicks); return true;`);
    const [r] = await play({ token: fighter.id, type: "save", key: "dex", gm: false, sheets: [1], ways: [["ui", true]] });
    const shown = await ctx.asPlayer(`return window.__dasForced.dice ?? null;`, {});
    ctx.expect((r?.mode === -1) && (r.dice === 2), `player, Combat UI's window, save, the sheet gives Advantage, « Disadvantage » clicked: Disadvantage `
      + `(${shown} d20 shown in the window; mode ${r?.mode}, ${r?.dice} d20 rolled, ${r?.formula}; noted « ${r?.said} forced »)`);
  }
};
