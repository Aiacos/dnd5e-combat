/**
 * Issue #494, the choices: a question asked of a player's client is waited for as long as its window lasts, whatever the window delay set in
 * the world. Each one is answered while its window is still open, after the fixed wait the asking side had (20 to 45 s).
 * On the Magicien of « claude player »; the GM's client asks, through the functions the rules use.
 *  1. Portent: the die replaces the roll (it was spent for nothing); 2. a choice: the player's, and no window at the GM;
 *  3. Heroic Inspiration: the die is rerolled; 4. the creatures of an area; 5. the darts of Magic Missile;
 *  6. an aid on a check, its window behind another one; 7. opposite: Portent asked by a side that waits 5 s, answered after 8 s: nothing
 *     spent, the player is told; 8. nobody answers: the window ends by itself, the asking side goes on with the default answer.
 * `PART=1,3`: these cases only. Puts back: settings, the Portent flag, Heroic Inspiration.
 */
import { MODULE_ID, lateAnswers, click, pause } from "../lib/late-answers.mjs";

const from = (path, names) => `const { ${names} } = await import("/modules/${MODULE_ID}/scripts/${path}.mjs"); const token = canvas.tokens.get(args.t).document, actor = token.actor;`;

export default {
  name: "choices asked of a player — an answer given while the window is open counts, whatever the window delay",
  levels: ["full"],
  kind: "regression",
  fails: "1. Portent: the die replaces the roll",
  players: true,

  async run(ctx) {
    const { tokens } = await ctx.scene();
    if ( !["Magicien", "Bandit"].every(n => tokens.some(t => t.name === n)) ) { ctx.log("Magicien or Bandit missing: not applicable"); return; }
    const [mage, bandit] = [await ctx.token("Magicien"), await ctx.token("Bandit")];
    const parts = process.env.PART?.split(",");
    const wanted = n => !parts || parts.includes(String(n));
    const kit = lateAnswers(ctx);
    await kit.settings({ combatWindowUnlimited: false, combatWindowSeconds: 30 });
    const before = await kit.gm(`const a = canvas.tokens.get(args.t).actor; return { portent: a.getFlag("${MODULE_ID}", "portent") ?? null, heroic: !!a.system.attributes.inspiration };`, { t: mage.id });
    ctx.restore(() => kit.gm(`const a = canvas.tokens.get(args.t).actor; if ( args.portent ) await a.setFlag("${MODULE_ID}", "portent", args.portent); else await a.unsetFlag("${MODULE_ID}", "portent");
      await a.update({ "system.attributes.inspiration": args.heroic }); return true;`, { t: mage.id, ...before }));
    const portent = rolls => kit.gm(`await canvas.tokens.get(args.t).actor.setFlag("${MODULE_ID}", "portent", { rolls: args.rolls, turn: null }); return true;`, { t: mage.id, rolls });
    const noted = () => kit.gm(`return canvas.tokens.get(args.t).actor.getFlag("${MODULE_ID}", "portent").rolls;`, { t: mage.id });
    const ids = { t: mage.id, b: bandit.id };
    const answered = (name, r) => ctx.expect(r.seen.opened && r.seen.after && !r.seen.error, `${name}: the window opened at the player, answered after ${Math.round((r.seen.after ?? 0) / 1000)} s`);

    if ( wanted(1) ) {
      await portent([7]);
      const r = await kit.ask({ find: "Portent|Présage", after: 24000, act: click("v7"), args: ids,
        code: `${from("adapter/characters/portent", "askPortent")} return askPortent(actor, { actor: actor.uuid, subject: "Zombi", kind: "attack", item: "Test" });` });
      answered("1. Portent", r);
      ctx.expect((r.asked.result === 7) && !(await noted()).length, `1. Portent: the die replaces the roll (${r.asked.result}; left: ${JSON.stringify(await noted())})`);
    }

    if ( wanted(2) ) {
      const r = await kit.ask({ find: "Late choice", after: 24000, act: click("pick1"), args: ids,
        code: `${from("adapter/engine/choices", "askChoice")} return askChoice(actor, { actor: actor.uuid, item: "Late choice", prompt: "Late choice", options: [{ id: "a", label: "A" }, { id: "b", label: "B" }] });` });
      answered("2. choice", r);
      ctx.expect(r.asked.result?.id === "b", `2. choice: the player's (${JSON.stringify(r.asked.result ?? null)})`);
      ctx.expect(!r.asked.windows.length, `2. choice: not asked of the GM (${JSON.stringify(r.asked.windows)})`);
    }

    await kit.delay(60);
    if ( wanted(3) ) {
      await kit.gm(`await canvas.tokens.get(args.t).actor.update({ "system.attributes.inspiration": true }); return true;`, { t: mage.id });
      const r = await kit.ask({ find: "Heroic Inspiration|Inspiration héroïque", after: 29000, act: click("pick1"), args: ids,
        code: `${from("runtime/rolls/heroic", "offerHeroicD20")} const roll = await new Roll("1d20").evaluate(); return offerHeroicD20(actor, { roll, what: "Test", failed: true });` });
      answered("3. Heroic Inspiration", r);
      const left = await kit.gm(`return !!canvas.tokens.get(args.t).actor.system.attributes.inspiration;`, { t: mage.id });
      ctx.expect(Number.isFinite(r.asked.result?.total) && !left, `3. Heroic Inspiration: the die is rerolled, the Inspiration spent (${JSON.stringify(r.asked.result ?? null)}; left: ${left})`);
    }

    if ( wanted(4) ) {
      const r = await kit.ask({ find: "Late area", after: 34000, args: ids,
        act: `for ( const i of app.element.querySelectorAll("input[data-pick]") ) i.checked = !i.checked; ${click("ok")}`,
        code: `${from("adapter/areas/zone-choice", "askZoneChoice")} return askZoneChoice(actor, { item: "Late area", candidates: [{ token: "first", name: "First", img: "", checked: true, enemy: true }, { token: "second", name: "Second", img: "", checked: false, enemy: false }] });` });
      answered("4. area", r);
      ctx.expect(JSON.stringify(r.asked.result?.tokens) === '["second"]', `4. area: the creatures the player ticked (${JSON.stringify(r.asked.result?.tokens ?? null)})`);
    }

    if ( wanted(5) ) {
      const r = await kit.ask({ find: "Late darts", after: 49000, args: ids,
        act: `const [a, b] = app.element.querySelectorAll("input[type=number]"); a.value = 1; b.value = 2; ${click("ok")}`,
        code: `${from("adapter/spells/projectiles", "askAllocation")} return askAllocation(actor, { item: "Late darts", count: 3, targets: [{ token: "first", name: "First" }, { token: "second", name: "Second" }] });` });
      answered("5. darts", r);
      ctx.expect((r.asked.result?.counts?.first === 1) && (r.asked.result?.counts?.second === 2), `5. darts: as the player split them (${JSON.stringify(r.asked.result?.counts ?? null)})`);
    }

    await kit.delay(20);
    if ( wanted(6) ) {
      // The player already has a window of 20 s open: the aid's own opens behind it.
      await ctx.asPlayer(`const { timedWait } = await import("/modules/${MODULE_ID}/scripts/adapter/table/dialogs.mjs");
        timedWait({ window: { title: "Another window" }, content: "<p>Test</p>", buttons: [{ action: "ok", label: "OK" }] }); return true;`);
      const since = await ctx.lastMessageId();
      const r = await kit.ask({ find: "^(Help|Soutien) — ", after: 17000, act: click("yes"), args: ids, ms: 45000,
        code: `${from("runtime/rolls/skill-aid", "requestSkillAid")} return requestSkillAid({ kind: "help", helper: actor, tester: canvas.tokens.get(args.b).document, skill: "prc" });` });
      answered("6. aid on a check", r);
      const cards = (await ctx.messagesSince(since)).filter(m => m.flags?.[MODULE_ID]?.helpCheck).length;
      ctx.expect((r.asked.result === true) && (cards === 1), `6. aid on a check: given, and the one who checks has it (${r.asked.result}; cards ${cards})`);
    }

    if ( wanted(7) ) {
      await portent([7]);
      const r = await kit.ask({ find: "Portent|Présage", after: 8000, act: click("v7"), args: ids,
        code: `${from("adapter/characters/portent", "PORTENT_QUERY")} return game.users.getName("claude player").query(PORTENT_QUERY, { actor: actor.uuid, subject: "Zombi", kind: "attack", item: "Test" }, { timeout: 5000 });` });
      answered("7. too late", r);
      ctx.expect(!!r.asked.error && ((await noted()).length === 1), `7. too late: the asking side gave up, the Portent die is kept (${r.asked.error}; left: ${JSON.stringify(await noted())})`);
      ctx.expect(r.seen.said.some(t => /too late|trop tard/i.test(t)), `7. too late: the player is told (${JSON.stringify(r.seen.said)})`);
    }

    if ( wanted(8) ) {
      await portent([7]);
      await kit.delay(5);
      const t0 = Date.now();
      await kit.start(`${from("adapter/characters/portent", "askPortent")} return askPortent(actor, { actor: actor.uuid, subject: "Zombi", kind: "attack", item: "Test" });`, ids);
      const r = await kit.result(20000);
      ctx.expect(r.done && (r.result === null) && ((Date.now() - t0) < 12000) && ((await noted()).length === 1), `8. no answer: the window ends at its delay, nothing spent (${Math.round((Date.now() - t0) / 1000)} s)`);
    }

    await pause(500);
    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
