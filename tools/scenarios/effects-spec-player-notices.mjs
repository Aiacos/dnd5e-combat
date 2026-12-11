/**
 * Effects spec (prive/specs/EFFECTS.md), what the whole table sees, read on a real player client (« claude player », `players: true`),
 * owner of the Magicien and the Paladin of the Arène de test. The GM's console runs the engine.
 *  1. EFF-121: an effect that deafens the Magicien, created then deleted by the GM — on the PLAYER's canvas, "+(name)" floats, then the
 *     name struck through; opposites on the player's canvas: an effect created suspended, or one that changes nothing, floats nothing.
 *  2. EFF-73 (§456): Mark of Sacrifice (Ravenloft) lent to the Magicien, then removed from its sheet — the effect is left on it, a
 *     public chat card says so (seen by the player), and the table notice "… removed: …" reaches the player's client.
 *  3. EFF-74 (§458): Tome of Understanding (Dungeon Master's Guide) at 47 hours read, the Magicien reads the last hour — the effect,
 *     one public card, the notice "… completed: …" on the player's client; one more update of the uses: no second card.
 *  4. EFF-116 (§289): Living Shadow (Ravenloft) on the Paladin, its effect removed while the Paladin stands — the table is drawn, the
 *     card public (the GM's message mode set to public), the notice reaches the player; opposite: removed at 0 Hit Points, nothing.
 * Put back: the settings (both clients), the effects, the lent items, Hit Points and statuses, the recorders.
 */
const MODULE_ID = "dnd5e-combat";
const MARK = "Compendium.dnd-ravenloft-horrors-within.items.Item.rhwMarkofSacriXa";
const MARK_EFFECT = "Mark of Sacrifice (Removed)";
const TOME = { uuid: "Compendium.dnd-dungeon-masters-guide.equipment.Item.dmgTomeOfUnderst", read: "5cPQGohyjYHSemQF", effect: "Understanding" };
const SHADOW = "Compendium.dnd-ravenloft-horrors-within.options.Item.rhwLivingShadow2";
const SHADOW_EFFECT = "MmYLSlBTwu1FC8UR";
const TAG = "das-spec-player-notices";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

/** On the player's client: every float of the engine (box name = kind) and every table notice received. */
const RECORD = `
  window.__dasSpecFloats?.stop?.();
  if ( window.__dasNoticeHook ) Hooks.off("${MODULE_ID}.notice", window.__dasNoticeHook);
  const seen = new Set();
  const list = [];
  const notices = [];
  const scan = () => {
    for ( const layer of canvas.interface?.children ?? [] ) {
      for ( const box of layer.children ?? [] ) {
        if ( !["effectOn", "effectOff", "ended"].includes(box.name) || seen.has(box) ) continue;
        seen.add(box);
        const text = box.children.find(c => typeof c.text === "string")?.text ?? "";
        list.push({ kind: box.name, text, struck: box.children.some(c => c instanceof PIXI.Graphics), at: Date.now() });
      }
    }
  };
  const timer = setInterval(scan, 40);
  window.__dasNoticeHook = Hooks.on("${MODULE_ID}.notice", d => notices.push({ token: d?.token, text: String(d?.text ?? ""), kind: d?.kind, at: Date.now() }));
  window.__dasSpecFloats = { list, notices, stop: () => clearInterval(timer) };
  return true;`;
const UNRECORD = `window.__dasSpecFloats?.stop?.(); delete window.__dasSpecFloats;
  if ( window.__dasNoticeHook ) Hooks.off("${MODULE_ID}.notice", window.__dasNoticeHook); delete window.__dasNoticeHook; return true;`;

export default {
  name: "effects spec — the player's client sees the effect floats, the table notices and the public cards (left effects, uses spent, a table drawn)",
  players: true,

  async run(ctx) {
    const { tokens, sceneId } = await ctx.scene();
    if ( !["Magicien", "Paladin"].every(n => tokens.some(t => t.name === n)) ) { ctx.log("Magicien, Paladin required: not applicable"); return; }
    const mage = await ctx.token("Magicien");
    const pal = await ctx.token("Paladin");
    const gm = async (code, args={}) => (await ctx.call("run-script", { code, args }))?.result;
    const who = await ctx.asPlayer(`
      if ( canvas.scene?.id !== args.scene ) { await game.scenes.get(args.scene)?.view(); for ( let i = 0; (i < 40) && !canvas.ready; i++ ) await new Promise(r => setTimeout(r, 250)); }
      const own = id => !!game.actors.get(id)?.isOwner;
      return { gm: game.user.isGM, scene: canvas.scene?.id === args.scene, mage: own(args.m) && !!canvas.tokens.get(args.mt)?.visible,
        pal: own(args.p) && !!canvas.tokens.get(args.pt)?.visible, feedback: game.settings.get("${MODULE_ID}", "feedbackText") };`,
    { scene: sceneId, m: mage.actorId, mt: mage.id, p: pal.actorId, pt: pal.id });
    if ( !ctx.expect(!who.gm && who.scene && who.mage && who.pal, `a player client on this scene that owns and sees the Magicien and the Paladin (${JSON.stringify(who)})`) ) return;
    if ( who.feedback !== true ) {
      await ctx.asPlayer(`await game.settings.set("${MODULE_ID}", "feedbackText", true); return true;`);
      ctx.restore(() => ctx.asPlayer(`await game.settings.set("${MODULE_ID}", "feedbackText", ${JSON.stringify(who.feedback)}); return true;`).catch(() => {}));
    }
    for ( const [key, value] of [["floatSystem", true], ["feedbackText", true], ["floatTheme", {}]] ) {
      const was = await ctx.engine("setting", { key, value });
      ctx.restore(() => ctx.engine("setting", { key, value: was.before }));
    }
    await ctx.asPlayer(RECORD);
    ctx.restore(() => ctx.asPlayer(UNRECORD).catch(() => {}));
    const clientNow = () => ctx.asPlayer("return Date.now();");
    const seenSince = async from => { await pause(1500); const r = (await ctx.asPlayer("return window.__dasSpecFloats ?? null;")) ?? {};
      return { floats: (r.list ?? []).filter(f => f.at >= from), notices: (r.notices ?? []).filter(n => n.at >= from) }; };
    const playerSees = id => ctx.asPlayer("const m = game.messages.get(args.id); return m ? m.visible : null;", { id });
    const packs = JSON.stringify((await ctx.call("list-compendiums", {}).catch(() => null)) ?? "");

    // 1. EFF-121.
    ctx.restore(() => gm(`const a = canvas.tokens.get(args.t)?.actor; const ids = a?.effects.filter(e => e.getFlag("world", args.tag)).map(e => e.id) ?? [];
      if ( ids.length ) await a.deleteEmbeddedDocuments("ActiveEffect", ids); return ids.length;`, { t: mage.id, tag: TAG }));
    let t0 = await clientNow();
    const [deaf] = await gm(`const docs = await canvas.tokens.get(args.t).actor.createEmbeddedDocuments("ActiveEffect", [{ name: "Spec notice",
      img: "icons/svg/sound-off.svg", statuses: ["deafened"], flags: { world: { [args.tag]: true } } }]); return docs.map(d => d.id);`, { t: mage.id, tag: TAG });
    let s = await seenSince(t0);
    ctx.expect(s.floats.some(x => (x.kind === "effectOn") && (x.text === "+(Spec notice)") && !x.struck), `player's client: « +(Spec notice) » floats when placed (${JSON.stringify(s.floats)})`);
    t0 = await clientNow();
    await gm(`await canvas.tokens.get(args.t).actor.deleteEmbeddedDocuments("ActiveEffect", [args.id]); return true;`, { t: mage.id, id: deaf });
    s = await seenSince(t0);
    ctx.expect(s.floats.some(x => (x.kind === "effectOff") && (x.text === "Spec notice") && x.struck), `player's client: the name floats struck through when removed (${JSON.stringify(s.floats)})`);
    t0 = await clientNow();
    await gm(`await canvas.tokens.get(args.t).actor.createEmbeddedDocuments("ActiveEffect", [
      { name: "Spec suspended", img: "icons/svg/aura.svg", statuses: ["deafened"], disabled: true, flags: { world: { [args.tag]: true } } },
      { name: "Spec nothing", img: "icons/svg/aura.svg", flags: { world: { [args.tag]: true } } }]); return true;`, { t: mage.id, tag: TAG });
    s = await seenSince(t0);
    ctx.expect(!s.floats.some(x => /Spec suspended|Spec nothing/.test(x.text)), `player's client, opposite: suspended or changing nothing, nothing floats (${JSON.stringify(s.floats)})`);

    // 2. EFF-73.
    if ( packs.includes("dnd-ravenloft-horrors-within.items") ) {
      ctx.restore(() => ctx.removeEffectsNamed(mage, /^Mark of Sacrifice/));
      const markId = await ctx.ensureItem(mage, MARK);
      const markName = ((await ctx.call("get-actor", { actorId: mage.actorId })).items ?? []).find(i => i._id === markId)?.name ?? "";
      const since = await ctx.lastMessageId();
      t0 = await clientNow();
      await ctx.call("remove-embedded-item", { documentType: "Actor", id: mage.actorId, itemId: markId });
      let left = null;
      for ( let i = 0; (i < 30) && !left; i++ ) { await pause(300); left = (await ctx.effects(mage)).find(e => e.name === MARK_EFFECT) ?? null; }
      ctx.expect(!!left, "Mark of Sacrifice removed: its effect is left on the Magicien");
      await pause(1000);
      const card = (await ctx.messagesSince(since)).find(m => (m.text ?? "").includes(markName) && (m.text ?? "").includes(MARK_EFFECT));
      ctx.expect(!!card && !card.whisper, `a public chat card says so (« ${card?.text ?? "none"} »)`);
      if ( card ) ctx.expect((await playerSees(card.id)) === true, "the player sees that card");
      s = await seenSince(t0);
      ctx.expect(s.notices.some(n => (n.token ?? "").endsWith(`Token.${mage.id}`) && (n.kind === "loss") && n.text.includes(MARK_EFFECT)),
        `the table notice reaches the player's client (${JSON.stringify(s.notices)})`);
    } else ctx.log("Ravenloft absent: part 2 not applicable");

    // 3. EFF-74.
    if ( packs.includes("dnd-dungeon-masters-guide.equipment") ) {
      const before = new Set((await ctx.effects(mage)).map(e => e._id));
      ctx.restore(async () => {
        for ( const e of (await ctx.effects(mage)).filter(e => !before.has(e._id) && e.flags?.[MODULE_ID]?.usesSpent) ) {
          await ctx.call("remove-embedded-effect", { documentType: "Actor", id: mage.actorId, effectId: e._id }).catch(() => {});
        }
      });
      const itemId = await ctx.ensureItem(mage, TOME.uuid);
      const tomeName = ((await ctx.call("get-actor", { actorId: mage.actorId })).items ?? []).find(i => i._id === itemId)?.name ?? "";
      await ctx.call("upsert-actor-item", { actorId: mage.actorId, itemData: { "system.uses.spent": 47 }, match: { path: "_id", value: itemId } });
      await pause(800);
      const since = await ctx.lastMessageId();
      t0 = await clientNow();
      await ctx.use({ tokenId: mage.id, itemId, activityId: TOME.read, consume: true });
      let got = [];
      for ( let i = 0; (i < 25) && !got.length; i++ ) { await pause(300); got = (await ctx.effects(mage)).filter(e => e.flags?.[MODULE_ID]?.usesSpent && (e.name === TOME.effect)); }
      ctx.expect(got.length === 1, `the 48th hour read: « ${TOME.effect} » placed once`);
      await pause(1000);
      const cards = (await ctx.messagesSince(since)).filter(m => (m.type !== "usage") && (m.text ?? "").includes(tomeName) && (m.text ?? "").includes(TOME.effect));
      ctx.expect((cards.length === 1) && !cards[0].whisper, `one public card (${cards.map(m => m.text).join(" | ") || "none"})`);
      if ( cards[0] ) ctx.expect((await playerSees(cards[0].id)) === true, "the player sees that card");
      s = await seenSince(t0);
      ctx.expect(s.notices.some(n => (n.kind === "gain") && n.text.includes(TOME.effect)), `the table notice reaches the player's client (${JSON.stringify(s.notices)})`);
      const since2 = await ctx.lastMessageId();
      await ctx.call("upsert-actor-item", { actorId: mage.actorId, itemData: { "system.uses.spent": 47 }, match: { path: "_id", value: itemId } });
      await pause(500);
      await ctx.call("upsert-actor-item", { actorId: mage.actorId, itemData: { "system.uses.spent": 48 }, match: { path: "_id", value: itemId } });
      await pause(2000);
      const again = (await ctx.messagesSince(since2)).filter(m => (m.text ?? "").includes(TOME.effect));
      const still = (await ctx.effects(mage)).filter(e => e.flags?.[MODULE_ID]?.usesSpent && (e.name === TOME.effect));
      ctx.expect(!again.length && (still.length === 1), `spent again: no second card, still one effect (${again.length} card, ${still.length} effect)`);
    } else ctx.log("Dungeon Master's Guide absent: part 3 not applicable");

    // 4. EFF-116.
    if ( !packs.includes("dnd-ravenloft-horrors-within.options") ) { ctx.log("Ravenloft absent: part 4 not applicable"); return; }
    const mode0 = await gm(`const m = game.settings.get("core", "messageMode"); await game.settings.set("core", "messageMode", "public"); return m;`);
    ctx.restore(() => gm(`await game.settings.set("core", "messageMode", args.m); return true;`, { m: mode0 }));
    const hp0 = await ctx.hp(pal);
    ctx.restore(async () => {
      for ( const st of ["unconscious", "prone", "dead"] ) { await ctx.removeStatusEffects(pal, st); await ctx.call("set-status", { tokenId: pal.id, statusId: st, active: false }).catch(() => {}); }
      await ctx.setHp(pal, hp0);
    });
    const { data } = await ctx.call("get-compendium-entry", { uuid: SHADOW });
    const { _id, folder, ownership, _stats, ...itemData } = data;
    const lent = await ctx.call("upsert-actor-item", { actorId: pal.actorId, itemData, match: { path: "name", value: itemData.name } });
    const shadowId = lent.itemId ?? lent.id;
    ctx.restore(() => ctx.call("remove-embedded-item", { documentType: "Actor", id: pal.actorId, itemId: shadowId }).catch(() => {}));
    const WILL = /Ominous Will|Volonté funeste/i;
    ctx.restore(() => ctx.removeEffectsNamed(pal, WILL));
    const drawnSince = async since => (await ctx.messagesSince(since)).filter(m => m.flags?.core?.RollTable || /Shadow.s Will|Volonté de l.ombre/i.test(`${m.flavor ?? ""} ${m.text ?? ""}`));
    const endShadow = async () => {
      const placed = await ctx.engine("placeItemEffect", { tokenId: pal.id, casterId: pal.id, itemId: shadowId, effectId: SHADOW_EFFECT });
      await pause(800);
      const since = await ctx.lastMessageId();
      const from = await clientNow();
      await ctx.call("remove-embedded-effect", { documentType: "Actor", id: pal.actorId, effectId: placed.effectId });
      let drawn = [];
      for ( const stop = Date.now() + 8000; !drawn.length && (Date.now() < stop); await pause(600) ) drawn = await drawnSince(since);
      return { drawn, seen: await seenSince(from) };
    };
    const up = await endShadow();
    ctx.expect(up.drawn.length > 0, `the Paladin standing, its effect removed: the table is drawn (${up.drawn.map(m => m.flavor ?? m.text).join(" | ") || "nothing"})`);
    if ( up.drawn[0] ) ctx.expect((await playerSees(up.drawn[0].id)) === true, "the player sees the table's card");
    ctx.expect(up.seen.notices.some(n => (n.token ?? "").endsWith(`Token.${pal.id}`) && /Table|Shadow|ombre/i.test(n.text)), `the table notice reaches the player's client (${JSON.stringify(up.seen.notices)})`);
    await ctx.setHp(pal, 0);
    await pause(1500);
    const down = await endShadow();
    ctx.expect(!down.drawn.length, `opposite: at 0 Hit Points, its effect removed, no table is drawn (${down.drawn.length})`);
    ctx.expect(!down.seen.notices.some(n => /Table|Shadow|ombre/i.test(n.text)), "opposite: no table notice on the player's client");
  }
};
