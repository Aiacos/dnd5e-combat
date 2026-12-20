/**
 * Heroes of Faerun F8 B2: Zhentarim Ruffian (`zhentarim-ruffian`, `dnd-heroes-faerun` 2.1.1), « Arène de test ». The Guerrier bears the feat.
 * Exploit Opening (`exploitOpening`, the sheet's reading B: the better of two damage rolls is kept without a question — an exception to
 * the closed list of "you can", to confirm): the damage dice of an Opportunity Attack are rolled twice, the better kept. Family First
 * (`familyFirst`, reading A): joining a combat not yet started with Heroic Inspiration, the bearer is asked before any Initiative roll;
 * spent, the bearer and its allies roll Initiative with Advantage.
 *  - the Zombi leaves the Guerrier's reach, the Opportunity Attack hits: the damage formula holds a "kh" pair;
 *  - contrary: an ordinary attack of the Guerrier on his turn: a single die;
 *  - the combat starts with Heroic Inspiration on the Guerrier: the question comes; "Spend it": Inspiration gone, the Guerrier and the Clerc
 *    (ally) roll 2d20, the Zombi 1d20;
 *  - contrary: without Heroic Inspiration, no question.
 * Restores: lent feat, Inspiration, combat, positions, dice, settings.
 */
import { lend } from "../lib/arcana.mjs";
import { HOF, pause, hasHeroes, watchWindows, hitFace, unrig, damageRolls } from "../lib/faerun-f3.mjs";

export default {
  name: "faerun F8 B2 — Zhentarim Ruffian: Exploit Opening (two damage rolls on an Opportunity Attack), Family First (Advantage on Initiative)",

  async run(ctx) {
    if ( !(await hasHeroes(ctx)) ) return;
    const bearer = await ctx.token("Guerrier");
    const ally = await ctx.token("Clerc");
    const foe = await ctx.token("Zombi");
    const script = async (code, args={}) => (await ctx.call("run-script", { waitMs: 20000, args, code }))?.result;
    ctx.restore(() => unrig(ctx));
    const hp0 = await ctx.hp(foe);
    ctx.restore(() => ctx.setHp(foe, hp0));
    const grid = await ctx.gridSize();
    for ( const t of [bearer, ally, foe] ) { const p = await ctx.position(t); ctx.restore(() => ctx.call("move-token", { tokenId: t.id, x: p.x, y: p.y, elevation: p.elevation }).catch(() => {})); }
    for ( const key of ["reactionPrompts", "refusalMode"] ) {
      const before = (await ctx.engine("setting", { key }))?.now;
      ctx.restore(() => ctx.engine("setting", { key, value: before }));
    }
    await ctx.engine("setting", { key: "reactionPrompts", value: "ask" });
    await ctx.engine("setting", { key: "refusalMode", value: "off" });
    const inspiration = await script(`return canvas.tokens.get(args.a).actor.system.attributes.inspiration;`, { a: bearer.id });
    ctx.restore(() => script(`await canvas.tokens.get(args.a).actor.update({ "system.attributes.inspiration": args.v }); return true;`, { a: bearer.id, v: !!inspiration }));
    const setInspiration = v => script(`await canvas.tokens.get(args.a).actor.update({ "system.attributes.inspiration": args.v }); return true;`, { a: bearer.id, v });
    await lend(ctx, bearer, HOF("hofZhentarimRuff"));

    // 1. Exploit Opening: the Zombi walks away from the Guerrier.
    const home = await ctx.position(bearer);
    await ctx.call("move-token", { tokenId: foe.id, x: home.x + grid, y: home.y, elevation: home.elevation });
    await pause(800);
    await setInspiration(false);
    const aim = await script(`const a = canvas.tokens.get(args.a).actor, t = canvas.tokens.get(args.t).actor; return { ac: t.system.attributes.ac.value, bonus: 4 + a.system.attributes.prof };`, { a: bearer.id, t: foe.id });
    const face = hitFace(aim.ac, aim.bonus);
    await ctx.startCombat([bearer, foe]);
    await pause(1200);
    const since = await ctx.lastMessageId();
    await ctx.engine("rigD20", { sequence: [face, face, face, face, 5, 5, 5, 5] });
    const watch = watchWindows(ctx, (w, buttons) => {
      const mine = /Guerrier/.test(w.title) && buttons.some(b => b.action !== "none");
      if ( mine ) return (buttons.find(b => /Épée|sword/i.test(b.label))?.action) ?? null;
      return buttons.find(b => /^(none|no|confirm|ok|continue)/i.test(`${b.action} ${b.label}`))?.action ?? null;
    });
    const walking = ctx.engine("move", { tokenId: foe.id, point: { x: home.x + 4 * grid + grid / 2, y: home.y + grid / 2 }, stopAfterMs: 15000 }, { timeoutMs: 30000 }).catch(() => null);
    await walking;
    await pause(5000);
    const windows = await watch.stop();
    await unrig(ctx);
    const rolls = await damageRolls(ctx, since);
    ctx.log(`windows: ${JSON.stringify(windows.map(w => [w.title, w.buttons, w.answered]))}; damage: ${JSON.stringify(rolls)}`);
    ctx.expect(rolls.length > 0 && rolls.some(r => /kh/.test(r.formula)), `the Opportunity Attack rolls its damage dice twice, the better kept (${JSON.stringify(rolls.map(r => r.formula))})`);

    // 2. Contrary: an ordinary attack on the Guerrier's own turn.
    await ctx.call("move-token", { tokenId: foe.id, x: home.x + grid, y: home.y, elevation: home.elevation });
    const weapon = ((await ctx.call("get-actor", { actorId: bearer.actorId })).items ?? []).find(i => (i.type === "weapon") && i.system?.equipped && Object.values(i.system?.activities ?? {}).some(a => (a.type === "attack") && (a.attack?.type?.value === "melee")));
    if ( ctx.expect(!!weapon, "the Guerrier has an equipped weapon") ) {
      const ordinary = await ctx.lastMessageId();
      await ctx.engine("rigD20", { sequence: [face, face, face, face] });
      const used = await ctx.use({ tokenId: bearer.id, itemId: weapon._id, activityType: "attack", consume: false, targetTokenIds: [foe.id], confirmed: true }).catch(err => ({ error: err.message }));
      if ( used?.usageMessageId ) await ctx.settle(used.usageMessageId, { timeoutMs: 40000 }).catch(() => null);
      await pause(2500);
      await unrig(ctx);
      const plain = await damageRolls(ctx, ordinary);
      ctx.expect(plain.length > 0 && plain.every(r => !/kh/.test(r.formula)), `contrary: an ordinary attack rolls a single damage die (${JSON.stringify(plain.map(r => r.formula))})`);
    }
    await ctx.endCombat();

    // 3. Family First: a new combat, the Guerrier with Heroic Inspiration, the Clerc and the Zombi.
    const initiativeDice = async (token, combat) => {
      const cid = combat.combatants.find(c => c.tokenId === token.id)?.id;
      const before = await ctx.lastMessageId();
      await ctx.call("roll-initiative", { combatId: ctx.ownCombat, combatantIds: [cid] });
      await pause(1500);
      const msg = (await ctx.messagesSince(before))[0];
      if ( !msg ) return null;
      return script(`const roll = game.messages.get(args.id)?.rolls?.[0]; return roll ? roll.dice.find(d => d.faces === 20)?.number ?? null : null;`, { id: msg.id });
    };
    for ( const withInspiration of [true, false] ) {
      await setInspiration(withInspiration);
      const watchFirst = watchWindows(ctx, (w, buttons) => (/Advantage/.test(w.text) ? (buttons.find(b => /Spend/i.test(b.label))?.action ?? null) : null));
      await ctx.startCombat([bearer, ally, foe]);
      await pause(4000);
      const seen = (await watchFirst.stop()).filter(w => /Advantage/.test(w.text));
      if ( withInspiration ) {
        ctx.expect(seen.length === 1 && !!seen[0].answered, `Heroic Inspiration at the start of the combat: the question comes and is accepted (${JSON.stringify(seen.map(w => [w.title, w.buttons]))})`);
        const spent = await script(`return canvas.tokens.get(args.a).actor.system.attributes.inspiration;`, { a: bearer.id });
        ctx.expect(spent === false, "Heroic Inspiration is spent");
        const live = await ctx.combat();
        const combat = live.combat ?? live.combats?.[0] ?? live;
        await ctx.engine("rigD20", { sequence: [10, 10, 10, 10, 10, 10, 10, 10] });
        const dice = { bearer: await initiativeDice(bearer, combat), ally: await initiativeDice(ally, combat), foe: await initiativeDice(foe, combat) };
        await unrig(ctx);
        ctx.expect(dice.bearer === 2 && dice.ally === 2 && dice.foe === 1, `Initiative: the Guerrier and the Clerc roll 2d20, the Zombi 1d20 (${JSON.stringify(dice)})`);
      } else {
        ctx.expect(seen.length === 0, `contrary: without Heroic Inspiration, no question (${JSON.stringify(seen.map(w => w.title))})`);
      }
      await ctx.endCombat();
    }
  }
};
