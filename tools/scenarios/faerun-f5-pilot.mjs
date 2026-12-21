/**
 * Heroes of Faerun F5, brick 7 — richer piloted commands. Arène de test, combat: Magicien 20, Zombi 15, Guerrier 10, Mage 5.
 *  Blade of Disaster (round 1, then 2): the rift's attack reaches 5 feet (data fix, the data said 60); on the cast, two attacks for free,
 *    a third needs a Bonus Action (refused: the Bonus Action is spent by the cast); round 2, a move pays the Bonus Action and opens two
 *    attacks, at two different targets.
 *  Conjure Constructs (round 2): the command on the cast is free; the spirits cannot move before the Magicien has moved (contrary);
 *    once he has, they move 10 feet without any action; a second command costs the action.
 * Restored: combat, concentrations, summoned tokens, positions, Hit Points, lent spells.
 */
import { lend } from "../lib/arcana.mjs";

const MODULE_ID = "dnd5e-combat";
const HOF = id => `Compendium.dnd-heroes-faerun.options.Item.${id}`;
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  name: "faerun F5 — Blade of Disaster: two attacks per command; Conjure Constructs: a free move only once the caster has moved",

  async run(ctx) {
    const present = (await ctx.call("run-script", { code: `return !!game.packs.get("dnd-heroes-faerun.options");` }))?.result;
    if ( !present ) { ctx.log("dnd-heroes-faerun absent: not applicable"); return; }
    const { tokens } = await ctx.scene();
    const names = ["Magicien", "Zombi", "Guerrier", "Mage"];
    if ( !names.every(n => tokens.some(t => t.name === n)) ) { ctx.log(`${names.join(", ")} required: not applicable`); return; }
    const [wizard, zombi, fighter, mage] = await Promise.all(names.map(n => ctx.token(n)));
    const all = [wizard, zombi, fighter, mage];
    const gm = async (code, args={}) => (await ctx.call("run-script", { code, args, waitMs: 20000 }))?.result;
    const grid = await ctx.gridSize();
    const tokens0 = new Set(tokens.map(t => t.id));
    const homes = new Map();
    for ( const t of all ) homes.set(t.id, { pos: await ctx.position(t), hp: await ctx.hp(t) });
    const level = await ctx.engine("setting", { key: "automationLevel", value: "full" });
    ctx.restore(() => ctx.engine("setting", { key: "automationLevel", value: level.before }));
    ctx.restore(async () => {
      if ( ctx.ownCombat ) await ctx.call("end-combat", { combatId: ctx.ownCombat }).catch(() => {});
      ctx.ownCombat = null;
      await gm(`const a = canvas.scene.tokens.get(args.id)?.actor; if ( a?.concentration?.effects?.size ) await a.endConcentration(); return true;`,
        { id: wizard.id }).catch(() => {});
      await pause(1500);
      for ( const t of await ctx.liveTokens() ) if ( !tokens0.has(t.id) ) await ctx.call("delete-scene-object", { type: "Token", objectId: t.id }).catch(() => {});
      for ( const t of all ) {
        const h = homes.get(t.id);
        await ctx.call("move-token", { tokenId: t.id, x: h.pos.x, y: h.pos.y, elevation: h.pos.elevation }).catch(() => {});
        await ctx.setHp(t, h.hp?.value ?? h.hp).catch(() => {});
      }
    });
    const blade = (await lend(ctx, wizard, HOF("hofBladeofDisast"), { system: { method: "atwill" } })).itemId;
    const constructs = (await lend(ctx, wizard, HOF("hofConjureConstr"), { system: { method: "atwill" } })).itemId;
    if ( !ctx.expect(!!blade && !!constructs, "Blade of Disaster and Conjure Constructs lent to the Magicien") ) return;

    // The places: the rift east of the Magicien, the Zombi next to it, the Mage two squares below the Zombi.
    const w = homes.get(wizard.id).pos;
    const at = (dx, dy) => ({ x: w.x + (dx * grid), y: w.y + (dy * grid) });
    for ( const [t, p] of [[zombi, at(4, 0)], [mage, at(4, 2)], [fighter, at(-3, 3)]] ) await ctx.call("move-token", { tokenId: t.id, ...p, elevation: 0 });
    await ctx.setHp(zombi, 300);
    await ctx.setHp(mage, 300);
    await pause(1000);

    // Combat, fixed initiative, the Magicien's turn.
    const order = [wizard, zombi, fighter, mage];
    await ctx.startCombat(order);
    const state = async () => { const s = await ctx.combat(); return s.combat ?? s.combats?.[0] ?? s; };
    for ( const [i, t] of order.entries() ) {
      const c = (await state()).combatants.find(x => x.tokenId === t.id);
      await ctx.call("set-initiative", { combatId: ctx.ownCombat, combatantId: c.id, value: 20 - (5 * i) });
    }
    const current = async () => { const c = await state(); return c.combatants?.find(x => x.id === c.currentCombatantId)?.tokenId; };
    for ( let i = 0; (i < 6) && ((await current()) !== wizard.id); i++ ) { await ctx.call("previous-turn", { combatId: ctx.ownCombat }); await pause(1200); }
    if ( !ctx.expect((await current()) === wizard.id, "the Magicien's turn") ) return;
    const advanceTo = async token => {
      for ( let i = 0; (i < 8) && ((await current()) !== token.id); i++ ) { await ctx.nextTurn(); await pause(2000); }
      return (await current()) === token.id;
    };

    const budget = async () => (await ctx.engine("budget", { tokenId: wizard.id })) ?? {};
    const command = objectId => gm(`const c = game.combats.get(args.combat)?.combatants.find(x => x.tokenId === args.caster);
      return (c?.getFlag("${MODULE_ID}", "commands") ?? {})[args.object] ?? null;`, { combat: ctx.ownCombat, caster: wizard.id, object: objectId });
    const pos = async t => { const { data } = await ctx.call("get-scene-object", { type: "Token", objectId: t.id }); return { x: data.x, y: data.y }; };
    const refusal = async (name, ms) => {
      for ( const stop = Date.now() + ms; Date.now() < stop; ) {
        const r = await ctx.call("list-dialogs", { dialogsOnly: true, waitMs: 500 }).catch(() => null);
        const d = (r?.windows ?? []).find(x => (x.title ?? "").endsWith(` — ${name}`) && (x.buttons ?? []).some(b => b.action === "cancel"));
        if ( d ) return d;
      }
      return null;
    };
    let refused = null;
    /** An engine move of `t` to the square `p`; a refusal window is answered "cancel" and kept in `refused`. */
    const moveTo = async (t, p) => {
      refused = null;
      const going = ctx.engine("move", { tokenId: t.id, point: { x: p.x + (grid / 2), y: p.y + (grid / 2) } });
      if ( (await Promise.race([going.then(() => "done"), pause(2500).then(() => "wait")])) === "wait" ) {
        const d = await refusal(t.name, 6000);
        if ( d ) {
          refused = [d.title, d.content, d.text].filter(Boolean).join(" ").replace(/\s+/g, " ").slice(0, 160);
          await ctx.call("answer-dialog", { id: d.id, button: "cancel" });
        }
      }
      await going;
      await pause(1500);
      return pos(t);
    };
    const itemOf = (t, type) => gm(`const a = canvas.scene.tokens.get(args.id)?.actor;
      const item = a?.items.find(i => i.system.activities?.some(x => x.type === args.type));
      const act = item?.system.activities.find(x => x.type === args.type);
      return item ? { id: item.id, name: item.name, activity: act.id, range: act.range?.value ?? null } : null;`, { id: t.id, type });
    const use = async (t, item, target, activityId=null) => {
      await ctx.use({ tokenId: t.id, itemId: item.id, ...(activityId ? { activityId } : { activityType: "attack" }), targetTokenIds: [target.id] });
      await pause(3000);
    };
    const summon = async (itemId, p) => {
      const s = await ctx.engine("summonAt", { tokenId: wizard.id, itemId, x: p.x, y: p.y });
      await pause(2500);
      return s?.tokens?.[0] ?? null;
    };

    // ---- Blade of Disaster, round 1 ----
    const rift = await summon(blade, at(3, 0));
    await pause(1500);
    if ( !ctx.expect(!!rift, `the rift is placed (${rift?.name ?? "nothing"})`) ) return;
    const strike = await itemOf(rift, "attack");
    if ( !ctx.expect(!!strike, `the rift has its attack (${strike?.name ?? "none"})`) ) return;
    ctx.expect(String(strike.range) === "5", `the rift's attack reaches 5 feet, not 60 (${strike.range})`);
    const afterCast = (await budget()).bonus;
    await use(rift, strike, zombi);
    await use(rift, strike, zombi);
    const twice = await command(rift.id);
    ctx.expect((twice?.used === 2) && ((await budget()).bonus === afterCast),
      `on the cast, two attacks for free (${JSON.stringify(twice)}; Bonus Action ${afterCast} → ${(await budget()).bonus})`);
    const third = await ctx.engine("issues", { tokenId: rift.id, itemId: strike.id, activityType: "attack" });
    ctx.expect((afterCast === 0) ? (third.length > 0) : !third.length,
      `a third attack needs a new command: ${afterCast === 0 ? "refused, no Bonus Action left" : "it pays the Bonus Action"} (${third.join(" | ") || "no issue"})`);

    // ---- round 2: a move pays the Bonus Action and opens two attacks, at two targets ----
    // The Guerrier's turn, not the Zombi's: two 10d6 attacks may have killed the Zombi, and a defeated combatant does not play.
    if ( !ctx.expect(await advanceTo(fighter), "the Guerrier's turn") ) return;
    if ( !ctx.expect(await advanceTo(wizard), "round 2: the Magicien's turn") ) return;
    const fresh = (await budget()).bonus;
    const r1 = await moveTo(rift, at(3, 1));
    ctx.expect((r1.y === at(3, 1).y) && (fresh === 1) && ((await budget()).bonus === 0),
      `round 2: the rift moves, the command pays the Bonus Action (${fresh} → ${(await budget()).bonus}; refusal: ${refused ?? "none"})`);
    for ( const t of [zombi, mage] ) await ctx.setHp(t, 300);
    await use(rift, strike, zombi);
    await use(rift, strike, mage);
    const two = await command(rift.id);
    const hurt = [(await ctx.hp(zombi)), (await ctx.hp(mage))].map(h => h?.value ?? h);
    ctx.log(`round 2 command ${JSON.stringify(two)}; Zombi ${hurt[0]}, Mage ${hurt[1]}`);
    ctx.expect((two?.used === 2) && ((await budget()).bonus === 0), `two attacks after the move, Zombi then Mage, no second Bonus Action (${JSON.stringify(two)})`);
    const more = await ctx.engine("issues", { tokenId: rift.id, itemId: strike.id, activityType: "attack" });
    ctx.expect(more.length > 0, `a third attack in round 2 is refused (${more.join(" | ") || "no issue"})`);
    await gm(`const a = canvas.scene.tokens.get(args.id)?.actor; if ( a?.concentration?.effects?.size ) await a.endConcentration(); return true;`, { id: wizard.id });
    await pause(2500);
    ctx.expect(!(await ctx.liveTokens()).some(t => t.id === rift.id), "the concentration ended: the rift is gone");

    // ---- Conjure Constructs, round 2 ----
    const spirits = await summon(constructs, at(4, 3));
    if ( !ctx.expect(!!spirits, `the spirits are placed (${spirits?.name ?? "nothing"})`) ) return;
    const force = await itemOf(spirits, "save");
    if ( !ctx.expect(!!force, `the spirits have Clockwork Force (${force?.name ?? "none"})`) ) return;
    const before = await budget();
    await use(spirits, force, mage, force.activity);
    const once = await command(spirits.id);
    ctx.expect((once?.used === 1) && ((await budget()).action === before.action), `the command on the cast is free (${JSON.stringify(once)}; action ${before.action} → ${(await budget()).action})`);
    const s0 = await pos(spirits);
    const still = await moveTo(spirits, at(4, 5));
    ctx.expect((still.y === s0.y) && !!refused, `the Magicien has not moved: the spirits stay (${refused ?? "no refusal"})`);
    const w1 = await moveTo(wizard, at(0, 1));
    if ( !ctx.expect(w1.y === at(0, 1).y, "the Magicien moves 5 feet") ) return;
    const kept = await budget();
    const moved = await moveTo(spirits, at(4, 5));
    const after = await budget();
    ctx.expect((moved.y === at(4, 5).y) && (after.action === kept.action) && (after.bonus === kept.bonus),
      `the Magicien has moved: the spirits move 10 feet without an action (action ${kept.action} → ${after.action}, Bonus Action ${kept.bonus} → ${after.bonus}; refusal: ${refused ?? "none"})`);
    const second = await ctx.engine("issues", { tokenId: spirits.id, itemId: force.id, activityId: force.activity });
    ctx.expect((after.action > 0) ? !second.length : (second.length > 0),
      `a second command costs the action (action left ${after.action}; ${second.join(" | ") || "no issue"})`);
    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
