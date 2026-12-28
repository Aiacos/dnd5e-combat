/**
 * VIS-177 to VIS-182 (2026-12-27): « Search: add a die? ». A real PLAYER client uses the Search action, out of combat; its Perception has
 * +5000 so that a total cannot be mistaken, and the hidden enemy is out of reach of any roll: every search finds nothing.
 *  1. nothing to spend: no window;
 *  2. Heroic Inspiration, window closed: nothing spent, the roll of always;
 *  3. Heroic Inspiration chosen: spent, one d20 rolled again on the hidden roll, the numbers for the GMs only;
 *  4. a Bardic Inspiration die chosen: gone, its result in the total, read by the GMs, never by the player;
 *  5. an ally's Guidance (Player's Handbook), the ally played by the GM: asked there without naming a skill, granted: 1d4 more, neither effect
 *     nor concentration left; refused: the search goes on without a die, and the chat says so.
 * On a temporary scene with test actors, all deleted; the viewed scene and `passivePerception` restored.
 */
const CORE = "dnd5e-combat";

/** One Search by this client: the window (answered with the button whose text holds `args.pick`, or closed), the chat drawn, the total. */
const PLAY = `
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const until = async (test, ms) => { for ( const end = Date.now() + ms; !test() && (Date.now() < end); ) await wait(50); return !!test(); };
  await until(() => game.scenes.has(args.scene), 10000);
  if ( canvas.scene?.id !== args.scene ) await game.scenes.get(args.scene).view();
  await until(() => canvas.ready && (canvas.scene?.id === args.scene) && canvas.tokens.get(args.token), 10000);
  const actor = game.actors.get(args.actor), known = new Set(game.messages.keys()), plain = t => String(t).replace(/\\s+/g, " ").trim();
  canvas.tokens.get(args.token).control({ releaseOthers: true });
  const title = game.i18n.localize("DND5ECOMBAT.FouilleDe.Titre"), seen = new Set(), windows = [], hooks = [];
  let searched = null, rolledBefore = false;
  const on = (name, fn) => hooks.push([name, Hooks.on(name, fn)]);
  on("${CORE}.useIssues", ({ basicAction, reasons }) => { if ( basicAction === "search" ) reasons.length = 0; });
  on("${CORE}.beforeSearch", ({ waits }) => { waits.length = 0; });
  on("${CORE}.searched", d => { if ( d.actor.id === args.actor ) { searched = { total: d.total, die: d.die }; d.alsoFound.length = 0; } });
  const watch = setInterval(() => { for ( const [id, app] of foundry.applications.instances ) {
    if ( seen.has(id) || (app.options?.window?.title !== title) || !app.element?.querySelector("button[data-action]") ) continue;
    seen.add(id);
    rolledBefore ||= game.messages.some(m => !known.has(m.id) && m.rolls?.length);
    windows.push(plain(app.element.textContent));
    const button = args.pick ? [...app.element.querySelectorAll('button[data-action^="pick"]')].find(b => b.textContent.includes(args.pick)) : null;
    if ( button ) button.click(); else app.close();
  } }, 150);
  try {
    actor.items.get(args.search).use({}, { configure: false });
    await until(() => searched, 45000);
    await wait(2500);
    const cards = [];
    for ( const m of game.messages ) if ( !known.has(m.id) && m.visible && (m.type !== "usage") ) cards.push(plain((await m.renderHTML()).textContent));
    return { gm: game.user.isGM, windows, rolledBefore, cards, searched, inspiration: actor.system.attributes.inspiration, effects: actor.effects.map(e => e.name) };
  } finally { clearInterval(watch); for ( const [name, id] of hooks ) Hooks.off(name, id); }`;

export default {
  name: "Search — « add a die? »: one window before the hidden roll, spent, read by the GMs only (spec VIS-177 to VIS-182)",
  players: true,

  async run(ctx) {
    const s = {};
    const gm = async (code, extra) => {
      const r = await ctx.call("run-script", { code, args: { ...s, ...extra }, waitMs: 25000 });
      if ( r?.result === undefined ) throw new Error(`script: ${JSON.stringify(r).slice(0, 300)}`);
      return r.result;
    };
    const passive = await ctx.engine("setting", { key: "passivePerception", value: "off" });
    ctx.restore(() => ctx.engine("setting", { key: "passivePerception", value: passive.before }));
    Object.assign(s, await gm(`
      const owner = game.users.find(u => u.active && !u.isGM);
      if ( !owner ) return { missing: true };
      const previous = canvas.scene?.id ?? null;
      const scene = await Scene.create({ name: "DAS search, added die (test)", width: 2000, height: 1500, padding: 0, grid: { size: 100, distance: 5, units: "ft" },
        tokenVision: false, environment: { darknessLevel: 0, globalLight: { enabled: true } }, ownership: { default: 2 }, navigation: true });
      await scene.view();
      for ( let i = 0; i < 40 && ((canvas.scene?.id !== scene.id) || !canvas.ready); i++ ) await new Promise(r => setTimeout(r, 250));
      const create = data => Actor.implementation.create(data);
      const actor = await create({ name: "Added die searcher", type: "character", ownership: { default: 0, [owner.id]: 3 }, system: { skills: { prc: { bonuses: { check: "+5000" } } } } });
      if ( !actor.items.some(i => i.flags?.["${CORE}"]?.basicAction === "search") ) await actor.createEmbeddedDocuments("Item", [game.modules.get("${CORE}").api.basics.data("search")]);
      const bard = await create({ name: "Added die bard", type: "character", ownership: { default: 0 }, items: [{ name: "Bardic Inspiration", type: "feat", system: { identifier: "bardic-inspiration" } }] });
      const cleric = await create({ name: "Added die cleric", type: "character", ownership: { default: 0 } });
      const foe = await create({ name: "Added die foe", type: "npc" });
      const place = async (a, x, disposition) => (await scene.createEmbeddedDocuments("Token", [{ ...(await a.getTokenDocument({ x, y: 500 })).toObject(), actorLink: true, disposition }]))[0].id;
      const token = await place(actor, 600, 1);
      await place(cleric, 700, 1);
      await place(foe, 1200, -1);
      await foe.createEmbeddedDocuments("ActiveEffect", [{ name: "Hidden", img: "icons/svg/mystery-man.svg", flags: { "${CORE}": { hidden: { dc: 99999 } } } }]);
      const pack = game.packs.get("dnd-players-handbook.spells");
      const entry = pack && (await pack.getIndex()).find(e => [e.name, e.originalName].includes("Guidance"));
      const L = key => game.i18n.localize(key);
      return { previous, scene: scene.id, actor: actor.id, bard: bard.id, cleric: cleric.id, foeActor: foe.id, token, guidance: entry ? "Compendium.dnd-players-handbook.spells.Item." + entry._id : null,
        search: actor.items.find(i => i.flags?.["${CORE}"]?.basicAction === "search").id, skills: Object.values(CONFIG.DND5E.skills).map(k => k.label),
        heroic: L("DND5ECOMBAT.Heroique.Nom"), bardic: L("DND5ECOMBAT.Inspiration.Nom") };`));
    if ( s.missing ) { ctx.log("no player connected: not applicable"); return; }
    ctx.restore(() => gm(`
      clearInterval(globalThis.dasAddedDieWatch?.timer); delete globalThis.dasAddedDieWatch;
      if ( args.previous ) await game.scenes.get(args.previous)?.view();
      await game.scenes.get(args.scene)?.delete();
      await Actor.deleteDocuments([args.actor, args.bard, args.cleric, args.foeActor].filter(id => game.actors.has(id)));
      return true;`));

    const show = v => JSON.stringify(v);
    /** One search with `pick`, then the hidden roll's card on the GM's screen. */
    const play = async (label, pick=null) => {
      const since = await gm("return Date.now();");
      const r = await ctx.asPlayer(PLAY, { ...s, pick });
      const card = await gm(`const m = game.messages.contents.findLast(m => (m.timestamp >= args.since) && m.rolls?.length && (m.speaker?.actor === args.actor));
        return m ? { blind: m.blind, text: (await m.renderHTML()).textContent.replace(/\\s+/g, " "), total: m.rolls[0].total, dice: m.rolls[0].dice[0].results } : null;`, { since });
      ctx.log(`${label}: ${show({ r, card })}`);
      const screen = show([r.windows, r.cards]);
      ctx.expect(!r.gm && !/\d{4}/.test(screen) && !s.skills.some(k => screen.includes(k)), `${label}: neither total nor skill on the player's screen (${screen})`);
      ctx.expect(card?.blind && card.text.includes(String(r.searched?.total)) && (card.total === r.searched?.total), `${label}: one hidden roll, its total for the GMs (${r.searched?.total})`);
      ctx.expect(!r.rolledBefore, `${label}: nothing rolled before the window`);
      return { ...r, card: card ?? { text: "", dice: [] } };
    };

    let r = await play("1. nothing to spend");
    ctx.expect(!r.windows.length && !r.searched?.die, `1. no window (${show(r.windows)})`);

    await gm(`await game.actors.get(args.actor).update({ "system.attributes.inspiration": true }); return true;`);
    r = await play("2. closed");
    ctx.expect((r.windows.length === 1) && r.windows[0].includes(s.heroic) && !r.searched?.die && r.inspiration, `2. the window lists it, closed: kept (${show(r.windows)})`);

    r = await play("3. Heroic Inspiration", s.heroic);
    ctx.expect((r.searched?.die?.kind === "reroll") && !r.inspiration, `3. spent (${show(r.searched)})`);
    ctx.expect(r.card.text.includes(s.heroic) && r.card.text.includes(String(r.searched?.die?.before)) && (r.searched?.total >= r.searched?.die?.before), `3. the GMs read it, before and after (${r.card.text})`);
    ctx.expect((r.searched?.total === r.searched?.die?.before) === !r.card.dice.some(d => d.rerolled), `3. a better d20 replaces the first one, struck out (${show(r.card.dice)})`);

    await gm(`const item = game.actors.get(args.bard).items.contents.find(i => i.system.identifier === "bardic-inspiration");
      await game.actors.get(args.actor).createEmbeddedDocuments("ActiveEffect", [{ name: "Inspired by the bard", img: "icons/svg/sound.svg", origin: item.uuid }]); return true;`);
    r = await play("4. Bardic Inspiration", s.bardic);
    const die = r.searched?.die;
    ctx.expect((r.windows.length === 1) && (die?.kind === "die") && (die.total >= 1) && (die.total <= 6) && (r.searched.total - die.before === die.total), `4. one die, its result in the total (${show(r.searched)})`);
    ctx.expect(!r.effects.includes("Inspired by the bard") && r.cards.some(c => c.includes(s.bardic)), `4. the die is gone, the table is told so without its result (${show(r.cards)})`);
    ctx.expect(r.card.text.includes(s.bardic) && r.card.text.includes(`+${die?.total}`) && r.card.text.includes(String(die?.before)), `4. the GMs read the die and the total without it (${r.card.text})`);

    if ( !s.guidance ) { ctx.log("5. Player's Handbook missing: not applicable"); return; }
    s.spell = await gm(`const [item] = await game.actors.get(args.cleric).createEmbeddedDocuments("Item", [{ ...(await fromUuid(args.guidance)).toObject(), "system.method": "atwill" }]); return item.name;`);
    for ( const answer of ["yes", "no"] ) {
      await gm(`const known = new Set(foundry.applications.instances.keys()), texts = [];
        clearInterval(globalThis.dasAddedDieWatch?.timer);
        const timer = setInterval(() => { for ( const [id, app] of foundry.applications.instances ) {
          const button = known.has(id) ? null : app.element?.querySelector('button[data-action="${answer}"]');
          if ( button ) { known.add(id); texts.push(app.element.textContent.replace(/\\s+/g, " ")); button.click(); } } }, 200);
        globalThis.dasAddedDieWatch = { timer, texts }; return true;`);
      r = await play(`5. Guidance, ${answer}`, s.spell);
      const ally = await gm(`const w = globalThis.dasAddedDieWatch; clearInterval(w.timer); const a = game.actors.get(args.cleric);
        return { texts: w.texts, effects: a.effects.map(e => e.name), concentrating: a.statuses.has("concentrating") };`);
      ctx.expect((r.windows.length === 1) && r.windows[0].includes(s.spell) && (ally.texts.length === 1) && !s.skills.some(k => ally.texts[0].includes(k)), `5. ${answer}: the ally's player is asked, no skill named (${show(ally)})`);
      const d = r.searched?.die;
      if ( answer === "yes" ) ctx.expect((d?.formula === "1d4") && (d.total >= 1) && (d.total <= 4) && (r.searched.total - d.before === d.total), `5. granted: 1d4 in the total (${show(r.searched)})`);
      else ctx.expect(!d && r.cards.some(c => c.includes(s.spell)), `5. refused: no die, said in the chat (${show(r.cards)})`);
      ctx.expect(!r.effects.length && !ally.effects.length && !ally.concentrating, `5. ${answer}: neither effect nor concentration left (${show([r.effects, ally.effects])})`);
    }
  }
};
