/**
 * Issue #463, step 1: the question « is it willing? » goes to the TARGET's player, or to the GM (`players: true`, « Arène des sorts »).
 *  1. Polymorph on the Allié, owned by the player: the question opens at the player's client, not at the GM's; accepted: the save fails
 *     without a roll;
 *  2. the same, refused: the save is rolled;
 *  3. Levitate on the same target, accepted: another spell that shares the question;
 *  4. the player owns the CASTER and the Allié is an NPC: the GM is asked, the player is not;
 *  5. the Allié belongs to a player who is not connected: the GM is asked at once;
 *  6. its player leaves while the question is open: the GM is asked in turn.
 * A failed Polymorph also opens the list of creatures (`issue-463-form`): it is closed here, no form is taken.
 * Puts back: ownership, effects, concentration, Hit Points, lent spells, the user created for 5.
 */
import { ARENE_SORTS } from "../lib/stages.mjs";

const PHB = "Compendium.dnd-players-handbook.spells.Item.";
const PLAYER = "claude player";
const ABSENT = "consent absent player";
const pause = ms => new Promise(r => setTimeout(r, ms));

/** The consent window of the client that runs this, and its button clicked if asked (0: unwilling, 1: willing).
 * Its two buttons tell it from the GM's release notes, whose text may hold the same word. */
const WINDOW = `const w = [...foundry.applications.instances.values()].find(a => a.rendered && a.element?.querySelector('button[data-action="pick1"]')
    && /willing|consent/i.test(a.element?.querySelector(".window-content")?.textContent ?? ""));
  if ( !w ) return null;
  const text = w.element.querySelector(".window-content").textContent.replace(/\\s+/g, " ").trim().slice(0, 120);
  if ( args.pick !== null ) w.element.querySelector('button[data-action="pick' + args.pick + '"]')?.click();
  return text;`;

export default {
  name: "issue 463 — the target's player says whether it is willing, the GM for an NPC or an absent player",
  scene: ARENE_SORTS.name,
  players: true,

  async run(ctx) {
    const script = async (code, args={}) => (await ctx.call("run-script", { waitMs: 15000, args, code }))?.result;
    const { sceneId } = await ctx.scene();
    const [caster, ally] = [await ctx.token("Lanceur"), await ctx.token("Allié")];
    const hp = await ctx.hp(ally);
    ctx.restore(() => ctx.setHp(ally, hp));
    const polymorph = await ctx.ensureItem(caster, PHB + "phbsplPolymorph0", { system: { method: "atwill" } });
    const levitate = await ctx.ensureItem(caster, PHB + "phbsplLevitate00", { system: { method: "atwill" } });

    // Ownership: the exact maps are put back.
    const before = await script("return args.ids.map(id => [id, game.actors.get(id)._source.ownership]);", { ids: [caster.actorId, ally.actorId] });
    ctx.restore(() => script(`for ( const [id, o] of args.before ) await game.actors.get(id).update({ ownership: o }, { recursive: false, diff: false }); return true;`, { before }));
    const own = (actorId, userId) => script(`for ( const [id, o] of args.before )
      await game.actors.get(id).update({ ownership: { ...o, default: 0, ...(id === args.actorId ? { [args.userId]: 3 } : {}) } }, { recursive: false, diff: false }); return true;`,
    { before, actorId, userId });
    const userId = await script("return game.users.getName(args.name)?.id ?? null;", { name: PLAYER });
    if ( !ctx.expect(!!userId, `the player account « ${PLAYER} » exists`) ) return;
    ctx.restore(() => script(`await game.users.getName(args.name)?.delete(); return true;`, { name: ABSENT }));

    const known = await script("return canvas.tokens.get(args.t).actor.effects.map(e => e.id);", { t: ally.id });
    // The list opens just after the resolution, at the caster's player's or at the GM's: closed wherever it is.
    const CLOSE_LIST = `const all = [...foundry.applications.instances.values()].filter(a => a.rendered && a.constructor.name === "CompendiumBrowser");
      for ( const b of all ) await b.close(); return all.length;`;
    let playerHere = true;
    let listDue = false;
    let polymorphCast = false;
    const closeList = async () => {
      let closed = 0;
      for ( const stop = Date.now() + 8000; listDue && !closed && (Date.now() < stop); await pause(300) ) {
        closed = (await script(CLOSE_LIST)) || (playerHere ? await ctx.asPlayer(CLOSE_LIST) : 0);
      }
      listDue = false;
    };
    const clean = async () => {
      await closeList();
      await script(`await canvas.tokens.get(args.c).actor.endConcentration(); const a = canvas.tokens.get(args.t).actor;
        const ids = a.effects.filter(e => !args.known.includes(e.id)).map(e => e.id); if ( ids.length ) await a.deleteEmbeddedDocuments("ActiveEffect", ids); return true;`,
      { c: caster.id, t: ally.id, known });
      await pause(800);
    };
    ctx.restore(clean);

    const atGM = (pick=null) => script(WINDOW, { pick });
    const atPlayer = (pick=null) => ctx.asPlayer(WINDOW, { pick });
    /** Casts on the Allié and waits for the question on `side`; notes whether the other side saw one. */
    const cast = async (itemId, side, other) => {
      await clean();
      polymorphCast = itemId === polymorph;
      const using = ctx.use({ tokenId: caster.id, itemId, activityType: "save", targetTokenIds: [ally.id], consume: false });
      let text = null;
      let elsewhere = null;
      for ( const stop = Date.now() + 15000; !text && (Date.now() < stop); await pause(300) ) { text = await side(); elsewhere ??= other ? await other() : null; }
      if ( other ) elsewhere ??= await other();
      return { using, text, elsewhere };
    };
    const saveOf = async using => {
      const used = await using;
      const done = used?.usageMessageId ? await ctx.settle(used.usageMessageId, { timeoutMs: 45000 }).catch(() => null) : null;
      const save = done?.targets?.find(t => t.name === ally.name)?.save ?? null;
      listDue = polymorphCast && (save?.success === false);
      return save;
    };
    const failed = save => (save?.auto === "willing") && (save.success === false) && !Number.isFinite(save.total);
    const rolled = save => !!save && !save.auto && Number.isFinite(save.total);

    // The player's client owns the Allié.
    await own(ally.actorId, userId);
    let who = null;
    for ( let i = 0; (i < 12) && !who?.owner; i++, await pause(1000) ) {
      who = await ctx.asPlayer(`const s = game.scenes.get(args.scene); if ( canvas.scene?.id !== s.id ) { await s.view(); await new Promise(r => setTimeout(r, 4000)); }
        return { gm: game.user.isGM, owner: !!canvas.tokens.get(args.t)?.actor?.isOwner, caster: !!canvas.tokens.get(args.c)?.actor?.isOwner };`,
      { scene: sceneId, t: ally.id, c: caster.id });
    }
    if ( !ctx.expect(!who.gm && who.owner && !who.caster, `a player client that owns the target and not the caster (${JSON.stringify(who)})`) ) return;

    for ( const [n, itemId, pick, label] of [[1, polymorph, 1, "Polymorph accepted"], [2, polymorph, 0, "Polymorph refused"], [3, levitate, 1, "Levitate accepted"]] ) {
      const q = await cast(itemId, atPlayer, atGM);
      ctx.expect(!!q.text, `${n}. ${label}: the target's player is asked (${q.text})`);
      ctx.expect(!q.elsewhere, `${n}. ${label}: the GM is not (${q.elsewhere})`);
      await atPlayer(pick);
      const save = await saveOf(q.using);
      ctx.expect(pick ? failed(save) : rolled(save), `${n}. ${label}: ${pick ? "the save fails without a roll" : "the save is rolled"} (${JSON.stringify(save)})`);
    }

    // 4. The player's character casts on an NPC.
    await own(caster.actorId, userId);
    await pause(1500);
    let q = await cast(polymorph, atGM, atPlayer);
    ctx.expect(!!q.text && !q.elsewhere, `4. an NPC target: the GM is asked, the caster's player is not (GM: ${q.text}; player: ${q.elsewhere})`);
    await atGM(1);
    let save = await saveOf(q.using);
    ctx.expect(failed(save), `4. accepted by the GM: the save fails without a roll (${JSON.stringify(save)})`);

    // 5. The target's player is not connected.
    const absent = await script("const u = await User.implementation.create({ name: args.name, role: 1 }); return u.id;", { name: ABSENT });
    await own(ally.actorId, absent);
    q = await cast(polymorph, atGM, atPlayer);
    ctx.expect(!!q.text && !q.elsewhere, `5. an absent player: the GM is asked (GM: ${q.text}; other player: ${q.elsewhere})`);
    await atGM(0);
    save = await saveOf(q.using);
    ctx.expect(rolled(save), `5. refused by the GM: the save is rolled (${JSON.stringify(save)})`);

    // 6. The player leaves with the question open. Last: this client is gone afterwards.
    await own(ally.actorId, userId);
    await pause(1500);
    q = await cast(polymorph, atPlayer);
    ctx.expect(!!q.text, `6. the target's player is asked (${q.text})`);
    await ctx.asPlayer("setTimeout(() => game.socket.disconnect(), 50); return true;").catch(() => null);
    playerHere = false;
    let taken = null;
    for ( const stop = Date.now() + 15000; !taken && (Date.now() < stop); await pause(300) ) taken = await atGM(1);
    ctx.expect(!!taken, `6. the player gone, the GM is asked (${taken})`);
    save = await saveOf(q.using);
    ctx.expect(failed(save), `6. accepted by the GM: the save fails without a roll (${JSON.stringify(save)})`);

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM's console${errors.length ? `: ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
