/**
 * Review of #478 (Ravenloft creatures), who a feature reaches and what lands: played on the official creatures, on a temporary scene.
 *  1. sizes: Ankhtepot's Hand of Fate leaves a Huge creature alone and hurts a Medium one; Cthulhu's Warp: Prone on a Medium one only;
 *  2. creature types: Dullahan's Headless Wail spares an Undead; the bites of Harkon and the Wereraven curse a Humanoid only, and a
 *     Humanoid that saved is not cursed by the next one;
 *  3. state of the target: Necrichor possesses a Bloodied creature only; van Richten's cane poisons on a Critical Hit only; Chakuna's
 *     spear wounds once;
 *  4. Boneless's Smother: what a second victim changes; Carrion Stalker: the mark, the Stinger's Advantage, the mark gone once apart.
 */
import { openStage, has, marked, said, RHW, MM } from "../lib/creature-stage.mjs";

export default {
  name: "review 478 — Ravenloft creature features: who they reach, what lands",

  async run(ctx) {
    const s = await openStage(ctx, {
      Ankhtepot: { uuid: RHW("rhwAnkhtepot0000"), at: [4, 4] },
      Cthulhu: { uuid: RHW("rhwCthulhu000000"), at: [20, 4] },
      Dullahan: { uuid: RHW("rhwDullahan00000"), at: [4, 10] },
      Harkon: { uuid: RHW("rhwHarkonLukas00"), at: [9, 14] },
      Wereraven: { uuid: RHW("rhwWereraven0000"), at: [11, 14] },
      Necrichor: { uuid: RHW("rhwNecrichor0000"), at: [9, 16] },
      Richten: { uuid: RHW("rhwRudolphvanRic"), at: [11, 16] },
      Chakuna: { uuid: RHW("rhwChakuna000000"), at: [10, 16] },
      Boneless: { uuid: RHW("rhwBoneless00000"), at: [20, 20] },
      Stalker: { uuid: RHW("rhwCarrionStalke"), at: [26, 20] },
      Human: { uuid: MM("mmBerserker00000"), at: [10, 15], disposition: 1 },
      Human2: { uuid: MM("mmBerserker00000"), at: [14, 15], disposition: 1 },
      Giant: { uuid: MM("mmHillGiant00000"), at: [14, 8], disposition: 1 },
      Undead: { uuid: MM("mmSkeleton000000"), at: [10, 10], disposition: 1 },
      Construct: { uuid: MM("mmAnimatedArmor0"), at: [12, 10], disposition: 1 }
    });
    if ( !s ) return;
    for ( const n of ["Human", "Human2", "Giant", "Undead", "Construct"] ) await s.force(n, -60);
    const fresh = async (...names) => { for ( const n of names ) await s.clean(n, 400); };

    // 1. Sizes.
    await fresh("Giant", "Human");
    await s.use("Ankhtepot", "Lvm4rOAMHMogiXSG", { type: "save", targets: ["Giant"] });
    let r = await s.read("Giant");
    ctx.expect(r.hp === 400, `Hand of Fate: a Huge creature takes nothing (${said(r)})`);
    await s.use("Ankhtepot", "Lvm4rOAMHMogiXSG", { type: "save", targets: ["Human"] });
    r = await s.read("Human");
    ctx.expect(r.hp < 400, `Hand of Fate: a Medium creature that fails is hurt (${said(r)})`);
    await s.place("Human", [10, 15]);
    await fresh("Giant", "Human");
    const warp = await s.use("Cthulhu", "GSx10MvvKK9gPDxo", { type: "save", targets: ["Giant", "Human"], area: { shape: "circle", ...s.centre(13, 12), radius: 600 } });
    ctx.log(`Warp: ${JSON.stringify(warp?.targets ?? null)}`.slice(0, 900));
    ctx.log(`places: ${JSON.stringify(await s.gm("return canvas.scene.tokens.filter(t => /Human$|Giant|Cthulhu/.test(t.name)).map(t => [t.name, t.x, t.y]);"))}`);
    let g = await s.read("Giant"); r = await s.read("Human");
    ctx.expect((g.hp < 400) && !g.statuses.includes("prone"), `Warp: a Huge creature is hurt, not Prone (${said(g)})`);
    ctx.expect((r.hp < 400) && r.statuses.includes("prone"), `Warp: a Medium creature is hurt and Prone (${said(r)})`);

    // 2. Creature types.
    await fresh("Undead", "Human", "Construct");
    await s.use("Dullahan", "eLOSKOLzVSfZQiB1", { type: "save", targets: ["Undead", "Construct", "Human"] });
    const u = await s.read("Undead");
    let c = await s.read("Construct"); r = await s.read("Human");
    ctx.expect((u.hp === 400) && (c.hp === 400), `Headless Wail: Undead and Construct spared (${said(u)}; ${said(c)})`);
    ctx.expect((r.hp < 400) && r.statuses.includes("frightened"), `Headless Wail: the Humanoid is hurt and Frightened (${said(r)})`);
    for ( const [who, item, activityId, curse, mark] of [["Harkon", "bkbAP80CotZv5I6H", "Oe62AyLV6BHr5mlF", "Uk8FgTtAoBHvlNUd", "immune:harkon-lukas-curse"],
      ["Wereraven", "ZNTd4mGBAzqn7jkw", "tWMP9Gt4n4efnnkk", "2CJzCD3YJwN2qotP", "immune:wereraven-curse"]] ) {
      await fresh("Human", "Construct");
      const bite = async (target, face=19) => { await s.use(who, item, { activityId, targets: [target], face, wait: 5000 }); return s.read(target); };
      r = await bite("Human");
      ctx.expect((r.hp < 400) && has(r, curse), `${who}: a Humanoid that fails is cursed (${said(r)})`);
      await s.place("Human", [10, 13]); await s.place("Construct", [10, 15]);
      c = await bite("Construct").catch(() => null);
      ctx.expect((c.hp < 400) && !has(c, curse), `${who}: a Construct is bitten and never cursed (${said(c)})`);
      await s.place("Construct", [12, 10]); await s.place("Human", [10, 15]);
      await fresh("Human");
      await s.force("Human", 60);
      r = await bite("Human");
      ctx.expect(!has(r, curse) && marked(r, mark), `${who}: a successful save leaves the day's immunity (${said(r)})`);
      await s.force("Human", -60);
      r = await bite("Human");
      ctx.expect(!has(r, curse), `${who}: the immune Humanoid fails the next save and is not cursed (${said(r)})`);
    }

    // 3. State of the target.
    await fresh("Human");
    await s.use("Necrichor", "fiw80gvKH0lptwqZ", { type: "save", targets: ["Human"] });
    r = await s.read("Human");
    ctx.expect(!has(r, "Oz9CZ09bspk7hIEf"), `Blood Puppeteering: a healthy creature is not possessed (${said(r)})`);
    await s.clean("Human", 400);
    await s.gm(`await canvas.scene.tokens.get(args.t).actor.update({ "system.attributes.hp.value": 90 }); return true;`, { t: s.token("Human").id });
    await s.use("Necrichor", "fiw80gvKH0lptwqZ", { type: "save", targets: ["Human"] });
    r = await s.read("Human");
    ctx.expect(has(r, "Oz9CZ09bspk7hIEf"), `Blood Puppeteering: a Bloodied one is (${said(r)})`);
    await s.gm(`await canvas.scene.tokens.get(args.t).actor.update({ "system.attributes.hp.value": 0 }); return true;`, { t: s.token("Human").id });
    await new Promise(x => setTimeout(x, 2500));
    r = await s.read("Human");
    ctx.expect(!has(r, "Oz9CZ09bspk7hIEf"), `and is freed at 0 Hit Points (${said(r)})`);
    for ( const [face, crit] of [[19, false], [20, true]] ) {
      await fresh("Human");
      await s.use("Richten", "3hV1rwvEINA52Z5K", { activityId: "PBvOmQikKZ5nlKQ0", targets: ["Human"], face, wait: 4000 });
      r = await s.read("Human");
      ctx.expect((r.hp < 400) && (has(r, "2n8UCycZInpF4Bhg") === crit), `Silver Sword Cane, ${face} on the d20: Poisoned ${crit} (${said(r)})`);
    }
    await fresh("Human");
    for ( const n of [1, 2] ) {
      await s.use("Chakuna", "WSLjCUT20BoUKWpD", { activityId: "9EdUK3greLEO4UKA", targets: ["Human"], face: 19 });
      r = await s.read("Human");
      const wounds = r.effects.filter(e => e.source === "kQZ0kk6dF3Y3HarI").length;
      ctx.expect(wounds === 1, `Barbed Spear, hit ${n}: one wound (${wounds}; ${said(r)})`);
    }

    // 4. The hold of the Boneless, the attachment of the Stalker.
    await fresh("Human", "Human2");
    await s.place("Human", [19, 20]); await s.place("Human2", [21, 20]);
    const smother = target => s.use("Boneless", "91wal1aZ1z9VWcvX", { activityId: "wpJZEQ6QzS18fn9Y", targets: [target], face: 19 });
    await smother("Human");
    r = await s.read("Human");
    ctx.expect(["grappled", "blinded", "restrained"].every(x => r.statuses.includes(x)), `Smother: the first victim is held (${said(r)})`);
    await smother("Human2");
    r = await s.read("Human");
    const second = await s.read("Human2");
    ctx.log(`Smother on a second creature: first ${said(r)}; second ${said(second)}`);
    ctx.expect(r.statuses.includes("grappled") !== second.statuses.includes("grappled"), "Smother: one creature held at a time");
    await fresh("Giant");
    await s.place("Giant", [20, 21]);
    await smother("Giant");
    g = await s.read("Giant");
    ctx.expect((g.hp < 400) && !g.statuses.includes("grappled"), `Smother: a Huge creature is hit, not held (${said(g)})`);

    await fresh("Human");
    await s.place("Human", [25, 20]);
    const sting = async () => (await s.use("Stalker", "Un9uL9CKCtllMZMX", { activityId: "eqlTEhsT2bqaze89", targets: ["Human"], face: 19 }))?.targets?.[0];
    let shot = await sting();
    ctx.log(`Stinger, not attached: ${JSON.stringify({ mode: shot?.mode ?? shot?.advantageMode, attack: shot?.attack })}`.slice(0, 700));
    const free = shot;
    await fresh("Human");
    await s.use("Stalker", "4tM280Qr1ZwMvON4", { targets: ["Human"], face: 19 });
    r = await s.read("Human");
    ctx.expect(marked(r, "rhw-carrion-stalker-attached"), `Tentacle: the mark of the hold (${said(r)})`);
    shot = await sting();
    ctx.log(`Stinger, attached: ${JSON.stringify(shot)}`.slice(0, 900));
    ctx.expect(JSON.stringify(shot) !== JSON.stringify(free) && /advantage/i.test(JSON.stringify(shot)), "Stinger: the attack on the held creature says Advantage");
    await s.place("Human", [30, 26]);
    r = await s.read("Human");
    ctx.expect(!marked(r, "rhw-carrion-stalker-attached"), `the mark is gone once they are apart (${said(r)})`);
  }
};
