/**
 * Review of #480 (Monster Manual creatures, second lot), holds, sizes and forced moves: played on the official creatures, on a temporary scene.
 *  1. the layer read: what the creature's text gives (grapple cap, drain, recurring damage) is still there under the declaration;
 *  2. one hold at a time: Rug of Smothering, Giant Octopus; the Roper keeps two victims, Poisoned;
 *  3. sizes: Couatl and Marilith (the installed feature says Large or smaller), Ettercap, Elephant, Gulthias Blight;
 *  4. Invisible Stalker: no Verbal spell, and its damage once at the start of its turn;
 *  5. forced moves: Whirlwind, Hook, Grasping Root; Triceratops: 20 feet in a straight line.
 */
import { openStage, said, pause, MM } from "../lib/creature-stage.mjs";

export default {
  name: "review 480 — Monster Manual features: holds, sizes, forced moves",

  async run(ctx) {
    const s = await openStage(ctx, {
      Rug: { uuid: MM("mmAnimatedRugOfS"), at: [4, 4] },
      Octopus: { uuid: MM("mmGiantOctopus00"), at: [12, 4] },
      Roper: { uuid: MM("mmRoper000000000"), at: [20, 4] },
      Couatl: { uuid: MM("mmCouatl00000000"), at: [28, 4] },
      Marilith: { uuid: MM("mmMarilith000000"), at: [36, 4] },
      Ettercap: { uuid: MM("mmEttercap000000"), at: [4, 12] },
      Elephant: { uuid: MM("mmElephant000000"), at: [12, 12] },
      Gulthias: { uuid: MM("mmGulthiasBlight"), at: [20, 12] },
      Stalker: { uuid: MM("mmInvisibleStalk"), at: [30, 12] },
      Air: { uuid: MM("mmAirElemental00"), at: [38, 14] },
      Hook: { uuid: MM("mmHookHorror0000"), at: [4, 20] },
      Blight: { uuid: MM("mmTreeBlight0000"), at: [12, 20] },
      Triceratops: { uuid: MM("mmTriceratops000"), at: [20, 28] },
      Human: { uuid: MM("mmBerserker00000"), at: [44, 30], disposition: 1 },
      Human2: { uuid: MM("mmBerserker00000"), at: [46, 30], disposition: 1 },
      Ogre: { uuid: MM("mmOgre0000000000"), at: [44, 34], disposition: 1 },
      Kraken: { uuid: MM("mmKraken00000000"), at: [44, 20], disposition: 1 }
    });
    if ( !s ) return;
    for ( const n of ["Human", "Human2", "Ogre", "Kraken"] ) await s.force(n, -60);
    const home = { Human: [44, 30], Human2: [46, 30], Ogre: [44, 34], Kraken: [44, 20] };
    const fresh = async (...names) => { for ( const n of names ) await s.clean(n, 900); };
    const back = async (...names) => { for ( const n of names ) { await s.clean(n, 900); await s.place(n, home[n]); } };
    const at = name => s.gm(`const t = canvas.scene.tokens.get(args.t); return [t.x / 100, t.y / 100];`, { t: s.token(name).id });
    const held = r => !!r?.statuses.includes("grappled");
    let r, q;

    // 1. The merged declaration of each item.
    const entry = (name, item) => s.gm(`const { contentOf } = await import("/modules/dnd5e-combat/scripts/adapter/content/content.mjs");
      const c = contentOf(canvas.scene.tokens.get(args.t).actor.items.get(args.i)); return { id: c.identifier ?? c.id ?? null, entry: c.entry };`, { t: s.token(name).id, i: item });
    const roper = await entry("Roper", "mmTentacle000000"), gulthias = await entry("Gulthias", "mmLifedrainingRo"), blight = await entry("Blight", "mmGraspingRoot00");
    ctx.log(`Roper ${JSON.stringify(roper)}`.slice(0, 600));
    ctx.log(`Gulthias ${JSON.stringify(gulthias)}`.slice(0, 900));
    ctx.expect([roper, gulthias, blight].every(x => x?.entry?.grapples?.max === 6), "Roper, Gulthias Blight, Tree Blight: the cap of six read from the text is kept");
    ctx.expect(gulthias?.entry?.drain === true, "Gulthias Blight: the drain read from the text is kept");

    // 2. One hold, or several.
    for ( const [who, item, [x, y], [x2, y2]] of [["Rug", "mmSmother0000000", [3, 4], [6, 4]], ["Octopus", "mmTentacles00000", [11, 4], [14, 4]]] ) {
      await fresh("Human", "Human2", "Kraken");
      await s.place("Human", [x, y]); await s.place("Human2", [x2, y2]);
      await s.use(who, item, { targets: ["Human"], face: 19 });
      r = await s.read("Human");
      ctx.expect(held(r) && r.statuses.includes("restrained"), `${who}: the first victim is held (${said(r)})`);
      await s.use(who, item, { targets: ["Human2"], face: 19 });
      r = await s.read("Human"); q = await s.read("Human2");
      ctx.expect(!held(r) && held(q), `${who}: one hold at a time (${said(r)}; ${said(q)})`);
      await back("Human", "Human2");
      await s.place("Ogre", [x2, y2]);
      await s.clean("Ogre", 900);
      await s.use(who, item, { targets: ["Ogre"], face: 19 });
      r = await s.read("Ogre");
      ctx.expect((r.hp < 900) && !held(r), `${who}: a Large creature is hit, not held (${said(r)})`);
      await back("Ogre");
    }
    await fresh("Human", "Human2");
    await s.place("Human", [19, 4]); await s.place("Human2", [22, 4]);
    for ( const n of ["Human", "Human2"] ) await s.use("Roper", "mmTentacle000000", { activityId: "EeiSFNs2NulOBg6i", targets: [n], face: 19 });
    r = await s.read("Human"); q = await s.read("Human2");
    ctx.expect(held(r) && held(q) && r.statuses.includes("poisoned") && q.statuses.includes("poisoned"), `Roper: two victims held and Poisoned (${said(r)}; ${said(q)})`);
    await back("Human", "Human2");

    // 3. Sizes.
    for ( const [who, spot] of [["Couatl", [29, 4]], ["Marilith", [38, 4]]] ) {
      for ( const n of ["Human", "Ogre"] ) {
        await s.clean(n, 900); await s.place(n, spot);
        await s.use(who, "mmConstrict00000", { type: "save", activityId: "IgOMjRxAt7UISkJq", targets: [n] });
        r = await s.read(n);
        ctx.expect((r.hp < 900) && held(r), `${who}, Constrict on a ${n === "Ogre" ? "Large" : "Medium"} creature: hurt and held (${said(r)})`);
        await back(n);
      }
    }
    await s.place("Kraken", [6, 11]);
    await fresh("Kraken", "Ogre");
    await s.use("Ettercap", "mmWebStrand00000", { type: "save", targets: ["Kraken"] });
    r = await s.read("Kraken");
    ctx.expect(!r.statuses.includes("restrained"), `Web Strand: a Gargantuan creature is spared (${said(r)})`);
    await back("Kraken");
    await s.place("Ogre", [6, 12]);
    await s.use("Ettercap", "mmWebStrand00000", { type: "save", targets: ["Ogre"] });
    r = await s.read("Ogre");
    ctx.expect(r.statuses.includes("restrained"), `Web Strand: a Large one is caught (${said(r)})`);
    await s.clean("Ogre", 900);
    await s.place("Ogre", [15, 12]);
    await s.use("Elephant", "mmTrample0000000", { type: "save", targets: ["Ogre"] });
    r = await s.read("Ogre");
    ctx.expect(r.hp === 900, `Trample: a standing creature takes nothing (${said(r)})`);
    await s.gm(`await canvas.scene.tokens.get(args.t).actor.toggleStatusEffect("prone", { active: true }); return true;`, { t: s.token("Ogre").id });
    await s.use("Elephant", "mmTrample0000000", { type: "save", targets: ["Ogre"] });
    r = await s.read("Ogre");
    ctx.expect(r.hp < 900, `Trample: a Prone one is hurt (${said(r)})`);
    await back("Ogre");
    await s.place("Kraken", [24, 12]);
    await s.use("Gulthias", "mmLifedrainingRo", { type: "save", activityId: "3wTX71UEAiIZ5cr4", targets: ["Kraken"] });
    r = await s.read("Kraken");
    ctx.expect(!held(r), `Life-Draining Root: a Gargantuan creature is spared (${said(r)})`);
    await back("Kraken");
    await s.place("Ogre", [24, 12]);
    await s.use("Gulthias", "mmLifedrainingRo", { type: "save", activityId: "3wTX71UEAiIZ5cr4", targets: ["Ogre"] });
    r = await s.read("Ogre");
    ctx.expect(held(r), `Life-Draining Root: a Large one is held (${said(r)})`);
    await back("Ogre");

    // 4. Invisible Stalker.
    await fresh("Human");
    await s.place("Human", [31, 12]);
    if ( await s.fight(["Stalker", "Human", "Human2"]) ) {
      await s.use("Stalker", "mmVortex00000000", { type: "save", activityId: "cZy0VYbCVY8aRB4z", targets: ["Human"] });
      ctx.log(`Vortex: stalker ${JSON.stringify(await at("Stalker"))}, target ${JSON.stringify(await at("Human"))}`);
      r = await s.read("Human");
      ctx.expect(held(r) && r.statuses.includes("silenced"), `Vortex: held, no Verbal spell (${said(r)})`);
      await s.turnOf("Human2");
      await s.gm(`const uuid = canvas.scene.tokens.get(args.t).actor.uuid; globalThis.dasReviewHits = [];
        globalThis.dasReviewHook = Hooks.on("dnd5e.applyDamage", (a, n) => { if ( a.uuid === uuid ) globalThis.dasReviewHits.push(n); }); return true;`, { t: s.token("Human").id });
      const before = await s.read("Human");
      await s.turnOf("Stalker");
      await pause(4000);
      r = await s.read("Human");
      const hits = await s.gm(`Hooks.off("dnd5e.applyDamage", globalThis.dasReviewHook); return globalThis.dasReviewHits;`);
      ctx.expect(hits?.length === 1, `Vortex: its 2d6 once at the start of the stalker's turn (${before.hp} -> ${r.hp}, damage applied ${JSON.stringify(hits)})`);
    }
    await ctx.endCombat();
    await back("Human");

    // 5. Forced moves.
    await s.place("Human", [38, 14]);
    await s.use("Air", "mmWhirlwind00000", { type: "save", targets: ["Human"], wait: 5000 });
    r = await s.read("Human");
    ctx.log(`Whirlwind: ${said(r)}, from [38,14] to ${JSON.stringify(await at("Human"))}; windows ${JSON.stringify(((await ctx.call("list-dialogs", { dialogsOnly: true })).windows ?? []).map(w => w.title))}`);
    const [ax, ay] = await at("Human");
    ctx.expect((r.hp < 900) && r.statuses.includes("prone") && (Math.max(Math.abs(ax - 38), Math.abs(ay - 14)) >= 3), `Whirlwind: hurt, Prone and pushed (${ax}, ${ay})`);
    await back("Human");
    await s.place("Human", [6, 20]);
    await s.use("Hook", "mmHook0000000000", { targets: ["Human"], face: 19, wait: 4000 });
    let p = await at("Human");
    ctx.expect(p[0] === 7, `Hook: moved one square (${JSON.stringify(p)})`);
    await back("Human");
    await s.place("Human", [17, 21]);
    await s.use("Blight", "mmGraspingRoot00", { type: "save", activityId: "t4WdQWTV3tN4xcdO", targets: ["Human"], area: { shape: "circle", ...s.centre(17.5, 21.5), radius: 60 }, wait: 4000 });
    p = await at("Human"); r = await s.read("Human");
    ctx.expect((p[0] === 15) && held(r), `Grasping Root: pulled next to the blight and held (${JSON.stringify(p)}; ${said(r)})`);
    await back("Human");

    // Triceratops: a Large target after a run, with each of the two attacks; then a Medium one.
    for ( const [n, activityId] of [["Ogre", "OeVR19Hp2kvxSNZv"], ["Ogre", "iBenqFiBu40bUxkH"], ["Human", "OeVR19Hp2kvxSNZv"], ["Human", "iBenqFiBu40bUxkH"]] ) {
      await s.clean(n, 900);
      await s.place("Triceratops", [20, 28]); await s.place(n, [29, 29]);
      if ( await s.fight(["Triceratops", n]) ) {
        await s.walk("Triceratops", [26, 28]);
        const shot = await s.use("Triceratops", "mmGore0000000000", { activityId, targets: [n], face: 19, wait: 4000 });
        r = await s.read(n);
        ctx.log(`Gore ${activityId === "iBenqFiBu40bUxkH" ? "(charge activity)" : "(plain activity)"} after 30 feet on ${n}: lost ${900 - r.hp}, ${said(r)}; ${JSON.stringify(shot?.targets?.[0]?.damage ?? null)}`.slice(0, 700));
        ctx.expect((r.hp < 900) && ((n === "Human") || r.statuses.includes("prone")), `Gore after a run: ${n} hit (${said(r)})`);
      }
      await ctx.endCombat();
      await back(n);
    }
  }
};
