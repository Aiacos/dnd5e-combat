/**
 * Review of #480 (Monster Manual creatures, second lot), a player's character as the target (« claude player », opened by the bench:
 * `players: true`): what the player's client sees of a hold, a released hold, a curse of one turn, a banishment, a mark.
 */
import { openStage, said, pause, MM } from "../lib/creature-stage.mjs";

const PLAYER = "claude player";

export default {
  name: "review 480 — Monster Manual features on a player's character, seen from the player's client",
  players: true,

  async run(ctx) {
    const s = await openStage(ctx, {
      Rug: { uuid: MM("mmAnimatedRugOfS"), at: [4, 4] },
      Worg: { uuid: MM("mmWorg0000000000"), at: [12, 10] },
      Copper: { uuid: MM("mmAdultCopperDra"), at: [16, 10] },
      Gold: { uuid: MM("mmAdultGoldDrago"), at: [16, 16] },
      Hero: { uuid: MM("mmBerserker00000"), at: [11, 10], disposition: 1 },
      Friend: { uuid: MM("mmBerserker00000"), at: [30, 30], disposition: 1 }
    });
    if ( !s ) return;
    for ( const n of ["Hero", "Friend"] ) { await s.force(n, -60); await s.clean(n, 900); }
    const hero = s.token("Hero");
    const user = await s.gm(`const u = game.users.getName(args.user); if ( !u ) return null;
      await game.actors.get(canvas.scene.tokens.get(args.t).actorId).update({ ownership: { [u.id]: 3 } }); return u.id;`, { t: hero.id, user: PLAYER });
    if ( !ctx.expect(!!user, `the account « ${PLAYER} » exists`) ) return;
    const who = await ctx.asPlayer(`
      if ( canvas.scene?.id !== args.scene ) { await game.scenes.get(args.scene).view(); await new Promise(r => setTimeout(r, 4000)); }
      for ( let i = 0; (i < 40) && !canvas.tokens.get(args.t)?.actor?.isOwner; i++ ) await new Promise(r => setTimeout(r, 250));
      return { gm: game.user.isGM, owner: !!canvas.tokens.get(args.t)?.actor?.isOwner };`, { scene: s.built.scene, t: hero.id });
    if ( !ctx.expect(!who.gm && who.owner, `a player's client owning the character (${JSON.stringify(who)})`) ) return;
    const seen = () => ctx.asPlayer(`const t = canvas.scene.tokens.get(args.t); return { statuses: [...(t?.actor?.statuses ?? [])], hidden: t?.hidden,
      marks: (t?.actor?.effects.contents ?? []).map(e => e.flags["dnd5e-combat"]?.mark).filter(Boolean) };`, { t: hero.id });
    let v;

    // One hold at a time.
    await s.place("Hero", [3, 4]); await s.place("Friend", [6, 4]);
    await s.use("Rug", "mmSmother0000000", { targets: ["Hero"], face: 19 });
    v = await seen();
    ctx.expect(["grappled", "blinded", "restrained"].every(x => v.statuses.includes(x)), `Smother: the player sees the hold (${JSON.stringify(v)})`);
    await s.use("Rug", "mmSmother0000000", { targets: ["Friend"], face: 19 });
    v = await seen();
    ctx.expect(!v.statuses.includes("grappled") && !v.statuses.includes("blinded"), `Smother on another creature: the player's character is free (${JSON.stringify(v)})`);
    await s.clean("Hero", 900); await s.place("Hero", [11, 10]); await s.place("Friend", [30, 30]);

    if ( await s.fight(["Worg", "Copper", "Hero", "Gold", "Friend"]) ) {
      await s.use("Worg", "mmBite0000000000", { targets: ["Hero"], face: 19 });
      v = await seen();
      ctx.expect(v.marks.includes("xmm-worg-bite"), `Worg's bite: the mark reaches the player's client (${JSON.stringify(v)})`);
      const shot = await s.use("Worg", "mmBite0000000000", { targets: ["Hero"], face: 19 });
      ctx.log(`the next attack: ${JSON.stringify(shot?.targets?.[0] ?? null)}`.slice(0, 600));
      const mode = await s.mode();
      ctx.expect(mode === 1, `Worg's bite: the next attack on it has Advantage (${mode})`);
      await s.turnOf("Copper");
      await s.use("Copper", "mmGigglingMagic0", { type: "save", targets: ["Hero"] });
      await s.turnOf("Hero");
      const roll = await ctx.asPlayer(`const a = canvas.tokens.get(args.t).actor;
        const rolls = await a.rollAbilityCheck({ ability: "str" }, { configure: false }, { create: false }); return rolls?.[0]?.formula ?? null;`, { t: hero.id });
      ctx.expect(/-\s*1d6/.test(roll ?? ""), `Giggling Magic: the check rolled by the player loses a d6 (${roll})`);
      await s.turnOf("Gold");
      const after = await ctx.asPlayer(`const rolls = await canvas.tokens.get(args.t).actor.rollAbilityCheck({ ability: "str" }, { configure: false }, { create: false }); return rolls?.[0]?.formula ?? null;`, { t: hero.id });
      ctx.expect(!/1d6/.test(JSON.stringify(after)), `Giggling Magic: over once the player's turn has ended (${JSON.stringify(after)})`);
      await s.use("Gold", "mmBanish00000000", { type: "save", targets: ["Hero"], wait: 4000 });
      v = await seen();
      ctx.expect(v.hidden === true && v.statuses.includes("incapacitated"), `Banish: the player's character is away (${JSON.stringify(v)})`);
      await s.turnOf("Friend"); await s.turnOf("Gold"); await pause(2500);
      v = await seen();
      ctx.expect(v.hidden === false && !v.statuses.includes("incapacitated"), `Banish: back when the dragon's turn starts (${JSON.stringify(v)})`);
      ctx.log(said(await s.read("Hero")));
    }
    await ctx.endCombat();
    await s.done();
  }
};
