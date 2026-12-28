/**
 * Review of #486 (Player's Handbook 2024, second lot), the entries that live in a fight, on the GM's side, each with its contrary; what
 * they do not carry: to-fix/phb-second-lot-limits.mjs. Arène de test: Guerrier, Magicien, Bandit, Zombi; the classes and features are lent for the run.
 */
import { setUp, part, pause, rollsSince, answering, PHB, MODULE_ID } from "../lib/aiacos-review.mjs";

const C = id => PHB("classes", id), SP = id => PHB("spells", id);
const FIRST = { usageConfig: { [MODULE_ID]: { autoReact: "first", cost: "free" } } };
const ASK = { usageConfig: { [MODULE_ID]: { autoReact: "ask", cost: "free" } } };

export default {
  name: "review #486 — Player's Handbook, second lot: the combat features, on the GM's side",

  async run(ctx) {
    const k = await setUp(ctx, ["Guerrier", "Magicien", "Bandit", "Zombi"], { settings: { reactionPrompts: "ask" } });
    if ( !k ) return;
    const [fighter, mage, bandit, zombi] = k.tokens;
    const rect = await k.gm(`const r = canvas.dimensions.sceneRect; return { x: r.x, y: r.y };`);
    const at = (t, c, r) => k.put(t, rect.x + (c * k.grid), rect.y + (r * k.grid));
    const issues = (t, itemId, activityId, activityType) => ctx.engine("issues", { tokenId: t.id, itemId, activityId, activityType });
    const value = (t, i) => k.gm(`return canvas.scene.tokens.get(args.t).actor.items.get(args.i)?.system.uses.value ?? null;`, { t: t.id, i });
    const drop = (t, ...ids) => k.gm(`const a = canvas.scene.tokens.get(args.t).actor; await a.deleteEmbeddedDocuments("Item", args.ids.filter(i => a.items.get(i))); return true;`, { t: t.id, ids });
    const named = (t, re) => k.gm(`return canvas.scene.tokens.get(args.t).actor.effects.filter(e => !e.disabled && new RegExp(args.re).test(e.name)).map(e => e.id);`, { t: t.id, re });
    const unmark = (t, ids) => k.gm(`await canvas.scene.tokens.get(args.t).actor.deleteEmbeddedDocuments("ActiveEffect", args.ids); return true;`, { t: t.id, ids });
    const full = t => k.gm(`const a = canvas.scene.tokens.get(args.t).actor; await a.update({ "system.attributes.hp.value": a.system.attributes.hp.max }); await new Promise(r => setTimeout(r, 1000));
      for ( const s of ["dead", "unconscious", "prone"] ) if ( a.statuses.has(s) ) { try { await a.toggleStatusEffect(s, { active: false }); } catch(err) { /* the engine took it off first */ } } return true;`, { t: t.id });
    const weapon = t => k.gm(`return canvas.scene.tokens.get(args.t).actor.items.find(i => (i.type === "weapon") && i.system.activities.some(a => (a.type === "attack") && (a.attack.type.value !== "ranged")))?.id;`, { t: t.id });
    const blade = await weapon(bandit);
    /** The d20 that makes the Bandit's weapon just equal the target's AC. */
    const exact = t => k.gm(`const a = canvas.scene.tokens.get(args.b).actor.items.get(args.i).system.activities.find(x => x.type === "attack");
      const bonus = Number(String(a.labels.toHit ?? a.labels.modifier ?? "0").replace(/[^0-9-]/g, "")); return { bonus, ac: canvas.scene.tokens.get(args.t).actor.system.attributes.ac.value };`, { b: bandit.id, i: blade, t: t.id });
    const strike = async (t, dice, extra=FIRST, wait=4000) => { await k.rig(...dice); const u = await k.use(bandit, blade, null, [t], { activityType: "attack", ...extra }, { wait }); await k.unrig(); return u.r?.targets?.find(x => x.name === t.name) ?? { u: u.error ?? u.r }; };
    const reactions = () => k.gm(`for ( const c of game.combats.get(args.c)?.combatants ?? [] ) await c.unsetFlag("${MODULE_ID}", "turn"); return true;`, { c: ctx.ownCombat });
    await at(fighter, 14, 24); await at(bandit, 15, 24); await at(zombi, 15, 28); await at(mage, 15, 25);
    for ( const t of [bandit, zombi] ) await ctx.setHp(t, 300);
    for ( const t of [fighter, mage] ) await full(t);

    await part(ctx, "Power of the Wilds, Rage of the Gods", async () => {
      const ids = [await k.lend(fighter, C("phbbrbBarbarian0"), { system: { levels: 14 } }), await k.lend(fighter, C("phbbrbRage000000")), await k.lend(fighter, C("phbbrbPowerOfThe")), await k.lend(fighter, C("phbbrbRageOfTheG"))];
      const [, rage, wilds, gods] = ids;
      const outside = await issues(fighter, gods, "L33U6oEzv0vPpPHj", "utility");
      ctx.expect(outside.length > 0, `Rage of the Gods outside a Rage: refused (${outside.join(" | ") || "allowed"})`);
      await k.use(fighter, rage, "dnd5eactivity000", [fighter]);
      const raging = await named(fighter, "^Rage$");
      ctx.expect(raging.length === 1, "the Guerrier rages");
      ctx.expect(!(await issues(fighter, gods, "L33U6oEzv0vPpPHj", "utility")).length, "Rage of the Gods while raging: allowed");
      await k.use(fighter, gods, "L33U6oEzv0vPpPHj", [fighter]);
      ctx.expect((await named(fighter, "Rage of the Gods")).length === 1, "the divine form is on the Guerrier");
      await k.use(fighter, wilds, "o18VwrDu98TcN2KZ", [fighter]);
      ctx.expect((await named(fighter, "Falcon")).length === 1, "Power of the Wilds: the Falcon is on");
      const ram = await issues(fighter, wilds, "e427cUPHqiGCfSoo", "utility");
      ctx.expect(ram.length > 0, `a second option in the same Rage: warned (${ram.join(" | ") || "no warning"})`);
      await unmark(fighter, raging);
      await pause(1500);
      ctx.expect(!(await named(fighter, "Falcon")).length, "the Rage ends: the Falcon goes");
      ctx.expect((await named(fighter, "Rage of the Gods")).length === 1, "the divine form (1 minute) outlasts the Rage, as its text says");
      await ctx.setHp(fighter, 0);
      await pause(2000);
      ctx.expect(!(await named(fighter, "Rage of the Gods")).length, "0 Hit Points: the divine form ends");
      await full(fighter);
      await drop(fighter, ...ids);
    });

    if ( !ctx.expect(await k.fight([bandit, fighter, mage, zombi]), "combat: the Bandit's turn") ) return;

    await part(ctx, "Unbreakable Majesty", async () => {
      const ids = [await k.lend(mage, C("phbbrdBard000000"), { system: { levels: 14 } }), await k.lend(mage, C("phbbrdUnbreakabl"))];
      const m = ids[1];
      const none = await strike(mage, [19, 1]);
      ctx.expect(none.hit === true, "contrary: the presence not assumed, the hit lands");
      await full(mage);
      await k.use(mage, m, "FyhxcGTa0d3Q8Oum", [mage], { usageConfig: { [MODULE_ID]: { cost: "free" } } });
      ctx.expect((await named(mage, "Majestic Presence")).length === 1, "the presence is on the bard");
      await k.turnOf(fighter); await k.turnOf(bandit);
      const known = [];
      const going = strike(mage, [19, 1], ASK, 3000);
      for ( let i = 0; i < 6; i++ ) { const d = (await ctx.call("list-dialogs", { dialogsOnly: true, waitMs: 700, details: true }).catch(() => null))?.windows ?? []; for ( const w of d ) if ( /Majest/i.test(`${w.title} ${w.content ?? w.text ?? ""}`) && !known.some(x => x.id === w.id) ) { known.push({ id: w.id, title: w.title, buttons: (w.buttons ?? []).map(b => b.label) }); await ctx.call("answer-dialog", { id: w.id, button: (w.buttons ?? []).find(b => /Majest/i.test(b.label))?.action ?? w.buttons?.[0]?.action }).catch(() => {}); } }
      const one = await going;
      ctx.log(`first hit: ${JSON.stringify({ hit: one.hit, question: known })}`);
      ctx.expect(one.hit === false, "first hit of the turn, save failed: it misses");
      await full(mage);
      await k.turnOf(fighter); await k.turnOf(bandit);
      const made = await strike(mage, [19, 20]);
      ctx.expect(made.hit === true, `next round, save made: the hit stands (hit: ${made.hit}, ${made.reaction ?? "no reaction"})`);
      await full(mage);
      await ctx.call("set-status", { tokenId: mage.id, statusId: "incapacitated", active: true });
      await pause(1500);
      ctx.expect(!(await named(mage, "Majestic Presence")).length, "Incapacitated: the presence ends");
      await ctx.call("set-status", { tokenId: mage.id, statusId: "incapacitated", active: false });
      await drop(mage, ...ids);
    });

    await part(ctx, "Glorious Defense", async () => {
      const ids = [await k.lend(fighter, C("phbpdnPaladin000"), { system: { levels: 15 } }), await k.lend(fighter, C("phbpdnGloriousDe"))];
      await reactions();
      const e = await exact(fighter);
      const u0 = await value(fighter, ids[1]);
      const r = await strike(fighter, [e.ac - e.bonus]);
      ctx.log(JSON.stringify({ e, hit: r.hit, reaction: r.reaction, uses: [u0, await value(fighter, ids[1])] }));
      ctx.expect(r.hit === false, `a hit on the exact AC becomes a miss (${e.ac - e.bonus} + ${e.bonus} against ${e.ac})`);
      ctx.expect((await value(fighter, ids[1])) === u0 - 1, "one use spent");
      await reactions(); await full(mage);
      await k.gm(`await canvas.scene.tokens.get(args.t).actor.items.get(args.i).update({ "system.uses.spent": 0 }); return true;`, { t: fighter.id, i: ids[1] });
      const m = await exact(mage);
      const ally = await strike(mage, [m.ac - m.bonus]);
      ctx.expect(ally.hit === false, `the same for an ally 5 ft away (hit: ${ally.hit}, ${ally.reaction ?? "no reaction"})`);
      await drop(fighter, ...ids);
    });

    await part(ctx, "Bend Luck", async () => {
      const ids = [await k.lend(mage, C("phbscrSorcerer00"), { system: { levels: 6 } }), await k.lend(mage, C("phbscrFontOfMagi")), await k.lend(mage, C("phbscrBendLuck00"))];
      await reactions(); await full(fighter); await full(mage);
      const p0 = await value(mage, ids[1]);
      const e = await exact(mage);
      const own = await strike(mage, [e.ac - e.bonus]);
      const p1 = await value(mage, ids[1]);
      await reactions();
      const f = await exact(fighter);
      const ally = await strike(fighter, [f.ac - f.bonus]);
      ctx.log(JSON.stringify({ own: own.hit, ally: ally.hit, points: [p0, p1, await value(mage, ids[1])] }));
      ctx.expect((own.hit === false) && (p1 === p0 - 1), `the sorcerer hit on the exact AC: a d4 less, a miss, one Sorcery Point (${p0} → ${p1})`);
      ctx.expect(ally.hit === false, "the same on another creature hit");
      await drop(mage, ...ids);
    });

    await part(ctx, "Spell Thief", async () => {
      const ids = [await k.lend(fighter, C("phbrgeSpellThief"))];
      const bolt = await k.lend(zombi, SP("phbsplFireBolt00"));
      const shot = async (...dice) => { await reactions(); await full(fighter); await k.gm(`await canvas.scene.tokens.get(args.t).actor.items.get(args.i).update({ "system.uses.spent": 0 }); return true;`, { t: fighter.id, i: ids[0] });
        await k.rig(...dice); const u = await k.use(zombi, bolt, null, [fighter], FIRST, { wait: 4000 }); await k.unrig(); return u.r?.targets?.[0] ?? { u: u.error }; };
      // Point-blank: Disadvantage, two dice for the attack, the third one is the caster's save.
      const lost = await shot(19, 19, 1), kept = await shot(19, 19, 20);
      const sword = await (async () => { await reactions(); return strike(fighter, [19, 1]); })();
      ctx.log(JSON.stringify({ lost: [lost.hit, lost.reaction], kept: [kept.hit, kept.reaction], sword: [sword.hit, sword.reaction] }));
      const asked = r => /Spell Thief/i.test(String(r.reaction ?? ""));
      ctx.expect((lost.hit === false) && asked(lost), `Fire Bolt hits, the caster's save fails: a miss (${lost.reaction ?? "no reaction"})`);
      ctx.expect((kept.hit === true) && asked(kept), `the save made: the hit stands (${kept.reaction ?? "no reaction"})`);
      ctx.expect((sword.hit === true) && !/Spell Thief/i.test(String(sword.reaction ?? "")), "a weapon's hit: not offered");
      await drop(fighter, ...ids);
    });

    await part(ctx, "Thought Shield", async () => {
      const ids = [await k.lend(mage, C("phbwlkThoughtShi"))];
      const spike = await k.lend(bandit, SP("phbsplMindSpike0"), { system: { method: "atwill" } });
      await full(mage); await ctx.setHp(bandit, 300); await pause(800);
      const h0 = await ctx.hp(mage), b0 = await ctx.hp(bandit);
      await k.rig(1);
      const u = await k.use(bandit, spike, null, [mage], FIRST, { wait: 5000 });
      await k.unrig();
      const taken = h0 - (await ctx.hp(mage)), back = b0 - (await ctx.hp(bandit));
      ctx.log(JSON.stringify({ taken, back, e: u.error, r: u.r?.targets?.[0]?.damage ?? u.r?.unsettled }));
      ctx.expect((taken > 0) && (back === taken), `psychic damage: the attacker takes what the bearer took (${taken}, ${back})`);
      await k.gm(`const a = canvas.scene.tokens.get(args.t).actor; if ( a.concentration?.effects?.size ) await a.endConcentration(); return true;`, { t: bandit.id });
      await drop(mage, ...ids);
      await full(mage);
    });

    await part(ctx, "Relentless Avenger, and the Core's Sentinel as a control", async () => {
      await at(mage, 9, 20);
      const flee = async (uuid, effect) => {
        const id = await k.lend(fighter, uuid);
        await k.turnOf(fighter);
        if ( !(await k.turnOf(bandit)) ) return { error: "not the Bandit's turn" };
        await reactions();
        await at(bandit, 15, 24);
        const p = await ctx.position(bandit);
        await k.rig(19, 1);
        const known = new Set(), titles = [];
        const going = ctx.engine("move", { tokenId: bandit.id, point: { x: p.x + (4.5 * k.grid), y: p.y + (0.5 * k.grid) } }, { timeoutMs: 45000 }).catch(e => ({ error: e.message }));
        for ( const stop = Date.now() + 9000; Date.now() < stop; ) {
          for ( const w of (await ctx.call("list-dialogs", { waitMs: 700, details: true, excludeIds: [...known] }).catch(() => null))?.windows ?? [] ) {
            known.add(w.id); const text = `${w.title} ${w.content ?? w.text ?? ""}`;
            if ( new RegExp(effect === "Halted" ? "Sentinel" : "Relentless").test(text) || /leaves your reach/.test(text) ) titles.push(text.replace(/\s+/g, " ").slice(0, 90));
            if ( /leaves your reach/.test(text) ) await ctx.call("answer-dialog", { id: w.id, button: w.buttons?.[0]?.action }).catch(() => {});
          }
        }
        await going; await k.unrig();
        const read = () => k.gm(`const a = canvas.scene.tokens.get(args.t).actor; return { walk: a.system.attributes.movement.walk, effects: a.effects.filter(e => e.name === args.n).map(e => ({ d: e._source.duration, start: e._source.start, active: e.active })), combat: game.combat?.id, turn: game.combat?.combatant?.name };`, { t: bandit.id, n: effect });
        const during = await read(), moved = ((await ctx.position(bandit)).x - p.x) / k.grid;
        await k.turnOf(fighter); await pause(3000);
        const after = await read();
        await k.gm(`const a = canvas.scene.tokens.get(args.t).actor; await a.deleteEmbeddedDocuments("ActiveEffect", a.effects.filter(e => e.name === args.n).map(e => e.id)); return true;`, { t: bandit.id, n: effect });
        await drop(fighter, id);
        return { titles, moved, during, after };
      };
      const own = await flee(C("phbpdnRelentless"), "Relentless Avenger"), control = await flee(PHB("feats", "phbftSentinel000"), "Halted");
      ctx.log(`Relentless Avenger: ${JSON.stringify(own)}`);
      ctx.log(`Sentinel, control: ${JSON.stringify(control)}`);
      ctx.expect((own.during?.effects.length === 1) && !own.during.walk, `an Opportunity Attack that hits: Speed 0 (${own.during?.walk})`);
      ctx.expect(!own.after?.effects.some(e => e.active) && (own.after?.walk > 0), `Relentless Avenger: over at the end of the turn (Speed ${own.after?.walk})`);
      ctx.log(`Sentinel, control: Speed ${control.after?.walk} once the turn is over`);
      await at(bandit, 15, 24); await at(mage, 15, 25);
    });

    await part(ctx, "Hand of Harm", async () => {
      const ids = [await k.lend(fighter, C("phbmnkMonk000000"), { system: { levels: 10 } }), await k.lend(fighter, C("phbmnkMonksFocus")), await k.lend(fighter, C("phbmnkUnarmedStr")), await k.lend(fighter, C("phbmnkHandOfHarm"))];
      if ( !ctx.expect(await k.turnOf(fighter), "the Guerrier's turn") ) return;
      const f0 = await value(fighter, ids[1]);
      const punch = async () => {
        const since = await ctx.lastMessageId();
        await k.rig(18);
        const a = await answering(ctx, () => k.use(fighter, ids[2], "H9sA759bPJSda7L3", [bandit], { usageConfig: { [MODULE_ID]: { autoReact: "none", cost: "free", confirmed: false } } }, { wait: 3000 }), /Hand of Harm/i, /Hand of Harm|Focus|yes/i, 9000);
        await pause(3000); await k.unrig();
        return { seen: a.seen, rolls: await rollsSince(ctx, since) };
      };
      const one = await punch(), f1 = await value(fighter, ids[1]), two = await punch();
      ctx.log(JSON.stringify({ one, two, f: [f0, f1, await value(fighter, ids[1])] }));
      ctx.expect(!!one.seen && (f1 === f0 - 1) && one.rolls.some(r => (r.d === "necrotic") || /necrotic/i.test(r.f)), `an Unarmed Strike that hits: offered, one Focus Point, necrotic damage (${one.rolls.map(r => r.f).join(", ")})`);
      ctx.expect(!two.seen, "not offered twice in the turn");
      await drop(fighter, ...ids);
    });

    await part(ctx, "Bulwark of Force", async () => {
      const b = await k.lend(fighter, C("phbftrBulwarkOfF"));
      await k.use(fighter, b, "kkW9jQgIjD2MKFfw", [mage], FIRST);
      const on = async () => (await named(mage, "Bulwark of Force")).length;
      const n0 = await on();
      const wound = async (t, v) => { await ctx.call("set-status", { tokenId: t.id, statusId: "incapacitated", active: v }); await pause(1500); };
      await wound(mage, true); const n1 = await on(); await wound(mage, false);
      await wound(fighter, true); const n2 = await on(); await wound(fighter, false);
      ctx.expect((n0 === 1) && (n1 === 1) && (n2 === 0), `Half Cover on the ally: stays when the ally is Incapacitated, goes with the psi warrior (${n0}, ${n1}, ${n2})`);
      await drop(fighter, b);
    });

    await part(ctx, "Battle Magic", async () => {
      const b = await k.lend(mage, C("phbbrdBattleMagi"));
      const missile = await k.lend(mage, SP("phbsplMagicMissi"), { system: { method: "atwill" } });
      const word = await k.lend(mage, SP("phbsplHealingWor"), { system: { method: "atwill" } });
      await k.turnOf(bandit); if ( !ctx.expect(await k.turnOf(mage), "the Magicien's next turn") ) return;
      const b0 = await k.budget(mage);
      const healing = await answering(ctx, () => k.use(mage, word, null, [mage], { usageConfig: { [MODULE_ID]: { cost: "free" } } }), /Battle Magic/i, /none|no\b/i, 5000);
      const a = await answering(ctx, () => k.use(mage, missile, null, [bandit]), /Battle Magic/i, /Battle Magic|yes|use/i, 10000);
      await pause(2500);
      const b1 = await k.budget(mage);
      ctx.log(JSON.stringify({ seen: a.seen, healing: healing.seen, b0: [b0?.action, b0?.bonus], b1: { action: b1?.action, bonus: b1?.bonus, flurry: b1?.flurry } }));
      ctx.expect(!healing.seen, "after a Bonus Action spell: not offered");
      ctx.expect(!!a.seen && (b1?.bonus === 0) && (b1?.flurry === 1), `after a one-action spell: offered; the Bonus Action opens one weapon attack (${b1?.bonus}, ${b1?.flurry})`);
      await drop(mage, b);
    });

    await k.noErrors();
  }
};
