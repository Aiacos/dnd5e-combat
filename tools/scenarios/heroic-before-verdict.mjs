/**
 * Heroic Inspiration on a check the engine rolls AND judges itself (journal §282, spec ROL-190; reported on Discord by Vaen on
 * 2026-12-28): nothing proceeds until the window is answered, and the die that is kept decides.
 * « Arène de test »; the player « claude player » owns the Magicien.
 *  1. PLAYER — the Magicien reads a Hold Monster scroll (level 5, above their slots: a check against DC 15) at the Zombi:
 *     a. failed, rerolled into a success: the scroll is still there while the window is open, then the spell goes through;
 *     b. failed, « Keep the roll »: the spell vanishes from the scroll, and the Inspiration is not spent;
 *     c. opposite: a success rerolled into a failure: the spell vanishes (the new roll must be used).
 *  2. Dispel Magic's own check, rolled on the GM's client, the question on the player's: against a level 4 Bless (DC 14), a failure
 *     rerolled into a success ends it, and the card comes after the answer.
 *  3. PLAYER, then GM (a character nobody plays): the Hide check (DC 15) — the verdict waits for the window, a failure rerolled into a
 *     success hides, a failure kept does not. A character without Heroic Inspiration is judged at once.
 * The d20s are forced on the client that rolls. Items, effects, Inspiration, settings and the test actor are put back.
 */
const CORE = "dnd5e-combat";
const PHB = "Compendium.dnd-players-handbook.spells.Item.";
const HOLD_MS = 2000;
const pause = ms => new Promise(r => setTimeout(r, ms));
const show = v => JSON.stringify(v);

/** On one client: forces the next d20s, notes the Heroic Inspiration window, leaves it open for a while, then answers it. */
const WATCH = `
  const job = window.__dasLate = { window: null, during: null, lines: [], engine: [], done: false };
  const uniform = f => 1 - ((f - 0.5) / 20);
  const faces = [...args.faces];
  const dice = CONFIG.Dice.randomUniform, write = console.log;
  if ( faces.length ) CONFIG.Dice.randomUniform = () => { const f = faces.shift(); if ( !faces.length ) CONFIG.Dice.randomUniform = dice; return uniform(f); };
  console.log = (...a) => { const t = a.map(String).join(" "); if ( /dnd5e-combat/.test(t) ) job.engine.push(t.slice(0, 160)); if ( / reads |hide: /.test(t) ) job.lines.push({ at: Date.now(), text: t }); return write.apply(console, a); };
  const seen = new Set(foundry.applications.instances.keys());
  const timer = setInterval(() => { for ( const [id, app] of foundry.applications.instances ) {
    // A spell with several activities: the first one, as the player would click it.
    if ( !seen.has(id) && app.rendered && (app.constructor.name === "ActivityChoiceDialog") ) { seen.add(id); app.element.querySelector("button[data-activity-id], button[data-action]")?.click(); }
    if ( seen.has(id) || !app.rendered || !app.element?.classList.contains("dnd5e-combat-heroic") ) continue;
    seen.add(id);
    job.window = { at: Date.now(), text: app.element.textContent.replace(/\\s+/g, " ").trim() };
    setTimeout(() => {
      job.during = { lines: job.lines.length, items: args.item ? !!game.actors.get(args.actor)?.items.has(args.item) : null };
      job.answered = Date.now();
      app.element.querySelector('button[data-action="' + args.answer + '"]')?.click();
    }, ${HOLD_MS});
  } }, 100);
  job.stop = () => { clearInterval(timer); console.log = write; CONFIG.Dice.randomUniform = dice; };
`;

/** What the client saw, once \`job.done\` (or after a while); its watcher is taken off. */
const READ = `const job = window.__dasLate; if ( !job || (!job.done && !args.force) ) return null;
  job.stop?.(); delete window.__dasLate; return { window: job.window, during: job.during, answered: job.answered ?? null, lines: job.lines, result: job.result ?? null, error: job.error ?? null, engine: job.engine,
    open: [...foundry.applications.instances.values()].filter(a => a.rendered && /Dialog/.test(a.constructor.name)).map(a => a.constructor.name + ": " + a.title) };`;

const READ_SCROLL = `${WATCH}
  const item = game.actors.get(args.actor).items.get(args.item);
  canvas.tokens.get(args.target).setTarget(true, { releaseOthers: true });
  const activity = item.system.activities.find(a => a.type === "cast");
  activity.use({ "${CORE}": { confirmed: true, autoReact: "none" } }, { configure: false }, {}).catch(e => { job.error = e.message; });
  const over = Date.now() + 10000;
  const end = setInterval(() => { if ( job.lines.length && (!job.window || job.answered) || (Date.now() > over) ) {
    clearInterval(end); setTimeout(() => { job.done = true; }, 2500);
  } }, 200);
  return true;`;

const HIDE = `${WATCH}
  const token = canvas.scene.tokens.get(args.token);
  const { attemptHide } = await import(new URL("modules/${CORE}/scripts/runtime/vision/hide.mjs", location.origin + foundry.utils.getRoute("/")).href);
  attemptHide(token.actor, token).then(r => { job.result = { ...r, at: Date.now() }; }, e => { job.error = e.message; })
    .finally(() => setTimeout(() => { job.done = true; }, job.window ? 500 : 2500));
  return true;`;

export default {
  name: "Heroic Inspiration before the verdict: reading a scroll, Dispel Magic's check, Hide (player and GM)",
  players: true,

  async run(ctx) {
    const { tokens } = await ctx.scene();
    const need = ["Magicien", "Guerrier", "Clerc", "Zombi"];
    if ( need.some(n => !tokens.some(t => t.name === n)) ) { ctx.log(`${need.join(", ")} required: not applicable`); return; }
    const [mage, fighter, cleric, zombi] = await Promise.all(need.map(n => ctx.token(n)));
    const gm = async (code, args={}) => {
      const r = await ctx.call("run-script", { code, args, waitMs: 25000 });
      if ( r?.result === undefined ) throw new Error(`script: ${show(r).slice(0, 300)}`);
      return r.result;
    };
    const player = (code, args={}) => ctx.asPlayer(code, args);
    const who = await player(`return { gm: game.user.isGM, owner: !!game.actors.get(args.actor)?.isOwner };`, { actor: mage.actorId });
    if ( !ctx.expect(!who.gm && who.owner, `a player client that owns the Magicien (${show(who)})`) ) return;
    await player(`if ( canvas.scene?.id !== args.scene ) await game.scenes.get(args.scene).view(); return true;`, { scene: (await ctx.scene()).sceneId });

    // --- Settings, Inspiration, cleaning ---
    for ( const [key, value] of [["heroicInspiration", "on"], ["combatWindowSeconds", 20], ["combatWindowUnlimited", false], ["stealthRules", "2024"]] ) {
      const r = await ctx.engine("setting", { key, value });
      ctx.restore(() => ctx.engine("setting", { key, value: r.before }));
    }
    const mode = await player(`const b = game.settings.get("${CORE}", "heroicInspiration"); await game.settings.set("${CORE}", "heroicInspiration", "on"); return b;`);
    ctx.restorePlayer(`window.__dasLate?.stop?.(); delete window.__dasLate; await game.settings.set("${CORE}", "heroicInspiration", args.mode); return true;`, { mode });
    ctx.restore(() => gm(`window.__dasLate?.stop?.(); delete window.__dasLate; return true;`));
    const inspire = (actor, on) => gm(`await game.actors.get(args.actor).update({ "system.attributes.inspiration": args.on }); return true;`, { actor, on });
    const inspired = actor => gm(`return !!game.actors.get(args.actor).system.attributes.inspiration;`, { actor });
    const was = await inspired(mage.actorId);
    ctx.restore(() => inspire(mage.actorId, was));
    ctx.restore(async () => { await ctx.removeEffectsFrom(zombi, "hold-monster"); await ctx.removeStatusEffects(mage, "concentrating"); });
    const collect = async (on, ms=30000) => {
      for ( const stop = Date.now() + ms; Date.now() < stop; await pause(500) ) { const r = await on(READ); if ( r ) return r; }
      return on(READ, { force: true });
    };
    const part = async (label, fn) => { try { await fn(label); } catch(err) { ctx.expect(false, `${label}: ${err.message}`); } };

    // --- 1. Reading a scroll, on the player's client ---
    const scroll = async (label, { faces, answer, through }) => {
      await inspire(mage.actorId, true);
      const { itemId } = await ctx.engine("makeScroll", { tokenId: mage.id, spellUuid: `${PHB}phbsplHoldMonste`, quantity: 1 });
      ctx.restore(() => ctx.call("remove-embedded-item", { documentType: "Actor", id: mage.actorId, itemId }).catch(() => {}));
      const reading = await ctx.engine("scrollReading", { tokenId: mage.id, itemId });
      ctx.expect(/"check"/.test(show(reading)), `${label}: this scroll asks for a check (${show(reading)})`);
      await pause(700);
      await player(READ_SCROLL, { actor: mage.actorId, item: itemId, target: zombi.id, faces, answer });
      const r = await collect(player);
      ctx.log(`${label}: ${show(r)}`);
      ctx.expect(!!r?.window, `${label}: the Heroic Inspiration window opens on the player's page`);
      ctx.expect((r?.during?.lines === 0) && (r?.during?.items === true), `${label}: nothing is judged while the window is open, the scroll is still there (${show(r?.during)})`);
      const line = r?.lines?.[0]?.text ?? "";
      ctx.expect((through ? /goes through/ : /vanishes/).test(line), `${label}: ${through ? "the spell goes through" : "the spell vanishes from the scroll"} (${line})`);
      ctx.expect((await inspired(mage.actorId)) === (answer === "pick0"), `${label}: Inspiration ${answer === "pick0" ? "kept" : "spent"}`);
      await pause(1500);
      await ctx.removeEffectsFrom(zombi, "hold-monster");
      await ctx.removeStatusEffects(mage, "concentrating");
    };
    await part("1a. scroll, 2 rerolled into 19", l => scroll(l, { faces: [2, 19], answer: "pick1", through: true }));
    await part("1b. scroll, 2 kept", l => scroll(l, { faces: [2], answer: "pick0", through: false }));
    await part("1c. scroll, 19 rerolled into 2", l => scroll(l, { faces: [19, 2], answer: "pick1", through: false }));

    // --- 2. Dispel Magic's own check: rolled by the GM's client, asked of the player ---
    await part("2. Dispel Magic, 2 rerolled into 19", async label => {
      const atWill = { system: { method: "atwill" } };
      const dispel = await ctx.ensureItem(mage, `${PHB}phbsplDispelMagi`, atWill);
      const bless = await ctx.ensureItem(cleric, `${PHB}phbsplBless00000`, atWill);
      const clean = async () => { await ctx.removeEffectsFrom(fighter, "bless"); await ctx.removeStatusEffects(cleric, "concentrating"); };
      await clean();
      ctx.restore(clean);
      const cast = await ctx.use({ tokenId: cleric.id, itemId: bless, consume: false, targetTokenIds: [fighter.id], usageConfig: { spell: { slot: "spell4" } } });
      await ctx.settle(cast.usageMessageId).catch(() => null);
      await pause(1200);
      if ( !ctx.expect((await ctx.effectsFrom(fighter, "bless")).length === 1, `${label}: a level 4 Bless on the Guerrier`) ) return;
      await inspire(mage.actorId, true);
      await player(`${WATCH} return true;`, { faces: [], answer: "pick1" });
      const since = await ctx.lastMessageId();
      await ctx.engine("rigD20", { sequence: [2, 19], ms: 20000 });
      await ctx.use({ tokenId: mage.id, itemId: dispel, consume: false, targetTokenIds: [fighter.id], usageConfig: { spell: { slot: "spell3" } } });
      let card = null;
      for ( const stop = Date.now() + 20000; !card && (Date.now() < stop); await pause(500) ) {
        card = (await ctx.messagesSince(since)).find(m => m.flags?.[CORE]?.dispel) ?? null;
      }
      await pause(HOLD_MS + 1500);
      const r = await player(READ, { force: true });
      const at = card ? await gm(`return game.messages.get(args.id)?.timestamp ?? null;`, { id: card._id ?? card.id }) : null;
      ctx.log(`${label}: ${show({ r, card: card?.flags?.[CORE]?.dispel, at })}`);
      ctx.expect(!!r?.window, `${label}: the window opens on the player's page`);
      ctx.expect(!!at && !!r?.answered && (at >= r.answered), `${label}: the card comes after the answer (${at && r?.answered ? at - r.answered : "?"} ms)`);
      const ended = card?.flags?.[CORE]?.dispel?.ended?.[0] ?? null;
      ctx.expect((ended?.level === 4) && (ended?.total >= 14), `${label}: Bless ends on the new roll (${show(card?.flags?.[CORE]?.dispel)})`);
      ctx.expect(!(await ctx.effectsFrom(fighter, "bless")).length, `${label}: Bless is gone from the Guerrier`);
    });

    // --- 3. Hide, on the player's client then on the GM's ---
    const made = await gm(`const a = await Actor.implementation.create({ name: "Late inspiration (test)", type: "character", ownership: { default: 0 } });
      const td = await a.getTokenDocument({ x: args.x, y: args.y, actorLink: true, hidden: false });
      const [t] = await canvas.scene.createEmbeddedDocuments("Token", [td.toObject()]); return { actor: a.id, token: t.id };`,
      await (async () => { const p = await ctx.position(mage); return { x: p.x, y: p.y }; })());
    ctx.restore(() => gm(`await canvas.scene.tokens.get(args.token)?.delete(); await game.actors.get(args.actor)?.delete(); return true;`, made));
    const unhide = (actor, token) => gm(`const a = game.actors.get(args.actor); const ids = a.effects.filter(e => e.statuses.has("hiding") || e.statuses.has("invisible")).map(e => e.id);
      if ( ids.length ) await a.deleteEmbeddedDocuments("ActiveEffect", ids); await canvas.scene.tokens.get(args.token).unsetFlag("${CORE}", "hideRetryAt"); return ids.length;`, { actor, token });
    const hide = async (label, on, who, { faces, answer="pick0", hidden, has=true }) => {
      await unhide(who.actor, who.token);
      await inspire(who.actor, has);
      await pause(500);
      await on(HIDE, { ...who, faces, answer });
      const r = await collect(on);
      ctx.log(`${label}: ${show(r)}`);
      ctx.expect(!!r?.window === has, `${label}: ${has ? "the window opens" : "no window"}`);
      if ( has ) ctx.expect((r?.during?.lines === 0) && (r?.result?.at >= r?.answered), `${label}: the verdict waits for the answer (${show(r?.during)})`);
      ctx.expect(r?.result?.hidden === hidden, `${label}: ${hidden ? "hidden" : "not hidden"} (${show(r?.result)}${r?.error ? `, ${r.error}` : ""})`);
      await unhide(who.actor, who.token);
    };
    const mine = { actor: mage.actorId, token: mage.id };
    await part("3a. player, Hide, 2 rerolled into 20", l => hide(l, player, mine, { faces: [2, 20], answer: "pick1", hidden: true }));
    await part("3b. player, Hide, 2 kept", l => hide(l, player, mine, { faces: [2], hidden: false }));
    await part("3c. GM, Hide, 2 rerolled into 20", l => hide(l, gm, made, { faces: [2, 20], answer: "pick1", hidden: true }));
    await part("3d. GM, Hide, 2 kept", l => hide(l, gm, made, { faces: [2], hidden: false }));
    await part("3e. GM, Hide without Heroic Inspiration", l => hide(l, gm, made, { faces: [20], has: false, hidden: true }));

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM's console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
