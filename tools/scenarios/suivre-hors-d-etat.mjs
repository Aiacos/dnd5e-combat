/**
 * Follow (§41.3, §656): a creature that cannot move does not follow — Discord report (calliban, 2026-12-08): a dead or unconscious
 * character could be told to follow. The rule reads dnd5e's own `noMovement` condition set (2024 rules: Grappled, Paralyzed, Petrified,
 * Restrained, Unconscious; the legacy rules add Stunned and Exhaustion 5), death, and a Speed of 0 in every movement type.
 *  1. Unconscious, Dead, Grappled: the order opens the "do it anyway" window with the reason; "Give up": no order.
 *  2. Incapacitated alone (2024: no Speed 0): no window, the order is given.
 *  3. Unconscious, forced ("do it anyway"): the order is given and the GM is alerted.
 *  4. Falls unconscious while following: the order drops, and the follower stays put when the leader walks away.
 * Uses Restored Keep's reference cast (like `suivre`); restores orders, statuses and positions.
 */
import { RESTORED_KEEP } from "../lib/stages.mjs";

const MODULE_ID = "dnd5e-combat";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const STEPS = [[3, 0], [0, 3], [-3, 0], [0, -3], [2, 2], [-2, -2], [2, -2], [-2, 2]];

export default {
  scene: "keep",
  name: "suivre-hors-d-etat — a creature that cannot move does not follow (forceable), and stops following when it falls",

  async run(ctx) {
    const { tokens } = await ctx.scene();
    if ( !["Clerc", "Guerrier"].every(n => tokens.some(t => t.name === n)) ) { ctx.log("Clerc or Guerrier missing: not applicable"); return; }
    await ctx.stage(RESTORED_KEEP);
    const follower = await ctx.token("Clerc");
    const leader = await ctx.token("Guerrier");
    const state = t => ctx.engine("followState", { tokenId: t.id });
    for ( const t of [follower, leader] ) ctx.restore(() => ctx.engine("unfollow", { tokenId: t.id }).catch(() => {}));
    const statuses = async t => new Set((await ctx.effects(t)).flatMap(e => e.statuses ?? []));
    const initial = await statuses(follower);
    const setStatus = async (statusId, active) => {
      await ctx.call("set-status", { tokenId: follower.id, statusId, active });
      // Unconscious leaves the creature Prone when it ends: stand it up too, the next steps walk.
      if ( !active && (statusId === "unconscious") ) await ctx.call("set-status", { tokenId: follower.id, statusId: "prone", active: false });
      await pause(800);
    };
    for ( const s of ["unconscious", "dead", "grappled", "incapacitated", "prone"] ) {
      if ( !initial.has(s) ) ctx.restore(() => ctx.call("set-status", { tokenId: follower.id, statusId: s, active: false }).catch(() => {}));
    }
    for ( const s of initial ) if ( ["unconscious", "dead", "grappled", "incapacitated"].includes(s) ) await setStatus(s, false);

    /** The "do it anyway" window of the follow order, or null. */
    const askWindow = async (ms=6000) => {
      for ( const stop = Date.now() + ms; Date.now() < stop; ) {
        const r = await ctx.call("list-dialogs", { dialogsOnly: true, waitMs: 1000 }).catch(() => null);
        const d = (r?.windows ?? []).find(w => (w.title ?? "").includes(follower.name) && (w.title ?? "").includes(leader.name));
        if ( d ) return d;
      }
      return null;
    };
    ctx.restore(async () => { const d = await askWindow(300); if ( d ) await ctx.call("answer-dialog", { id: d.id, button: "cancel" }).catch(() => {}); });
    const order = () => ctx.engine("follow", { followerId: follower.id, leaderId: leader.id, wait: false });
    const touching = (a, b) => (a.level === b.level) && (Math.max(Math.abs(a.cell.i - b.cell.i), Math.abs(a.cell.j - b.cell.j)) <= 1);
    const joined = async (timeoutMs=30000) => {
      for ( const stop = Date.now() + timeoutMs; Date.now() < stop; await pause(700) ) {
        if ( touching((await state(follower)).position, (await state(leader)).position) ) return true;
      }
      return false;
    };
    const stepAway = async t => {
      const here = (await state(t)).position.cell;
      for ( const [di, dj] of STEPS ) {
        const cell = { i: here.i + di, j: here.j + dj };
        const p = await ctx.engine("plan", { tokenId: t.id, cell, maxCost: 1e9 });
        if ( p.found && p.arrives && p.waypoints.length ) return cell;
      }
      return null;
    };

    // 1. Refused, then given up.
    for ( const [status, reason] of [["unconscious", /unconscious|inconscient/i], ["dead", /dead|mort/i], ["grappled", /grappled|agripp|empoign/i]] ) {
      await setStatus(status, true);
      await order();
      const d = await askWindow();
      if ( ctx.expect(!!d, `${status}: the order opens the "do it anyway" window`) ) {
        const text = JSON.stringify(d);
        ctx.expect(reason.test(text), `${status}: the window gives the reason`);
        await ctx.call("answer-dialog", { id: d.id, button: "cancel" });
        await pause(800);
      }
      ctx.expect((await state(follower)).leader === null, `${status}, given up: the Clerc does not follow`);
      await ctx.engine("unfollow", { tokenId: follower.id }).catch(() => {});
      await setStatus(status, false);
    }

    // 2. Incapacitated alone: the 2024 text gives no Speed 0 — the order goes through without a window.
    await setStatus("incapacitated", true);
    const plain = await ctx.engine("follow", { followerId: follower.id, leaderId: leader.id });
    ctx.expect(plain.following === true && !(await askWindow(1500)), "incapacitated alone: the order is given without a window");
    await ctx.engine("unfollow", { tokenId: follower.id });
    await setStatus("incapacitated", false);

    // 3. Forced.
    await setStatus("unconscious", true);
    const since = await ctx.lastMessageId();
    await order();
    const d = await askWindow();
    if ( ctx.expect(!!d, "unconscious: the window opens again") ) {
      await ctx.call("answer-dialog", { id: d.id, button: "go" });
      await pause(1500);
      ctx.expect((await state(follower)).leader === leader.id, "forced: the Clerc follows");
      const alert = (await ctx.messagesSince(since)).find(m => m.flags?.[MODULE_ID]?.gmAlert);
      ctx.expect(!!alert, "forced: the GM is alerted");
    }
    await ctx.engine("unfollow", { tokenId: follower.id }).catch(() => {});
    await setStatus("unconscious", false);

    // 4. Falls unconscious while following.
    const r = await ctx.engine("follow", { followerId: follower.id, leaderId: leader.id });
    ctx.expect(r.following === true, "awake: the Clerc follows the Guerrier");
    ctx.expect(await joined(), "the Clerc comes next to the Guerrier");
    await setStatus("unconscious", true);
    await pause(1500);
    ctx.expect((await state(follower)).leader === null, "falls unconscious: the order drops");
    const rest = (await state(follower)).position;
    const cell = await stepAway(leader);
    if ( ctx.expect(!!cell, "a cell to walk the Guerrier to") ) {
      await ctx.engine("move", { tokenId: leader.id, cell }, { timeoutMs: 60000 });
      await pause(3000);
      const still = (await state(follower)).position;
      ctx.expect((still.cell.i === rest.cell.i) && (still.cell.j === rest.cell.j), "the Guerrier walks away: the unconscious Clerc stays put");
    }
  }
};
