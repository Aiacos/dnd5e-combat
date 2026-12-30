/**
 * Shared by the scenarios of the Luck Point spent in dnd5e's roll window (#468, setting `luckBeforeRoll`): a temporary scene with two
 * characters who have the Handbook's Lucky feat — one owned by the player's client, one by the GM alone (their questions after a roll
 * stay on the client that rolls) — and a target nobody hits; the page script that opens a roll window and does one thing in it.
 */
import { NEW_SCENE, gmSide } from "./aid-cast.mjs";

export const CORE = "dnd5e-combat";
export const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
export const show = value => JSON.stringify(value);

/** Tools of every page script below (GM or player): the actor, its Luck Points, its roll window, the button. */
export const PAGE = `
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const until = async (test, ms) => { for ( const end = Date.now() + ms; !test() && (Date.now() < end); ) await wait(50); return !!test(); };
  await until(() => game.scenes.has(args.scene), 10000);
  if ( canvas.scene?.id !== args.scene ) await game.scenes.get(args.scene).view();
  await until(() => canvas.ready && (canvas.scene?.id === args.scene), 10000);
  const plain = t => String(t ?? "").replace(/\\s+/g, " ").trim();
  const actor = game.actors.get(args.actor), lucky = actor.items.find(i => i.system.identifier === "lucky");
  const spent = () => Number(lucky.system.uses.spent) || 0;
  const windowOf = () => [...foundry.applications.instances.values()].find(a => a.rendered && a.constructor.name.includes("RollConfigurationDialog")
    && ((a.config?.subject === actor) || (a.config?.subject?.actor === actor)));
  const luckButton = app => app?.element.querySelector("button.dnd5e-combat-luck") ?? null;
  const paidLines = known => game.messages.contents.filter(m => !known.has(m.id) && m.getFlag("${CORE}", "luckSpent")).map(m => plain(m.content));
`;

/**
 * One roll with its window: `args.kind`, `args.mode` ("advantage" / "disadvantage" asked by the caller), `args.act`: "read" (closed at once),
 * "luck", or an action of dnd5e's own buttons. Every die shows 2: nothing succeeds, so whatever is offered after a failure comes; each
 * question is noted and answered with its first choice (keep). An attack is made as at the table (the weapon used on the target), with
 * its window; one only read, or with a mode asked, is the weapon's attack roll alone.
 */
export const ROLL = `${PAGE}
  const known = new Set(game.messages.keys()), before = spent(), questions = [], seen = new Set(foundry.applications.instances.keys());
  const target = canvas.tokens.get(args.target);
  if ( args.kind === "attack" ) canvas.tokens.setTargets([target.id], { mode: "replace" });
  const mode = args.mode ? { [args.mode]: true } : {}, configure = { configure: true };
  const weapon = () => actor.items.find(i => i.type === "weapon").system.activities.getByType("attack")[0];
  const attackMade = async () => {
    weapon().use({ "${CORE}": { confirmed: true } }, { configure: false });
    const made = () => game.messages.contents.find(m => !known.has(m.id) && (m.type === "attack") && m.rolls.length);
    await until(made, 20000);
    return made()?.rolls;
  };
  const start = {
    skill: () => actor.rollSkill({ skill: "prc", ...mode }, configure),
    ability: () => actor.rollAbilityCheck({ ability: "str", ...mode }, configure),
    save: () => actor.rollSavingThrow({ ability: "dex", ...mode }, configure),
    tool: () => actor.rollToolCheck({ tool: "thief", ...mode }, configure),
    attack: () => ((args.act === "read") || args.mode) ? weapon().rollAttack({ ...mode }, configure) : attackMade(),
    initiative: () => actor.rollInitiativeDialog(),
    death: () => actor.rollDeathSave({}, configure),
    concentration: () => actor.rollConcentration({}, configure)
  }[args.kind];
  const dice = CONFIG.Dice.randomUniform;
  CONFIG.Dice.randomUniform = () => 0.92;
  const watch = setInterval(() => { for ( const [id, app] of foundry.applications.instances ) {
    const button = seen.has(id) ? null : app.element?.querySelector('button[data-action="pick0"]');
    if ( button ) { seen.add(id); questions.push(plain(app.element.querySelector(".window-content")?.textContent)); button.click(); }
  } }, 150);
  try {
    const done = Promise.resolve(start());
    await until(windowOf, 8000);
    const app = windowOf();
    if ( !app ) return { gm: game.user.isGM, error: "no roll window" };
    await wait(300);
    const button = luckButton(app);
    const out = { gm: game.user.isGM, button: button ? { text: plain(button.textContent), tip: button.dataset.tooltip, action: button.dataset.action } : null,
      buttons: app.element.querySelectorAll('[data-application-part="buttons"] button').length };
    if ( args.act === "read" ) await app.close();
    else {
      const click = (args.act === "luck") ? button : app.element.querySelector('button[data-action="' + args.act + '"]:not(.dnd5e-combat-luck)');
      if ( !click ) { await app.close(); return { ...out, error: "no button to click" }; }
      // A double click: the second one must not roll again, nor pay twice.
      click.click(); click.click();
    }
    const rolls = await Promise.race([done, wait(12000)]);
    // Kept to the end when nothing is asked: « no question » is only true once it had the time to come.
    if ( args.act !== "read" ) await until(() => questions.length, (args.kind === "attack") ? 8000 : 5000);
    await wait(args.act === "read" ? 300 : 700);
    const lines = paidLines(known);
    return { ...out, formula: rolls?.[0]?.formula ?? null, spent: spent() - before, lines, questions };
  } finally { clearInterval(watch); CONFIG.Dice.randomUniform = dice; canvas.tokens.setTargets([], { mode: "replace" }); }`;

/**
 * The stage, or null when the Player's Handbook or a connected player is missing. `on(value)` switches the setting; `roll(side, args)`
 * plays ROLL on the GM's page (their own character) or on the player's; `points(who)` reads the uses spent, `points(who, n)` writes them.
 */
export async function luckStage(ctx, sceneName) {
  const s = {};
  const { gm, fixSettings, cleanUp } = gmSide(ctx, s);
  Object.assign(s, await gm(`
    const owner = game.users.find(u => u.active && !u.isGM);
    const feat = game.packs.get("dnd-players-handbook.feats") && await fromUuid("Compendium.dnd-players-handbook.feats.Item.phbftLucky000000");
    const pack = game.packs.get("dnd5e.equipment24");
    const club = pack && (await pack.getIndex()).find(e => [e.name, e.originalName].includes("Club"));
    if ( !owner || !feat || !club ) return { missing: true };
    ${NEW_SCENE}
    const items = [{ ...feat.toObject(), "system.uses.max": "10", "system.uses.spent": 0 }, { ...(await pack.getDocument(club._id)).toObject(), "system.equipped": true }];
    const system = { attributes: { hp: { value: 200, max: 200 } } };
    const create = (name, type, items, player) => Actor.implementation.create({ name, type, ownership: { default: 0, ...(player ? { [owner.id]: 3 } : {}) }, system, items });
    const pc = await create("Lucky player", "character", items, true);
    const own = await create("Lucky GM", "character", items, false);
    const foe = await create("Lucky target", "npc", [], false);
    await foe.update({ "system.attributes.ac": { calc: "flat", flat: 40 } });
    const tokens = { pc: await place(pc, 500, 500, 1), own: await place(own, 500, 700, 1), foe: await place(foe, 600, 600, -1) };
    return { previous, scene: scene.id, player: owner.id, pc: { actor: pc.id, token: tokens.pc }, own: { actor: own.id, token: tokens.own },
      foe: { actor: foe.id, token: tokens.foe }, target: tokens.foe, all: [pc, own, foe].map(a => a.id) };`, { sceneName }));
  if ( s.missing ) { ctx.log("no player connected, or no Player's Handbook: not applicable"); return null; }
  ctx.restore(cleanUp);
  // What was said and rolled on the stage goes with it.
  ctx.restore(() => gm(`await ChatMessage.implementation.deleteDocuments(game.messages.filter(m => args.all.includes(m.speaker?.actor) || (m.speaker?.scene === args.scene)).map(m => m.id)); return true;`));
  await fixSettings([["luckBeforeRoll", true], ["heroicInspiration", "off"], ["refusalMode", "off"], ["groupRollSeconds", 60], ["combatWindowSeconds", 6],
    ["combatWindowUnlimited", false], ["reactionPrompts", "ask"]]);
  // « Rolls without dialog » and « Mouse attacks skip the dialog », on by default: no window for an attack. Off on both clients.
  const windows = `const keys = ["quickRolls", "fastAttack"], stored = game.settings.storage.get("client");`;
  const WINDOWS_ON = `${windows} const before = Object.fromEntries(keys.map(k => [k, stored.getItem("${CORE}." + k)]));
    for ( const k of keys ) await game.settings.set("${CORE}", k, false); return before;`;
  const PUT_BACK = `${windows} for ( const k of keys ) { if ( args.before[k] === null ) stored.removeItem("${CORE}." + k); else await game.settings.set("${CORE}", k, JSON.parse(args.before[k])); } return true;`;
  const gmBefore = await gm(WINDOWS_ON);
  ctx.restore(() => gm(PUT_BACK, { before: gmBefore }));
  ctx.restorePlayer(PUT_BACK, { before: await ctx.asPlayer(WINDOWS_ON, {}) });
  return {
    s, gm,
    on: value => ctx.engine("setting", { key: "luckBeforeRoll", value }),
    roll: (side, args) => (side === "GM") ? gm(ROLL, { ...s.own, ...args }) : ctx.asPlayer(ROLL, { ...s, ...s.pc, ...args }),
    points: (who, value=null) => gm(`const i = game.actors.get(args.id).items.find(i => i.system.identifier === "lucky");
      if ( args.value !== null ) await i.update({ "system.uses.spent": args.value }); return Number(i.system.uses.spent) || 0;`, { id: s[who].actor, value }),
    status: (who, id, active) => gm(`await game.actors.get(args.id).toggleStatusEffect(args.status, { active: args.active }); return true;`, { id: s[who].actor, status: id, active })
  };
}

export async function noErrors(ctx) {
  const errors = await ctx.clientErrors();
  ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
}
