/**
 * Guidance suspended by a Counterspell: its answer is awaited, in both directions (spec VIS-181, ROL-156). A suspended cast gives nothing back
 * to its caller at once: a cast that goes off in the end must not read as refused, a countered one must not read as given.
 * Out of combat, on a temporary scene. The Counterspell (Player's Handbook, at will) is accepted in the GM's reaction window; the caster's
 * Constitution save is forced with +5000 (the cast goes off) or -5000 (countered). Perception +5000: no total can be mistaken.
 *  1. PLAYER, Search, their own Guidance: countered, no die; held, the 1d4 counts.
 *  2. GM, Search with a creature that has its own Guidance, countered by a character's side: the same two.
 *  3. PLAYER, dnd5e's check window: countered, the aid reads refused and no 1d4; held, granted and the 1d4 is in the check.
 *  4. PLAYER, straight after a cast that went off: the next one is countered, the earlier answer is not read again.
 * Test actors, scene and settings are put back.
 */
import { CORE, SEARCH, CHECK, NEW_SCENE, gmSide } from "../lib/aid-cast.mjs";

export default {
  name: "Guidance and Counterspell: countered, no 1d4; held, the 1d4 — Search and check window, player and GM (spec VIS-181, ROL-156)",
  players: true,

  async run(ctx) {
    const s = {}, show = v => JSON.stringify(v);
    const { gm, asGM, answerWindows, windowsAnswered, fixSettings, cleanUp } = gmSide(ctx, s);
    await fixSettings([["passivePerception", "off"], ["refusalMode", "window"], ["heroicInspiration", "off"], ["combatWindowUnlimited", false], ["combatWindowSeconds", 10]]);
    Object.assign(s, await gm(`
      const owner = game.users.find(u => u.active && !u.isGM);
      if ( !owner || !game.packs.has("dnd-players-handbook.spells") ) return { missing: true };
      ${NEW_SCENE}
      const guidance = await spellNamed("Guidance"), counter = await spellNamed("Counterspell");
      const basics = game.modules.get("${CORE}").api.basics;
      const create = async (name, type, items, player=false) => {
        const a = await Actor.implementation.create({ name, type, ownership: { default: 0, ...(player ? { [owner.id]: 3 } : {}) },
          system: { skills: { prc: { bonuses: { check: "+5000" } } }, attributes: { hp: { value: 50, max: 50 } } }, items });
        if ( !a.items.some(i => i.flags?.["${CORE}"]?.basicAction === "search") ) await a.createEmbeddedDocuments("Item", [basics.data("search")]);
        return a;
      };
      const pc = await create("Countered Guidance caster", "character", [guidance], true);
      const npc = await create("Countered Guidance creature", "npc", [guidance]);
      const foe = await create("Countered Guidance foe", "npc", [counter]);
      const friend = await create("Countered Guidance friend", "character", [counter]);
      // Each caster has one enemy who knows Counterspell, 15 feet away; the two pairs are over 60 feet apart (they would counter each other).
      const tokens = { pc: await place(pc, 200, 200, 1), npc: await place(npc, 1900, 1200, -1) };
      await place(foe, 500, 200, -1); await place(friend, 2200, 1200, 1);
      const who = (a, token) => ({ actor: a.id, token, search: a.items.find(i => i.flags?.["${CORE}"]?.basicAction === "search").id });
      return { previous, scene: scene.id, pc: who(pc, tokens.pc), npc: who(npc, tokens.npc), all: [pc, npc, foe, friend].map(a => a.id),
        spell: pc.items.find(i => i.type === "spell").name };`, { sceneName: "DAS countered Guidance (test)" }));
    if ( s.missing ) { ctx.log("no player connected, or no Player's Handbook: not applicable"); return; }
    ctx.restore(cleanUp);

    /** The caster made to fail or to pass its save, without any effect left over. */
    const ready = (actorId, bonus) => gm(`const a = game.actors.get(args.actorId);
      await a.deleteEmbeddedDocuments("ActiveEffect", a.effects.map(e => e.id));
      await a.update({ "system.abilities.con.bonuses.save": args.bonus }); return true;`, { actorId, bonus });
    /** One attempt: the GM's reaction window accepted; what the caster's client saw, the Counterspell cards of the chat. */
    const attempt = async (label, run, script, who, held) => {
      await ready(who.actor, held ? "+5000" : "-5000");
      const since = await gm("return Date.now();");
      await answerWindows(["use0"]);
      const r = await run(script, { ...s, ...who, pick: s.spell, answer: "cancel" });
      const { texts } = await windowsAnswered(who.actor);
      const gates = await gm(`return game.messages.contents.filter(m => m.timestamp >= args.since).map(m => m.flags?.["${CORE}"]?.gate).filter(g => g?.kind === "counterspell").map(g => g.dissipated);`, { since });
      ctx.log(`${label}: ${show({ r, texts, gates })}`);
      ctx.expect((texts.length === 1) && (gates.length === 1) && (gates[0] === !held), `${label}: one Counterspell played, the spell ${held ? "goes off" : "is countered"} (${show({ texts, gates })})`);
      return r;
    };
    const search = async (label, run, who, held) => {
      const r = await attempt(label, run, SEARCH, who, held);
      ctx.expect(!!r?.searched && ((r.searched.die?.formula ?? null) === (held ? "1d4" : null)), `${label}: ${held ? "the 1d4 counts" : "no die"} on the search (${show(r?.searched ?? r)})`);
    };
    const check = async (label, who, held) => {
      const r = await attempt(label, ctx.asPlayer, CHECK, who, held);
      ctx.expect(r?.status === (held ? "granted" : "refused"), `${label}: the aid reads ${held ? "granted" : "refused"} (${r?.status}: ${r?.text ?? r?.error})`);
      ctx.expect(/d4/.test(r?.formula ?? "") === held, `${label}: ${held ? "the 1d4 is in the check" : "no 1d4 in the check"} (${r?.formula})`);
    };

    await search("1a. player, Search, countered", ctx.asPlayer, s.pc, false);
    await search("1b. player, Search, held", ctx.asPlayer, s.pc, true);
    await search("2a. GM, Search, countered", asGM, s.npc, false);
    await search("2b. GM, Search, held", asGM, s.npc, true);
    await check("3a. player, check window, countered", s.pc, false);
    await check("3b. player, check window, held", s.pc, true);
    await check("4. player, straight after it, countered", s.pc, false);
  }
};
