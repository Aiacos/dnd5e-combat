/**
 * ROL-190 (Core#512, second part): with the "house" climbing rules, the Strength (Athletics) check asked of the climber's player each turn
 * waits for their Heroic Inspiration window, and the climber falls, or not, on the die that is kept.
 * « Escalade » scene; the Guerrier is given to « claude player » for the run. The Guerrier climbs 2 squares (2024 rules, no check), then a
 * combat starts under the house rules: the GM's page asks the check, the player's page rolls it and holds the window open for 2 s.
 *  1. a 2 rerolled into a 20: holds on;
 *  2. the 2 is kept: falls, after the answer;
 *  3. nobody answers (windows of 5 s): the 2 is kept at the end of the delay, falls;
 *  4. the player leaves with the window open: the die they rolled counts (a 20: holds on), the GM's page does not roll a second one.
 * Put back: ownership, Inspiration, settings, mode, elevation, Hit Points.
 */
import { heroicStage, pause, show } from "../lib/heroic-watch.mjs";

const CORE = "dnd5e-combat";

export default {
  scene: "Escalade",
  name: "Heroic Inspiration before the verdict: the climbing check of the house rules, asked of the player",
  players: true,

  async run(ctx) {
    const hero = await ctx.token("Guerrier");
    const home = await ctx.position(hero);
    const hp = await ctx.hp(hero);
    const { gm, player, set, inspired, inspire, play, expectVerdict, part } = await heroicStage(ctx, { settings: [["climbRules", "2024"]] });
    const { ownership, type } = await gm(`const a = game.actors.get(args.actor); return { ownership: a.toObject().ownership, type: a.type };`, { actor: hero.actorId });
    if ( type !== "character" ) { ctx.log(`the Guerrier is a ${type}, without Heroic Inspiration: not applicable`); return; }
    ctx.restore(() => gm(`await game.actors.get(args.actor).update({ ownership: args.ownership }, { diff: false, recursive: false }); return true;`, { actor: hero.actorId, ownership }));
    await ctx.engine("setOwners", { actorId: hero.actorId, users: ["claude player"] });
    const was = await inspired(hero.actorId);
    ctx.restore(() => inspire(hero.actorId, was));
    const state = () => ctx.engine("climbState", { tokenId: hero.id });
    const reset = async () => {
      if ( ctx.ownCombat ) await ctx.call("end-combat", { combatId: ctx.ownCombat }).catch(() => {});
      ctx.ownCombat = null;
      await ctx.call("update-scene-object", { type: "Token", objectId: hero.id, data: { movementAction: "walk", [`flags.${CORE}.climb`]: null } }).catch(() => {});
      await ctx.call("move-token", { tokenId: hero.id, x: home.x, y: home.y, elevation: 0 }).catch(() => {});
      await ctx.call("set-status", { tokenId: hero.id, statusId: "prone", active: false }).catch(() => {});
      await ctx.setHp(hero, hp).catch(() => {});
      await pause(1000);
    };
    ctx.restore(reset);

    const hang = async (label, { faces, answer, holds, seconds=20, leave=false }) => {
      await reset();
      await set("climbRules", "2024");
      await set("combatWindowSeconds", seconds);
      await inspire(hero.actorId, true);
      const up = await ctx.engine("climb", { tokenId: hero.id, cells: 2 });
      await pause(1500);
      if ( !ctx.expect(up.done && (await state()).climbing, `${label}: the Guerrier is on the wall (${up.after?.elevation} ft)`) ) return;
      await set("climbRules", "house");
      const known = await gm(`return [...game.messages.keys()];`);
      const r = await play({ pattern: "holds on to the|falls off the", faces, answer, leave, rolls: player, judges: gm, start: () => ctx.startCombat([hero]), ms: 90000 });
      if ( leave ) await player(`game.socket.connect(); await new Promise(r => setTimeout(r, 4000));
        for ( const app of foundry.applications.instances.values() ) if ( app.element?.classList.contains("dnd5e-combat-heroic") ) await app.close(); return game.socket.connected;`);
      expectVerdict(label, r, { verdict: holds ? /holds on to the/ : /falls off the/, unanswered: (answer || leave) ? null : seconds });
      await pause(1500);
      const now = await state();
      ctx.expect(now.climbing === holds, `${label}: ${holds ? "still on the wall" : "on the ground"} (${show({ climbing: now.climbing, elevation: now.position?.elevation })})`);
      const checks = await gm(`return game.messages.contents.filter(m => !args.known.includes(m.id) && (m.rolls[0]?.options?.target === 15)).map(m => m.rolls[0].total);`, { known });
      ctx.expect(checks.length === 1, `${label}: one check on the table (${show(checks)})`);
    };
    await part("1. climbing, 2 rerolled into 20", l => hang(l, { faces: [2, 20], answer: "pick1", holds: true }));
    await part("2. climbing, 2 kept", l => hang(l, { faces: [2], answer: "pick0", holds: false }));
    await part("3. climbing, nobody answers", l => hang(l, { faces: [2], answer: null, holds: false, seconds: 5 }));
    await part("4. climbing, the player leaves with the window open", l => hang(l, { faces: [20], leave: true, holds: true }));

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM's console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
