/**
 * Heroes of Faerun F1, Rogue (Scion of the Three): Strike Fear (`strike-fear`) and Dread Incarnate (`dread-incarnate`), premium module
 * `dnd-heroes-faerun` 2.1.1. « Arène de test »: the Roublard (raised to Rogue 9, then 17; Cunning Strike lent), the Guerrier beside the
 * Bandit (300 Hit Points) for the Sneak Attack, the d20s and dice forced.
 * Strike Fear (Rogue 9, 5d6 of Sneak Attack):
 *  - the Cunning Strike window offers Terrify; chosen, one die is paid (4d6 are rolled) and the Bandit makes a Wisdom save against
 *    8 + Dexterity + proficiency: failed, he is Frightened (the effect of the item, one minute); made, nothing;
 *  - not chosen: all five dice, no save, no Frightened; a Bandit immune to Frightened: no state;
 *  - Frightened by it, the Bandit gives the Roublard Advantage (two d20s) — and not the Guerrier; Frightened by something else
 *    (a plain status), no Advantage for the Roublard;
 *  - at the end of the Bandit's turn he repeats the save: made, the effect ends; failed, it stays.
 * Dread Incarnate (Rogue 17, 9d6):
 *  - the Sneak Attack part is « 9d6min3 » (every die shows 3 at least, here 27 from dice that all show 1), the weapon die untouched, a
 *    paid Cunning Strike leaves the dice that remain; the item taken away: the plain 9d6 (the contrary);
 *  - Cutthroat: a Short Rest gives back one use of Bloodthirst (no more than one, none when it is full), a Long Rest all of them; what
 *    data fix removes the activity from the rest card (no second use), and it stays usable by hand.
 * Restores: levels, lent items, the Bandit's immunity, effects, Hit Points, positions, settings, the combat.
 */
import { lend } from "../lib/arcana.mjs";

const MODULE_ID = "dnd5e-combat";
const HOF = id => `Compendium.dnd-heroes-faerun.options.Item.${id}`;
const PHB = "dnd-players-handbook.classes";
const CUNNING_STRIKE = "phbrgeCunningStr";
const STRIKE_TITLE = /Frappe malicieuse|Cunning Strike/i;
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  name: "faerun F1 — Rejeton des Trois : Frapper la peur (Terrifier) et Incarnation de la terreur (min3, Égorgeur)",

  async run(ctx) {
    const { tokens } = await ctx.scene();
    const need = ["Roublard", "Bandit", "Guerrier"];
    if ( need.some(n => !tokens.some(t => t.name === n)) ) { ctx.log(`${need.join(", ")} required: not applicable`); return; }
    const present = (await ctx.call("run-script", { code: `return !!game.packs.get("dnd-heroes-faerun.options");` }))?.result;
    if ( !present ) { ctx.log("dnd-heroes-faerun missing: not applicable"); return; }
    const rogue = await ctx.token("Roublard");
    const bandit = await ctx.token("Bandit");
    const fighter = await ctx.token("Guerrier");
    const grid = await ctx.gridSize();
    const homes = new Map();
    for ( const t of [rogue, bandit, fighter] ) homes.set(t.id, { pos: await ctx.position(t), hp: await ctx.hp(t) });
    const r0 = homes.get(rogue.id).pos;
    const page = async (code, args={}) => (await ctx.call("run-script", { code, args, waitMs: 30000 }))?.result;
    { const r = await ctx.engine("setting", { key: "sneakAttackMode", value: "auto" }); ctx.restore(() => ctx.engine("setting", { key: "sneakAttackMode", value: r.before })); }
    { const r = await ctx.engine("setting", { key: "dataFixes", value: true }); ctx.restore(() => ctx.engine("setting", { key: "dataFixes", value: r.before })); }

    for ( const name of ["Moine", "Druide", "Rôdeur", "Barde"] ) {
      const t = tokens.find(x => x.name === name);
      if ( !t ) continue;
      const pos = await ctx.position(t);
      ctx.restore(() => ctx.call("move-token", { tokenId: t.id, x: pos.x, y: pos.y, elevation: pos.elevation ?? 0 }).catch(() => {}));
      await ctx.call("move-token", { tokenId: t.id, x: pos.x, y: pos.y + 2 * grid, elevation: pos.elevation ?? 0 });
    }
    const { data: bdata } = await ctx.call("get-scene-object", { type: "Token", objectId: bandit.id });
    const max0 = bdata.delta?.system?.attributes?.hp?.max ?? null;
    const ci0 = await page("return [...canvas.tokens.get(args.t).actor.system.traits.ci.value];", { t: bandit.id });
    const tough = () => ctx.call("update-scene-object", { type: "Token", objectId: bandit.id, data: { "delta.system.attributes.hp.max": 300, "delta.system.attributes.hp.value": 300 } });
    const clean = async () => {
      await ctx.removeStatusEffects(bandit, "frightened").catch(() => {});
      await ctx.removeEffectsNamed(bandit, /Strike Fear|Frapper la peur|Terrify|Terrifier|Frightened|Effrayé/i).catch(() => {});
      await ctx.removeEffectsNamed(rogue, /Frappe malicieuse|Cunning Strike|Caché|Hidden|Vex|Ouverture/i).catch(() => {});
      await ctx.removeStatusEffects(rogue, "prone").catch(() => {});
    };
    ctx.restore(async () => {
      await closeMastery().catch(() => {});
      await page("await canvas.tokens.get(args.t).actor.update({ 'system.traits.ci.value': args.ci });", { t: bandit.id, ci: ci0 }).catch(() => {});
      await clean();
      await ctx.call("update-scene-object", { type: "Token", objectId: bandit.id,
        data: max0 === null ? { "delta.system.attributes.hp.-=max": null } : { "delta.system.attributes.hp.max": max0 } }).catch(() => {});
      for ( const [id, h] of homes ) {
        await ctx.call("move-token", { tokenId: id, x: h.pos.x, y: h.pos.y, elevation: h.pos.elevation ?? 0 }).catch(() => {});
        if ( id !== bandit.id ) await ctx.setHp(tokens.find(x => x.id === id), h.hp).catch(() => {});
      }
    });

    const actor = await ctx.call("get-actor", { actorId: rogue.actorId });
    const cls = (actor.items ?? []).find(i => (i.type === "class") && (i.system?.identifier === "rogue"));
    if ( !ctx.expect(!!cls, "the Roublard has its rogue class") ) return;
    const setLevel = n => ctx.call("upsert-actor-item", { actorId: rogue.actorId, itemData: { "system.levels": n }, match: { path: "_id", value: cls._id } });
    ctx.restore(() => setLevel(cls.system.levels).catch(() => {}));
    {
      const uuid = `Compendium.${PHB}.Item.${CUNNING_STRIKE}`;
      const { data } = await ctx.call("get-compendium-entry", { uuid });
      const { _id, folder, ownership, _stats, ...itemData } = data;
      itemData.flags = { ...(itemData.flags ?? {}), dnd5e: { ...(itemData.flags?.dnd5e ?? {}), sourceId: uuid } };
      const r = await ctx.call("upsert-actor-item", { actorId: rogue.actorId, itemData, match: { path: "flags.dnd5e.sourceId", value: uuid } });
      ctx.restore(() => ctx.call("remove-embedded-item", { documentType: "Actor", id: rogue.actorId, itemId: r.id }).catch(() => {}));
    }
    const sword = await ctx.itemId(rogue.id, "shortsword");
    const place = async () => {
      await ctx.call("move-token", { tokenId: bandit.id, x: r0.x - grid, y: r0.y, elevation: 0 });
      await ctx.call("move-token", { tokenId: fighter.id, x: r0.x - 2 * grid, y: r0.y, elevation: 0 });
      await pause(800);
    };
    await place();

    /**
     * One hit of `who` (the Roublard) on the Bandit: the attack d20 shows `attack`; at the Cunning Strike window `strikes` are ticked, and the
     * dice that follow are rigged (`after`: the faces of the damage dice, then of the Bandit's save). Returns the sneak flag, the rolls, the cards.
     */
    const closeMastery = async () => {
      for ( const w of ((await ctx.call("list-dialogs", {}).catch(() => null))?.windows ?? []) ) {
        if ( /Weapon Mastery|Maîtrise d'arme/i.test(w.title ?? "") ) await ctx.call("answer-dialog", { id: w.id, close: true }).catch(() => {});
      }
    };
    const hit = async ({ strikes=null, after=[], attack=19, from=rogue, weapon=sword }={}) => {
      for ( let n = 1; n <= 3; n++ ) {
        await tough();
        await ctx.removeEffectsNamed(rogue, /Vex|Ouverture|Frappe malicieuse|Cunning Strike/i).catch(() => {});
        await closeMastery();
        const since = await ctx.lastMessageId();
        const ids = (await ctx.call("list-dialogs", {})).windows.map(w => w.id);
        await ctx.engine("rigD20", { sequence: [attack, ...after] });
        const u = await ctx.use({ tokenId: from.id, itemId: weapon, activityType: "attack", targetTokenIds: [bandit.id] });
        let res = null;
        for ( const until = Date.now() + 20000; Date.now() < until; ) {
          res = await ctx.resolution(u.usageMessageId);
          const t = res?.targets?.find(x => x.name === "Bandit");
          if ( ((t?.hit !== null) && (t?.hit !== undefined)) || ["done", "missed", "undone"].includes(res?.step) ) break;
          await pause(400);
        }
        const hitNow = res?.targets?.find(x => x.name === "Bandit")?.hit === true;
        if ( hitNow && strikes ) {
          for ( const until = Date.now() + 8000; Date.now() < until; ) {
            const r = await ctx.call("list-dialogs", { dialogsOnly: true, excludeIds: ids, waitMs: 2000 }).catch(() => null);
            const d = (r?.windows ?? []).find(w => STRIKE_TITLE.test(w.title ?? ""));
            if ( d ) { await ctx.call("answer-dialog", { id: d.id, fields: Object.fromEntries(strikes.map(k => [k, true])), button: "strike" }); break; }
          }
        }
        await ctx.settle(u.usageMessageId, { timeoutMs: 45000 }).catch(() => null);
        await pause(2500);
        await closeMastery();
        if ( !hitNow ) continue;
        const msgs = await ctx.messagesSince(since);
        const damage = msgs.find(m => (m.type === "damage") && m.flags?.[MODULE_ID]?.sneak);
        const rolls = damage ? ((await ctx.call("run-script", { code: `return game.messages.get(args.id)?.rolls.map(r => ({ formula: r.formula.replace(/\\s+/g, ""), total: r.total })) ?? null;`, args: { id: damage.id } })).result ?? []) : [];
        const attackMsg = msgs.find(m => (m.type !== "save") && (m.type !== "damage") && (m.rolls ?? []).some(r => /^[12]d20/.test(String(r.formula).replace(/\s+/g, ""))));
        const d20 = attackMsg ? (await page("const r = game.messages.get(args.id)?.rolls?.[0]; return r?.dice?.find(d => d.faces === 20)?.number ?? null;", { id: attackMsg.id })) : null;
        const mode = attackMsg ? (await page("return game.messages.get(args.id)?.rolls?.[0]?.options?.advantageMode ?? null;", { id: attackMsg.id })) : null;
        return { flag: damage?.flags?.[MODULE_ID]?.sneak ?? null, rolls, msgs, attackD20s: d20, attackMode: mode, res };
      }
      return null;
    };
    /** The hit happened and its damage card carries the Sneak Attack flag (null without it: the ally beside the target moved…). */
    const sneaked = (label, h) => ctx.expect(!!h?.flag, `${label}: hit, Sneak Attack flag present on the damage card`);
    const frightened = () => page("return canvas.tokens.get(args.t).actor.statuses.has('frightened');", { t: bandit.id });
    const sneakPart = rolls => rolls.find(r => /^\d+d6(min3)?$/.test(r.formula) && !/^1d6/.test(r.formula) && (Number(r.formula.match(/^\d+/)[0]) > 1));

    // ---- Strike Fear -----------------------------------------------------------------------------------------------------
    await setLevel(9);
    await pause(500);
    await lend(ctx, rogue, HOF("hofSotStrikeFear"));
    await pause(800);
    const ONES = n => Array(n).fill(1);
    // Terrify chosen, the Bandit fails (dice: 4 Sneak Attack dice + the weapon die, then his save d20 = 1).
    await clean();
    const failed = await hit({ strikes: ["terrify"], after: [...ONES(5), 1] });
    ctx.log(`Terrifier, failed save: ${JSON.stringify({ flag: failed?.flag?.dice, rolls: failed?.rolls?.map(r => r.formula), frightened: await frightened() })}`);
    if ( sneaked("Terrifier", failed) ) {
      ctx.expect(failed.flag.dice === 4, `one die paid: 4 Attaque sournoise dice out of 5 (${failed.flag.dice})`);
      const save = failed.msgs.find(m => (m.type === "save") && (m.alias === "Bandit"));
      ctx.expect(!!save, "the Bandit makes a Wisdom save");
      const dcSeen = save ? await page("const r = game.messages.get(args.id)?.rolls?.[0]; return r?.options?.target ?? null;", { id: save.id }) : null;
      const dcWant = await page("const a = canvas.tokens.get(args.t).actor; return 8 + a.system.abilities.dex.mod + a.system.attributes.prof;", { t: rogue.id });
      ctx.expect(dcSeen === dcWant, `at the Frappe rusée DC, 8 + Dexterity + proficiency (${dcSeen} / ${dcWant})`);
      ctx.expect(await frightened(), "failed save: the Bandit is Effrayé");
    }

    // Advantage on the Roublard's attacks against him, not on the Guerrier's.
    const adv = await hit({ strikes: null, after: [] });
    ctx.expect(adv?.attackD20s === 2 && adv?.attackMode === 1, `Effrayé by the Roublard: Advantage on their attack, two d20s and the roll mode is Advantage (${adv?.attackD20s}, mode ${adv?.attackMode})`);
    const swordF = await ctx.itemId(fighter.id, "greatsword").catch(() => null);
    if ( swordF ) {
      await ctx.call("move-token", { tokenId: fighter.id, x: r0.x - 2 * grid, y: r0.y, elevation: 0 });
      const other = await hit({ from: fighter, weapon: swordF, after: [] });
      ctx.expect(other && other.attackD20s === 1 && !other.attackMode, `no Advantage for the Guerrier against the same target (${other?.attackD20s}, mode ${other?.attackMode})`);
    }
    // Frightened by something else (a plain status): no Advantage for the Roublard.
    await clean();
    await ctx.call("set-status", { tokenId: bandit.id, statusId: "frightened", active: true });
    await pause(800);
    const other = await hit({ after: [] });
    ctx.expect(other && other.attackD20s === 1, `Effrayé by something else: no Advantage for the Roublard (${other?.attackD20s})`);

    // The save made: nothing.
    await clean();
    const made = await hit({ strikes: ["terrify"], after: [...ONES(5), 20] });
    if ( sneaked("successful save", made) ) ctx.expect(made.flag.dice === 4 && !(await frightened()), `successful save: the Bandit is not Effrayé (${await frightened()})`);

    // Not chosen: every die, no save, no state.
    await clean();
    const none = await hit({ strikes: [], after: [...ONES(6)] });
    if ( sneaked("Terrifier not chosen", none) ) ctx.expect(none.flag.dice === 5, `Terrifier not chosen: all five dice are rolled (${none.flag.dice})`);
    ctx.expect(!none?.msgs.some(m => (m.type === "save") && (m.alias === "Bandit")) && !(await frightened()), "… no save at all, no condition");

    // Immune to Frightened.
    await clean();
    await page("await canvas.tokens.get(args.t).actor.update({ 'system.traits.ci.value': ['frightened'] });", { t: bandit.id });
    const immune = await hit({ strikes: ["terrify"], after: [...ONES(5), 1] });
    ctx.expect(!!immune && !(await frightened()), `Bandit immune to Effrayé: no condition despite the failed save (${await frightened()})`);
    await page("await canvas.tokens.get(args.t).actor.update({ 'system.traits.ci.value': args.ci });", { t: bandit.id, ci: ci0 });

    // At the end of the Bandit's turn the save is repeated: made, the effect ends; failed, it stays.
    await clean();
    const again = await hit({ strikes: ["terrify"], after: [...ONES(5), 1] });
    ctx.expect(!!again && (await frightened()), "Effrayé again for the end of turn");
    await ctx.startCombat([rogue, bandit, fighter]);
    await pause(1500);
    const cb = await ctx.combat(); const live = cb.combat ?? cb.combats?.[0] ?? cb;
    for ( const [t, n] of [[rogue, 20], [bandit, 15], [fighter, 10]] ) {
      await ctx.call("set-initiative", { combatantId: live.combatants.find(x => x.tokenId === t.id).id, value: n, combatId: ctx.ownCombat });
    }
    const current = async () => { const s = await ctx.combat(); const c = s.combat ?? s.combats?.[0] ?? s; return c.combatants?.find(x => x.id === c.currentCombatantId)?.tokenId ?? null; };
    for ( let i = 0; (i < 4) && ((await current()) !== bandit.id); i++ ) { await ctx.call("next-turn", { combatId: ctx.ownCombat }); await pause(1800); }
    ctx.expect((await current()) === bandit.id, "combat: the Bandit's turn");
    await ctx.engine("rigD20", { face: 1, count: 1 });
    await ctx.call("next-turn", { combatId: ctx.ownCombat }); await pause(4000);
    ctx.expect(await frightened(), "end of the Bandit's turn, failed save: it stays Effrayé");
    for ( let i = 0; (i < 4) && ((await current()) !== bandit.id); i++ ) { await ctx.call("next-turn", { combatId: ctx.ownCombat }); await pause(1800); }
    await ctx.engine("rigD20", { face: 20, count: 1 });
    await ctx.call("next-turn", { combatId: ctx.ownCombat }); await pause(4000);
    ctx.expect(!(await frightened()), "end of the Bandit's turn, successful save: the effect ends");
    await ctx.call("end-combat", { combatId: ctx.ownCombat }).catch(() => {});
    ctx.ownCombat = null;
    await clean();

    // ---- Dread Incarnate -------------------------------------------------------------------------------------------------
    await setLevel(17);
    await pause(500);
    await clean();
    const bloodthirst = (await lend(ctx, rogue, HOF("hofSotBloodthirs"))).itemId;
    const incarnate = (await lend(ctx, rogue, HOF("hofSotDreadIncar"))).itemId;
    await pause(1200);
    const mods = await page("return canvas.tokens.get(args.t).actor.system.scale?.rogue?.['sneak-attack']?.modifiers ?? null;", { t: rogue.id });
    ctx.log(`modifiers of the Attaque sournoise scale: ${JSON.stringify(mods)}`);
    const with17 = await hit({ after: ONES(30) });
    if ( sneaked("Incarnation de la terreur", with17) ) {
      const part = sneakPart(with17.rolls);
      ctx.expect(with17.flag.dice === 9, `Roublard 17: 9 Attaque sournoise dice (${with17.flag.dice})`);
      ctx.expect(part?.formula === "9d6min3" && part?.total === 27, `no die under 3: « 9d6min3 », 27 for dice all at 1 (${part?.formula} = ${part?.total})`);
      ctx.expect(with17.rolls.filter(r => r !== part).every(r => !/min/.test(r.formula)), `the weapon die has no modifier (${with17.rolls.filter(r => r !== part).map(r => r.formula).join(" | ")})`);
    }
    // A critical Sneak Attack: the doubled dice keep the minimum (18d6min3: every die shows 3 at least, 54 from dice that all show 1).
    const crit = await hit({ attack: 20, after: ONES(40) });
    if ( ctx.expect(!!crit, "Incarnation de la terreur, critical hit: hit" ) ) {
      ctx.log(`critical Sneak Attack rolls: ${JSON.stringify(crit.rolls)}`);
      // dnd5e doubles the dice as a second term of the same formula: both halves must keep min3.
      const part = crit.rolls.find(r => /^9d6min3\+9d6min3$/.test(r.formula));
      ctx.expect(!!part && part.total === 54, `critical Sneak Attack: both sets of 9 dice keep min3 (${crit.rolls.map(r => r.formula).join(" | ")} = ${part?.total})`);
    }
    const paid = await hit({ strikes: ["trip"], after: ONES(30) });
    if ( sneaked("Frappe rusée paid (Croc-en-jambe)", paid) ) {
      const part = sneakPart(paid.rolls);
      ctx.expect(paid.flag.dice === 8 && part?.formula === "8d6min3" && part?.total === 24, `the remaining dice keep min3: « 8d6min3 », 24 (${part?.formula} = ${part?.total})`);
    }
    await ctx.call("remove-embedded-item", { documentType: "Actor", id: rogue.actorId, itemId: incarnate }).catch(() => {});
    await pause(1000);
    const without = await hit({ after: ONES(30) });
    if ( sneaked("without the feature", without) ) {
      const part = sneakPart(without.rolls);
      ctx.expect(part?.formula === "9d6" && part?.total === 9 && !without.flag.modifiers, `without the feature, the 1s stay 1s: « 9d6 », 9 (${part?.formula} = ${part?.total})`);
    }
    const incarnate2 = (await lend(ctx, rogue, HOF("hofSotDreadIncar"))).itemId;
    await pause(1200);

    // Cutthroat: a Short Rest gives back one use of Bloodthirst; none when it is full; a Long Rest all of them.
    const usesOf = () => page("const u = canvas.tokens.get(args.t).actor.items.get(args.i).system.uses; return { max: u.max, spent: u.spent };", { t: rogue.id, i: bloodthirst });
    const setSpent = n => ctx.call("upsert-actor-item", { actorId: rogue.actorId, itemData: { "system.uses.spent": n }, match: { path: "_id", value: bloodthirst } });
    const max = (await usesOf()).max;
    ctx.expect(max >= 2, `Soif de sang has several uses for the proof (${max})`);
    await setSpent(max);
    await pause(500);
    await ctx.engine("shortRest", { tokenId: rogue.id });
    await pause(2500);
    ctx.expect((await usesOf()).spent === max - 1, `Short Rest, Soif de sang used up: a single use comes back (${(await usesOf()).spent} spent out of ${max})`);
    await setSpent(0);
    await pause(500);
    await ctx.engine("shortRest", { tokenId: rogue.id });
    await pause(2500);
    ctx.expect((await usesOf()).spent === 0, `Short Rest, Soif de sang full: nothing changes (${(await usesOf()).spent})`);
    await setSpent(max);
    await pause(500);
    await ctx.engine("longRest", { tokenId: rogue.id });
    await pause(2500);
    ctx.expect((await usesOf()).spent === 0, `Long Rest: everything comes back, through the data (${(await usesOf()).spent})`);

    // dnd5e's rest card must not offer the Cutthroat activity too (the engine already gave the use back): the data fix empties its
    // activation type. The activity stays usable by hand from the sheet.
    await setSpent(max);
    await pause(500);
    const card = await page(`
      const a = canvas.tokens.get(args.t).actor;
      const before = game.messages.contents.length;
      await a.shortRest({ dialog: false, chat: true });
      await new Promise(r => setTimeout(r, 2000));
      const after = a.items.get(args.i).system.uses.spent;
      const act = a.items.get(args.d)?.system.activities.get("K5cIOD8LxWHH97rh");
      const msg = game.messages.contents.slice(before).find(m => m.system?.activations?.some?.(x => String(x).includes("K5cIOD8LxWHH97rh")));
      let used = null;
      if ( act ) { await act.use({ "dnd5e-combat": { confirmed: true } }, { configure: false }, {}); await new Promise(r => setTimeout(r, 2000)); used = a.items.get(args.i).system.uses.spent; }
      return { afterRest: after, afterButton: used, cardHasButton: !!msg, activation: act?.activation?.type ?? null, hasActivity: !!act };`, { t: rogue.id, i: bloodthirst, d: incarnate2 });
    ctx.log(`Cutthroat, Short Rest with a card (Bloodthirst ${max} spent): ${JSON.stringify(card)}`);
    ctx.expect(card?.hasActivity && card?.activation === "", `the Cutthroat activity no longer has the Short Rest activation (${JSON.stringify(card?.activation)})`);
    ctx.expect(card?.afterRest === max - 1, `Short Rest with a card: exactly one use given back (${card?.afterRest} spent of ${max})`);
    ctx.expect(card?.cardHasButton === false, "the rest card carries no Cutthroat activity");
    ctx.expect(card?.afterButton === max - 2, `the activity still works by hand from the sheet (${card?.afterButton} spent after using it)`);
    await setSpent(0);

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
