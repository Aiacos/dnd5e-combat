/**
 * Guidance whose CAST does not happen must give nothing (journal §838 « Known limit », spec VIS-181, ROL-156). Fixed 2026-12-28:
 * the help is given only when `useLeft` (runtime/engine/suspended-uses.mjs) says that the cast went off.
 * Out of combat, on a temporary scene; the searcher's Perception has +5000 so that no total can be mistaken; the foe is out of reach.
 *  1. PLAYER, Search, their own Guidance inside antimagic:
 *     a. « Cancel » in the engine's window: no die;                         b. « Use anyway »: the die (opposite);
 *     c. no antimagic, but the caster's spells fail (100 %, a test item with Slow's rule): the d100 loses the spell, no die.
 *  2. PLAYER, Search, an ally's Guidance, the ally played by the GM: the GM grants it, then cancels the cast. No die, and the concentration
 *     the ally already held is not ended.
 *  3. GM, Search with a creature that has its own Guidance, inside antimagic, cancelled: no die.
 *  4. PLAYER, then GM: the « Aids » of dnd5e's check window, own Guidance inside antimagic, cancelled: the aid reads refused, no 1d4, and the
 *     roll buttons come back at once (not after the 10 seconds spent waiting for an effect that will not come).
 *  5. PLAYER, check window, an ally's Guidance and the GM answers « Refuse » (opposite): refused, no 1d4, the spell is not cast.
 *  6. PLAYER, the door of a neighbour that rolls for a search (`api.searchDie.ask`, Loot & Trade): the same own Guidance, cancelled: nothing.
 * Test actors, scene, settings and the world overlay are put back.
 */
import { CORE, SEARCH, CHECK, NEW_SCENE, gmSide } from "../lib/aid-cast.mjs";

const FAILS = "test-spells-always-fail";

/** Player: `api.searchDie.ask`, Guidance chosen, then the engine's « use anyway » window cancelled. */
const ASK = `
  const actor = game.actors.get(args.actor), seen = new Set();
  let chosen = 0, cancelled = 0;
  const watch = setInterval(() => { for ( const [id, app] of foundry.applications.instances ) {
    if ( seen.has(id) ) continue;
    const pick = [...(app.element?.querySelectorAll('button[data-action^="pick"]') ?? [])].find(b => b.textContent.includes(args.pick));
    const cancel = app.element?.querySelector('button[data-action="go"]') && app.element.querySelector('button[data-action="cancel"]');
    if ( pick ) { seen.add(id); chosen++; pick.click(); }
    else if ( cancel ) { seen.add(id); cancelled++; cancel.click(); }
  } }, 150);
  try { const die = await game.modules.get("${CORE}").api.searchDie.ask(actor); return { die, chosen, cancelled }; }
  finally { clearInterval(watch); }`;

export default {
  name: "Guidance not cast (cancelled inside antimagic, or lost) gives no 1d4: Search and check window, player and GM (spec VIS-181, ROL-156)",
  players: true,

  async run(ctx) {
    const s = {};
    const show = v => JSON.stringify(v);
    const { gm, asGM, answerWindows, windowsAnswered, put, drop, fixSettings, cleanUp } = gmSide(ctx, s);
    await fixSettings([["passivePerception", "off"], ["refusalMode", "window"], ["heroicInspiration", "off"]]);
    const { before } = await ctx.engine("overrideContent", { identifier: FAILS, entry: { spellFailure: { chance: 100 } } });
    ctx.restore(() => ctx.engine("overrideContent", { identifier: FAILS, entry: before }));

    Object.assign(s, await gm(`
      const owner = game.users.find(u => u.active && !u.isGM);
      if ( !owner || !game.packs.has("dnd-players-handbook.spells") ) return { missing: true };
      ${NEW_SCENE}
      const spell = await spellNamed("Guidance");
      const basics = game.modules.get("${CORE}").api.basics, prc = { skills: { prc: { bonuses: { check: "+5000" } } } };
      const create = async (name, type, { player=false, items=[] }={}) => {
        const a = await Actor.implementation.create({ name, type, ownership: { default: 0, ...(player ? { [owner.id]: 3 } : {}) }, system: prc, items });
        if ( !a.items.some(i => i.flags?.["${CORE}"]?.basicAction === "search") ) await a.createEmbeddedDocuments("Item", [basics.data("search")]);
        return a;
      };
      const pc = await create("Refused Guidance caster", "character", { player: true, items: [spell] });
      const lone = await create("Refused Guidance friend", "character", { player: true });
      const ally = await create("Refused Guidance ally", "character", { items: [spell] });
      const npc = await create("Refused Guidance creature", "npc", { items: [spell] });
      const foe = await create("Refused Guidance foe", "npc", { items: [{ name: "Test: spells always fail", type: "feat", system: { identifier: "${FAILS}" } }] });
      // Each caster is alone (over 25 feet from the others), but the friend and their ally: one Guidance offered in each window.
      const tokens = { pc: await place(pc, 200, 200, 1), lone: await place(lone, 1200, 200, 1), ally: await place(ally, 1300, 200, 1), npc: await place(npc, 200, 1200, -1) };
      await place(foe, 2200, 1300, 0);
      const search = a => a.items.find(i => i.flags?.["${CORE}"]?.basicAction === "search").id;
      const who = (a, token) => ({ actor: a.id, token, search: search(a) });
      return { previous, scene: scene.id, pc: who(pc, tokens.pc), lone: who(lone, tokens.lone), npc: who(npc, tokens.npc), ally: ally.id,
        all: [pc, lone, ally, npc, foe].map(a => a.id), fails: foe.items.find(i => i.system.identifier === "${FAILS}").uuid, spell: pc.items.find(i => i.type === "spell").name };`, { sceneName: "DAS refused Guidance (test)" }));
    if ( s.missing ) { ctx.log("no player connected, or no Player's Handbook: not applicable"); return; }
    ctx.restore(cleanUp);

    const ANTIMAGIC = { name: "Antimagic (test)", img: "icons/svg/aura.svg", statuses: ["antimagic"] };
    const gmCard = (actorId, since) => gm(`const m = game.messages.contents.findLast(m => (m.timestamp >= args.since) && m.rolls?.length && m.blind && (m.speaker?.actor === args.actorId));
      return m ? { formula: m.rolls[0].formula, total: m.rolls[0].total, text: (await m.renderHTML()).textContent.replace(/\\s+/g, " ") } : null;`, { actorId, since });
    const now = () => gm("return Date.now();");
    /** One Search; `run`: the player's client or the GM's. */
    const search = async (label, run, who, answer) => {
      const since = await now();
      const r = await run(SEARCH, { ...s, ...who, pick: s.spell, answer });
      const card = await gmCard(who.actor, since);
      ctx.log(`${label}: ${show({ r, card })}`);
      ctx.expect((r?.windows?.length === 1) && r.windows[0].includes(s.spell), `${label}: the search offers Guidance`);
      return { ...r, card };
    };
    const noDie = (label, r) => {
      ctx.expect(!!r.searched && !r.searched.die, `${label}: no die on the search (die ${show(r.searched?.die)}; roll read by the GM: ${r.card?.formula} = ${r.card?.total})`);
      ctx.expect(!r.effects?.includes("Perception Guidance"), `${label}: no Guidance effect left`);
    };

    let anti = await put(s.pc.actor, ANTIMAGIC);
    let r = await search("1a. player, own Guidance, antimagic, cancelled", ctx.asPlayer, s.pc, "cancel");
    ctx.expect((r.legality?.length === 1), `1a. the engine's window opened on the player's screen (${show(r.legality)})`);
    noDie("1a", r);

    r = await search("1b. the same, « Use anyway »", ctx.asPlayer, s.pc, "go");
    ctx.expect(r.searched?.die?.formula === "1d4", `1b. forced: the 1d4 counts (${show(r.searched)})`);
    await drop(s.pc.actor, anti);

    const failing = await put(s.pc.actor, { name: "Spells always fail (test)", img: "icons/svg/daze.svg", origin: s.fails });
    r = await search("1c. player, own Guidance, lost to a failure chance", ctx.asPlayer, s.pc, "cancel");
    const lost = await gm(`return game.messages.contents.slice(-8).some(m => (m.flags?.["${CORE}"]?.gate?.kind === "spellFailure") || JSON.stringify(m.flags?.["${CORE}"] ?? {}).includes("spellFailure"));`);
    ctx.expect(lost, "1c. the chat says that the spell failed");
    noDie("1c", r);
    await drop(s.pc.actor, failing);

    anti = await put(s.ally, ANTIMAGIC);
    await put(s.ally, { name: "Concentrating: another spell (test)", img: "icons/svg/statue.svg", statuses: ["concentrating"] });
    await answerWindows(["yes", "cancel"]);
    r = await search("2. player, an ally's Guidance granted by the GM, cast cancelled", ctx.asPlayer, s.lone, "cancel");
    let ally = await windowsAnswered(s.ally);
    ctx.expect((ally.texts.length === 2) && ally.texts[0].startsWith("yes") && ally.texts[1].startsWith("cancel"), `2. the GM granted it, then cancelled the cast (${show(ally.texts)})`);
    noDie("2", r);
    ctx.expect(ally.effects.includes("Concentrating: another spell (test)"), `2. a cast that did not happen ends no concentration (${show(ally.effects)})`);
    await drop(s.ally, anti);

    anti = await put(s.npc.actor, ANTIMAGIC);
    r = await search("3. GM, a creature's own Guidance, antimagic, cancelled", asGM, s.npc, "cancel");
    ctx.expect(r.gm && (r.legality?.length === 1), `3. the engine's window opened on the GM's screen (${show(r.legality)})`);
    noDie("3", r);

    await put(s.pc.actor, ANTIMAGIC);
    for ( const [label, run, who] of [["4. player", ctx.asPlayer, s.pc], ["4. GM", asGM, s.npc]] ) {
      const c = await run(CHECK, { ...s, ...who, answer: "cancel" });
      ctx.log(`${label}, check window: ${show(c)}`);
      if ( !ctx.expect(!c?.error && (c.legality.length === 1), `${label}: Guidance offered, its cast cancelled (${show(c)})`) ) continue;
      ctx.expect(!/d4/.test(c.formula ?? "d4"), `${label}: no 1d4 in the check (${c.formula})`);
      ctx.expect(c.status === "refused", `${label}: the aid reads refused (${c.status}: ${c.text})`);
      ctx.expect(c.waited < 3000, `${label}: the roll buttons come back at once (${c.waited} ms)`);
    }

    const asked = await ctx.asPlayer(ASK, { ...s, ...s.pc, pick: s.spell });
    ctx.log(`6. api.searchDie.ask: ${show(asked)}`);
    ctx.expect((asked?.cancelled === 1) && (asked.chosen === 1) && (asked.die === null), `6. a neighbour's search, cast cancelled: no die (${show(asked)})`);

    const allyBefore = (await windowsAnswered(s.ally)).effects;
    await answerWindows(["no"]);
    const c = await ctx.asPlayer(CHECK, { ...s, ...s.lone, answer: "cancel" });
    ally = await windowsAnswered(s.ally);
    ctx.log(`5. player, check window, the ally refuses: ${show({ c, ally })}`);
    ctx.expect(!c?.error && (ally.texts.length === 1) && (c.status === "refused") && !/d4/.test(c.formula ?? "d4") && !c.effects.length,
      `5. the ally's player refuses: refused, no 1d4, no effect (${show(c)})`);
    ctx.expect(show(ally.effects) === show(allyBefore), `5. the ally cast nothing (${show(ally.effects)})`);
  }
};
