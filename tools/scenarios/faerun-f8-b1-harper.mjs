/**
 * Heroes of Faerun F8, lot B1, Harper Teamwork (`harper-teamwork`, premium module `dnd-heroes-faerun` 2.1.1), "Arène des sorts".
 * Term (Withering Wordplay): when the character takes the Help action to assist an ally's attack roll against an enemy, that enemy
 * also has Disadvantage on the first saving throw it makes before the start of the character's next turn.
 *  - before the Help action: the Ennemi carries no such effect;
 *  - the Help action on the Ennemi: it carries the effect (Disadvantage on saves);
 *  - its first saving throw has Disadvantage and uses the effect up; the second has none (the opposite case);
 *  - a second Help, then the character's next turn begins: the effect is gone without any save.
 * Inspiring Willpower (a save that ends Frightened / Paralyzed on the bearer offers to end it on a seen ally): the offer function
 * the repeated save calls (runtime/effects/share-end.mjs) is called directly, the repeated save's own play is not covered:
 *  - the Héros and the Allié both Frightened: the window opens, "the Allié" picked, the Allié is free and the Héros keeps its
 *    own state;
 *  - the Allié not Frightened (the opposite case): no window.
 * Restores: lent items, effects, combat, dice.
 */
import { lend } from "../lib/arcana.mjs";
import { HOF, pause, hasHeroes, unrig, combatWith, watchWindows } from "../lib/faerun-f3.mjs";
import { ARENE_SORTS } from "../lib/stages.mjs";

export default {
  name: "faerun F8 B1 — Harper Teamwork: the Help action gives the enemy Disadvantage on its first saving throw",
  scene: ARENE_SORTS.name,

  async run(ctx) {
    if ( !(await hasHeroes(ctx)) ) return;
    const hero = await ctx.token("Héros");
    const foe = await ctx.token("Ennemi au contact");
    const script = async (code, args={}) => (await ctx.call("run-script", { waitMs: 15000, args, code }))?.result;
    ctx.restore(() => unrig(ctx));
    const hp = await ctx.hp(foe);
    ctx.restore(() => ctx.setHp(foe, hp));
    await lend(ctx, hero, HOF("hofHarperTeamwor"));
    ctx.restore(() => ctx.removeEffectsFrom(foe, "harper-teamwork"));
    const wordplay = () => script(`return canvas.tokens.get(args.t).actor.effects.filter(e => /Withering Wordplay/i.test(e.name) && !e.disabled).length;`, { t: foe.id });
    const fight = await combatWith(ctx, [[hero, 20], [foe, 10]]);
    ctx.restore(async () => { if ( ctx.ownCombat ) { await ctx.call("end-combat", { combatId: ctx.ownCombat }).catch(() => {}); ctx.ownCombat = null; } });
    if ( !ctx.expect(await fight.turnOf(hero), "the Héros's turn") ) return;

    let helpId = null;
    for ( let i = 0; (i < 15) && !helpId; i++ ) {
      helpId = ((await ctx.call("get-actor", { actorId: hero.actorId })).items ?? []).find(it => it.flags?.["dnd5e-combat"]?.basicAction === "help")?._id ?? null;
      if ( !helpId ) await pause(400);
    }
    if ( !ctx.expect(!!helpId, "the Help action is on the Héros") ) return;
    const help = async () => {
      await ctx.use({ tokenId: hero.id, itemId: helpId, activityType: "utility", consume: false, targetTokenIds: [foe.id], usageConfig: { "dnd5e-combat": { confirmed: true } } }).catch(err => ({ error: err.message }));
      await pause(3000);
    };
    /** One Wisdom save of the Ennemi, d20 forced to 10: the roll's mode (-1 Disadvantage) is read from the last save card. */
    const save = async () => {
      await ctx.engine("rigD20", { face: 10, count: 6 });
      const mode = await script(`const a = canvas.tokens.get(args.t).actor; const r = await a.rollSavingThrow({ ability: "wis" }, { configure: false }, { create: false }); return r?.[0]?.options?.advantageMode ?? r?.[0]?.options?.advantage ?? null;`, { t: foe.id });
      await pause(1500);
      await unrig(ctx);
      return mode;
    };

    ctx.expect((await wordplay()) === 0, "before the Help action: no Withering Wordplay effect on the Ennemi");
    await help();
    ctx.expect((await wordplay()) === 1, `the Help action: the Ennemi carries Withering Wordplay (${await wordplay()})`);
    const first = await save();
    ctx.expect(first === -1, `its first saving throw has Disadvantage (mode ${first})`);
    ctx.expect((await wordplay()) === 0, "... and the effect is used up");
    const second = await save();
    ctx.expect(second !== -1, `the second saving throw has none (mode ${second})`);

    // Before the start of the Héros's next turn: the effect is gone without any save.
    await help();
    ctx.expect((await wordplay()) === 1, "a second Help: the effect is back");
    ctx.expect(await fight.turnOf(foe), "the Ennemi's turn");
    ctx.expect(await fight.turnOf(hero), "the Héros's next turn begins");
    await pause(2000);
    ctx.expect((await wordplay()) === 0, `the effect ended at the start of the Héros's turn (${await wordplay()})`);
    await ctx.endCombat();

    // Inspiring Willpower: the bearer (the Héros) ended Frightened on itself; an ally it sees that is Frightened may be freed.
    const ally = await ctx.token("Allié");
    const allyHp = await ctx.hp(ally);
    ctx.restore(() => ctx.setHp(ally, allyHp));
    const fright = (t, on) => script(`const a = canvas.tokens.get(args.t).actor; await a.toggleStatusEffect("frightened", { active: args.on }); return true;`, { t: t.id, on });
    ctx.restore(() => fright(ally, false));
    const frightened = t => script(`return canvas.tokens.get(args.t).actor.statuses.has("frightened");`, { t: t.id });
    const offer = async (pick) => {
      const watch = watchWindows(ctx, (w, buttons) => (/end frightened on an ally|Frightened/i.test(`${w.text}`) ? (buttons.find(b => pick(b))?.action ?? null) : null));
      await script(`const { shareEndedCondition } = await import("/modules/dnd5e-combat/scripts/runtime/effects/share-end.mjs"); await shareEndedCondition(canvas.tokens.get(args.t).document, new Set(["frightened"]), "Test"); return true;`, { t: hero.id });
      await pause(1500);
      return watch.stop();
    };
    await fright(ally, true);
    const seen = await offer(b => /Allié/.test(b.label ?? ""));
    ctx.log(`Inspiring Willpower windows: ${JSON.stringify(seen)}`);
    ctx.expect(seen.some(w => w.answered), "Inspiring Willpower: the window opens and the Allié is picked");
    ctx.expect(!(await frightened(ally)), "... the Allié is no longer Frightened");
    const none = await offer(b => /Allié/.test(b.label ?? ""));
    ctx.expect(!none.length, `the Allié is not Frightened: no window (${none.length})`);
    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
