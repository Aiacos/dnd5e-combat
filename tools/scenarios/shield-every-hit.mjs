/**
 * Core#452 — Shield (PHB 2024): its reaction window opens on EVERY hit, also on one the +5 AC does not turn into a miss (§138 only opened it
 * when +5 could stop the hit); its button says which, and « Do not react » is the default when the hit lands anyway.
 * Arène de test, no player connected (the window opens at the GM), d20 forced, the AC of the bearer set exactly by an effect.
 *  Out of combat, the Zombi against the Magicien (AC 10): 1. a hit +5 stops, taken; 2. a hit that lands anyway, refused; 3. the same, taken:
 *  it lands, the slot is spent, the AC holds; 4. hit again under Shield: not offered; 5. a natural 20; 6. a miss: not offered; 7. no slot:
 *  not offered; 7b. an AC minimum (Barkskin); 7c. another reaction in the window; 8. a Critical Hit on a 19 that +5 stops (AC 20); 9. Half Cover from a creature in between, counted once; 10. Magic Missile:
 *  offered, no damage; 11. a Mage of the Monster Manual (Shield through Protective Magic), hit then aimed at by Magic Missile.
 *  In combat: 12. taken on the Zombi's turn; Reaction spent: not offered; the +5 falls at the start of the Magicien's turn.
 */
import { pause, combatWith } from "../lib/faerun-f3.mjs";
import { freshTurn } from "../lib/faerun-f6.mjs";
import { script } from "../lib/faerun-f8.mjs";
import { SHIELD, MISS, LANDS, FIND, openTable, attackOf, setAc, clearAc, slotsOf, setSlots, dropShield, stateOf, strike, said } from "../lib/shield-hit.mjs";

const AC = 10;
const FULL = { value: 4, override: 4 };

export default {
  name: "shield-every-hit — Shield is offered on every hit, its button says whether the hit will miss (#452)",

  async run(ctx) {
    const { tokens } = await ctx.scene();
    if ( !["Magicien", "Zombi", "Guerrier"].every(n => tokens.some(t => t.name === n)) ) { ctx.log("Magicien, Zombi or Guerrier missing: not applicable"); return; }
    const mage = await ctx.token("Magicien");
    const zombi = await ctx.token("Zombi");
    const fighter = await ctx.token("Guerrier");
    await openTable(ctx);
    const hp = await ctx.hp(mage);
    ctx.restore(() => ctx.setHp(mage, hp));
    const g = await ctx.gridSize();
    const at = await ctx.position(mage);
    const place = async (t, dx, dy=0) => { await ctx.call("move-token", { tokenId: t.id, x: at.x + (dx * g), y: at.y + (dy * g), elevation: at.elevation }); await pause(800); };
    for ( const t of [zombi, fighter] ) {
      const home = await ctx.position(t);
      ctx.restore(() => ctx.call("move-token", { tokenId: t.id, x: home.x, y: home.y, elevation: home.elevation }).catch(() => {}));
    }
    await place(zombi, 1);

    await ctx.ensureItem(mage, SHIELD);
    const slots = await slotsOf(ctx, mage);
    ctx.restore(() => setSlots(ctx, mage, slots));
    ctx.restore(() => clearAc(ctx, mage));
    ctx.restore(() => dropShield(ctx, mage));
    const ready = async (ac=AC, s=FULL) => { await dropShield(ctx, mage); await setAc(ctx, mage, ac); await setSlots(ctx, mage, s); };
    await ready();
    const slam = await attackOf(ctx, zombi);
    const start = await stateOf(ctx, mage);
    if ( !ctx.expect(!!slam && (start.ac === AC) && (start.slots === 4), `the Zombi's ${slam?.name} (+${slam?.bonus}), the Magicien AC ${start.ac}, ${start.slots} slots`) ) return;
    const hit = (total, answer, more={}) => strike(ctx, { attacker: zombi, target: mage, item: slam.id, face: total - slam.bonus, answer, ...more });
    const offered = (s, verdict, byDefault) => !!s.shown && verdict.test(s.shown.label) && (s.shown.byDefault === byDefault) && (s.shown.focused === byDefault);

    let s = await hit(AC + 4, "yes");
    ctx.expect(offered(s, MISS, "use0"), `1. a hit +5 stops (total ${AC + 4}): « will miss », Shield by default (${said(s)})`);
    ctx.expect((s.target?.hit === false) && (s.slots === 3) && (s.ac === AC + 5), `1. taken: it misses, one slot spent, AC +5 (${said(s)})`);

    await ready();
    s = await hit(AC + 7, "none");
    ctx.expect(offered(s, LANDS, "none"), `2. a hit that lands anyway (total ${AC + 7}): offered, « will still land », not reacting by default (${said(s)})`);
    ctx.expect((s.target?.hit === true) && (s.slots === 4) && (s.ac === AC), `2. refused: it lands, nothing spent (${said(s)})`);
    s = await hit(AC + 5, "none");
    ctx.expect(offered(s, LANDS, "none"), `2b. the limit, total = AC + 5: it still lands (${said(s)})`);

    s = await hit(AC + 7, "yes");
    ctx.expect(!!s.shown && (s.target?.hit === true) && (s.slots === 3) && (s.ac === AC + 5), `3. taken: it lands, one slot spent, AC +5 afterwards (${said(s)})`);
    s = await hit(AC + 7, "none");
    ctx.expect(!s.shown && (s.target?.hit === true) && (s.slots === 3), `4. hit again under Shield: not offered (${said(s)})`);

    await ready();
    s = await hit(20 + slam.bonus, "none");
    ctx.expect(offered(s, LANDS, "none") && (s.target?.critical === true), `5. a natural 20: offered, « will still land » (${said(s)})`);
    s = await hit(20 + slam.bonus, "yes");
    ctx.expect((s.target?.hit === true) && (s.target?.critical === true) && (s.slots === 3) && (s.ac === AC + 5), `5. taken: it lands and stays a Critical Hit, AC +5 afterwards (${said(s)})`);
    await ready();
    s = await hit(AC - 2, "none");
    ctx.expect(!s.shown && (s.target?.hit === false), `6. a miss: not offered (${said(s)})`);
    await ready(AC, { value: 0, override: 4 });
    s = await hit(AC + 2, "none");
    ctx.expect(!s.shown && (s.target?.hit === true), `7. no slot left: not offered (${said(s)})`);

    // 7b. An AC minimum (Barkskin: 17) hides part of the bonus: AC 10 + 5 stays 17, a total of 19 lands anyway.
    await ready();
    const [bark] = await script(ctx, `return (await canvas.tokens.get(args.t).actor.createEmbeddedDocuments("ActiveEffect", [{ name: "Test: AC minimum", img: "icons/svg/oak.svg",
      system: { changes: [{ key: "system.attributes.ac.min", type: "upgrade", value: 17 }] } }])).map(e => e.id);`, { t: mage.id });
    const debark = () => script(ctx, `await canvas.tokens.get(args.t).actor.effects.get(args.e)?.delete(); return true;`, { t: mage.id, e: bark });
    ctx.restore(debark);
    s = await hit(19, "yes");
    ctx.expect(offered(s, LANDS, "none") && (s.target?.hit === true) && (s.ac === 17), `7b. AC minimum 17: « will still land », and it does (${said(s)})`);
    await debark();

    // 7c. With another reaction in the window (Uncanny Dodge), it is the default when Shield does not stop the hit.
    const dodge = await ctx.ensureItem(mage, "Compendium.dnd-players-handbook.classes.Item.phbrgeUncannyDod");
    await ready();
    s = await hit(20 + slam.bonus, "none");
    ctx.expect((s.shown?.labels.length === 3) && LANDS.test(s.shown.label) && /uncanny|esquive/i.test(s.shown.defaultLabel ?? ""),
      `7c. Shield and Uncanny Dodge, a natural 20: the default is Uncanny Dodge (${JSON.stringify(s.shown?.labels)}, default « ${s.shown?.defaultLabel} »)`);
    await script(ctx, `await canvas.tokens.get(args.t).actor.items.get(args.i)?.delete(); return true;`, { t: mage.id, i: dodge });

    // 8. Improved Critical: a 19 is a Critical Hit, but only a natural 20 hits whatever the AC.
    const threshold = value => script(ctx, `const a = canvas.tokens.get(args.t).actor; if ( args.v === null ) await a.unsetFlag("dnd5e", "weaponCriticalThreshold");
      else await a.setFlag("dnd5e", "weaponCriticalThreshold", args.v); return true;`, { t: zombi.id, v: value });
    const before = await script(ctx, `return canvas.tokens.get(args.t).actor.getFlag("dnd5e", "weaponCriticalThreshold") ?? null;`, { t: zombi.id });
    ctx.restore(() => threshold(before));
    await threshold(19);
    await ready(20);
    s = await hit(19 + slam.bonus, "none");
    ctx.expect(offered(s, MISS, "use0") && (s.target?.critical === true), `8. a Critical Hit on a 19 (total ${19 + slam.bonus}, AC 20): « will miss » (${said(s)})`);
    s = await hit(19 + slam.bonus, "yes");
    ctx.expect((s.target?.hit === false) && (s.ac === 25), `8. taken: it misses (${said(s)})`);
    await threshold(before);

    // 9. Half Cover (+2) from the Guerrier in between: AC 12, stopped up to 16, not at 17.
    const cover = (await ctx.engine("setting", { key: "coverCreatures" }))?.now;
    ctx.restore(() => ctx.engine("setting", { key: "coverCreatures", value: cover }).catch(() => {}));
    await ctx.engine("setting", { key: "coverCreatures", value: true });
    await place(zombi, 5);
    await place(fighter, 2);
    const bow = await attackOf(ctx, zombi, await ctx.ensureItem(zombi, "Compendium.dnd-players-handbook.equipment.Item.phbwepLightCross"));
    await ready();
    const shoot = total => strike(ctx, { attacker: zombi, target: mage, item: bow.id, face: total - bow.bonus, dice: 2, answer: "none" });
    s = await shoot(AC + 7);
    ctx.expect((s.total === AC + 7) && (s.target?.ac === AC + 2), `9. control: total ${s.total}, judged against AC ${s.target?.ac} (Half Cover)`);
    ctx.expect(offered(s, LANDS, "none"), `9. total ${AC + 7} against 12 + 5: it still lands, cover counted once (${said(s)})`);
    s = await shoot(AC + 6);
    ctx.expect(offered(s, MISS, "use0"), `9. total ${AC + 6}: it will miss, cover counted (${said(s)})`);
    await place(zombi, 1);
    await place(fighter, 0, 6);

    // 10. Magic Missile.
    await ready();
    await ctx.setHp(mage, 60);
    const full = (await stateOf(ctx, mage)).hp;
    const missile = await ctx.ensureItem(zombi, "Compendium.dnd-players-handbook.spells.Item.phbsplMagicMissi");
    s = await strike(ctx, { attacker: zombi, target: mage, item: missile, type: "damage", answer: "yes" });
    let again = 0;   // the next darts must not ask: watched until they are resolved
    for ( const stop = Date.now() + 9000; Date.now() < stop; await pause(400) ) again += (await script(ctx, `${FIND} return !!app;`)) ? 1 : 0;
    const after = await stateOf(ctx, mage);
    ctx.expect(!!s.shown && !MISS.test(s.shown.label) && !LANDS.test(s.shown.label) && (s.shown.byDefault === "use0"), `10. Magic Missile: Shield is offered, without a verdict (${said(s)})`);
    ctx.expect((after.hp === full) && (after.ac === AC + 5) && (after.slots === 3) && !again, `10. taken: no damage from any dart, asked once (${full} HP before; ${JSON.stringify(after)})`);
    await ready();

    // 11. A caster of the GM's.
    const cast = await ctx.cast({ "Mage 452": "mmMage0000000000" }, { disposition: 1 });   // Magic Missile's window is for the target of an enemy
    const npc = cast["Mage 452"];
    if ( ctx.expect(!!npc, "11. a Mage of the Monster Manual on the scene") ) {
      await ctx.call("move-token", { tokenId: npc.id, x: at.x + (2 * g), y: at.y, elevation: at.elevation });
      await pause(800);
      await setAc(ctx, npc, AC);
      const uses = () => script(ctx, `const i = canvas.tokens.get(args.t).actor.items.find(i => i.type === "spell" && i.system.identifier === "shield"); const l = i?.system.linkedActivity;
        return { activity: l?.uses?.spent ?? null, item: l?.item?.system.uses?.spent ?? null };`, { t: npc.id });
      const u0 = await uses();
      s = await strike(ctx, { attacker: zombi, target: npc, item: slam.id, face: AC + 7 - slam.bonus, answer: "yes" });
      const u1 = await uses();
      ctx.expect(offered(s, LANDS, "none"), `11. the Mage, a hit that lands anyway: offered at the GM, same button, same default (${said(s)})`);
      ctx.expect((s.target?.hit === true) && (s.ac === AC + 5) && (JSON.stringify(u0) !== JSON.stringify(u1)), `11. taken: it lands, AC +5, one use spent (${JSON.stringify(u0)} → ${JSON.stringify(u1)}; ${said(s)})`);
      await dropShield(ctx, npc);
      await ctx.engine("setting", { key: "combatWindowSeconds", value: 3 });   // the other darts ask again: left to close by themselves
      s = await strike(ctx, { attacker: zombi, target: npc, item: missile, type: "damage", answer: "none" });
      await pause(14000);
      await ctx.engine("setting", { key: "combatWindowSeconds", value: 15 });
      const hurt = (await stateOf(ctx, npc)).hp;
      ctx.expect(!!s.shown && (hurt < 60), `11. Magic Missile on the Mage: Shield offered, declined, the darts hurt (60 → ${hurt} HP)`);
    }

    // 12. In combat: the Reaction, and the end of the effect.
    await ready();
    const fight = await combatWith(ctx, [[zombi, 20], [mage, 10]]);
    if ( !ctx.expect(await fight.turnOf(zombi), "12. combat: the Zombi's turn") ) return;
    s = await hit(AC + 7, "yes");
    ctx.expect(!!s.shown && (s.ac === AC + 5) && ((await fight.budgetOf(mage)).reaction === 0), `12. taken in combat: AC +5, the Reaction spent (${said(s)})`);
    await dropShield(ctx, mage);
    await freshTurn(ctx, zombi);
    s = await hit(AC + 2, "none");
    ctx.expect(!s.shown && (s.target?.hit === true), `12. Reaction already spent (no Shield left): not offered (${said(s)})`);
    await freshTurn(ctx, zombi);
    await freshTurn(ctx, mage);
    s = await hit(AC + 2, "yes");
    ctx.expect((s.target?.hit === false) && (s.ac === AC + 5), `12. taken again, the Reaction given back: it misses (${said(s)})`);
    await freshTurn(ctx, zombi);
    s = await hit(AC + 4, "none");
    ctx.expect(!s.shown && (s.target?.hit === false), `12. the next attack of that turn misses AC ${AC + 5} (${said(s)})`);
    ctx.expect(await fight.turnOf(mage), "12. the Magicien's turn starts");
    await pause(1000);
    const own = await stateOf(ctx, mage);
    ctx.expect((own.ac === AC) && !(await ctx.effectsFrom(mage, "shield")).length, `12. the +5 falls at the start of its bearer's turn (AC ${own.ac})`);

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
