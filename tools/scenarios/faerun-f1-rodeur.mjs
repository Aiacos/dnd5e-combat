/**
 * Heroes of Faerun F1, Ranger (Winter Walker): Frigid Explorer (`frigid-explorer`), Fortifying Soul (`fortifying-soul`) and
 * Chilling Retribution (`chilling-retribution`), premium module `dnd-heroes-faerun` 2.1.1. "Arène de test": the Rôdeur (raised to
 * Ranger 3, 7, 11), the Bandit (300 Hit Points) and the Zombi as targets, the Clerc and the Paladin as allies, the Mage as the one
 * who frightens.
 * Frigid Explorer (the Bandit resists cold and fire; the dice forced to their highest face):
 *  - a weapon hit adds 1d4 cold (1d6 from Ranger 11), and that cold is not reduced by the resistance (the full die is lost);
 *  - once per turn for each target: the second hit on the same target in the turn has no bonus; the Zombi, another target the same
 *    turn, has one; the next round the Bandit has one again; a spell attack has none;
 *  - a Ranger spell (Ray of Frost) ignores the resistance to cold; a spell of another class does not; a fire spell is still
 *    resisted; Frozen Haunt's cold damage (an identifier of the closed list) ignores it.
 * Fortifying Soul (Ranger 7, the effect lent by the item on the Clerc and the Rôdeur):
 *  - Advantage on a saving throw against a spell that frightens (the Terrify activity lent to the Mage, her save d20s 1 then 18:
 *    the Clerc succeeds with two d20s); the Paladin, not chosen, has one d20 and fails; a save against Charmed has one d20 too;
 *    after more than an hour the Advantage is gone; the feature has one use;
 *  - the Frightened Clerc repeats the save at the end of her turn with Advantage (two d20s).
 * Chilling Retribution (Ranger 11): the Bandit hits the Rôdeur: the Reaction question; yes, the Bandit's Wisdom save at the
 *  Rôdeur's spell DC fails: Stunned, Speed 0, until the end of the Rôdeur's NEXT turn (also when the hit came in his own turn);
 *  the save made: nothing; the contraries: a miss, "no", no use left, Reaction spent.
 * Restores: levels, lent items, resistances, effects, time, Hit Points, positions, settings, the combat.
 */
import { answerChoice, buttonLike, lend, openDialogs } from "../lib/arcana.mjs";

const MODULE_ID = "dnd5e-combat";
const HOF = id => `Compendium.dnd-heroes-faerun.options.Item.${id}`;
const SPELL = id => `Compendium.dnd-players-handbook.spells.Item.${id}`;
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const HIGH = n => Array(n).fill(20);

export default {
  name: "faerun F1 — Marcheur de l'hiver : Explorateur glacial, Âme fortifiante, Rétribution glaciale",

  async run(ctx) {
    const { tokens } = await ctx.scene();
    const need = ["Rôdeur", "Bandit", "Zombi", "Clerc", "Paladin", "Mage"];
    if ( need.some(n => !tokens.some(t => t.name === n)) ) { ctx.log(`${need.join(", ")} required: not applicable`); return; }
    const present = (await ctx.call("run-script", { code: `return !!game.packs.get("dnd-heroes-faerun.options");` }))?.result;
    if ( !present ) { ctx.log("dnd-heroes-faerun missing: not applicable"); return; }
    const ranger = await ctx.token("Rôdeur");
    const bandit = await ctx.token("Bandit");
    const zombie = await ctx.token("Zombi");
    const cleric = await ctx.token("Clerc");
    const paladin = await ctx.token("Paladin");
    const mage = await ctx.token("Mage");
    const grid = await ctx.gridSize();
    const all = [ranger, bandit, zombie, cleric, paladin, mage];
    const homes = new Map();
    for ( const t of all ) homes.set(t.id, { ...(await ctx.position(t)), hp: await ctx.hp(t) });
    const home = homes.get(ranger.id);
    const place = (t, dx, dy) => ctx.call("move-token", { tokenId: t.id, x: home.x + (dx * grid), y: home.y + (dy * grid), elevation: 0 });
    const page = async (code, args={}) => (await ctx.call("run-script", { code, args, waitMs: 30000 }))?.result;
    const setting = async (key, value) => { const r = await ctx.engine("setting", { key, value }); ctx.restore(() => ctx.engine("setting", { key, value: r.before })); };
    await setting("dataFixes", true);
    await setting("reactionPrompts", "ask");
    await setting("refusalMode", "off");

    const dr0 = await page("return [...canvas.tokens.get(args.t).actor.system.traits.dr.value];", { t: bandit.id });
    const hp0 = {};
    for ( const t of [bandit, zombie] ) hp0[t.id] = (await ctx.call("get-scene-object", { type: "Token", objectId: t.id })).data.delta?.system?.attributes?.hp ?? null;
    const tough = t => ctx.call("update-scene-object", { type: "Token", objectId: t.id, data: { "delta.system.attributes.hp.max": 300, "delta.system.attributes.hp.value": 300 } });
    const closeMastery = async () => {
      for ( const w of ((await ctx.call("list-dialogs", {}).catch(() => null))?.windows ?? []) ) {
        if ( /Weapon Mastery|Maîtrise d'arme/i.test(w.title ?? "") ) await ctx.call("answer-dialog", { id: w.id, close: true }).catch(() => {});
      }
    };
    const clean = async () => {
      for ( const t of [cleric, paladin, ranger, bandit] ) {
        await ctx.removeEffectsNamed(t, /Strike Fear|Frapper la peur|Terrify|Terrifier|Bolster|Âme|Fortif|Stunned|Étourdi|Charm|Vex|Advantage on D20/i).catch(() => {});
        for ( const s of ["frightened", "stunned", "charmed"] ) await ctx.removeStatusEffects(t, s).catch(() => {});
      }
    };
    ctx.restore(async () => {
      await closeMastery().catch(() => {});
      await page("await canvas.tokens.get(args.t).actor.update({ 'system.traits.dr.value': args.dr });", { t: bandit.id, dr: dr0 }).catch(() => {});
      await clean();
      for ( const t of [bandit, zombie] ) {
        const h = hp0[t.id];
        await ctx.call("update-scene-object", { type: "Token", objectId: t.id, data: h ? { "delta.system.attributes.hp.max": h.max, "delta.system.attributes.hp.value": h.value } : { "delta.system.attributes.hp.-=max": null } }).catch(() => {});
      }
      for ( const t of all ) {
        const h = homes.get(t.id);
        await ctx.call("move-token", { tokenId: t.id, x: h.x, y: h.y, elevation: h.elevation }).catch(() => {});
        if ( ![bandit, zombie].includes(t) ) await ctx.setHp(t, h.hp?.value ?? h.hp).catch(() => {});
      }
    });

    const actor = await ctx.call("get-actor", { actorId: ranger.actorId });
    const cls = (actor.items ?? []).find(i => (i.type === "class") && (i.system?.identifier === "ranger"));
    if ( !ctx.expect(!!cls, "the Rôdeur has its ranger class") ) return;
    const setLevel = n => ctx.call("upsert-actor-item", { actorId: ranger.actorId, itemData: { "system.levels": n }, match: { path: "_id", value: cls._id } });
    ctx.restore(() => setLevel(cls.system.levels).catch(() => {}));
    const sword = await ctx.itemId(ranger.id, "shortsword");
    const setHp = (t, v) => ctx.setHp(t, v);

    await place(ranger, 0, 0);
    await place(bandit, 1, 0);
    await place(zombie, 0, 1);
    await place(cleric, -2, 0);
    await place(paladin, -2, 1);
    await place(mage, -4, 0);
    await pause(1000);
    await page("await canvas.tokens.get(args.t).actor.update({ 'system.traits.dr.value': ['cold', 'fire'] });", { t: bandit.id });

    const current = async () => { const s = await ctx.combat(); const c = s.combat ?? s.combats?.[0] ?? s; return c.combatants?.find(x => x.id === c.currentCombatantId)?.tokenId ?? null; };
    const startCombat = async list => {
      await ctx.startCombat(list);
      const live = await ctx.until("every combatant in the combat", async () => {
        const cb = await ctx.combat(); const c = cb.combat ?? cb.combats?.[0] ?? cb;
        return list.every(t => c.combatants?.some(x => x.tokenId === t.id)) && c;
      });
      await ctx.quiet("the combat started");
      let n = 50;
      for ( const t of list ) { await ctx.call("set-initiative", { combatantId: live.combatants.find(x => x.tokenId === t.id).id, value: n, combatId: ctx.ownCombat }); n -= 5; }
      for ( let i = 0; (i < list.length + 1) && ((await current()) !== list[0].id); i++ ) { await ctx.call("previous-turn", { combatId: ctx.ownCombat }); await ctx.quiet("back to the first turn"); }
    };
    const endCombat = async () => { if ( ctx.ownCombat ) await ctx.call("end-combat", { combatId: ctx.ownCombat }).catch(() => {}); ctx.ownCombat = null; };
    // The turn where an absence is checked, or a condition that must stay: a fixed pause. A turn only passed: until its follow-ups are written.
    const nextTurn = async () => { await ctx.call("next-turn", { combatId: ctx.ownCombat }); await pause(2500); };
    const passTurn = async () => { await ctx.call("next-turn", { combatId: ctx.ownCombat }); await ctx.quiet("a turn passed"); };
    const dmgOf = id => page("return game.messages.get(args.id)?.rolls.map(r => ({ formula: r.formula.replace(/\\s+/g, ''), total: r.total, type: r.options?.type ?? r.options?.types?.[0] ?? null })) ?? [];", { id });

    // ---- Frigid Explorer -------------------------------------------------------------------------------------------------
    await setLevel(3);
    await pause(500);
    await lend(ctx, ranger, HOF("hofWiwFrigidExpl"));
    // The cold Resistance (a Trait advancement) is the module's, granted when the subclass is taken: read in its data.
    const trait = await page("const d = await fromUuid(args.u); return d.system.advancement.filter(a => a.type === 'Trait').map(a => [...(a.configuration?.grants ?? [])]);", { u: HOF("hofWiwFrigidExpl") });
    ctx.expect(JSON.stringify(trait).includes("dr:cold"), `cold Resistance: the module grants it through its advancement (${JSON.stringify(trait)})`);

    /** A hit of the Rôdeur: all dice at their highest face; returns the damage rolls of the card and what the target lost. */
    const hitWith = async (target, { item=sword, kind="attack", attack=19, dice=HIGH(14), from=ranger, heal=true }={}) => {
      for ( let n = 1; n <= 3; n++ ) {
        if ( heal ) { await tough(bandit); await tough(zombie); }
        const before = await ctx.hp(target);
        const since = await ctx.lastMessageId();
        await ctx.engine("rigD20", { sequence: [attack, ...dice] });
        const u = await ctx.use({ tokenId: from.id, itemId: item, activityType: kind, targetTokenIds: [target.id] });
        let res = null;
        for ( const until = Date.now() + 20000; Date.now() < until; ) {
          res = await ctx.resolution(u.usageMessageId);
          const t = res?.targets?.find(x => x.name === target.name);
          if ( ((t?.hit !== null) && (t?.hit !== undefined)) || ["done", "missed", "undone"].includes(res?.step) ) break;
          await pause(400);
        }
        await ctx.settle(u.usageMessageId, { timeoutMs: 45000 }).catch(() => null);
        await ctx.quiet("the hit and its follow-ups");
        await closeMastery();
        const msgs = await ctx.messagesSince(since);
        const dmg = msgs.find(m => m.type === "damage");
        if ( !dmg ) continue;
        const rolls = await dmgOf(dmg.id);
        return { rolls, lost: before - (await ctx.hp(target)), msgs };
      }
      return null;
    };
    const sum = r => (r?.rolls ?? []).reduce((s, x) => s + x.total, 0);

    await startCombat([ranger, bandit, zombie]);
    const first = await hitWith(bandit);
    ctx.log(`Explorateur glacial, first hit: ${JSON.stringify(first?.rolls)}; HP lost ${first?.lost}`);
    if ( ctx.expect(!!first, "weapon hit on the Bandit (resistant to cold and fire)") ) {
      ctx.expect(first.rolls.some(x => /^1d4/.test(x.formula) && (x.type === "cold")), `a cold d4 is added to the hit (${first.rolls.map(x => `${x.formula} ${x.type}`).join(" | ")})`);
      ctx.expect(first.lost === sum(first), `the cold Resistance is ignored: all the damage is lost (${first.lost} / ${sum(first)})`);
    }
    const again = await hitWith(bandit, { heal: false });
    ctx.expect(!!again && !again.rolls.some(x => x.type === "cold"), `second hit on the same target in the same turn: no bonus (${again?.rolls?.map(x => x.formula).join(" | ")})`);
    const other = await hitWith(zombie, { heal: false });
    ctx.expect(!!other && other.rolls.some(x => /^1d4/.test(x.formula)), `another target in the same turn: the bonus is there (${other?.rolls?.map(x => x.formula).join(" | ")})`);
    for ( let i = 0; (i < 3); i++ ) await passTurn();
    ctx.expect((await current()) === ranger.id, "combat: the Rôdeur's next turn");
    const next = await hitWith(bandit, { heal: false });
    ctx.expect(!!next && next.rolls.some(x => x.type === "cold"), `on the next turn: the bonus is back on the Bandit (${next?.rolls?.map(x => x.formula).join(" | ")})`);

    // Ranger 11: 1d6.
    await setLevel(11);
    await pause(500);
    for ( let i = 0; (i < 3); i++ ) await passTurn();
    const eleven = await hitWith(zombie, { heal: false });
    ctx.expect(!!eleven && eleven.rolls.some(x => /^1d6/.test(x.formula) && x.type === "cold"), `Rôdeur 11: 1d6 cold (${eleven?.rolls?.map(x => `${x.formula} ${x.type}`).join(" | ")})`);
    await setLevel(3);
    await pause(500);

    // Spells: the Rôdeur's own spell ignores the cold Resistance, another class's does not, fire stays resisted.
    const spellOn = async (uuid, sourceItem) => {
      const lentSpell = (await lend(ctx, ranger, uuid, { system: { method: "atwill", ...(sourceItem ? { sourceItem } : {}) } })).itemId;
      await pause(800);
      return lentSpell;
    };
    for ( let i = 0; (i < 3); i++ ) await passTurn();
    const frost = await spellOn(SPELL("phbsplRayofFrost"), "class:ranger");
    const frostRes = await hitWith(bandit, { item: frost, kind: "attack", dice: HIGH(6), heal: true });
    ctx.log(`Rayon de givre (Ranger spell): ${JSON.stringify(frostRes?.rolls)}; HP lost ${frostRes?.lost}`);
    ctx.expect(!!frostRes && frostRes.lost === sum(frostRes) && frostRes.lost > 0, `cold Ranger spell: the Resistance is ignored (${frostRes?.lost} / ${sum(frostRes)})`);
    ctx.expect(!!frostRes && !frostRes.rolls.some(x => /^1d4/.test(x.formula)), "… and a spell does not have the weapon hit d4");
    await ctx.call("remove-embedded-item", { documentType: "Actor", id: ranger.actorId, itemId: frost }).catch(() => {});
    const frostW = await spellOn(SPELL("phbsplRayofFrost"), "class:wizard");
    const frostWRes = await hitWith(bandit, { item: frostW, kind: "attack", dice: HIGH(6) });
    ctx.expect(!!frostWRes && frostWRes.lost === Math.floor(sum(frostWRes) / 2) && frostWRes.lost > 0, `same spell from another class: the Resistance applies (${frostWRes?.lost} / ${sum(frostWRes)})`);
    await ctx.call("remove-embedded-item", { documentType: "Actor", id: ranger.actorId, itemId: frostW }).catch(() => {});
    // The same cold cantrip granted by a feat (Magic Initiate): not a Ranger spell, the Resistance applies.
    const frostF = await spellOn(SPELL("phbsplRayofFrost"), "feat:magic-initiate");
    const frostFRes = await hitWith(bandit, { item: frostF, kind: "attack", dice: HIGH(6) });
    ctx.expect(!!frostFRes && frostFRes.lost === Math.floor(sum(frostFRes) / 2) && frostFRes.lost > 0, `same spell from a feat (sourceItem feat:magic-initiate): the Resistance applies (${frostFRes?.lost} / ${sum(frostFRes)})`);
    await ctx.call("remove-embedded-item", { documentType: "Actor", id: ranger.actorId, itemId: frostF }).catch(() => {});
    const fire = await spellOn(SPELL("phbsplFireBolt00"), "class:ranger");
    const fireRes = await hitWith(bandit, { item: fire, kind: "attack", dice: HIGH(6) });
    ctx.expect(!!fireRes && fireRes.lost === Math.floor(sum(fireRes) / 2) && fireRes.lost > 0, `fire Ranger spell: only the cold Resistance is ignored, the fire one applies (${fireRes?.lost} / ${sum(fireRes)})`);
    await ctx.call("remove-embedded-item", { documentType: "Actor", id: ranger.actorId, itemId: fire }).catch(() => {});
    // Frozen Haunt (identifier `frozen-haunt` of the closed list): its Frozen Soul damage activity is a rider of the self-enchant activity
    // Adopt Form (dnd5e hides the rider original, `isHidden`). Adopt Form first, then the rider COPY it creates, on the cold-resistant Bandit.
    const haunt = (await lend(ctx, ranger, HOF("hofWiwFrozenHaun"))).itemId;
    await ctx.quiet("the feature lent");
    const adopt = await page(`const item = canvas.tokens.get(args.t).actor.items.get(args.i);
      const act = item.system.activities.find(a => a.type === "enchant");
      const used = await act.use({ enchantmentProfile: act.effects[0]._id, "${MODULE_ID}": { confirmed: true, autoReact: "none" } }, { configure: false }, {});
      return { used: !!used, profile: act.effects[0]._id };`, { t: ranger.id, i: haunt });
    const copies = () => page(`const item = canvas.tokens.get(args.t).actor.items.get(args.i);
      return item.system.activities.filter(a => (a.type === "damage") && (a.flags?.dnd5e?.dependentOn === args.p)).map(a => ({ id: a.id, name: a.name, hidden: !!a.isHidden }));`,
    { t: ranger.id, i: haunt, p: adopt.profile });
    await ctx.until("Adopt Form's copy of the Frozen Soul activity", async () => (await copies()).length);
    await ctx.quiet("Adopt Form's follow-ups");
    const copy = await copies();
    ctx.log(`Hantise gelée: Adopter la forme ${JSON.stringify(adopt)}; copy of the activity: ${JSON.stringify(copy)}`);
    ctx.expect(adopt.used && copy.length === 1, `Adopt Form is used and creates one copy of the Frozen Soul activity (${JSON.stringify(copy)})`);
    if ( copy.length === 1 ) {
      const rpos = await ctx.position(ranger);
      const soul = async () => {
        await tough(bandit);
        const before = await ctx.hp(bandit);
        const since = await ctx.lastMessageId();
        await ctx.engine("rigD20", { sequence: HIGH(6) });
        const u = await ctx.use({ tokenId: ranger.id, itemId: haunt, activityId: copy[0].id, activityType: "damage", consume: false, rollDamage: true,
          targetTokenIds: [bandit.id], area: { shape: "circle", x: rpos.x + (grid / 2), y: rpos.y + (grid / 2), radius: 3 * grid } });
        await ctx.settle(u.usageMessageId, { timeoutMs: 45000 }).catch(() => null);
        await ctx.quiet("Frozen Soul's damage and its follow-ups");
        const seen = await ctx.messagesSince(since);
        ctx.log(`Frozen Soul use: ${JSON.stringify({ messages: seen.map(m => m.type), bandit: await ctx.hp(bandit), before })}`);
        const dmg = seen.find(m => m.type === "damage");
        const rolls = dmg ? await dmgOf(dmg.id) : [];
        return { rolls, lost: before - (await ctx.hp(bandit)) };
      };
      const withExplorer = await soul();
      ctx.log(`Hantise gelée with the Explorateur glacial: ${JSON.stringify(withExplorer)}`);
      ctx.expect(withExplorer.rolls.some(x => x.type === "cold") && withExplorer.lost === sum(withExplorer) && withExplorer.lost > 0,
        `Frozen Soul's cold ignores the Bandit's Resistance (${withExplorer.lost} lost of ${sum(withExplorer)})`);
      const explorer = await page("return canvas.tokens.get(args.t).actor.items.find(i => i.system.identifier === 'frigid-explorer')?.id ?? null;", { t: ranger.id });
      await ctx.call("remove-embedded-item", { documentType: "Actor", id: ranger.actorId, itemId: explorer }).catch(() => {});
      await pause(1000);
      const without = await soul();
      ctx.expect(without.rolls.some(x => x.type === "cold") && without.lost === Math.floor(sum(without) / 2) && without.lost > 0,
        `without Frigid Explorer the Resistance applies (${without.lost} lost of ${sum(without)})`);
    }
    await endCombat();

    // ---- Fortifying Soul ------------------------------------------------------------------------------------------------
    await page("await canvas.tokens.get(args.t).actor.update({ 'system.traits.dr.value': args.dr });", { t: bandit.id, dr: dr0 });
    await clean();
    await setLevel(7);
    await pause(500);
    const soul = (await lend(ctx, ranger, HOF("hofWiwFortifying"))).itemId;
    const terrify = (await lend(ctx, mage, HOF("hofSotStrikeFear"))).itemId;
    const charm = (await lend(ctx, mage, SPELL("phbsplCharmPerso"), { system: { method: "atwill" } })).itemId;
    await ctx.quiet("the features lent");
    /**
     * The Bolster activity on `targets` (the dice forced high), its card rolled so that the effect is placed. `absence`: the caller also
     * checks who must NOT carry it (a fixed pause).
     */
    const bolster = async (targets, face=20, { absence=false }={}) => {
      await ctx.engine("rigD20", { sequence: Array(3).fill(face) });
      const sinceHeal = await ctx.lastMessageId();
      const u = await ctx.use({ tokenId: ranger.id, itemId: soul, activityType: "heal", consume: false, targetTokenIds: targets.map(t => t.id) });
      await ctx.quiet("the Bolster card posted");
      await ctx.engine("rollCard", { messageId: u.usageMessageId }).catch(() => {});
      await ctx.settle(u.usageMessageId, { timeoutMs: 30000 }).catch(() => null);
      if ( absence ) await pause(2500); else await ctx.quiet("the healing and its effect");
      const heals = (await ctx.messagesSince(sinceHeal)).flatMap(m => m.rolls ?? []).filter(r => /^1d10\+/.test(String(r.formula).replace(/\s+/g, "")));
      lastHeal = heals[0] ? { formula: String(heals[0].formula).replace(/\s+/g, ""), total: heals[0].total } : null;
    };
    let lastHeal = null;
    await setHp(cleric, 5);
    await bolster([cleric, ranger], 20, { absence: true });
    const effectOf = t => page(`return canvas.tokens.get(args.t).actor.effects.filter(e => String(e.origin ?? "").endsWith(".Activity.IcnQnbtJHWyU9O0I")).map(e => ({ name: e.name, change: e.system?.changes?.map(c => c.key) ?? [] }));`, { t: t.id });
    const onCleric = await effectOf(cleric);
    ctx.log(`Âme fortifiante, effect on the Clerc: ${JSON.stringify(onCleric)}`);
    ctx.expect(onCleric.length === 1 && onCleric[0].change.includes("flags.dnd5e-combat.saveAdvantage.frightened"), "the chosen creatures carry the effect, marked Advantage against Effrayé");
    ctx.expect((await effectOf(paladin)).length === 0, "the Paladin, not chosen, has nothing");
    ctx.expect((await ctx.hp(cleric)) > 5, `the Clerc regains Hit Points (${await ctx.hp(cleric)})`);
    // The heal is 1d10 + Ranger level (7): the die forced to 10 gives 17, to 1 gives 8 (the Hit Points maximum caps it).
    ctx.expect(lastHeal?.formula === "1d10+7" && lastHeal.total === 17, `heal formula: die at 10 + Ranger level 7 = 17 (${JSON.stringify(lastHeal)})`);

    /** The Mage's Terrify (or Charm Person) on `target`: the save d20s forced (`dice`); the save message's d20 count and the verdict. */
    const frighten = async (target, { dice=[1, 18], item=terrify }={}) => {
      const since = await ctx.lastMessageId();
      await ctx.engine("rigD20", { sequence: dice });
      const u = await ctx.use({ tokenId: mage.id, itemId: item, activityType: "save", consume: false, targetTokenIds: [target.id] });
      const r = await ctx.settle(u.usageMessageId, { timeoutMs: 45000 }).catch(() => null);
      await ctx.quiet("the save and its follow-ups");
      const msgs = await ctx.messagesSince(since);
      const save = msgs.find(m => (m.type === "save") && (m.alias === target.name));
      const d20s = save ? await page("return game.messages.get(args.id)?.rolls?.[0]?.dice?.find(d => d.faces === 20)?.number ?? null;", { id: save.id }) : null;
      return { d20s, verdict: r?.targets?.find(t => t.name === target.name) ?? null };
    };
    const clerc1 = await frighten(cleric);
    ctx.expect(clerc1.d20s === 2 && clerc1.verdict?.save?.success === true, `the Clerc: Advantage (two d20s, 1 and 18), the save against Effrayé succeeds (${clerc1.d20s} d20, ${JSON.stringify(clerc1.verdict?.save)})`);
    await clean();
    await bolster([cleric]);
    const pal = await frighten(paladin);
    ctx.expect(pal.d20s === 1 && pal.verdict?.save?.success === false, `the Paladin, not chosen: a single d20, the save failed (${pal.d20s} d20, ${JSON.stringify(pal.verdict?.save)})`);
    await ctx.removeStatusEffects(paladin, "frightened").catch(() => {});
    const charmed = await frighten(cleric, { item: charm, dice: [1, 18] });
    ctx.expect(charmed.d20s === 1, `save against Charmé: no Advantage, a single d20 (${charmed.d20s})`);
    await clean();

    // After more than an hour the Advantage is gone.
    await bolster([cleric]);
    await ctx.engine("advanceTime", { seconds: 3700 });
    ctx.restore(() => ctx.engine("advanceTime", { seconds: -3700 }).catch(() => {}));
    await pause(1500);
    const late = await frighten(cleric);
    ctx.log(`after one hour: ${JSON.stringify({ d20s: late.d20s, effect: await effectOf(cleric) })}`);
    ctx.expect(late.d20s === 1, `more than one hour later: no more Advantage, a single d20 (${late.d20s})`);
    await ctx.engine("advanceTime", { seconds: -3700 });
    await clean();

    // The heal with the die at its lowest face: 1 + 7.
    await clean();
    await setHp(cleric, 5);
    await bolster([cleric], 1);
    ctx.expect(lastHeal?.formula === "1d10+7" && lastHeal.total === 8, `heal formula: die at 1 + Ranger level 7 = 8 (${JSON.stringify(lastHeal)})`);
    await clean();

    // The feature has one use.
    const usesMax = await page("const u = canvas.tokens.get(args.t).actor.items.get(args.i).system.uses; return { max: u.max, rec: u.recovery?.map(r => r.period) };", { t: ranger.id, i: soul });
    ctx.expect(String(usesMax.max) === "1" && usesMax.rec.includes("lr"), `one use per Long Rest (${JSON.stringify(usesMax)})`);

    // The Frightened Clerc repeats the save at the end of her turn: with Advantage; the Frightened Paladin (not chosen) has one d20.
    await bolster([cleric]);
    // The combat starts first: the template effect of the lent item must survive it (V14's expiry used to drop it, see tests/template-expiry).
    await startCombat([cleric, paladin, mage, ranger]);
    const frightenedNow = await frighten(cleric, { dice: [1, 1] });
    ctx.expect(frightenedNow.verdict?.save?.success === false, `the Clerc fails both d20s: Effrayée (${JSON.stringify(frightenedNow.verdict?.save)})`);
    const palNow = await frighten(paladin, { dice: [1] });
    ctx.expect(palNow.verdict?.save?.success === false, `the Paladin fails the d20: Effrayé (${JSON.stringify(palNow.verdict?.save)})`);
    const templateLeft = await page("return canvas.tokens.get(args.t).actor.items.find(i => i.system.identifier === 'strike-fear')?.effects.size ?? 0;", { t: mage.id });
    ctx.expect(templateLeft === 1, `the lent item's effect template stayed after the start of combat (${templateLeft})`);
    /** The end of the current turn with the d20s `dice` forced: the save the engine repeats for `name`, its d20 count and Frightened. */
    const repeatFor = async (name, who, dice) => {
      const since = await ctx.lastMessageId();
      await ctx.engine("rigD20", { sequence: dice });
      await passTurn();
      const repeat = await ctx.until(`the save repeated by ${name}`, async () => (await ctx.messagesSince(since)).find(m => (m.type === "save") && (m.alias === name)));
      await ctx.quiet("the repeated save's follow-ups");
      const d20s = repeat ? await page("return game.messages.get(args.id)?.rolls?.[0]?.dice?.find(d => d.faces === 20)?.number ?? null;", { id: repeat.id }) : null;
      const still = await page("return canvas.tokens.get(args.t).actor.statuses.has('frightened');", { t: who.id });
      ctx.log(`end of ${name}'s turn: ${JSON.stringify({ found: !!repeat, d20s, frightened: still })}`);
      return { d20s, still };
    };
    ctx.expect((await current()) === cleric.id, "combat: the Clerc's turn");
    const clericRepeat = await repeatFor("Clerc", cleric, [1, 18]);
    ctx.expect(clericRepeat.d20s === 2, `end of the Clerc's turn (Âme fortifiante): the repeated save has Advantage, two d20s (${clericRepeat.d20s})`);
    ctx.expect(clericRepeat.still === false, `… and the 18 frees the Clerc from Effrayé (${clericRepeat.still})`);
    ctx.expect((await current()) === paladin.id, "combat: the Paladin's turn");
    const palRepeat = await repeatFor("Paladin", paladin, [18, 18]);
    ctx.expect(palRepeat.d20s === 1, `end of the Paladin's turn (without the feature): a single d20 (${palRepeat.d20s})`);
    await endCombat();
    await clean();

    // ---- Chilling Retribution --------------------------------------------------------------------------------------------
    await setLevel(11);
    await pause(500);
    const retribution = (await lend(ctx, ranger, HOF("hofWiwChillingRe"))).itemId;
    const scimitar = await ctx.itemId(bandit.id, "scimitar");
    await pause(1000);
    const usesR = () => page("const u = canvas.tokens.get(args.t).actor.items.get(args.i).system.uses; return { max: u.max, spent: u.spent };", { t: ranger.id, i: retribution });
    const setSpentR = n => ctx.call("upsert-actor-item", { actorId: ranger.actorId, itemData: { "system.uses.spent": n }, match: { path: "_id", value: retribution } });
    const reactionLeft = async () => (await ctx.engine("budget", { tokenId: ranger.id }).catch(() => null))?.reaction;
    const resetReaction = () => ctx.call("run-script", { code: `const c = game.combats.get(args.c)?.combatants.find(x => x.tokenId === args.t);
      if ( c ) await c.unsetFlag("dnd5e-combat", "turn");`, args: { c: ctx.ownCombat, t: ranger.id } }).catch(() => {});
    const stunned = t => page("const a = canvas.tokens.get(args.t).actor; return { stunned: a.statuses.has('stunned'), speed: a.system.attributes.movement.walk };", { t: t.id });
    const fresh = async () => { await setSpentR(0); await resetReaction(); await tough(bandit); await clean(); await setHp(ranger, 11); await pause(800); };

    /**
     * The Bandit's attack and what it opened are settled. With `autoReact: "ask"` the engine suspends the use while the window of the
     * Reactions taken before the attack roll is open, then uses the activity again itself (runtime/engine/gates.mjs): `use-activity`
     * returns at once, with no usage card to follow (waiting on its `usageMessageId` ran to its 60 s, at each strike, until 2026-12-26).
     * The card is looked for instead: the Bandit's attack created since `since`; it and every other resolution opened since (the
     * Reaction's own save) must be settled.
     */
    const strikeSettled = async (since, timeoutMs=60000) => {
      let open = [];
      for ( const until = Date.now() + timeoutMs; Date.now() < until; ) {
        open = (await ctx.messagesSince(since)).map(m => ({ tokenId: m.tokenId, resolution: m.flags?.[MODULE_ID]?.resolution ?? null })).filter(x => x.resolution);
        const hit = open.find(x => (x.tokenId === bandit.id) && x.resolution.plan?.attack);
        if ( hit && open.every(x => ["done", "missed", "undone"].includes(x.resolution.step)) ) return hit.resolution;
        await pause(500);
      }
      ctx.log(`⏱ the Bandit's attack is not settled after ${Math.round(timeoutMs / 1000)} s (steps: ${open.map(x => x.resolution.step).join(", ") || "no card"})`);
      return null;
    };

    /** The Bandit hits the Rôdeur (attack d20 `attack`); the Reaction question answered by `pick`, the Bandit's save d20 forced to `save`. */
    const strike = async ({ attack=19, save=1, pick="yes" }={}) => {
      const known = await openDialogs(ctx);
      const since = await ctx.lastMessageId();
      await ctx.engine("rigD20", { face: attack, count: 1 });
      await ctx.use({ tokenId: bandit.id, itemId: scimitar, activityType: "attack", targetTokenIds: [ranger.id], usageConfig: { [MODULE_ID]: { autoReact: "ask" } } });
      const asked = await answerChoice(ctx, /Chilling Retribution|Rétribution/i, buttonLike(pick === "yes" ? /Chilling Retribution|Retribution|Rétribution/i : /^(No|Non|Decline)/i),
        { ms: 14000, known, before: () => ctx.engine("rigD20", { face: save, count: 1 }) });
      await strikeSettled(since);
      await pause(2500);
      const msgs = await ctx.messagesSince(since);
      const saveMsg = msgs.find(m => (m.type === "save") && (m.alias === "Bandit"));
      const dc = saveMsg ? await page("return game.messages.get(args.id)?.rolls?.[0]?.options?.target ?? null;", { id: saveMsg.id }) : null;
      return { asked, dc };
    };

    await startCombat([bandit, ranger, mage]);
    await fresh();
    // The Bandit's turn: he hits, fails: Stunned, Speed 0, until the end of the Rôdeur's next turn.
    const spellDc = await page("return canvas.tokens.get(args.t).actor.system.attributes.spell.dc;", { t: ranger.id });
    const y = await strike({});
    ctx.expect(!!y.asked, "hit: the Rétribution glaciale Reaction is offered");
    ctx.expect(y.dc === spellDc, `the Bandit's Wisdom save is at the Rôdeur's spell DC (${y.dc} / ${spellDc})`);
    const st1 = await stunned(bandit);
    ctx.expect(st1.stunned === true && st1.speed === 0, `failure: the Bandit is Étourdi, Speed 0 (${JSON.stringify(st1)})`);
    ctx.expect((await usesR()).spent === 1 && (await reactionLeft()) === 0, `one use and the Reaction spent (${(await usesR()).spent}, ${await reactionLeft()})`);
    await nextTurn();
    ctx.expect((await current()) === ranger.id, "combat: the Rôdeur's turn");
    ctx.expect((await stunned(bandit)).stunned === true, "during the Rôdeur's turn, the Bandit is still Étourdi");
    await nextTurn();
    ctx.expect((await stunned(bandit)).stunned === false, `at the end of the Rôdeur's next turn, the condition ends (${JSON.stringify(await stunned(bandit))})`);
    // The hit in the Rôdeur's own turn: stunned until the end of his NEXT turn, not this one.
    await fresh();
    for ( let i = 0; (i < 4) && ((await current()) !== ranger.id); i++ ) await passTurn();
    const own = await strike({});
    ctx.expect(!!own.asked && (await stunned(bandit)).stunned === true, "hit during the Rôdeur's own turn: the Bandit is Étourdi");
    await passTurn(); await passTurn(); await nextTurn();
    ctx.expect((await current()) === ranger.id && (await stunned(bandit)).stunned === true, "still so at the start of the Rôdeur's next turn (the end of the turn it was applied on does not count)");
    await nextTurn();
    ctx.expect((await stunned(bandit)).stunned === false, "no longer so at the end of that next turn");
    // The save made.
    await fresh();
    const made = await strike({ save: 20 });
    ctx.expect(!!made.asked && (await stunned(bandit)).stunned === false, "successful save: the Bandit is not Étourdi");
    // Contraries.
    await fresh();
    const no = await strike({ pick: "no" });
    ctx.expect(!!no.asked && (await stunned(bandit)).stunned === false && (await usesR()).spent === 0 && (await reactionLeft()) === 1, "« non »: nothing is spent, no condition");
    await fresh();
    const miss = await strike({ attack: 1 });
    ctx.expect(!miss.asked, `missed attack: no question (${miss.asked?.title ?? "none"})`);
    await fresh();
    await setSpentR((await usesR()).max);
    const none = await strike({});
    ctx.expect(!none.asked, `no use left: no question (${none.asked?.title ?? "none"})`);
    await fresh();
    {
      const { combatantId, cap, ...turn } = await ctx.engine("budget", { tokenId: ranger.id });
      await ctx.call("run-script", { code: `await game.combats.get(args.c).combatants.get(args.cb).setFlag("dnd5e-combat", "turn", { ...args.turn, reaction: 0 });`, args: { c: ctx.ownCombat, cb: combatantId, turn } });
    }
    const noReaction = await strike({});
    ctx.expect(!noReaction.asked, `Reaction already spent: no question (${noReaction.asked?.title ?? "none"})`);
    await endCombat();

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
