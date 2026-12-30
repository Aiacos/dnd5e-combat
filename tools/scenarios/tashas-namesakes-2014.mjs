/**
 * Issue #518: Hand of Harm (Way of Mercy) and Glorious Defense (Oath of Glory) of Tasha's Cauldron of Everything (2014) share their names with
 * two features of the Player's Handbook (2024). The Core tells them apart by their compendium source (`tce-hand-of-harm`,
 * `tce-glorious-defense`). Arène de test: Guerrier, Magicien, Bandit. The module's items when it is installed, stand-ins otherwise
 * (tools/lib/tashas-2014.mjs); the monk and the paladin are the Handbook's, lent for the run.
 *  1. the two items read as their own identifiers; the contrary: a copy without a compendium source keeps the 2024 one, as before;
 *  2. Hand of Harm: an Unarmed Strike that hits offers it (one Focus Point, necrotic damage), not twice in the turn; the contraries: a weapon's
 *     hit does not offer it, and declined it costs nothing;
 *  3. Glorious Defense: a hit on the exact Armor Class becomes a miss and one use is spent, on the bearer and on an ally within 10 feet; the
 *     contraries: declined, the hit stands and no use is spent; the ally more than 10 feet away, it is not offered.
 * Not played: a monk with 2014 Ki, the paladin's attack after a miss (not carried), a player's client.
 */
import { setUp, part, pause, rollsSince, answering, PHB, MODULE_ID } from "../lib/aiacos-review.mjs";
import { lendTashas, lendCopy, tashasPresent } from "../lib/tashas-2014.mjs";

const C = id => PHB("classes", id);
const reacting = autoReact => ({ usageConfig: { [MODULE_ID]: { autoReact, cost: "free" } } });

export default {
  name: "Tasha's 2014 Hand of Harm and Glorious Defense, told apart from the 2024 features of the same name (issue #518)",

  async run(ctx) {
    const k = await setUp(ctx, ["Guerrier", "Magicien", "Bandit"], { settings: { reactionPrompts: "ask" } });
    if ( !k ) return;
    const [fighter, mage, bandit] = k.tokens;
    ctx.log((await tashasPresent(ctx)) ? "dnd-tashas-cauldron installed: its own items" : "dnd-tashas-cauldron absent: stand-ins of the same shape");
    const rect = await k.gm(`const r = canvas.dimensions.sceneRect; return { x: r.x, y: r.y };`);
    const at = (t, c, r) => k.put(t, rect.x + (c * k.grid), rect.y + (r * k.grid));
    const value = (t, i) => k.gm(`return canvas.scene.tokens.get(args.t).actor.items.get(args.i)?.system.uses.value ?? null;`, { t: t.id, i });
    const drop = (t, ...ids) => k.gm(`const a = canvas.scene.tokens.get(args.t).actor; await a.deleteEmbeddedDocuments("Item", args.ids.filter(i => a.items.get(i))); return true;`, { t: t.id, ids });
    const full = t => k.gm(`const a = canvas.scene.tokens.get(args.t).actor; await a.update({ "system.attributes.hp.value": a.system.attributes.hp.max }); return true;`, { t: t.id });
    const weapon = t => k.gm(`return canvas.scene.tokens.get(args.t).actor.items.find(i => (i.type === "weapon") && i.system.activities.some(a => (a.type === "attack")
      && (a.attack.type.value !== "ranged") && (a.attack.type.classification !== "unarmed")))?.id;`, { t: t.id });
    const read = (t, i) => k.gm(`return game.modules.get("${MODULE_ID}").api.content.identifierOf(canvas.scene.tokens.get(args.t).actor.items.get(args.i));`, { t: t.id, i });
    const nameOf = r => r?.id ?? r;
    await at(fighter, 14, 24); await at(bandit, 15, 24); await at(mage, 15, 25);
    await ctx.setHp(bandit, 300);
    for ( const t of [fighter, mage] ) await full(t);

    await part(ctx, "Identifiers", async () => {
      for ( const [id, own, modern] of [["tcoemerHarmHand0", "tce-hand-of-harm", "hand-of-harm"], ["tcoegloGloriousD", "tce-glorious-defense", "glorious-defense"]] ) {
        const item = await lendTashas(ctx, fighter, id), copy = await lendCopy(ctx, fighter, id);
        const seen = [nameOf(await read(fighter, item)), nameOf(await read(fighter, copy))];
        ctx.expect(seen[0] === own, `the 2014 item reads as ${own} (${seen[0]})`);
        ctx.expect(seen[1] === modern, `a copy without a source still reads as ${modern} (${seen[1]})`);
        await drop(fighter, item, copy);
      }
    });

    if ( !ctx.expect(await k.fight([bandit, fighter, mage]), "combat: the Bandit's turn") ) return;

    await part(ctx, "Glorious Defense", async () => {
      const ids = [await k.lend(fighter, C("phbpdnPaladin000"), { system: { levels: 15 } }), await lendTashas(ctx, fighter, "tcoegloGloriousD")];
      const [, glory] = ids;
      const blade = await weapon(bandit);
      const strike = async (t, autoReact) => {
        await k.gm(`for ( const c of game.combats.get(args.c)?.combatants ?? [] ) await c.unsetFlag("${MODULE_ID}", "turn");
          await canvas.scene.tokens.get(args.t).actor.items.get(args.i).update({ "system.uses.spent": 0 }); return true;`, { c: ctx.ownCombat, t: fighter.id, i: glory });
        await full(t);
        const face = await k.gm(`const a = canvas.scene.tokens.get(args.b).actor.items.get(args.i).system.activities.find(x => x.type === "attack");
          const bonus = Number(String(a.labels.toHit ?? a.labels.modifier ?? "0").replace(/[^0-9-]/g, "")); return canvas.scene.tokens.get(args.t).actor.system.attributes.ac.value - bonus;`, { b: bandit.id, i: blade, t: t.id });
        const u0 = await value(fighter, glory);
        await k.rig(face);
        const u = await k.use(bandit, blade, null, [t], { activityType: "attack", ...reacting(autoReact) }, { wait: 4000 });
        await k.unrig();
        const r = u.r?.targets?.find(x => x.name === t.name) ?? {};
        const out = { hit: r.hit, reaction: r.reaction ?? null, spent: u0 - (await value(fighter, glory)) };
        ctx.log(`${t.name}, ${autoReact}: ${JSON.stringify({ face, ...out, error: u.error })}`);
        return out;
      };
      const own = await strike(fighter, "first");
      ctx.expect((own.hit === false) && (own.spent === 1), `the bearer hit on the exact Armor Class: a miss, one use spent (hit: ${own.hit}, ${own.spent})`);
      const declined = await strike(fighter, "none");
      ctx.expect((declined.hit === true) && (declined.spent === 0), `declined: the hit stands, no use spent (hit: ${declined.hit}, ${declined.spent})`);
      const ally = await strike(mage, "first");
      ctx.expect((ally.hit === false) && (ally.spent === 1), `an ally 5 ft away: the same (hit: ${ally.hit}, ${ally.spent})`);
      await at(fighter, 14, 18);
      const far = await strike(mage, "first");
      ctx.expect((far.hit === true) && (far.spent === 0), `the ally more than 10 feet away: not offered (hit: ${far.hit}, ${far.spent})`);
      await at(fighter, 14, 24);
      await drop(fighter, ...ids);
    });

    await part(ctx, "Hand of Harm", async () => {
      const ids = [await k.lend(fighter, C("phbmnkMonk000000"), { system: { levels: 10 } }), await k.lend(fighter, C("phbmnkMonksFocus")),
        await k.lend(fighter, C("phbmnkUnarmedStr")), await lendTashas(ctx, fighter, "tcoemerHarmHand0")];
      const [, focus, fist] = ids;
      const sword = await weapon(fighter);
      if ( !ctx.expect(await k.turnOf(fighter), "the Guerrier's turn") ) return;
      await ctx.setHp(bandit, 300);
      const hit = async (item, activity, yes, ms=9000) => {
        const since = await ctx.lastMessageId(), f0 = await value(fighter, focus);
        await k.rig(18);
        const a = await answering(ctx, () => k.use(fighter, item, activity, [bandit], { activityType: "attack", usageConfig: { [MODULE_ID]: { autoReact: "none", cost: "free", confirmed: false } } }, { wait: 3000 }), /Hand of Harm/i, yes, ms);
        await pause(3000); await k.unrig();
        const rolls = await rollsSince(ctx, since);
        const out = { seen: a.seen?.buttons ?? null, landed: rolls.length > 0, necrotic: rolls.filter(r => (r.d === "necrotic") || /necrotic/i.test(r.f)).map(r => r.f), spent: f0 - (await value(fighter, focus)) };
        ctx.log(JSON.stringify(out));
        return out;
      };
      const YES = /Hand of Harm|Focus|yes/i, NO = /^Nothing$/i;
      const armed = await hit(sword, null, YES, 7000);
      ctx.expect(armed.landed && !armed.seen && !armed.spent, "a weapon's hit: not offered");
      const no = await hit(fist, "H9sA759bPJSda7L3", NO);
      ctx.expect(!!no.seen && !no.spent && !no.necrotic.length, `an Unarmed Strike, declined: no Focus Point, no necrotic damage (${no.spent})`);
      const one = await hit(fist, "H9sA759bPJSda7L3", YES);
      ctx.expect(!!one.seen && (one.spent === 1) && (one.necrotic.length > 0), `accepted: one Focus Point, necrotic damage (${one.spent}; ${one.necrotic.join(", ")})`);
      const two = await hit(fist, "H9sA759bPJSda7L3", YES, 7000);
      ctx.expect(two.landed && !two.seen && !two.spent, "not offered twice in the turn");
      await drop(fighter, ...ids);
    });

    await k.noErrors();
  }
};
