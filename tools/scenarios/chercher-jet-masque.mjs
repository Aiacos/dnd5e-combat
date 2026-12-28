/**
 * VIS-175, VIS-176 (2026-12-26): the Perception roll of the Search action is hidden from the players. Its total is made recognisable
 * (+5000); the hidden enemy's DC is out of reach, so the Search finds nothing.
 *  1. from a real PLAYER client, its character holding Heroic Inspiration, « add a die? » (VIS-177) refused: the card shows « ? » and no
 *     total, « finds nothing » has no total, no Heroic Inspiration window on the roll, the total still in `searched`, the 3D dice blank if Dice So Nice draws them;
 *  2. the same card on the GM's client: the skill and the total, the 3D dice left alone;
 *  3. contrary, on the player's client: Perception rolled from the sheet keeps the client's own mode, and the window comes;
 *  4. a Search by the GM, nothing to spend: the same hidden card, readable by the GM.
 * The installed neighbours' waits and reasons are left out; their own messages are logged, not judged. Out of combat only.
 * On a temporary scene with test actors, all deleted; the viewed scene and `passivePerception` restored.
 */
const CORE = "dnd5e-combat";

/** What this client can read of a roll card, and what the 3D dice hook makes of it. */
const READ = `
  const read = async message => {
    const html = await message.renderHTML();
    const context = { roll: {}, user: message.author, users: null, blind: false };
    Hooks.callAll("diceSoNiceRollStart", message.id, context);
    return { id: message.id, blind: message.blind, visible: message.isContentVisible, whisper: [...message.whisper], html: html.outerHTML,
      header: html.querySelector(".message-header")?.textContent.replace(/\\s+/g, " ").trim() ?? "",
      content: html.querySelector(".message-content")?.textContent.replace(/\\s+/g, " ").trim() ?? "", ghost: context.roll.ghost === true };
  };`;

/** Plays one Search, or (\`args.sheet\`) one Perception check of the sheet, on this client. */
const PLAY = `
  const A = args;
  ${READ}
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const until = async (test, ms) => { for ( const end = Date.now() + ms; !test() && (Date.now() < end); ) await wait(50); return !!test(); };
  await until(() => game.scenes.has(A.scene), 10000);   // a client opened a moment ago may not hold the new scene yet
  if ( canvas.scene?.id !== A.scene ) await game.scenes.get(A.scene).view();
  await until(() => canvas.ready && (canvas.scene?.id === A.scene) && canvas.tokens.get(A.token), 10000);
  const actor = game.actors.get(A.actor);
  canvas.tokens.get(A.token).control({ releaseOthers: true });
  const heroicWindow = () => [...foundry.applications.instances.values()].find(a => a.element?.classList?.contains("dnd5e-combat-heroic"));
  const hooks = [], told = [], asked = [];
  // « Search: add a die? » (VIS-177): refused, its first choice.
  const refuse = setInterval(() => { for ( const app of foundry.applications.instances.values() ) {
    if ( app.options?.window?.title !== game.i18n.localize("DND5ECOMBAT.FouilleDe.Titre") ) continue;
    const button = app.element?.querySelector('button[data-action="pick0"]');
    if ( button ) { asked.push(app.element.textContent); button.click(); }
  } }, 200);
  let message = null, total = null;
  const on = (name, fn) => hooks.push([name, Hooks.on(name, fn)]);
  on("createChatMessage", m => { if ( !message && m.rolls?.length && (m.speaker?.actor === A.actor) ) message = m; });
  on("${CORE}.useIssues", ({ basicAction, reasons }) => { if ( basicAction === "search" ) reasons.length = 0; });
  on("${CORE}.beforeSearch", ({ waits }) => { waits.length = 0; });
  on("${CORE}.searched", d => { if ( d.actor.id === A.actor ) { total = d.total; d.alsoFound.length = 0; } });
  const notify = ui.notifications.notify;
  ui.notifications.notify = function(text, ...rest) { told.push(String(text)); return notify.call(this, text, ...rest); };
  try {
    if ( A.sheet ) actor.rollSkill({ skill: "prc" }, { configure: false });
    else actor.items.get(A.search).use({}, { configure: false });
    await until(() => message && (A.sheet || (total !== null)), 12000);
    await wait(2500);
    const app = heroicWindow();
    if ( app ) await app.close();
    return { card: message ? await read(message) : null, total: total ?? message?.rolls[0].total ?? null, told, asked: asked.length, askedSkill: asked.some(t => t.includes(A.perception)), heroicWindow: !!app,
      inspiration: actor.system.attributes.inspiration, mode: game.settings.get("core", "messageMode"),
      nothing: game.i18n.format("DND5ECOMBAT.Chercher.Rien", { name: actor.name }) };
  } finally {
    clearInterval(refuse);
    ui.notifications.notify = notify;
    for ( const [name, id] of hooks ) Hooks.off(name, id);
  }`;

export default {
  name: "Search — the Perception roll is hidden from the player, readable by the GM (spec VIS-175, VIS-176)",
  players: true,

  async run(ctx) {
    const gm = async (code, args) => {
      const r = await ctx.call("run-script", { code, args, waitMs: 25000 });
      if ( r?.result === undefined ) throw new Error(`script: ${JSON.stringify(r).slice(0, 300)}`);
      return r.result;
    };
    const passive = await ctx.engine("setting", { key: "passivePerception", value: "off" });
    ctx.restore(() => ctx.engine("setting", { key: "passivePerception", value: passive.before }));
    const s = await gm(`
      const previous = canvas.scene?.id ?? null;
      const owner = game.users.find(u => u.active && !u.isGM);
      const scene = await Scene.create({ name: "DAS hidden search (test)", width: 2000, height: 1500, padding: 0, grid: { size: 100, distance: 5 },
        // In the navigation bar: a player client opened after the scene was made would not have it otherwise.
        tokenVision: false, environment: { darknessLevel: 0, globalLight: { enabled: true } }, ownership: { default: 2 }, navigation: true });
      // Viewed before the tokens are made: a token takes the level of the scene on screen.
      await scene.view();
      for ( let i = 0; i < 40 && ((canvas.scene?.id !== scene.id) || !canvas.ready); i++ ) await new Promise(r => setTimeout(r, 250));
      const own = owner ? { default: 0, [owner.id]: 3 } : { default: 0 };
      const actor = await Actor.implementation.create({ name: "Hidden search tester", type: "character", ownership: own,
        system: { attributes: { inspiration: true }, skills: { prc: { bonuses: { check: "+5000" } } } } });
      if ( !actor.items.some(i => i.flags?.["${CORE}"]?.basicAction === "search") ) await actor.createEmbeddedDocuments("Item", [game.modules.get("${CORE}").api.basics.data("search")]);
      const foe = await Actor.implementation.create({ name: "Hidden search foe", type: "npc" });
      const place = async (a, x, disposition) => (await scene.createEmbeddedDocuments("Token", [{ ...(await a.getTokenDocument({ x, y: 500 })).toObject(), actorLink: true, disposition }]))[0].id;
      const token = await place(actor, 600, 1);
      await place(foe, 1000, -1);
      await foe.createEmbeddedDocuments("ActiveEffect", [{ name: "Hidden", img: "icons/svg/mystery-man.svg", flags: { "${CORE}": { hidden: { dc: 99999 } } } }]);
      return { previous, scene: scene.id, actor: actor.id, foeActor: foe.id, token, owner: owner?.id ?? null,
        gms: game.users.filter(u => u.isGM).map(u => u.id), perception: CONFIG.DND5E.skills.prc.label,
        search: actor.items.find(i => i.flags?.["${CORE}"]?.basicAction === "search")?.id ?? null };`);
    ctx.restore(() => gm(`
      if ( args.previous ) await game.scenes.get(args.previous)?.view();
      await game.scenes.get(args.scene)?.delete();
      for ( const id of [args.actor, args.foeActor] ) await game.actors.get(id)?.delete();
      return true;`, s));
    ctx.expect(!!s.search && !!s.owner, "test scene, a character owned by a player, with Search");

    const show = (who, r) => ctx.log(`${who}: ${JSON.stringify({ ...r, card: r.card && { ...r.card, html: undefined } })}`);
    const readOnGM = id => gm(`${READ}\nreturn read(game.messages.get(args.id));`, { id });
    const toGMs = card => card?.blind && (card.whisper.length === s.gms.length) && s.gms.every(id => card.whisper.includes(id));

    // 1. The player's side.
    let r = await ctx.asPlayer(PLAY, s);
    show("player", r);
    ctx.expect((r.total > 5000) && toGMs(r.card), `player: a blind roll sent to the GMs, its total still in « searched » (${r.total})`);
    ctx.expect(!!r.card && !r.card.visible && r.card.content.includes("?") && !r.card.html.includes(String(r.total)),
      `player: the card shows « ? », nowhere the total (« ${r.card?.header} » « ${r.card?.content} »)`);
    ctx.expect(!!r.card && !r.card.html.includes(s.perception), "player: the card does not name the skill");
    ctx.expect(r.told.includes(r.nothing) && !r.nothing.includes(String(r.total)), `player: « finds nothing », without the total (${JSON.stringify(r.told)})`);
    ctx.expect((r.asked > 0) && !r.askedSkill, `player: « add a die? » offered, without naming the skill (${r.asked})`);
    ctx.expect(!r.heroicWindow && r.inspiration, "player: no Heroic Inspiration window on the hidden roll, the Inspiration kept");
    ctx.expect(r.card?.ghost === true, "player: 3D dice of this roll would be blank");

    // 2. The same card, the GM's side.
    if ( r.card ) {
      const card = await readOnGM(r.card.id);
      ctx.expect(card.visible && card.content.includes(String(r.total)) && card.header.includes(s.perception),
        `GM: the player's roll with its skill and total (« ${card.header} » « ${card.content} »)`);
      ctx.expect(!card.ghost, "GM: the 3D dice are left alone");
    }

    // 3. Contrary: Perception from the sheet, on the player's client.
    r = await ctx.asPlayer(PLAY, { ...s, sheet: true });
    show("player, sheet", r);
    ctx.expect(!!r.card && (r.card.blind === (r.mode === "blind")) && ((r.mode === "blind") || r.card.html.includes(String(r.total))),
      `player: Perception from the sheet keeps the client's mode (${r.mode}, total ${r.total})`);
    ctx.expect(r.heroicWindow, "player: Heroic Inspiration is still offered on that check");

    // 4. A Search by the GM (with something to spend, the window would open at the character's player).
    await gm(`await game.actors.get(args.actor).update({ "system.attributes.inspiration": false }); return true;`, s);
    r = await gm(PLAY, s);
    show("GM", r);
    ctx.expect(toGMs(r.card) && r.card.visible && r.card.content.includes(String(r.total)), `a Search by the GM: hidden too, readable by the GM (${r.total})`);
    ctx.expect(r.told.includes(r.nothing), `GM: « finds nothing », without the total (${JSON.stringify(r.told)})`);
  }
};
