/**
 * Review of #480 (Monster Manual creatures, second lot), when each effect ends: played in combat, turn by turn, on a temporary scene.
 *  1. start of the caster's turn: Gray Slaad, Pixie, Worg's and Balor's marks;
 *  2. end of the bearer's turn: Giggling Magic (d6 and d8), Ettin; end of the caster's turn: Kraken's Toxic Ink;
 *  3. Yeti: fire, Disadvantage until the end of its next turn;
 *  4. Euphoria Breath: the installed feature repeats its save each turn — a creature that keeps failing must stay Incapacitated;
 *  5. Bearded Devil: one wound, its damage at each start of turn; is it still closed by a healing spell?;
 *  6. Banish: gone from the scene, back at the start of the dragon's turn; Sleep Breath: how long it lasts.
 */
import { openStage, has, marked, said, pause, MM } from "../lib/creature-stage.mjs";
import { answerChoice } from "../lib/arcana.mjs";

export default {
  name: "review 480 — Monster Manual features: when their effects end",

  async run(ctx) {
    const s = await openStage(ctx, {
      Slaad: { uuid: MM("mmGraySlaad00000"), at: [9, 10] },
      Pixie: { uuid: MM("mmPixie000000000"), at: [13, 13] },
      Worg: { uuid: MM("mmWorg0000000000"), at: [11, 10] },
      Ettin: { uuid: MM("mmEttin000000000"), at: [8, 12] },
      Devil: { uuid: MM("mmBeardedDevil00"), at: [10, 11] },
      Yeti: { uuid: MM("mmYeti0000000000"), at: [20, 4] },
      Faerie: { uuid: MM("mmFaerieDragonYo"), at: [13, 8] },
      Copper: { uuid: MM("mmAdultCopperDra"), at: [16, 10] },
      Copper2: { uuid: MM("mmAncientCopperD"), at: [16, 15] },
      Gold: { uuid: MM("mmAdultGoldDrago"), at: [4, 16] },
      Balor: { uuid: MM("mmBalor000000000"), at: [10, 6] },
      Kraken: { uuid: MM("mmKraken00000000"), at: [4, 24] },
      Brass: { uuid: MM("mmAncientBrassDr"), at: [30, 24] },
      Human: { uuid: MM("mmBerserker00000"), at: [10, 10], disposition: 1 },
      Human2: { uuid: MM("mmBerserker00000"), at: [40, 10], disposition: 1 }
    });
    if ( !s ) return;
    await s.force("Human", -60);
    let r;
    /** Cast on Human: the effect is there, at the target's turn, after it, and at / after the caster's next turn. */
    const follow = async (who, cast, on, { afterBearer, casterStart, casterEnd=null }) => {
      await s.clean("Human", 900);
      if ( await s.fight([who, "Human", "Human2"]) ) {
        await cast();
        ctx.expect(on(await s.read("Human")), `${who}: placed (${said(await s.read("Human"))})`);
        await s.turnOf("Human");
        ctx.expect(on(await s.read("Human")), `${who}: there during the target's turn`);
        await s.turnOf("Human2");
        r = await s.read("Human");
        ctx.expect(on(r) === afterBearer, `${who}: after the target's turn, ${afterBearer ? "still there" : "over"} (${said(r)})`);
        await s.turnOf(who);
        r = await s.read("Human");
        ctx.expect(on(r) === casterStart, `${who}: at the start of its next turn, ${casterStart ? "still there" : "over"} (${said(r)})`);
        if ( casterEnd !== null ) {
          await s.turnOf("Human");
          r = await s.read("Human");
          ctx.expect(on(r) === casterEnd, `${who}: once that turn has ended, ${casterEnd ? "still there" : "over"} (${said(r)})`);
        }
      }
      await ctx.endCombat();
    };
    const CASTER_START = { afterBearer: true, casterStart: false }, BEARER_END = { afterBearer: false, casterStart: false };
    const CHAOS = ["Ev7mKTcyL79IvYBB", "HH52pF3Z9b4C4iZI", "W0SCayTqq4bANpBF", "GG2jzWkmTiuYWWe3"];
    // 1. The start of the caster's turn.
    // Two forced dice: the card's description holds an inline die, rolled when the card is written, before the attack roll.
    await follow("Slaad", () => s.use("Slaad", "mmChaosClaw00000", { targets: ["Human"], face: 19, dice: 2, wait: 4000 }), x => CHAOS.filter(id => has(x, id)).length === 1, CASTER_START);
    await follow("Pixie", () => Promise.all([s.use("Pixie", "mmFaerieDust0000", { targets: ["Human"], face: 19, wait: 4000 }), answerChoice(ctx, /charmed|poisoned|faerie/i, buttons => buttons[0]?.action, { ms: 9000 }).then(d => ctx.log(`Pixie, window: ${JSON.stringify(d)}`.slice(0, 400)))]),
      x => ["charmed", "poisoned"].filter(k => x.statuses.includes(k)).length === 1, CASTER_START);
    await follow("Worg", () => s.use("Worg", "mmBite0000000000", { targets: ["Human"], face: 19 }), x => marked(x, "xmm-worg-bite"), CASTER_START);
    ctx.expect((await s.gm(`return canvas.scene.tokens.get(args.t).actor.effects.filter(e => /maximum|drain/i.test(e.name)).length;`, { t: s.token("Human").id })) === 0, "Worg: no Hit Point maximum drained");
    await follow("Balor", () => s.use("Balor", "mmLightningBlade", { targets: ["Human"], face: 19 }), x => marked(x, "xmm-balor-lightning-blade"), CASTER_START);

    // 2. The end of a turn.
    await follow("Copper", () => s.use("Copper", "mmGigglingMagic0", { type: "save", targets: ["Human"] }), x => has(x, "kJRvXVPZ8vkRrrsa"), BEARER_END);
    await follow("Copper2", () => s.use("Copper2", "mmGigglingMagic0", { type: "save", targets: ["Human"] }), x => has(x, "3W5EIHf9CRJQ3NyK"), BEARER_END);
    // The die, read on a check while the effect is there: the adult's d6 is the data's, the ancient's d8 is declared.
    for ( const [who, die] of [["Copper", "1d6"], ["Copper2", "1d8"]] ) {
      await s.clean("Human", 900);
      if ( await s.fight([who, "Human", "Human2"]) ) {
        await s.use(who, "mmGigglingMagic0", { type: "save", targets: ["Human"] });
        const got = await s.gm(`const a = canvas.scene.tokens.get(args.t).actor, e = a.effects.find(x => x.name === "Giggling");
          const rolls = await a.rollAbilityCheck({ ability: "str" }, { configure: false }, { create: false });
          return { formula: rolls?.[0]?.formula ?? "", active: e?.active ?? null, changes: (e?._source.system?.changes ?? []).map(c => c.key + " " + c.type + " " + c.value) };`, { t: s.token("Human").id });
        ctx.expect(new RegExp("-\\s*" + die).test(got?.formula ?? ""), `${who}: the penalty is a ${die} (${JSON.stringify(got)})`);
      }
      await ctx.endCombat();
    }
    await s.place("Ettin", [8, 10]); await s.place("Slaad", [9, 13]);
    await follow("Ettin", () => s.use("Ettin", "5LN8JEIko2tgE2WO", { targets: ["Human"], face: 19 }), x => has(x, "1SUTrOeGym7HuWxB"), BEARER_END);
    await s.place("Human", [9, 24]);
    await follow("Kraken", () => s.use("Kraken", "mmToxicInk000000", { type: "save", targets: ["Human"], area: { shape: "circle", ...s.centre(6, 26), radius: 700 } }),
      x => has(x, "6eeusiffMtDU3C3c"), { afterBearer: true, casterStart: true, casterEnd: false });
    await s.place("Human", [10, 10]);

    // 3. Fire on the Yeti.
    if ( await s.fight(["Human", "Yeti", "Human2"]) ) {
      const burn = `await canvas.scene.tokens.get(args.t).actor.applyDamage([{ value: 3, type: args.type }]); return true;`;
      const modes = () => s.gm(`const a = canvas.scene.tokens.get(args.t).actor; return { on: a.effects.get("DlLIQcFMyuDN66X0")?.active ?? a.effects.some(e => e.active && /Disadv/.test(e.name)),
        str: a.system.abilities.str.attack?.roll?.mode, check: a.system.abilities.wis.check?.roll?.mode };`, { t: s.token("Yeti").id });
      await s.gm(burn, { t: s.token("Yeti").id, type: "cold" }); await pause(1500);
      const cold = await modes();
      await s.gm(burn, { t: s.token("Yeti").id, type: "fire" }); await pause(2000);
      const lit = await modes();
      ctx.log(`Yeti: cold ${JSON.stringify(cold)}, fire ${JSON.stringify(lit)}`);
      ctx.expect(!(cold.str < 0) && (lit.str === -1) && (lit.check === -1), "Fear of Fire: fire only, Disadvantage on attacks and checks");
      await s.turnOf("Yeti");
      ctx.expect((await modes()).str === -1, "Fear of Fire: during its next turn");
      await s.turnOf("Human2");
      ctx.expect(!((await modes()).str < 0), "Fear of Fire: over when that turn ends");
    }
    await ctx.endCombat();

    // 4. Euphoria Breath on a creature that never saves.
    await s.clean("Human", 900);
    if ( await s.place("Human", [10, 10]) || await s.fight(["Faerie", "Human", "Human2"]) ) {
      await s.use("Faerie", "mmEuphoriaBreath", { type: "save", targets: ["Human"], area: { shape: "circle", ...s.centre(10.5, 10.5), radius: 60 } });
      const on = async () => has(await s.read("Human"), "hv7my3sOURYES70U");
      ctx.expect(await on(), `Euphoria Breath: placed (${said(await s.read("Human"))})`);
      await s.turnOf("Human"); await s.turnOf("Human2"); await pause(2500);
      ctx.expect(await on(), `Euphoria Breath: the save repeated and failed, the effect stays (${said(await s.read("Human"))})`);
      await s.force("Human", 60);
      await s.turnOf("Human"); await s.turnOf("Human2"); await pause(2500);
      ctx.expect(!(await on()), "Euphoria Breath: a success ends it");
      await s.force("Human", -60);
    }
    await ctx.endCombat();

    // 5. The infernal wound.
    await s.clean("Human", 900);
    if ( await s.fight(["Devil", "Human", "Human2"]) ) {
      const wound = "xmm-bearded-devil-infernal-wound";
      for ( let i = 0; i < 2; i++ ) await s.use("Devil", "mmInfernalGlaive", { activityId: "QV1oMxksn8BT14zw", targets: ["Human"], face: 19, wait: 5000 });
      r = await s.read("Human");
      ctx.expect(r.effects.filter(e => e.mark === wound).length === 1, `Infernal Glaive: two hits, one wound (${said(r)})`);
      const before = r.hp;
      await s.turnOf("Human"); await pause(3000);
      r = await s.read("Human");
      ctx.expect((r.hp < before) && (r.hp >= before - 10), `Infernal Glaive: 1d10 lost at the start of the turn, once (${before} -> ${r.hp})`);
      const ways = await s.gm(`const a = canvas.scene.tokens.get(args.t).actor; const e = a.effects.find(x => x.flags["dnd5e-combat"]?.mark === args.wound); return e?.flags["dnd5e-combat"] ?? null;`, { t: s.token("Human").id, wound });
      ctx.log(`the wound's own data: ${JSON.stringify(ways)}`.slice(0, 700));
      await s.gm(`await canvas.scene.tokens.get(args.t).actor.applyDamage([{ value: 8, type: "healing" }]); return true;`, { t: s.token("Human").id });
      await pause(2000);
      ctx.log(`after 8 Hit Points back: wound ${marked(await s.read("Human"), wound) ? "still there" : "closed"} (the feature closes it on a healing spell or an action)`);
    }
    await ctx.endCombat();

    // 6. Banish, Sleep Breath.
    await s.clean("Human", 900);
    if ( await s.fight(["Gold", "Human", "Human2"]) ) {
      const hidden = () => s.gm(`return canvas.scene.tokens.get(args.t).hidden;`, { t: s.token("Human").id });
      await s.use("Gold", "mmBanish00000000", { type: "save", targets: ["Human"], wait: 4000 });
      ctx.expect(await hidden(), "Banish: the creature leaves the scene");
      await s.turnOf("Human2");
      ctx.expect(await hidden(), "Banish: still away before the dragon's turn");
      await s.turnOf("Gold"); await pause(2500);
      ctx.expect(!(await hidden()), "Banish: back at the start of the dragon's turn");
    }
    await ctx.endCombat();
    await s.clean("Human", 900);
    await s.place("Human", [36, 25]);
    if ( await s.fight(["Brass", "Human", "Human2"]) ) {
      await s.use("Brass", "mmSleepBreath000", { type: "save", activityId: "6ce9oevQRWomSVSF", targets: ["Human"], area: { shape: "circle", ...s.centre(36.5, 25.5), radius: 60 } });
      ctx.expect((await s.read("Human")).statuses.includes("incapacitated"), "Sleep Breath: Incapacitated first");
      await s.turnOf("Human"); await s.turnOf("Human2"); await pause(2500);
      r = await s.read("Human");
      const sleep = r.effects.find(e => e.statuses.includes("unconscious"));
      ctx.expect(!!sleep, `Sleep Breath: a second failure, Unconscious (${said(r)})`);
      ctx.expect(sleep?.duration?.value === 60, `Sleep Breath: the installed feature gives one minute (${JSON.stringify(sleep?.duration)})`);
    }
    await ctx.endCombat();
    await s.done();
  }
};
