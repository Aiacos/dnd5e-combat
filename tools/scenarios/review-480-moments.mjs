/**
 * Review of #480 (Monster Manual creatures, second lot), what opens and when: played on a temporary scene, GM's side.
 *  1. Rampage (Giant Hyena): offered on a creature that was already Bloodied, not on a healthy one, nor on one that this very bite bloodies;
 *  2. Black Pudding splits once Bloodied by any damage; Goblin Hexer's Jinx turns a hit into a miss;
 *  3. light: Shadow Dragon resists in the dark only; Myconid's Sun Sickness; Shadow Demon: attack rolls, and ability checks?;
 *  4. Dracolich: no healing within 60 feet; Phase Spider: a creature brought to 0 is stable; Lacedon: an Undead is not Paralyzed;
 *  5. Scout Captain's Aim: one attack; Warrior Commander's Sap: one attack; Will-o'-Wisp; Banshee; fixed leap; Magmin's flames;
 *  6. Vampire Spawn's bite, Mimic, swarm.
 */
import { openStage, has, said, pause, MM } from "../lib/creature-stage.mjs";
import { answerChoice } from "../lib/arcana.mjs";

export default {
  name: "review 480 — Monster Manual features: offers, light, conditions of the target",

  async run(ctx) {
    const s = await openStage(ctx, {
      Hyena: { uuid: MM("mmGiantHyena0000"), at: [4, 4] },
      Pudding: { uuid: MM("mmBlackPudding00"), at: [14, 4] },
      Hexer: { uuid: MM("mmGoblinHexer000"), at: [24, 4] },
      Shadow: { uuid: MM("mmJuvenileShadow"), at: [32, 4] },
      Myconid: { uuid: MM("mmMyconidAdult00"), at: [36, 4] },
      Demon: { uuid: MM("mmShadowDemon000"), at: [40, 4] },
      Lich: { uuid: MM("mmDracolich00000"), at: [40, 30] },
      Spider: { uuid: MM("mmPhaseSpider000"), at: [4, 14] },
      Lacedon: { uuid: MM("mmLacedonGhoul00"), at: [10, 14] },
      Scout: { uuid: MM("mmScoutCaptain00"), at: [16, 14] },
      Commander: { uuid: MM("mmWarriorCommand"), at: [24, 14] },
      Wisp: { uuid: MM("mmWillowisp00000"), at: [30, 14] },
      Banshee: { uuid: MM("mmBanshee0000000"), at: [36, 14] },
      Frog: { uuid: MM("mmBullywugWarrio"), at: [4, 24] },
      Magmin: { uuid: MM("mmMagmin00000000"), at: [10, 24] },
      Spawn: { uuid: MM("mmVampireSpawn00"), at: [16, 24] },
      Swarm: { uuid: MM("mmSwarmOfStirges"), at: [24, 24] },
      Human: { uuid: MM("mmBerserker00000"), at: [20, 34], disposition: 1 },
      Human2: { uuid: MM("mmBerserker00000"), at: [24, 34], disposition: 1 },
      Undead: { uuid: MM("mmSkeleton000000"), at: [28, 34], disposition: 1 }
    });
    if ( !s ) return;
    for ( const n of ["Human", "Human2", "Undead"] ) await s.force(n, -60);
    const id = n => s.token(n).id;
    const setHp = (n, hp) => s.gm(`await canvas.scene.tokens.get(args.t).actor.update({ "system.attributes.hp.value": args.hp }); return true;`, { t: id(n), hp });
    const weapon = n => s.gm(`return canvas.scene.tokens.get(args.t).actor.items.find(i => (i.type === "weapon") && i.system.attackType !== "ranged").id;`, { t: id(n) });
    const slain = await weapon("Human");
    let r, d;

    // 1. Rampage: three victims. `wait`: the offer is read while the bite settles.
    for ( const [label, hp, wanted] of [["already Bloodied", 300, true], ["healthy", 890, false], ["bloodied by this bite", 451, false]] ) {
      await s.clean("Human", 900); await setHp("Human", hp);
      await s.place("Human", [6, 4]);
      if ( await s.fight(["Hyena", "Human"]) ) {
        [d] = await Promise.all([answerChoice(ctx, /rampage/i, () => null, { ms: 9000 }), s.use("Hyena", "mmBite0000000000", { targets: ["Human"], face: 19, wait: 3000, config: { autoReact: null } })]);
        r = await s.read("Human");
        ctx.expect(!!d === wanted, `Rampage, ${label} (${hp} -> ${r.hp} of 900): ${wanted ? "offered" : "not offered"} (${JSON.stringify(d?.buttons ?? null)})`);
      }
      await ctx.endCombat();
    }

    // 2. Split, Jinx.
    await s.place("Human", [16, 4]);
    const split = async (label, type, value, wanted) => {
      await s.clean("Pudding");
      [d] = await Promise.all([answerChoice(ctx, /split/i, () => null, { ms: 7000 }),
        pause(500).then(() => s.gm(`await canvas.scene.tokens.get(args.t).actor.applyDamage([{ value: args.value, type: args.type }]); return true;`, { t: id("Pudding"), value, type }))]);
      ctx.expect(!!d === wanted, `Split, ${label}: ${wanted ? "offered" : "not offered"} (${JSON.stringify(d?.buttons ?? null)}; ${said(await s.read("Pudding"))})`);
    };
    await split("a small bludgeoning blow", "bludgeoning", 3, false);
    await split("a bludgeoning blow that bloodies it", "bludgeoning", 38, true);
    await s.place("Human", [25, 4]);
    for ( const bonus of [-60, 60] ) {
      await s.force("Human", bonus);
      await s.clean("Hexer");
      const before = (await s.read("Hexer")).hp;
      [d] = await Promise.all([answerChoice(ctx, /jinx/i, buttons => (buttons.find(b => /jinx|use|react/i.test(b.label)) ?? buttons[0])?.action, { ms: 9000 }),
        s.use("Human", slain, { targets: ["Hexer"], face: 19, wait: 4000, config: { autoReact: null } })]);
      r = await s.read("Hexer");
      ctx.expect(!!d && ((r.hp === before) === (bonus < 0)), `Jinx, the attacker ${bonus < 0 ? "fails: the hit misses" : "saves: the hit lands"} (${before} -> ${r.hp}; ${JSON.stringify(d?.buttons ?? null)})`);
    }
    await s.force("Human", -60);

    // 3. Light.
    const light = on => s.gm(`await canvas.scene.update({ environment: { globalLight: { enabled: args.on, bright: args.on } } }); return true;`, { on });
    await s.place("Human", [33, 4]);
    for ( const on of [true, false] ) {
      await light(on); await pause(1500);
      // The engine reads the light again when the creature moves.
      await s.place("Shadow", [32, on ? 5 : 4]); await pause(1500);
      const shadow = await s.read("Shadow");
      ctx.expect((shadow.dr.length >= 8) === !on, `Living Shadow, ${on ? "bright light: no resistance" : "darkness: resistances"} (${shadow.dr.length})`);
      const attack = async (n, item) => {
        const facts = await ctx.engine("issues", { tokenId: id(n), itemId: item, activityType: "attack", targetTokenIds: [id("Human")] }).catch(err => ({ error: err.message }));
        return JSON.stringify(facts).slice(0, 300);
      };
      ctx.log(`Myconid ${on ? "sun" : "dark"}: ${await attack("Myconid", "mmSlam0000000000")}`);
      await s.place("Myconid", [34, 5]);
      const shot = await s.use("Myconid", "mmSlam0000000000", { targets: ["Human"], face: 12 });
      ctx.log(`Myconid's slam: ${JSON.stringify(shot?.targets?.[0] ?? null)}`.slice(0, 700));
      const mode = await s.mode();
      ctx.expect((mode === -1) === on, `Sun Sickness: Disadvantage on the attack ${on ? "in the sun" : "- not in the dark"} (${mode})`);
      const check = await s.gm(`const a = canvas.scene.tokens.get(args.t).actor;
        const rolls = await a.rollAbilityCheck({ ability: "dex" }, { configure: false }, { create: false }); return { formula: rolls?.[0]?.formula, mode: rolls?.[0]?.options?.advantageMode };`, { t: id("Demon") });
      ctx.expect(!((check?.mode < 0) || /2d20/.test(check?.formula)), `Light Sensitivity (attack rolls only in the installed feature), a check in ${on ? "bright light" : "the dark"}: no Disadvantage (${JSON.stringify(check)})`);
    }
    // Shadow Demon: its attacks, by the engine's own reading of the text.
    await s.place("Demon", [34, 4]);
    for ( const on of [true, false] ) {
      await light(on); await pause(1500);
      const claw = await s.gm(`return canvas.scene.tokens.get(args.t).actor.items.find(i => (i.type === "weapon") && i.system.activities.getByType("attack").length)?.id ?? null;`, { t: id("Demon") });
      await s.use("Demon", claw, { targets: ["Human"], face: 12 });
      const mode = await s.mode();
      ctx.expect((mode === -1) === on, `Light Sensitivity: Disadvantage on the attack ${on ? "in bright light" : "- not in the dark"} (${mode})`);
    }
    // A natural 1 of the dragon: nothing else must happen.
    const errors = async () => (await ctx.call("get-client-errors", {}).catch(() => null))?.errors?.length ?? null;
    const [was, chat] = [await errors(), await s.gm("return game.messages.size;")];
    await s.use("Shadow", "mmRend0000000000", { targets: ["Human"], face: 1 });
    ctx.log(`Living Shadow, natural 1: client errors ${was} -> ${await errors()}, messages ${chat} -> ${await s.gm("return game.messages.size;")}`);
    await light(true);
    await s.place("Human", [20, 34]);

    // 4. No healing, stable, not Paralyzed.
    const heal = n => s.gm(`const a = canvas.scene.tokens.get(args.t).actor; await a.update({ "system.attributes.hp.value": 20 });
      await new Promise(r => setTimeout(r, 400)); await a.applyDamage([{ value: 8, type: "healing" }]); return a.system.attributes.hp.value;`, { t: id(n) });
    await s.place("Human2", [44, 30]); await pause(2000);
    const near = await heal("Human2");
    ctx.expect(near === 20, `Life Suppression: no healing 5 feet from the dracolich (20 -> ${near})`);
    ctx.log(`Life Suppression, the dracolich itself: 20 -> ${await heal("Lich")}`);
    await s.place("Human2", [4, 34]); await pause(2000);
    const far = await heal("Human2");
    ctx.expect(far === 28, `Life Suppression: healing further than 60 feet (20 -> ${far})`);
    await s.clean("Human2", 900); await s.place("Human2", [6, 14]);
    await s.use("Spider", "mmBite0000000000", { targets: ["Human2"], face: 19, wait: 3000 });
    r = await s.read("Human2");
    ctx.expect((r.hp < 900) && !r.statuses.includes("poisoned") && !r.effects.some(e => /maximum/i.test(e.name)), `Phase Spider: a bite that does not drop leaves nothing, no maximum drained (${said(r)})`);
    await setHp("Human2", 1);
    await s.use("Spider", "mmBite0000000000", { targets: ["Human2"], face: 19, wait: 4000 });
    r = await s.read("Human2");
    ctx.expect((r.hp === 0) && r.statuses.includes("poisoned") && r.statuses.includes("paralyzed") && !r.statuses.includes("dead"), `Phase Spider: at 0, Poisoned and Paralyzed (${said(r)})`);
    ctx.log(`stable: ${r.statuses.includes("stable")}`);
    await s.clean("Human2", 900);
    for ( const [n, wanted] of [["Human2", true], ["Undead", false]] ) {
      await s.clean(n, 900); await s.place(n, [11, 14]);
      await s.use("Lacedon", "mmClaw0000000000", { activityId: "W1T7dZnG8GMMwyEP", targets: [n], face: 19, wait: 4000 });
      r = await s.read(n);
      ctx.expect((r.hp < 900) && (r.statuses.includes("paralyzed") === wanted), `Lacedon's claw on ${n === "Undead" ? "an Undead: not Paralyzed" : "a Humanoid: Paralyzed"} (${said(r)})`);
      await s.clean(n, 900); await s.place(n, n === "Undead" ? [28, 34] : [24, 34]);
    }

    // 5. One attack each.
    await s.place("Human", [20, 14]);
    await s.clean("Human", 900);
    if ( await s.fight(["Scout", "Human", "Commander"]) ) {
      await s.use("Scout", "mmAim00000000000", { type: "utility" });
      const shots = [];
      for ( let i = 0; i < 2; i++ ) {
        await s.use("Scout", "5hkcwWhPWB1jJtji", { activityId: "b04WToYLVtgE03Dm", targets: ["Human"], face: 19 });
        shots.push(await s.mode());
      }
      ctx.expect((shots[0] === 1) && (shots[1] !== 1), `Aim: Advantage on the next attack, not on the second (${shots})`);
      await s.place("Commander", [21, 14]);
      await s.use("Commander", "cWEx0aUNtgAiphWk", { targets: ["Human"], face: 19 });
      r = await s.read("Human");
      ctx.expect(has(r, "DPJJ4qoB0tc83kMg"), `Greatsword: the Sap effect is on the target (${said(r)})`);
      await s.turnOf("Human");
      const back = [];
      for ( let i = 0; i < 2; i++ ) {
        await s.use("Human", slain, { targets: ["Commander"], face: 12 });
        back.push(await s.mode());
      }
      ctx.expect((back[0] === -1) && (back[1] !== -1) && !has(await s.read("Human"), "DPJJ4qoB0tc83kMg"), `Greatsword: Disadvantage on the next attack only, then gone (${back})`);
    }
    await ctx.endCombat();
    await s.use("Wisp", "mmVanish00000000", { type: "utility", targets: ["Wisp"] });
    r = await s.read("Wisp");
    const gone = r.statuses.includes("invisible");
    await s.gm(`globalThis.dasWisp = canvas.scene.tokens.get(args.t).actor.items.map(i => ({ id: i.id, name: i.name, a: i.system.activities?.contents?.map(x => x.type + ":" + x.id) })); return true;`, { t: id("Wisp") });
    const life = (await s.gm("return globalThis.dasWisp;")).find(i => /consume life/i.test(i.name));
    ctx.log(`Wisp: ${JSON.stringify(life)}`);
    if ( life ) {
      await setHp("Human", 1); await s.place("Human", [31, 14]);
      await s.gm(`await canvas.scene.tokens.get(args.t).actor.update({ "system.attributes.hp.value": 0 }); return true;`, { t: id("Human") });
      await s.use("Wisp", life.id, { type: life.a[0].split(":")[0], targets: ["Human"] });
      r = await s.read("Wisp");
      ctx.expect(gone && !r.statuses.includes("invisible"), `Vanish: Invisible (${gone}), then seen once it consumes a life (${said(r)})`);
    }
    await s.clean("Human", 900); await s.clean("Undead", 900); await s.clean("Human2", 900);
    await s.place("Human", [37, 14]); await s.place("Undead", [36, 15]); await s.place("Human2", [35, 14]);
    await s.gm(`await canvas.scene.tokens.get(args.t).actor.toggleStatusEffect("deafened", { active: true }); return true;`, { t: id("Human2") });
    await light(false); await pause(1500);
    await s.use("Banshee", "PgG2vKHFrfCXVlQZ", { type: "save", targets: ["Human", "Undead", "Human2"], area: { shape: "circle", ...s.centre(36.5, 14.5), radius: 600 } });
    const [heard, undead, deaf] = [await s.read("Human"), await s.read("Undead"), await s.read("Human2")];
    ctx.expect((heard.hp < 900) && (undead.hp === 900) && (deaf.hp === 900), `Deathly Wail: the Undead and the Deafened one are spared (${heard.hp}, ${undead.hp}, ${deaf.hp})`);
    await light(true);
    for ( const [n, p] of [["Human", [20, 34]], ["Undead", [28, 34]], ["Human2", [24, 34]]] ) { await s.clean(n, 900); await s.place(n, p); }
    await s.use("Magmin", "mmIgnitedIllumin", { type: "utility" });
    const lit = () => s.gm(`const l = canvas.scene.tokens.get(args.t); const a = l.object?.light?.data ?? l.light; return [l._source.light.dim, l._source.light.bright, a?.dim ?? null, a?.bright ?? null];`, { t: id("Magmin") });
    const flame = await lit();
    await s.use("Magmin", "mmIgnitedIllumin", { type: "utility" });
    ctx.log(`Ignited Illumination: ${JSON.stringify(flame)} then ${JSON.stringify(await lit())}`);
    ctx.expect(JSON.stringify(flame) !== JSON.stringify(await lit()), "Ignited Illumination: lit, then put out");

    // 6. The bite of the spawn, the swarm.
    await s.place("Human", [17, 24]);
    for ( const hold of [false, true] ) {
      await s.clean("Human", 900);
      if ( hold ) await s.gm(`await canvas.scene.tokens.get(args.t).actor.toggleStatusEffect("incapacitated", { active: true }); return true;`, { t: id("Human") });
      await s.use("Spawn", "mmBite0000000000", { type: "save", targets: ["Human"], wait: 4000 });
      r = await s.read("Human");
      ctx.expect((r.hp < 900) === hold, `Vampire Spawn's bite on ${hold ? "an Incapacitated creature: hurt" : "a free one: nothing"} (${said(r)})`);
      if ( hold ) ctx.expect(r.effects.some(e => /maximum/i.test(e.name)), `and its Hit Point maximum drops (${said(r)})`);
    }
    await s.clean("Human", 900);
    for ( const [spot, wanted] of [[[25, 24], false], [[24, 24], true]] ) {
      await s.clean("Human", 900); await s.place("Human", spot);
      await s.use("Swarm", "mmSwarmOfProbosc", { activityId: "RkmvpUI0spboBnYE", targets: ["Human"], face: 19 });
      r = await s.read("Human");
      ctx.expect((r.hp < 900) && (r.statuses.includes("grappled") === wanted), `Swarm of Stirges, ${wanted ? "in its space: held" : "beside it: not held"} (${said(r)})`);
    }
    await s.done();
  }
};
