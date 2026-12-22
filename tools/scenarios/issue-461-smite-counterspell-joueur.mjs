/**
 * Issue #461, player side (`claude player`): Counterspell against a smite when the caster, then the one who reacts, is a player's character.
 *  A. The player's Paladin strikes the Bandit (Counterspell at will) from the player's client: the smite question opens there, Counterspell
 *     at the GM, who takes 5 seconds to take it; save failed. The player's client is told nothing else to answer than its own dice, the
 *     weapon's damage alone is rolled and applied, the slot is kept, the Bonus Action spent: the attack was not left hanging.
 *  B. The same, save made: the smite goes from the player's client, the slot is spent.
 *  C. The Bandit, lent Divine Smite, strikes the player's Paladin, lent Counterspell: the reaction opens at the player, not at the GM; taken
 *     there, save failed: no smite, the Bandit's slot kept, the attack resolved.
 * Puts back: ownership, items, Hit Points, Armor Class, slots, places, combat; the player's targets and windows.
 */
import { setSlots } from "../lib/arcana.mjs";
import { script, MODULE_ID, pause, keep, setActor, setCounterDc, lendCounterspell, lendPhb, freshFight, readState, answerWindows, knownWindows,
  cardsSince } from "../lib/smite-counter.mjs";

const PLAYER = "claude player";

/** On the player's page: presses, in the windows opened since the start, the button whose label matches `args.pick` (else a roll dialog's default). */
const PRESS = `
  const seen = (globalThis.__das461 ??= new Set());
  const out = [];
  for ( const app of foundry.applications.instances.values() ) {
    if ( seen.has(app) || !app.rendered || (app.element?.tagName !== "DIALOG") ) continue;
    seen.add(app);
    const buttons = [...app.element.querySelectorAll("button[data-action]")].map(b => ({ b, text: b.textContent.trim(), action: b.dataset.action }));
    const texts = buttons.map(x => x.text || x.b.dataset.tooltip || "");
    const counter = texts.some(t => /Counterspell|Contresort/i.test(t));
    const pick = counter ? buttons.find(x => x.action === "use0")
      : buttons.find(x => new RegExp(args.pick, "i").test(x.text || x.b.dataset.tooltip || "")) ?? buttons.find(x => x.action === "normal") ?? null;
    out.push({ title: app.title, counter, texts, pressed: pick ? (pick.text || pick.action) : null });
    pick?.b.click();
  }
  return out;`;

export default {
  name: "issue 461, player side — Counterspell against a player's smite, and a player's Counterspell against a smite",
  players: true,

  async run(ctx) {
    const { tokens, sceneId } = await ctx.scene();
    if ( ["Paladin", "Bandit"].some(n => !tokens.some(t => t.name === n)) ) { ctx.log("Paladin, Bandit required: non applicable"); return; }
    const packs = await ctx.call("list-compendiums", {}).catch(() => null);
    if ( !JSON.stringify(packs ?? "").includes("dnd-players-handbook.spells") ) { ctx.log("Player's Handbook absent: non applicable"); return; }
    const pal = await ctx.token("Paladin");
    const bandit = await ctx.token("Bandit");
    const grid = await ctx.gridSize();
    const home = await keep(ctx, pal);
    await keep(ctx, bandit);

    const own = await script(ctx, `const a = game.actors.get(args.id); const u = game.users.getName(args.user);
      if ( !u ) return { error: "no user" };
      const before = a.ownership[u.id] ?? null;
      await a.update({ ownership: { [u.id]: 3 } });
      return { userId: u.id, before };`, { id: pal.actorId, user: PLAYER });
    if ( !ctx.expect(!!own && !own.error, `the player account « ${PLAYER} » exists (${own?.error ?? "ok"})`) ) return;
    ctx.restore(() => script(ctx, `const a = game.actors.get(args.id);
      await a.update(args.before === null ? { ["ownership.-=" + args.u]: null } : { ownership: { [args.u]: args.before } }); return true;`,
    { id: pal.actorId, u: own.userId, before: own.before }).catch(() => {}));
    const readWho = () => ctx.asPlayer(`
      if ( canvas.scene?.id !== args.scene ) { await game.scenes.get(args.scene).view(); await new Promise(r => setTimeout(r, 4000)); }
      return { gm: game.user.isGM, owner: !!canvas.tokens.get(args.pal)?.actor?.isOwner };`, { scene: sceneId, pal: pal.id });
    let who = await readWho();
    for ( let i = 0; (i < 10) && !who?.owner; i++ ) { await pause(1500); who = await readWho(); }
    if ( !ctx.expect(!who.gm && who.owner, `a player's client owning the Paladin (${JSON.stringify(who)})`) ) return;
    ctx.restorePlayer(`for ( const t of [...game.user.targets] ) t.setTarget(false, { releaseOthers: false }); delete globalThis.__das461; return true;`);

    const divine = await ctx.itemId(pal.id, "divine-smite");
    const sword = await ctx.itemId(pal.id, "longsword");
    const spent0 = (await readState(ctx, pal, bandit, divine)).spent;
    const setSpent = n => script(ctx, `await canvas.tokens.get(args.t).actor.items.get(args.i).update({ "system.uses.spent": args.n }); return true;`, { t: pal.id, i: divine, n });
    ctx.restore(() => setSpent(spent0));
    await setSpent(1);
    const budget = token => ctx.engine("budget", { tokenId: token.id });
    const toughen = (token, ac) => setActor(ctx, token, { "system.attributes.hp.max": 300, "system.attributes.hp.value": 300, "system.attributes.hp.temp": 0,
      "system.attributes.ac.calc": "flat", "system.attributes.ac.flat": ac });
    const DIVINE = "(Divine Smite|Châtiment divin).*(level|niveau) 1";

    /**
     * One attack until its smite is chosen. `start` launches it; both clients' windows are answered meanwhile: the player's by `PRESS`, the
     * GM's by the smite's button and, `gmCounters`, by taking Counterspell after 5 s.
     */
    const play = async ({ order, start, target, gmCounters }) => {
      for ( let n = 0; n < 6; n++ ) {
        const { hp: temp } = await script(ctx, `return { hp: canvas.tokens.get(args.t).actor.system.attributes.hp.temp };`, { t: target.id });
        if ( temp ) ctx.log(`${target.name}: ${temp} temporary Hit Points, set to 0 (they would soak the blow)`);
        await toughen(target, 1);
        await freshFight(ctx, order);
        await ctx.asPlayer(`for ( let i = 0; (i < 40) && !game.combats.get(args.c)?.started; i++ ) await new Promise(r => setTimeout(r, 250));
          globalThis.__das461 = new Set(foundry.applications.instances.values()); return true;`, { c: ctx.ownCombat });
        const before = await readState(ctx, order[0], target, divine);
        const since = await ctx.lastMessageId();
        const known = await knownWindows(ctx);
        const atPlayer = [];
        const running = start();
        const atGm = await answerWindows(ctx, d => {
          const buttons = d.buttons ?? [];
          if ( d.counter ) return gmCounters ? buttons.find(b => b.action === "use0") : null;
          return buttons.find(b => new RegExp(DIVINE, "i").test(b.label ?? "")) ?? null;
        }, { known, delay: 5000, quietMs: 14000, until: async () => { atPlayer.push(...((await ctx.asPlayer(PRESS, { pick: DIVINE })) ?? [])); return false; } });
        await running;
        const picked = [...atPlayer, ...atGm].some(w => !w.counter && new RegExp(DIVINE, "i").test(w.pressed ?? ""));
        const usage = (await ctx.messagesSince(since)).find(m => m.type === "usage");
        const resolution = usage ? await ctx.settle(usage.id, { timeoutMs: 45000 }).catch(err => ({ error: err.message })) : { error: "no usage card" };
        await pause(2500);
        const cards = await cardsSince(ctx, since);
        ctx.log(`player: ${atPlayer.map(w => `${w.title} [${w.pressed ?? "—"}]`).join(" | ") || "none"}; GM: ${atGm.map(w => `${w.title} [${w.pressed ?? "—"}]`).join(" | ") || "none"}; `
          + `gate ${JSON.stringify(cards.gate?.dissipated ?? null)}; damage ${JSON.stringify(cards.damage.map(d => d.formulas))}; ${resolution.step ?? resolution.error}`);
        if ( !picked ) continue;
        return { before, after: await readState(ctx, order[0], target, divine), atPlayer, atGm, cards, resolution, bonus: (await budget(order[0]))?.bonus,
          smite: cards.damage.find(d => d.smite)?.smite ?? null };
      }
      return null;
    };
    const resolved = (r, name) => ctx.expect(!r.resolution.error, `${name}: the attack is resolved, nothing left hanging (${r.resolution.error ?? r.resolution.step})`);
    const lost = (r, name) => {
      resolved(r, name);
      ctx.expect(r.cards.gate?.dissipated === true, `${name}: the smite dissipated (${JSON.stringify(r.cards.gate)})`);
      ctx.expect(!r.smite && (r.cards.damage.length === 1) && (r.after.hp < r.before.hp), `${name}: the weapon's own damage, once, applied (HP ${r.before.hp} → ${r.after.hp})`);
      ctx.expect((r.after.spells.spell1 === r.before.spells.spell1) && (r.bonus === 0), `${name}: slot kept (${r.before.spells.spell1} → ${r.after.spells.spell1}), Bonus Action spent (${r.bonus})`);
    };

    // A and B. The player's smite.
    await ctx.call("move-token", { tokenId: bandit.id, x: home.x + grid, y: home.y });
    const counter = await lendCounterspell(ctx, bandit);
    const fromPlayer = () => ctx.asPlayer(`
      const token = canvas.tokens.get(args.pal);
      for ( const t of [...game.user.targets] ) t.setTarget(false, { releaseOthers: false });
      canvas.tokens.get(args.target).setTarget(true, { releaseOthers: false });
      token.control({ releaseOthers: true });
      token.actor.items.get(args.item).system.activities.find(a => a.type === "attack")
        .use({ "${MODULE_ID}": { autoReact: false, confirmed: true } }, { configure: false }).catch(err => console.error(err));
      return true;`, { pal: pal.id, target: bandit.id, item: sword });
    for ( const [name, dc] of [["A", 60], ["B", 0]] ) {
      await setCounterDc(ctx, bandit, counter, dc);
      await setSlots(ctx, pal, { spell1: 3, spell2: 0 });
      const r = await play({ order: [pal, bandit], start: fromPlayer, target: bandit, gmCounters: true });
      if ( !ctx.expect(!!r, `${name}: the player chose the smite (6 attacks at most)`) ) continue;
      ctx.expect(r.atGm.some(w => w.counter) && !r.atPlayer.some(w => w.counter), `${name}: Counterspell asked at the GM, not at the player`);
      if ( dc ) lost(r, name);
      else {
        resolved(r, name);
        ctx.expect((r.smite?.formula === "2d8") && (r.after.spells.spell1 === 2), `${name}: save made, the smite goes (${r.smite?.formula}), slot ${r.before.spells.spell1} → ${r.after.spells.spell1}`);
      }
    }

    // C. The player's Counterspell.
    await script(ctx, `await canvas.tokens.get(args.t).actor.items.get(args.i).delete(); return true;`, { t: bandit.id, i: counter });
    const theirs = await lendCounterspell(ctx, pal);
    await setCounterDc(ctx, pal, theirs, 60);
    await lendPhb(ctx, bandit, "divine-smite");
    await setSlots(ctx, bandit, { spell1: 3 });
    const blade = await script(ctx, `return canvas.tokens.get(args.t).actor.items.find(i => (i.type === "weapon") && i.system.activities.some(a => (a.type === "attack") && (a.attack.type.value === "melee")))?.id ?? null;`, { t: bandit.id });
    const r = await play({ order: [bandit, pal], target: pal, gmCounters: false,
      start: () => ctx.use({ tokenId: bandit.id, itemId: blade, activityType: "attack", targetTokenIds: [pal.id], usageConfig: { [MODULE_ID]: { autoReact: false } } }) });
    if ( ctx.expect(!!r, "C: the Bandit's smite was chosen (6 attacks at most)") ) {
      ctx.expect(r.atPlayer.some(w => w.counter) && !r.atGm.some(w => w.counter), "C: Counterspell asked at the player, not at the GM");
      lost(r, "C");
    }
  }
};
