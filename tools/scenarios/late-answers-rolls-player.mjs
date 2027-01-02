/**
 * Issue #494, the rolls and the spaces: what a player's client is asked during the resolution, answered while its window is open but after the
 * fixed wait the asking side had (40 s, 60 s for a space). Windows of 60 s, the Magicien of « claude player ».
 *  1. A saving throw (Sacred Flame of the Zombi), rolled after 45 s: one roll, and no request card asking for it again;
 *  2. Topple (the Guerrier's greatsword), rolled after 45 s: the player's roll counts, the GM's client does not roll another one;
 *  3. a concentration save after damage, rolled after 45 s: one roll, its request card gone;
 *  4. a concentration that sustains nothing any more, ended after 45 s: it ends;
 *  5. Blink's return, « choose a space » after 50 s, the space 13 s later: the Magicien comes back there;
 *  6. opposite: the space asked by a side that waits 5 s, chosen after 8 s: the token does not move, the player is told.
 * `PART=1,3`: these cases only. Puts back: settings, the pause, places, Hit Points, Armor Class, mastery, effects.
 */
import { MODULE_ID, lateAnswers, click, pause, ROLL } from "../lib/late-answers.mjs";
import { keep } from "../lib/smite-counter.mjs";

const PHB = id => `Compendium.dnd-players-handbook.spells.Item.${id}`;
const LATE = 45000;

export default {
  name: "rolls and spaces asked of a player — an answer given while the window is open counts, whatever the window delay",
  levels: ["full"],
  kind: "regression",
  fails: "2. Topple: one saving throw",
  players: true,

  async run(ctx) {
    const { tokens } = await ctx.scene();
    if ( !["Magicien", "Zombi", "Guerrier"].every(n => tokens.some(t => t.name === n)) ) { ctx.log("Magicien, Zombi or Guerrier missing: not applicable"); return; }
    const [mage, zombi, fighter] = [await ctx.token("Magicien"), await ctx.token("Zombi"), await ctx.token("Guerrier")];
    const parts = process.env.PART?.split(",");
    const wanted = n => !parts || parts.includes(String(n));
    const kit = lateAnswers(ctx);
    const grid = await ctx.gridSize();
    await kit.settings({ combatWindowUnlimited: false, reactionPrompts: "never", combatWindowSeconds: 60 });
    await kit.delay(60);
    for ( const t of [mage, fighter] ) await keep(ctx, t);
    // A player aims nothing while the game is paused.
    const paused = await kit.gm("const was = game.paused; if ( was ) await game.togglePause(false, { broadcast: true }); return was;");
    if ( paused ) ctx.restore(() => kit.gm("if ( !game.paused ) await game.togglePause(true, { broadcast: true }); return true;"));
    await ctx.asPlayer("for ( let i = 0; (i < 40) && game.paused; i++ ) await new Promise(r => setTimeout(r, 250)); return true;");
    const home = await ctx.position(mage);
    const known = new Set((await ctx.effects(mage)).map(e => e._id ?? e.id));
    const clean = () => kit.gm(`const a = canvas.tokens.get(args.t).actor; for ( let n = 0; n < 2; n++ ) { const ids = a.effects.filter(e => !args.known.includes(e.id)).map(e => e.id);
      for ( const id of ids ) if ( a.effects.has(id) ) await a.effects.get(id).delete().catch(() => {}); } return true;`, { t: mage.id, known: [...known] });
    ctx.restore(clean);
    await kit.gm(`await canvas.tokens.get(args.t).actor.update({ "system.attributes.hp.max": 200, "system.attributes.hp.value": 200, "system.attributes.ac": { calc: "flat", flat: 1 } }); return true;`, { t: mage.id });
    const blur = await ctx.ensureItem(mage, PHB("phbsplBlur000000"), { system: { method: "atwill" } });

    /** What the player's client is asked and answers after `after`; `start` puts the question, `until` says it is over. */
    const play = async (name, { find, after=LATE, act=ROLL, start, over }) => {
      await kit.watch(find, after, act);
      const since = await ctx.lastMessageId();
      await start();
      let seen = null;
      for ( const stop = Date.now() + after + 30000; Date.now() < stop; await pause(1000) ) { seen = await kit.seen(); if ( seen.after ) break; }
      for ( const stop = Date.now() + 12000; Date.now() < stop; await pause(1000) ) if ( await over?.(since) ) break;
      await pause(3000);
      seen = await kit.seen();
      ctx.log(`  player: ${JSON.stringify(seen)}`);
      ctx.expect(seen.opened && seen.after && !seen.error, `${name}: the window opened at the player, answered after ${Math.round((seen.after ?? 0) / 1000)} s`);
      return { seen, messages: await ctx.messagesSince(since) };
    };
    const flags = m => m.flags?.[MODULE_ID] ?? {};

    if ( wanted(1) ) {
      const flame = await ctx.ensureItem(zombi, PHB("phbsplSacredFlam"), { system: { method: "atwill" } });
      let usage = null;
      const r = await play("1. saving throw", { find: "Saving Throw|sauvegarde", start: async () => {
        usage = (await ctx.use({ tokenId: zombi.id, itemId: flame, targetTokenIds: [mage.id], consume: false })).usageMessageId;
      } });
      const end = await ctx.settle(usage, { timeoutMs: 20000 }).catch(() => null);
      const saves = r.messages.filter(m => m.type === "save").length, cards = r.messages.filter(m => flags(m).requestFor).length;
      ctx.expect(saves === 1, `1. saving throw: rolled once (${saves})`);
      ctx.expect(end?.step === "done", `1. saving throw: the spell is resolved with it (${end?.step})`);
      ctx.expect(!cards, `1. saving throw: no card asks for it again (${cards})`);
    }

    if ( wanted(2) ) {
      const sword = await ctx.itemId(fighter.id, "greatsword");
      const mastery = m => ctx.call("upsert-actor-item", { actorId: fighter.actorId, itemData: { "system.mastery": m }, match: { path: "_id", value: sword } });
      ctx.restore(() => mastery("graze").catch(() => {}));
      await mastery("topple");
      await kit.gm(`const f = canvas.tokens.get(args.f).document; await f.update({ x: args.x, y: args.y }, { animate: false, "${MODULE_ID}": { cleared: true } }); return true;`, { f: fighter.id, x: home.x + grid, y: home.y });
      // On the GM's screen: every window of the attacker takes its first button (Savage Attacker, « force the save »).
      await kit.gm(`globalThis.das494gm = setInterval(() => { for ( const a of foundry.applications.instances.values() ) if ( a.rendered && a.element?.classList?.contains("dnd5e-combat-timed") )
        a.element.querySelector("button[data-action=pick0], button[data-action=confirm], .form-footer button")?.click(); }, 700); return true;`);
      const stop = () => kit.gm("clearInterval(globalThis.das494gm); delete globalThis.das494gm; return true;");
      ctx.restore(stop);
      const topples = async since => (await ctx.messagesSince(since)).filter(m => flags(m).mastery?.kind === "topple");
      let asked = false;
      const r = await play("2. Topple", { find: "Saving Throw|sauvegarde", over: async since => (await topples(since)).length, start: async () => {
        for ( let i = 0; (i < 4) && !asked; i++ ) {
          const u = await ctx.use({ tokenId: fighter.id, itemId: sword, activityType: "attack", targetTokenIds: [mage.id] });
          const end = await ctx.settle(u.usageMessageId, { timeoutMs: 45000 }).catch(() => null);
          asked = end?.targets?.some(t => t.hit) === true;
        }
      } });
      await stop();
      const rolls = r.messages.filter(m => flags(m).mastery?.kind === "topple");
      const { total, dc } = { total: rolls[0]?.rolls?.[0]?.total, dc: flags(rolls[0] ?? {}).mastery?.dc };
      const prone = await kit.gm(`return canvas.tokens.get(args.t).actor.statuses.has("prone");`, { t: mage.id });
      ctx.expect(asked && (rolls.length === 1), `2. Topple: one saving throw, the player's (${rolls.length})`);
      ctx.expect(prone === (total < dc), `2. Topple: Prone if it failed (${total} against ${dc}, Prone: ${prone})`);
      await clean();
    }

    const concentrating = () => kit.gm(`return canvas.tokens.get(args.t).actor.concentration.effects.size;`, { t: mage.id });
    const blurred = async () => {
      const u = await ctx.use({ tokenId: mage.id, itemId: blur, targetTokenIds: [mage.id], consume: false });
      if ( u.usageMessageId ) await ctx.settle(u.usageMessageId, { timeoutMs: 30000 }).catch(() => null);
      await pause(2500);
      return concentrating();
    };

    if ( wanted(3) && ctx.expect(await blurred(), "3. concentration save: the Magicien concentrates") ) {
      const r = await play("3. concentration save", { find: "Concentration", start: () => kit.gm(`await canvas.tokens.get(args.t).actor.applyDamage([{ value: 4, type: "force" }]); return true;`, { t: mage.id }) });
      const saves = r.messages.filter(m => flags(m).concentrationPrompt).length, prompts = r.messages.filter(m => m.type === "prompt").length;
      ctx.expect((saves === 1) && !prompts, `3. concentration save: rolled once, its request card gone (${saves}; cards ${prompts})`);
      await clean();
    }

    if ( wanted(4) && ctx.expect(await blurred(), "4. nothing sustained: the Magicien concentrates") ) {
      await play("4. nothing sustained", { find: "nothing to sustain|sans objet", act: click("end"), start: () => kit.gm(`const a = canvas.tokens.get(args.t).actor;
        for ( const e of a.effects.filter(e => !args.known.includes(e.id) && !e.statuses.has("concentrating")) ) await e.delete(); return true;`, { t: mage.id, known: [...known] }) });
      const left = await concentrating();
      ctx.expect(left === 0, `4. nothing sustained: the concentration ends, as the player chose (${left} left)`);
      await clean();
    }

    // The space: a click of the engine in the player's page, two squares up and left of the token (the next one is taken).
    const goal = { x: home.x - (2 * grid), y: home.y - (2 * grid) };
    const aim = wait => `${click("move")} await new Promise(r => setTimeout(r, ${wait}));
      const { teleportClick } = await import("/modules/${MODULE_ID}/scripts/runtime/movement/teleport.mjs"); teleportClick({ x: ${goal.x + (grid / 2)}, y: ${goal.y + (grid / 2)} });`;
    const at = async () => { const p = await ctx.position(mage); return `${p.x},${p.y}`; };
    const back = () => kit.gm(`await canvas.tokens.get(args.t).document.move([{ x: args.x, y: args.y, action: "blink" }], { animate: false, constrainOptions: { ignoreWalls: true, ignoreTokens: true },
      "${MODULE_ID}": { cleared: true } }); return true;`, { t: mage.id, x: home.x, y: home.y });

    if ( wanted(5) ) {
      await play("5. Blink", { find: "^(Blink|Clignotement)", after: 50000, act: aim(13000), over: async () => (await at()) === `${goal.x},${goal.y}`, start: () => kit.gm(`const a = canvas.tokens.get(args.t).actor;
        const e = await a.toggleStatusEffect("ethereal", { active: true }); await e.update({ "flags.${MODULE_ID}.blink": true }); await new Promise(r => setTimeout(r, 1500)); await e.delete(); return true;`, { t: mage.id }) });
      ctx.expect((await at()) === `${goal.x},${goal.y}`, `5. Blink: back in the space chosen (${await at()}; expected ${goal.x},${goal.y})`);
      await clean(); await back();
    }

    if ( wanted(6) && ctx.expect((await at()) === `${home.x},${home.y}`, `6. too late: the Magicien is in its place (${await at()})`) ) {
      const r = await kit.ask({ find: "Late space", after: 6000, act: aim(2000), args: { t: mage.id },
        code: `return game.users.getName("claude player").query("${MODULE_ID}.nearSpace", { token: canvas.tokens.get(args.t).document.uuid, distance: 10, units: "ft", item: "Late space" }, { timeout: 5000 });` });
      await pause(2000);
      ctx.expect(!!r.asked.error && ((await at()) === `${home.x},${home.y}`), `6. too late: the asking side gave up, the token stays (${r.asked.error}; ${await at()}, was ${home.x},${home.y})`);
      ctx.expect(r.seen.said.some(t => /too late|trop tard/i.test(t)), `6. too late: the player is told (${JSON.stringify(r.seen.said)})`);
      await back();
    }

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
