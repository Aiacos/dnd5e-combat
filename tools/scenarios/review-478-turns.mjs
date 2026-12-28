/**
 * Review of #478 (Ravenloft creatures), what lasts and what a turn brings: played in combat on a temporary scene.
 *  1. ends: Azalin's Paralyzing Touch and Madam Eva's Radiant Flame go at the start of the caster's next turn, not before; Ramya's Words
 *     of Silence and Bolster Allies' Advantage go at the end of the bearer's next turn;
 *  2. end of the bearer's turn: Aura of Violence on hostile creatures only; Bolster Inventions on allied Constructs only;
 *  3. start of the turn: Metabolic Control heals 10 and drops one condition;
 *  4. Howling Wind: Frightened, Deafened and no Verbal spell; Deadly Contraption: the mark hurts a creature that walks 5 feet;
 *  5. Death's Head Tree: Half Cover for its allies in its space — and for its enemies?;
 *  6. Waxwork: fire slows it, with Disadvantage on its saves; Syringe: no healing.
 */
import { openStage, has, marked, said, pause, RHW, MM } from "../lib/creature-stage.mjs";

export default {
  name: "review 478 — Ravenloft creature features: ends, turn moments, zones",

  async run(ctx) {
    const s = await openStage(ctx, {
      Azalin: { uuid: RHW("rhwAzalinRex0000"), at: [9, 9] },
      Eva: { uuid: RHW("rhwMadamEva00000"), at: [11, 9] },
      Ramya: { uuid: RHW("rhwRamyaVasavada"), at: [9, 11] },
      Ez: { uuid: RHW("rhwEzdAvenir0000"), at: [14, 10], disposition: 1 },
      Speaker: { uuid: RHW("rhwGallowsSpeake"), at: [30, 10] },
      Viktra: { uuid: RHW("rhwViktraMordenh"), at: [30, 24] },
      Sword: { uuid: RHW("rhwSwordInquisit"), at: [40, 24] },
      Ivan: { uuid: RHW("rhwIvanDilisnya0"), at: [11, 11] },
      Tree: { uuid: RHW("rhwDeathsHeadTre"), at: [40, 8] },
      Waxwork: { uuid: RHW("rhwWaxwork000000"), at: [4, 24] },
      Human: { uuid: MM("mmBerserker00000"), at: [10, 10], disposition: 1 },
      Human2: { uuid: MM("mmBerserker00000"), at: [32, 10], disposition: 1 },
      Ally: { uuid: MM("mmBerserker00000"), at: [30, 12], disposition: -1 },
      Armor: { uuid: MM("mmAnimatedArmor0"), at: [31, 24], disposition: -1 },
      Foe: { uuid: MM("mmAnimatedArmor0"), at: [29, 24], disposition: 1 }
    });
    if ( !s ) return;
    for ( const n of ["Human", "Human2", "Ally"] ) await s.force(n, -60);
    const hurt = (name, hp) => s.gm(`await canvas.scene.tokens.get(args.t).actor.update({ "system.attributes.hp.value": args.hp }); return true;`, { t: s.token(name).id, hp });
    let r;

    // 1. Ends.
    for ( const [who, item, type, effect] of [["Azalin", "0lF8tksd8h6IQUZF", "attack", "iJxItmUMR6CXmeJJ"], ["Eva", "zdZZLWIhuMX5bYvn", "attack", "NqUK4BzZvxMA9sK9"]] ) {
      await s.clean("Human", 400);
      if ( !(await s.fight([who, "Human", "Human2"])) ) continue;
      await s.use(who, item, { type, targets: ["Human"], face: 19, dice: (who === "Eva") ? 2 : 1 });   // Eva shoots with a foe beside her
      r = await s.read("Human");
      ctx.expect(has(r, effect), `${who}: placed (${said(r)})`);
      await s.turnOf("Human2");
      r = await s.read("Human");
      ctx.expect(has(r, effect), `${who}: still there after the target's turn (${said(r)})`);
      await s.turnOf(who);
      r = await s.read("Human");
      ctx.expect(!has(r, effect), `${who}: over when the caster's turn starts (${said(r)})`);
      await ctx.endCombat();
    }
    await s.clean("Human", 400);
    if ( await s.fight(["Ramya", "Human", "Human2"]) ) {
      await s.use("Ramya", "fcPBMuApJiupWczg", { type: "save", targets: ["Human"] });
      await s.turnOf("Human");
      r = await s.read("Human");
      ctx.expect(has(r, "o2pdaKPiO93JrHkI"), `Words of Silence: during the target's turn (${said(r)})`);
      await s.turnOf("Human2");
      r = await s.read("Human");
      ctx.expect(!has(r, "o2pdaKPiO93JrHkI"), `Words of Silence: over once that turn has ended (${said(r)})`);
    }
    await ctx.endCombat();

    // 2. End of the bearer's turn.
    for ( const n of ["Human2", "Ally"] ) await s.clean(n, 400);
    if ( await s.fight(["Speaker", "Human2", "Ally"]) ) {
      await s.turnOf("Human2");
      await pause(3500);
      r = await s.read("Human2");
      const ally = await s.read("Ally");
      ctx.expect(r.hp < 400, `Aura of Violence: the hostile creature is hurt at the end of the speaker's turn (${said(r)})`);
      ctx.expect(ally.hp === 400, `Aura of Violence: its ally is not (${said(ally)})`);
      // 4. Howling Wind.
      await s.clean("Human2", 400);
      await s.use("Speaker", "e0roIguDxJ1VLbNQ", { type: "save", activityId: "1gyDqaHiLPf62fSO", targets: ["Human2"], area: { shape: "circle", ...s.centre(32.5, 10.5), radius: 90 } });
      r = await s.read("Human2");
      ctx.expect(["frightened", "deafened", "silenced"].every(x => r.statuses.includes(x)), `Howling Wind: Frightened, Deafened, Silenced (${said(r)})`);
    }
    await ctx.endCombat();
    for ( const n of ["Armor", "Foe"] ) await s.clean(n);
    if ( await s.fight(["Viktra", "Armor", "Foe"]) ) {
      await s.turnOf("Armor");
      await pause(3000);
      const [armor, foe, maker] = [await s.read("Armor"), await s.read("Foe"), await s.read("Viktra")];
      ctx.expect(armor.temp > 0, `Bolster Inventions: the allied Construct has Temporary Hit Points (${said(armor)})`);
      ctx.expect(!foe.temp && !maker.temp, `Bolster Inventions: neither the hostile Construct nor Viktra (${said(foe)}; ${said(maker)})`);
      await s.clean("Armor");
      await s.turnOf("Viktra");
      await s.gm(`await canvas.scene.tokens.get(args.t).actor.toggleStatusEffect("stunned", { active: true }); return true;`, { t: s.token("Viktra").id });
      await s.gm(`await canvas.scene.tokens.get(args.t).actor.update({ "system.attributes.hp.temp": null }); return true;`, { t: s.token("Armor").id });
      await s.turnOf("Armor");
      await pause(3000);
      r = await s.read("Armor");
      ctx.expect(!r.temp, `Bolster Inventions: nothing while Viktra is Stunned (${said(r)})`);
      await s.gm(`await canvas.scene.tokens.get(args.t).actor.toggleStatusEffect("stunned", { active: false }); return true;`, { t: s.token("Viktra").id });
    }
    await ctx.endCombat();

    // 3. Start of the turn.
    if ( await s.fight(["Human", "Sword"]) ) {
      const max = (await s.read("Sword")).hp;
      await hurt("Sword", max - 30);
      await s.gm(`const a = canvas.scene.tokens.get(args.t).actor; for ( const x of ["blinded", "poisoned"] ) await a.toggleStatusEffect(x, { active: true }); return true;`, { t: s.token("Sword").id });
      await s.turnOf("Sword");
      await pause(2500);
      r = await s.read("Sword");
      ctx.expect(r.hp === (max - 20), `Metabolic Control: 10 Hit Points back (${max - 30} -> ${r.hp})`);
      ctx.expect(["blinded", "poisoned"].filter(x => r.statuses.includes(x)).length === 1, `Metabolic Control: one condition of two is gone (${said(r)})`);
    }
    await ctx.endCombat();

    // 4. Deadly Contraption.
    await s.clean("Human", 400);
    if ( await s.fight(["Ivan", "Human", "Human2"]) ) {
      await s.use("Ivan", "oC7Q0PtHVXIN50wI", { type: "save", targets: ["Human"] });
      const before = await s.read("Human");
      ctx.expect(marked(before, "deadly-contraption"), `Deadly Contraption: the device is on the target (${said(before)})`);
      await s.turnOf("Human");
      ctx.log(`from ${JSON.stringify(await s.gm("const t = canvas.scene.tokens.get(args.t); return [t.x, t.y];", { t: s.token("Human").id }))} to 10,13`);
      await s.walk("Human", [10, 13]);
      r = await s.read("Human");
      ctx.expect((r.hp < before.hp) && !marked(r, "deadly-contraption"), `it goes off when the target walks 5 feet, once (${before.hp} -> ${said(r)})`);
      await s.place("Human", [10, 10]);
      await s.turnOf("Ivan");
      await s.use("Ivan", "oC7Q0PtHVXIN50wI", { type: "save", targets: ["Human"] });
      await s.turnOf("Human2");
      ctx.expect(marked(await s.read("Human"), "deadly-contraption"), "a target that stays put still carries it after its turn");
      await s.turnOf("Ivan");
      ctx.expect(!marked(await s.read("Human"), "deadly-contraption"), "gone when Ivan's turn starts");
    }
    await ctx.endCombat();

    // 5. The tree's space.
    await s.clean("Ally"); await s.clean("Human2");
    await s.place("Ally", [40, 8]); await s.place("Human2", [41, 9]);
    await pause(1500);
    r = await s.read("Ally");
    const enemy = await s.read("Human2");
    ctx.expect(r.statuses.includes("coverHalf"), `Overhanging Branches: an ally of the tree in its space has Half Cover (${said(r)})`);
    ctx.expect(!enemy.statuses.includes("coverHalf"), `Overhanging Branches: an enemy in its space has none (${said(enemy)})`);
    await s.place("Ally", [30, 12]); await s.place("Human2", [32, 10]);
    r = await s.read("Ally");
    ctx.expect(!r.statuses.includes("coverHalf"), `Half Cover gone once out of the space (${said(r)})`);

    // 6. Fire on wax, the serum.
    const walk = (await s.read("Waxwork")).walk;
    await s.gm(`await canvas.scene.tokens.get(args.t).actor.applyDamage([{ value: 3, type: "fire" }]); return true;`, { t: s.token("Waxwork").id });
    await pause(2500);
    r = await s.read("Waxwork");
    ctx.expect((r.walk === (walk - 20)) && (Object.values(r.saveModes).every(m => m < 0)), `Meltable: 20 feet slower, Disadvantage on the six saves (${walk} -> ${r.walk}; ${JSON.stringify(r.saveModes)})`);
    await s.gm(`const v = canvas.scene.tokens.get(args.v).actor, a = canvas.scene.tokens.get(args.t).actor;
      const { placeItemEffect } = await import("/modules/dnd5e-combat/scripts/adapter/effects/effects.mjs");
      await placeItemEffect(v.items.get("c90Cl09SbCpES3bd"), "Ozopxf6OO4DyLdBk", a);
      await a.update({ "system.attributes.hp.value": 10 }); await a.applyDamage([{ value: 8, type: "healing" }]); return true;`, { v: s.token("Viktra").id, t: s.token("Human").id });
    await pause(1500);
    r = await s.read("Human");
    ctx.expect(r.hp === 10, `Syringe: the poisoned creature regains nothing (${said(r)})`);
    await s.done();
  }
};
