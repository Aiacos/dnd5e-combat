/**
 * Issues #421/#422 (step 2) on Restored Keep — the GM drags the Fighter off the stable roof (20 ft, Second Floor) two squares east
 * over the yard, walls ignored (the GM's unconstrained drag); the path stops on the first square over the yard. It used not to move at all, in silence. « Climbing and falling » on.
 *  1. « Make … jump … »: on the yard's floor (lower level, lower elevation), hurt by the fall;
 *  2. « Move … down … »: on the yard's floor, unhurt, not Prone;
 *  3. « Cancel »: still on the roof, 20 ft, Second Floor.
 * Put back: the Fighter's place, hit points, statuses, mode, the switch.
 */
import { GM_DRAG } from "./issue-421-gm-void-step.mjs";

const SECOND = "DlCYcaprf0tbAual";
const ROOF = { x: 4620, y: 4760 };
const EDGE = ROOF.x + 140;   // the first square over the yard: the path stops there (core/movement/altitude.mjs alignPath)
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  scene: "keep",
  name: "issue #421/#422 — the GM drags a creature off Restored Keep's roof: jump, move down or cancel",

  async run(ctx) {
    const hero = await ctx.token("Guerrier");
    const home = await ctx.position(hero);
    const hp0 = await ctx.hp(hero);
    const { sceneId } = await ctx.scene();
    const { before: switch0 } = await ctx.engine("setting", { key: "climbSystem", value: true });
    ctx.restore(() => ctx.engine("setting", { key: "climbSystem", value: switch0 }).catch(err => ctx.log(`switch not put back: ${err.message}`)));
    const reset = async () => {
      await ctx.call("update-scene-object", { type: "Token", objectId: hero.id, data: { movementAction: "walk" } }).catch(err => ctx.log(`mode not reset: ${err.message}`));
      for ( const s of ["prone", "falling"] ) await ctx.call("set-status", { tokenId: hero.id, statusId: s, active: false }).catch(err => ctx.log(`${s} not cleared: ${err.message}`));
      await ctx.setHp(hero, Math.max(hp0, 40));
      await ctx.call("move-token", { tokenId: hero.id, ...ROOF, elevation: 20, levelId: SECOND });
      await pause(1500);
    };
    ctx.restore(async () => {
      await reset();
      await ctx.setHp(hero, hp0);
      await ctx.call("move-token", { tokenId: hero.id, x: home.x, y: home.y, elevation: home.elevation ?? 0, levelId: home.level });
    });
    const drag = async choice => {
      const r = (await ctx.call("run-script", { code: GM_DRAG, args: { scene: sceneId, token: hero.id, path: [{ x: ROOF.x + 280, y: ROOF.y }],
        choice, free: true, wait: 4000 }, waitMs: 30000 }))?.result ?? {};
      ctx.log(`GM drag off the roof, ${choice}: ${JSON.stringify(r)}`);
      return r;
    };

    await reset();
    let r = await drag("jump");
    ctx.expect(!!r.window, `1. the void window (${r.window ? `${r.window.text} — ${r.window.buttons.join(" | ")}` : "none"})`);
    ctx.expect((r.x === EDGE) && (r.level !== SECOND) && (r.elevation < 20), `1. jump: on the yard's floor (${r.x}, ${r.elevation} ft, level ${r.level})`);
    ctx.expect(r.hp < r.hpBefore, `1. jump: hurt by the fall (${r.hpBefore} → ${r.hp} HP)`);

    await reset();
    r = await drag("down");
    ctx.expect(!!r.window && (r.x === EDGE) && (r.level !== SECOND) && (r.elevation < 20), `2. move down: on the yard's floor (${r.x}, ${r.elevation} ft, level ${r.level})`);
    ctx.expect((r.hp >= r.hpBefore) && !r.prone, `2. move down: unhurt, not Prone (${r.hpBefore} → ${r.hp} HP, prone ${r.prone})`);

    await reset();
    r = await drag("cancel");
    ctx.expect(!!r.window && (r.x === ROOF.x) && (r.elevation === 20) && (r.level === SECOND), `3. cancel: still on the roof (${r.x}, ${r.elevation} ft, level ${r.level})`);

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
