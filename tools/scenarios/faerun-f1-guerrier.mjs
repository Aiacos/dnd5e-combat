/**
 * Heroes of Faerun F1, Fighter (Banneret of the Purple Dragon Knight): Team Tactics (rule on `group-recovery`) and Shared Resilience
 * (`shared-resilience`), premium module `dnd-heroes-faerun` 2.1.1. « Arène de test »: the Guerrier (raised to Fighter 7, then 15),
 * allies Clerc and Paladin, hostile Mage (Command lent, at will) and Bandit.
 * Team Tactics (Group Recovery used by hand: the trigger after Second Wind is lot F4):
 *  - Fighter 7, one ally of two chosen: only the chosen one carries the effect; Advantage on an attack, a check and a save (three rolls);
 *  - the contrary: Fighter 6, no effect posed;
 *  - in combat, the effect is still there at the start of the ally's turn, of the Paladin's and of the Bandit's (the last turn before the
 *    Fighter's), gone at the start of the Fighter's next turn (`effectEnds: casterTurnStart`);
 *  - out of combat, the effect lasts the 6 seconds the rule gives it (`effectDurations`): there at 3 s, gone once world time is past 6 s.
 * Shared Resilience (Fighter 15, Indomitable lent with one use, the Mage casts Command on the Clerc, her save forced to a natural 1):
 *  - the Guerrier, 15 ft away, is asked; yes: Indomitable spent, Reaction spent, the reroll is a single d20 + 15 (the Fighter's level)
 *    on the card, the new roll stands, the Clerc is no longer under Command;
 *  - the contraries: no (nothing spent), Reaction already spent, no Indomitable use left, ally 70 ft away, Fighter Blinded (does not see
 *    her), Fighter Incapacitated, an enemy's failed save (the Bandit), the Fighter's own failed save: no question each time.
 * Shared Resilience on a Concentration save (Fighter 15, the Paladin concentrating on Bless within 60 ft, 10 damage, her d20 forced to 1): the
 *  Fighter is asked; yes: the reroll (d20 forced to 12, + 15) keeps her concentration, Indomitable and the Reaction spent; no: the
 *  concentration ends, nothing spent; the Fighter's own failed Concentration save: Indomitable is offered, Shared Resilience is not.
 * Restores: levels, lent items, effects, positions, Hit Points, the combat.
 */
import { answerChoice, lend, openDialogs } from "../lib/arcana.mjs";

const MODULE_ID = "dnd5e-combat";
const HOF = id => `Compendium.dnd-heroes-faerun.options.Item.${id}`;
const COMMAND = "Compendium.dnd-players-handbook.spells.Item.phbsplCommand000";
const INDOMITABLE = "Compendium.dnd-players-handbook.classes.Item.phbftrIndomitabl";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const accept = buttons => buttons[1]?.action ?? null;
const refuse = buttons => buttons[0]?.action ?? null;

export default {
  name: "faerun F1 — Banneret : Tactique d'équipe (Récupération de groupe) et Résilience partagée",

  async run(ctx) {
    const { tokens } = await ctx.scene();
    const need = ["Guerrier", "Clerc", "Paladin", "Mage", "Bandit"];
    if ( need.some(n => !tokens.some(t => t.name === n)) ) { ctx.log(`${need.join(", ")} required: not applicable`); return; }
    const present = (await ctx.call("run-script", { code: `return !!game.packs.get("dnd-heroes-faerun.options");` }))?.result;
    if ( !present ) { ctx.log("dnd-heroes-faerun missing: not applicable"); return; }
    const fighter = await ctx.token("Guerrier");
    const cleric = await ctx.token("Clerc");
    const paladin = await ctx.token("Paladin");
    const mage = await ctx.token("Mage");
    const bandit = await ctx.token("Bandit");
    const grid = await ctx.gridSize();
    const all = [fighter, cleric, paladin, mage, bandit];
    const homes = new Map();
    for ( const t of all ) homes.set(t.id, { ...(await ctx.position(t)), hp: await ctx.hp(t) });
    const home = homes.get(fighter.id);
    const place = (t, dx, dy) => ctx.call("move-token", { tokenId: t.id, x: home.x + (dx * grid), y: home.y + (dy * grid), elevation: 0 });
    const page = async (code, args={}) => (await ctx.call("run-script", { code, args, waitMs: 30000 }))?.result;

    const { before: fixes0 } = await ctx.engine("setting", { key: "dataFixes", value: true });
    ctx.restore(() => ctx.engine("setting", { key: "dataFixes", value: fixes0 }));
    const { before: prompts0 } = await ctx.engine("setting", { key: "reactionPrompts", value: "ask" });
    ctx.restore(() => ctx.engine("setting", { key: "reactionPrompts", value: prompts0 }));

    const clean = async () => {
      for ( const t of [cleric, paladin, fighter] ) {
        await ctx.removeEffectsFrom(t, "command").catch(() => {});
        await ctx.removeEffectsNamed(t, /^(Command|Injonction|Advantage on D20|Avantage)/i).catch(() => {});
      }
      await ctx.call("set-status", { tokenId: fighter.id, statusId: "blinded", active: false }).catch(() => {});
      await ctx.removeStatusEffects(fighter, "incapacitated").catch(() => {});
    };
    ctx.restore(async () => {
      await clean();
      for ( const t of all ) {
        const h = homes.get(t.id);
        await ctx.call("move-token", { tokenId: t.id, x: h.x, y: h.y, elevation: h.elevation }).catch(() => {});
        await ctx.setHp(t, h.hp?.value ?? h.hp).catch(() => {});
      }
    });

    // The Guerrier's level: Fighter 7 (Banneret level), then 15.
    const actor = await ctx.call("get-actor", { actorId: fighter.actorId });
    const cls = (actor.items ?? []).find(i => (i.type === "class") && (i.system?.identifier === "fighter"));
    if ( !ctx.expect(!!cls, "the Guerrier has its fighter class") ) return;
    const setLevel = n => ctx.call("upsert-actor-item", { actorId: fighter.actorId, itemData: { "system.levels": n }, match: { path: "_id", value: cls._id } });
    ctx.restore(() => setLevel(cls.system.levels).catch(() => {}));

    await place(fighter, 0, 0);
    await place(cleric, 3, 0);
    await place(paladin, 3, 2);
    await place(mage, 8, 0);
    await place(bandit, 8, 2);
    await pause(1000);

    // ---- Team Tactics ------------------------------------------------------------------------------------------------------
    await setLevel(7);
    await pause(500);
    const recovery = (await lend(ctx, fighter, HOF("hofPdkGroupRecov"))).itemId;
    // The dataFixes of the lent item are written a moment after it exists (none for this item); the activity's remote effect is dnd5e's.
    // `placed`: the effect is expected on the first target; without it a fixed pause (who must NOT carry it is checked).
    const useRecovery = async (targets, { placed=false }={}) => {
      await clean();
      // (consume: false below: no use is spent)
      await pause(500);
      const u = await ctx.use({ tokenId: fighter.id, itemId: recovery, activityType: "heal", consume: false, targetTokenIds: targets.map(t => t.id) });
      // The healing waits for the click of the card (api.mcp.rollCard), as in the scenario `clerc`.
      await ctx.quiet("the card posted");
      await ctx.engine("rollCard", { messageId: u.usageMessageId });
      await ctx.settle(u.usageMessageId, { timeoutMs: 30000 }).catch(() => null);
      if ( placed ) await ctx.until(`the effect on ${targets[0].name}`, async () => (await advOf(targets[0])) === 1);
      else await pause(2500);
      return u;
    };
    const advOf = async t => (await page(`return canvas.tokens.get(args.t).actor.effects.filter(e => String(e.origin ?? "").endsWith(".Activity.GKue41K0GkjUEzJk")).length;`, { t: t.id }));

    await useRecovery([cleric]);
    ctx.log(`fighter level: ${await page("return canvas.tokens.get(args.t).actor.getRollData().classes.fighter.levels;", { t: fighter.id })}`);
    ctx.expect((await advOf(cleric)) === 1, `Guerrier 7, Clerc chosen: the Clerc carries the Récupération de groupe effect (${await advOf(cleric)})`);
    ctx.expect((await advOf(paladin)) === 0, `the Paladin, inside the Emanation but not chosen: no effect (${await advOf(paladin)})`);

    /** A d20 of the ally with her mode read from the roll (2 d20 = Advantage), without any card. */
    const modes = async () => page(`
      const a = canvas.tokens.get(args.t).actor;
      const mace = a.items.find(i => i.type === "weapon" && i.system.activities.some(x => x.type === "attack"));
      const read = r => ({ mode: r?.[0]?.options?.advantageMode ?? null, d20: r?.[0]?.dice?.find(d => d.faces === 20)?.number ?? null });
      const save = await a.rollSavingThrow({ ability: "con" }, { configure: false }, { create: false });
      const check = await a.rollAbilityCheck({ ability: "wis" }, { configure: false }, { create: false });
      const attack = mace ? await mace.system.activities.find(x => x.type === "attack").rollAttack({}, { configure: false }, { create: false }) : null;
      return { save: read(save), check: read(check), attack: attack ? read(attack) : null };`, { t: cleric.id });
    const withAdvantage = await modes();
    ctx.log(`with the effect: ${JSON.stringify(withAdvantage)}`);
    for ( const k of ["save", "check", "attack"] ) {
      ctx.expect(withAdvantage[k]?.mode === 1 && withAdvantage[k]?.d20 === 2, `Advantage on the ally's ${k} roll (${JSON.stringify(withAdvantage[k])})`);
    }
    await clean();
    const without = await modes();
    ctx.expect(["save", "check", "attack"].every(k => (without[k]?.d20 === 1) && !without[k]?.mode), `without the effect: a single d20, no mode (${JSON.stringify(without)})`);

    // Out of combat the rule gives the effect 6 seconds: there at 3 s, gone past 6 s (the effect has no duration of its own).
    let advanced = 0;
    const advance = async (seconds, then=null) => { await ctx.engine("advanceTime", { seconds }); advanced += seconds; if ( then ) await then(); else await pause(3500); };
    const over = () => ctx.until("the Clerc's Advantage ended", async () => (await advOf(cleric)) === 0);
    ctx.restore(async () => { if ( advanced ) await ctx.engine("advanceTime", { seconds: -advanced }).catch(() => {}); });
    await useRecovery([cleric], { placed: true });
    const placed = await page(`const e = canvas.tokens.get(args.t).actor.effects.find(e => String(e.origin ?? "").endsWith(".Activity.GKue41K0GkjUEzJk"));
      return e ? { value: e.duration.value, units: e.duration.units } : null;`, { t: cleric.id });
    ctx.expect(placed?.value === 6 && placed?.units === "seconds", `out of combat the effect lasts 6 seconds (${JSON.stringify(placed)})`);
    await advance(3);
    ctx.expect((await advOf(cleric)) === 1, `out of combat, 3 s later: still there (${await advOf(cleric)})`);
    await advance(6, over);
    ctx.expect((await advOf(cleric)) === 0, `out of combat, past 6 s: gone (${await advOf(cleric)})`);

    // Contrary: Fighter 6.
    await setLevel(6);
    await pause(500);
    await useRecovery([cleric]);
    ctx.expect((await advOf(cleric)) === 0, `Guerrier 6: no effect placed (${await advOf(cleric)})`);
    await setLevel(7);
    await pause(500);

    // In combat: the effect lasts through the ally's turn, and ends at the start of the Fighter's next turn.
    await clean();
    await ctx.startCombat([fighter, cleric, paladin, bandit]);
    await ctx.quiet("the combat started");
    const current = async () => { const s = await ctx.combat(); const c = s.combat ?? s.combats?.[0] ?? s; return c.combatants?.find(x => x.id === c.currentCombatantId)?.tokenId ?? null; };
    const cb = (await ctx.combat()); const live = cb.combat ?? cb.combats?.[0] ?? cb;
    for ( const [t, n] of [[fighter, 20], [cleric, 15], [paladin, 10], [bandit, 5]] ) {
      await ctx.call("set-initiative", { combatantId: live.combatants.find(x => x.tokenId === t.id).id, value: n, combatId: ctx.ownCombat });
    }
    for ( let i = 0; (i < 4) && ((await current()) !== fighter.id); i++ ) { await ctx.call("previous-turn", { combatId: ctx.ownCombat }); await ctx.quiet("back to the Guerrier's turn"); }
    ctx.expect((await current()) === fighter.id, "combat: the Guerrier's turn");
    await useRecovery([cleric], { placed: true });
    ctx.expect((await advOf(cleric)) === 1, "combat: the effect is placed during the Guerrier's turn");
    await ctx.call("next-turn", { combatId: ctx.ownCombat }); await pause(2500);
    ctx.expect((await current()) === cleric.id, "combat: the Clerc's turn");
    ctx.expect((await advOf(cleric)) === 1, `combat: on the Clerc's turn, just before the Guerrier's, the Advantage is still there (${await advOf(cleric)})`);
    await ctx.call("next-turn", { combatId: ctx.ownCombat }); await pause(2500);
    ctx.expect((await current()) === paladin.id && (await advOf(cleric)) === 1, `combat: at the Paladin's turn the effect is still there (${await advOf(cleric)})`);
    await ctx.call("next-turn", { combatId: ctx.ownCombat }); await pause(2500);
    ctx.expect((await current()) === bandit.id && (await advOf(cleric)) === 1, `combat: at the last turn before the Fighter's (the Bandit's, initiative 5) the effect is still there (${await advOf(cleric)})`);
    await ctx.call("next-turn", { combatId: ctx.ownCombat }); await over();
    ctx.expect((await current()) === fighter.id, "combat: the Guerrier's next turn");
    ctx.expect((await advOf(cleric)) === 0, `combat: at the start of the Guerrier's next turn, the Advantage has ended (${await advOf(cleric)})`);
    await ctx.call("end-combat", { combatId: ctx.ownCombat }).catch(() => {});
    ctx.ownCombat = null;
    await clean();

    // ---- Shared Resilience ------------------------------------------------------------------------------------------------
    await setLevel(15);
    await pause(500);
    const command = (await lend(ctx, mage, COMMAND, { system: { method: "atwill" } })).itemId;
    const indomitable = (await lend(ctx, fighter, INDOMITABLE, { system: { uses: { max: "1", spent: 0 } } })).itemId;
    await lend(ctx, fighter, HOF("hofPdkSharedResi"));
    await place(fighter, 0, 0);
    await place(cleric, 3, 0);
    await place(mage, 8, 0);
    await place(bandit, 8, 2);
    await pause(1000);
    await ctx.startCombat([fighter, cleric, mage, bandit]);
    await ctx.quiet("the combat started");
    const cb2 = await ctx.combat(); const live2 = cb2.combat ?? cb2.combats?.[0] ?? cb2;
    for ( const [t, n] of [[fighter, 20], [cleric, 15], [mage, 10], [bandit, 5]] ) {
      await ctx.call("set-initiative", { combatantId: live2.combatants.find(x => x.tokenId === t.id).id, value: n, combatId: ctx.ownCombat });
    }
    const spentOf = async () => (await page("return canvas.tokens.get(args.t).actor.items.get(args.i).system.uses.spent;", { t: fighter.id, i: indomitable }));
    const setSpent = n => ctx.call("upsert-actor-item", { actorId: fighter.actorId, itemData: { "system.uses.spent": n }, match: { path: "_id", value: indomitable } });
    const reactionLeft = async () => (await ctx.engine("budget", { tokenId: fighter.id }).catch(() => null))?.reaction;
    const resetReaction = () => ctx.call("run-script", { code: `const c = game.combats.get(args.c)?.combatants.find(x => x.tokenId === args.t);
      if ( c ) await c.unsetFlag("dnd5e-combat", "turn");`, args: { c: ctx.ownCombat, t: fighter.id } }).catch(() => {});
    const MODE_EFFECT = "Essai : mode des sauvegardes de Sagesse";
    const d20sOf = id => page("const r = game.messages.get(args.id)?.rolls?.[0]; return r ? { formula: r.formula, total: r.total, d20: r.dice.filter(d => d.faces === 20).map(d => d.results.map(x => x.result)) } : null;", { id });
    const SHARED = /Shared Resilience|Résilience partagée/i;

    /** The Mage casts Command on `target`, her save forced (`dice`); the Fighter's question answered by `pick` (the reroll die forced to `reroll`). */
    const commandSave = async (target, { dice=[1], reroll=12, re=SHARED, pick=accept, mode=0, blind=false, incapacitated=false }={}) => {
      await clean();
      if ( blind ) await ctx.call("set-status", { tokenId: fighter.id, statusId: "blinded", active: true });
      if ( incapacitated ) await ctx.call("set-status", { tokenId: fighter.id, statusId: "incapacitated", active: true });
      await ctx.removeEffectsNamed(target, new RegExp(MODE_EFFECT)).catch(() => {});
      if ( mode ) {
        await ctx.call("upsert-embedded-effect", { documentType: "Actor", id: target.actorId, effectData: { name: MODE_EFFECT, img: "icons/svg/upgrade.svg",
          transfer: false, disabled: false, changes: [{ key: "system.abilities.wis.save.roll.mode", value: mode, type: "add", phase: "initial" }] } });
      }
      await pause(500);
      const known = await openDialogs(ctx);
      const since = await ctx.lastMessageId();
      await ctx.engine("rigD20", { sequence: dice });
      const u = await ctx.use({ tokenId: mage.id, itemId: command, consume: false, targetTokenIds: [target.id] });
      const asked = await answerChoice(ctx, re, pick, { ms: 12000, known, before: () => ctx.engine("rigD20", { face: reroll, count: 1 }) });
      const r = await ctx.settle(u.usageMessageId, { timeoutMs: 45000 }).catch(() => null);
      // A reroll accepted has its card to read; else a fixed pause (nothing must be spent, no card must come).
      if ( asked && (pick === accept) ) await ctx.quiet("the reroll and its follow-ups"); else await pause(2000);
      const msgs = await ctx.messagesSince(since);
      const cardMsg = msgs.find(m => m.flags?.[MODULE_ID]?.rollBonus?.reroll);
      const saveMsg = msgs.find(m => (m.type === "save") && (m.alias === target.name));
      await ctx.removeEffectsNamed(target, new RegExp(MODE_EFFECT)).catch(() => {});
      return { asked, r, card: cardMsg ? await d20sOf(cardMsg.id) : null, flag: cardMsg?.flags?.[MODULE_ID]?.rollBonus ?? null,
        save: saveMsg ? await d20sOf(saveMsg.id) : null, verdict: r?.targets?.find(t => t.name === target.name) ?? null };
    };
    const fresh = async () => { await setSpent(0); await resetReaction(); await pause(600); };

    // Yes: a Clerc 15 ft away fails her Wisdom save (natural 1): the Fighter is asked; accepted, the reroll (12) rescues her.
    await fresh();
    const yes = await commandSave(cleric, { dice: [1], reroll: 12 });
    ctx.log(`Résilience partagée, yes: ${JSON.stringify({ asked: yes.asked?.title, flag: yes.flag, card: yes.card?.formula, verdict: yes.verdict?.save })}`);
    ctx.expect(!!yes.asked, "Résilience partagée: the ally at 15 ft fails the save, the Guerrier is asked");
    ctx.expect(yes.card?.d20?.length === 1 && yes.card.d20[0].length === 1 && /^1d20/.test(String(yes.card.formula).replace(/\s+/g, "")), `the reroll card is a single d20 (${yes.card?.formula})`);
    ctx.expect(yes.flag?.reroll?.new - 12 === 15, `the bonus is the Guerrier's fighter level, 15 (${yes.flag?.reroll?.new} for a d20 of 12)`);
    ctx.expect(yes.flag?.reroll?.old === 1, `the rerolled d20 is the Clerc's 1 (${yes.flag?.reroll?.old})`);
    ctx.expect((await spentOf()) === 1, `Inflexible spent one use (${await spentOf()})`);
    ctx.expect((await reactionLeft()) === 0, `the Guerrier's Reaction is spent (${await reactionLeft()})`);
    ctx.expect(yes.verdict?.save?.success === true, `the new roll stands: the save succeeds (${JSON.stringify(yes.verdict?.save)})`);
    ctx.expect(yes.verdict?.save?.total === yes.save?.total + yes.flag?.added, `the resolution's save follows the card (${yes.verdict?.save?.total} / ${yes.save?.total} + ${yes.flag?.added})`);

    // Contrary: the Reaction already spent (the same round, Indomitable given back): no question.
    await setSpent(0);
    const noReaction = await commandSave(cleric, { dice: [1], pick: () => null });
    ctx.expect(!noReaction.asked, `Reaction already spent: no question (${noReaction.asked?.title ?? "none"})`);

    // Contrary: no Indomitable use left, the Reaction free.
    await resetReaction(); await setSpent(1); await pause(600);
    const noUse = await commandSave(cleric, { dice: [1], pick: () => null });
    ctx.expect(!noUse.asked, `no Inflexible use left: no question (${noUse.asked?.title ?? "none"})`);

    // Contrary: refused — nothing is spent, the Command stands.
    await fresh();
    const declined = await commandSave(cleric, { dice: [1], pick: refuse });
    ctx.expect(!!declined.asked && !declined.flag, "declined: the question is asked, no reroll");
    ctx.expect((await spentOf()) === 0 && (await reactionLeft()) === 1, `declined: nothing spent (Inflexible ${await spentOf()}, Reaction ${await reactionLeft()})`);
    ctx.expect(declined.verdict?.save?.success === false, `declined: the save stays failed (${JSON.stringify(declined.verdict?.save)})`);

    // Advantage and Disadvantage: one d20 only is rerolled (the lowest of the two).
    await fresh();
    const adv = await commandSave(cleric, { dice: [4, 2], reroll: 6, mode: 1 });
    ctx.expect(!!adv.asked && adv.flag?.reroll?.old === 2, `Advantage, d20 4 and 2: the 2 is rerolled, the 4 stays (${JSON.stringify(adv.flag?.reroll)})`);
    await fresh();
    const dis = await commandSave(cleric, { dice: [2, 14], reroll: 15, mode: -1 });
    ctx.expect(!!dis.asked && dis.flag?.reroll?.old === 2, `Disadvantage, d20 2 and 14: the 2 is rerolled (${JSON.stringify(dis.flag?.reroll)})`);

    // Out of reach: 70 ft.
    await fresh();
    await place(cleric, -14, 0);
    await pause(1000);
    const far = await commandSave(cleric, { dice: [1], pick: () => null });
    ctx.expect(!far.asked, `the Clerc at 70 ft: no question (${far.asked?.title ?? "none"})`);
    await place(cleric, 3, 0);
    await pause(1000);

    // The Fighter does not see her (Blinded).
    await fresh();
    const blind = await commandSave(cleric, { dice: [1], pick: () => null, blind: true });
    ctx.expect(!blind.asked, `the Aveuglé Guerrier does not see the Clerc: no question (${blind.asked?.title ?? "none"})`);
    await ctx.call("set-status", { tokenId: fighter.id, statusId: "blinded", active: false });

    // The Fighter is Incapacitated: no Reaction, no question.
    await fresh();
    const incap = await commandSave(cleric, { dice: [1], pick: () => null, incapacitated: true });
    ctx.expect(!incap.asked, `Fighter Incapacitated: no question (${incap.asked?.title ?? "none"})`);
    await ctx.removeStatusEffects(fighter, "incapacitated");

    // An enemy fails his save (the Bandit, 40 ft away): no question.
    await fresh();
    await pause(500);
    const foe = await commandSave(bandit, { dice: [1], pick: () => null });
    ctx.expect(!foe.asked, `an enemy fails its save: no question (${foe.asked?.title ?? "none"})`);
    await ctx.removeEffectsFrom(bandit, "command").catch(() => {});

    // The Fighter's own failed save: Shared Resilience is not offered (only Indomitable's own reroll, if anything).
    await fresh();
    const own = await commandSave(fighter, { dice: [1], re: /./, pick: refuse });
    ctx.expect(!SHARED.test(own.asked?.title ?? "") && !SHARED.test(own.asked?.text ?? ""), `own failed save: no Résilience partagée (${own.asked?.title ?? "no question"})`);

    // ---- Shared Resilience on a Concentration save ------------------------------------------------------------------------------
    const BLESS = "Compendium.dnd-players-handbook.spells.Item.phbsplBless00000";
    const blessAlly = (await lend(ctx, paladin, BLESS, { system: { method: "atwill" } })).itemId;
    const blessFighter = (await lend(ctx, fighter, BLESS, { system: { method: "atwill" } })).itemId;
    const fighterState = await page("const a = canvas.tokens.get(args.f).actor; const c = canvas.tokens.get(args.c); const f = canvas.tokens.get(args.f); return { statuses: [...a.statuses], hp: a.system.attributes.hp.value, ft: canvas.grid.measurePath([f.center, c.center]).distance, hidden: !!c.document.hidden };", { f: fighter.id, c: paladin.id });
    ctx.log(`before the Concentration section: ${JSON.stringify(fighterState)}`);
    ctx.expect(!fighterState.statuses.includes("incapacitated"), "the Fighter is no longer Incapacitated");
    const concentrating = t => page("return canvas.tokens.get(args.t).actor.concentration?.effects?.size ?? 0;", { t: t.id });
    const endConcentration = t => page("const a = canvas.tokens.get(args.t).actor; for ( const e of [...(a.concentration?.effects ?? [])] ) await a.endConcentration(e); return true;", { t: t.id });
    ctx.restore(async () => { await endConcentration(paladin).catch(() => {}); await endConcentration(fighter).catch(() => {}); });
    /** `target` concentrates on Bless, takes 10 damage (DC 10) on a d20 forced to 1; the Fighter's question matching `re` answered by `pick`. */
    const concentrationSave = async (target, itemId, { re=SHARED, pick=accept }={}) => {
      await fresh();
      await endConcentration(target);
      await ctx.engine("concentrate", { tokenId: target.id, itemId });
      await ctx.until(`${target.name} concentrates`, () => concentrating(target));
      await ctx.setHp(target, 200);
      const since = await ctx.lastMessageId();
      const known = await openDialogs(ctx);
      await ctx.engine("rigD20", { face: 1, count: 1 });
      await ctx.engine("hurt", { tokenId: target.id, amount: 10 });
      const asked = await answerChoice(ctx, re, pick, { ms: 12000, known, before: () => ctx.engine("rigD20", { face: 12, count: 1 }) });
      await pause(3000);
      const seen = await ctx.messagesSince(since);
      ctx.log(`${target.name} Concentration save, messages: ${JSON.stringify(seen.map(m => ({ type: m.type, alias: m.alias, d20: m.rolls?.[0]?.total ?? null, sys: m.system?.type ?? null })))}`);
      return asked;
    };
    ctx.expect((await (async () => { await ctx.engine("concentrate", { tokenId: paladin.id, itemId: blessAlly }); await pause(1000); return concentrating(paladin); })()) > 0, "the Paladin concentrates on Bless");
    const cYes = await concentrationSave(paladin, blessAlly);
    ctx.expect(!!cYes, `concentration save failed within 60 ft: the Fighter is asked (${cYes?.title ?? "none"})`);
    ctx.expect((await concentrating(paladin)) > 0, "yes: the new roll (12 + 15) holds, the Paladin keeps her concentration");
    ctx.expect((await spentOf()) === 1 && (await reactionLeft()) === 0, `yes: Indomitable use and Reaction spent (${await spentOf()}, ${await reactionLeft()})`);
    const cNo = await concentrationSave(paladin, blessAlly, { pick: refuse });
    ctx.expect(!!cNo && (await concentrating(paladin)) === 0, `no: the concentration ends (${cNo?.title ?? "no question"}, ${await concentrating(paladin)})`);
    ctx.expect((await spentOf()) === 0 && (await reactionLeft()) === 1, `no: nothing spent (${await spentOf()}, ${await reactionLeft()})`);
    const cOwn = await concentrationSave(fighter, blessFighter, { re: /./, pick: refuse });
    ctx.expect(!!cOwn && !SHARED.test(`${cOwn.title ?? ""} ${cOwn.text ?? ""}`) && /Indomitable|Inflexible/i.test(`${cOwn.title ?? ""} ${cOwn.text ?? ""}`),
      `own failed Concentration save: Indomitable is offered, not Shared Resilience (${cOwn?.title ?? "none"})`);
    await endConcentration(fighter);
    await ctx.call("end-combat", { combatId: ctx.ownCombat }).catch(() => {});
    ctx.ownCombat = null;
    await clean();

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
