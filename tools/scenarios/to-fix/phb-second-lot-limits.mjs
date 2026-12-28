/**
 * Known limits of three entries of the Player's Handbook second lot (content/players-handbook-second-lot.mjs, each said in its comment). Every
 * check says what the text asks, and fails today:
 *  1. Unbreakable Majesty: the save is not a choice of the bard, and only a creature's first hit on a turn calls for it;
 *  2. Relentless Avenger: "you can reduce": the paladin is asked;
 *  3. Improved Duplicity: the allies get the Advantage too.
 * Arène de test: Guerrier, Magicien, Bandit, Zombi.
 */
import { setUp, part, pause, PHB, MODULE_ID } from "../../lib/aiacos-review.mjs";

const C = id => PHB("classes", id);

export default {
  name: "to fix — Player's Handbook, second lot: what three entries do not carry",

  async run(ctx) {
    const k = await setUp(ctx, ["Guerrier", "Magicien", "Bandit", "Zombi"], { settings: { reactionPrompts: "ask" } });
    if ( !k ) return;
    const [fighter, mage, bandit, zombi] = k.tokens;
    const rect = await k.gm(`const r = canvas.dimensions.sceneRect; return { x: r.x, y: r.y };`);
    const at = (t, c, r) => k.put(t, rect.x + (c * k.grid), rect.y + (r * k.grid));
    const weapon = t => k.gm(`return canvas.scene.tokens.get(args.t).actor.items.find(i => (i.type === "weapon") && i.system.activities.some(a => (a.type === "attack") && (a.attack.type.value !== "ranged")))?.id;`, { t: t.id });
    const ready = () => k.gm(`for ( const c of game.combats.get(args.c)?.combatants ?? [] ) await c.unsetFlag("${MODULE_ID}", "turn"); return true;`, { c: ctx.ownCombat });
    /** Every window seen while `act` runs; the first button is clicked when the text matches `yes`. */
    const watch = async (act, ms, yes) => {
      const seen = [], known = new Set(((await ctx.call("list-dialogs", {}).catch(() => null))?.windows ?? []).map(w => w.id));
      const going = act();
      for ( const stop = Date.now() + ms; Date.now() < stop; ) {
        for ( const w of (await ctx.call("list-dialogs", { waitMs: 600, details: true, excludeIds: [...known] }).catch(() => null))?.windows ?? [] ) {
          known.add(w.id);
          const text = `${w.title} ${w.content ?? w.text ?? ""} ${(w.buttons ?? []).map(b => b.label).join(" / ")}`.replace(/\s+/g, " ");
          seen.push(text.slice(0, 140));
          if ( yes.test(text) ) await ctx.call("answer-dialog", { id: w.id, button: w.buttons?.[0]?.action }).catch(() => {});
        }
      }
      return { seen, out: await going };
    };
    await at(fighter, 14, 24); await at(bandit, 15, 24); await at(zombi, 20, 28); await at(mage, 15, 25);
    for ( const t of [bandit, zombi] ) await ctx.setHp(t, 300);
    await ctx.setHp(mage, 200);

    await part(ctx, "Improved Duplicity", async () => {
      await k.lend(mage, C("phbclcImprovedDu"));
      const invoke = await k.lend(mage, C("phbclcInvokeDupl"));
      const s = await ctx.engine("summonAt", { tokenId: mage.id, itemId: invoke, x: rect.x + (19 * k.grid), y: rect.y + (28 * k.grid) });
      await pause(2500);
      const adv = async t => (await ctx.engine("attackReasons", { attackerId: t.id, targetId: zombi.id, itemId: await weapon(t) })).advantage;
      const own = await adv(mage), ally = await adv(fighter);
      ctx.expect(own.length > 0, `control, the cleric against a creature next to the illusion: Advantage (${own.join(", ") || "none"})`);
      ctx.expect(ally.length > 0, `an ally against the same creature: Advantage too (${ally.join(", ") || "none"})`);
      for ( const t of s?.tokens ?? [] ) await ctx.call("delete-scene-object", { type: "Token", objectId: t.id }).catch(() => {});
    });

    if ( !ctx.expect(await k.fight([bandit, fighter, mage, zombi]), "combat: the Bandit's turn") ) return;

    await part(ctx, "Unbreakable Majesty", async () => {
      await k.lend(mage, C("phbbrdBard000000"), { system: { levels: 14 } });
      const majesty = await k.lend(mage, C("phbbrdUnbreakabl")), blade = await weapon(bandit);
      await k.use(mage, majesty, "FyhxcGTa0d3Q8Oum", [mage], { usageConfig: { [MODULE_ID]: { cost: "free" } } });
      const strike = () => watch(async () => {
        await k.rig(19, 1);
        const u = await k.use(bandit, blade, null, [mage], { activityType: "attack", usageConfig: { [MODULE_ID]: { autoReact: "ask", cost: "free" } } }, { wait: 2500 });
        await k.unrig();
        return u.r?.targets?.find(t => t.name === mage.name)?.hit ?? null;
      }, 7000, /Majest/i);
      const one = await strike();
      await ready();
      const two = await strike();
      ctx.log(JSON.stringify({ one, two }));
      ctx.expect(one.out === false, `control, first hit, save failed: a miss (hit: ${one.out})`);
      ctx.expect(!one.seen.some(t => /Majest/i.test(t)), `the save is not a choice: no question (${one.seen.join(" | ") || "none"})`);
      ctx.expect(two.out === true, `second hit of the same turn: no save, it lands (hit: ${two.out})`);
    });

    await part(ctx, "Relentless Avenger", async () => {
      await at(mage, 9, 20);
      await k.lend(fighter, C("phbpdnRelentless"));
      await k.turnOf(fighter);
      if ( !ctx.expect(await k.turnOf(bandit), "the Bandit's next turn") ) return;
      await ready();
      await at(bandit, 15, 24);
      const p = await ctx.position(bandit);
      await k.rig(19, 1);
      const r = await watch(() => ctx.engine("move", { tokenId: bandit.id, point: { x: p.x + (4.5 * k.grid), y: p.y + (0.5 * k.grid) } }, { timeoutMs: 45000 }).catch(e => e.message), 9000, /leaves your reach/);
      await k.unrig();
      const walk = await k.gm(`return canvas.scene.tokens.get(args.t).actor.system.attributes.movement.walk;`, { t: bandit.id });
      ctx.log(JSON.stringify({ r, walk }));
      ctx.expect(walk === 0, `control, the Opportunity Attack hits: Speed 0 (${walk})`);
      ctx.expect(r.seen.some(t => /Relentless/i.test(t)), `the paladin is asked before the Speed goes to 0 (${r.seen.join(" | ") || "nothing"})`);
    });
    await k.noErrors();
  }
};
