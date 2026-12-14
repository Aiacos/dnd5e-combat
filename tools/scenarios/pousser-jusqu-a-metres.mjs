/**
 * §714 (#358, step 3a), a scene in metres (grid of 1.5 m, scene « metres » of `dnd-6`): the distance question of a push "up to 10 ft"
 * offers metres — "3 m", "1.5 m", "Don't move it" — and the squares are the scene's. Shield of the Cavalier lent to the Magicien,
 * the Barde as the target: answered "1.5 m" the Barde moves one square, answered "Don't move it" none, no answer before the timer
 * (4 s) two squares (the full 3 m). Restored: positions, HP, states, the lent shield, the windows' timer.
 */
import { askTheGm, pause, pushQuestions } from "../lib/push-question.mjs";

const MODULE_ID = "dnd5e-combat";
const SHIELD = "Compendium.dnd-dungeon-masters-guide.equipment.Item.dmgShieldOfTheCa";
const TIMER = 4;

export default {
  name: "pousser-jusqu-a-metres — the \"up to\" distance question speaks metres (#358 step 3a)",
  scene: "metres",

  async run(ctx) {
    await askTheGm(ctx);   // the bench's characters have no player owner (§715)
    const mage = await ctx.token("Magicien").catch(() => null);
    const bard = await ctx.token("Barde").catch(() => null);
    if ( !mage || !bard ) { ctx.log("Magicien or Barde missing: not applicable"); return; }
    const grid = await ctx.gridSize();
    const { squares, watching } = pushQuestions(ctx);
    const homes = new Map();
    for ( const t of [mage, bard] ) homes.set(t.id, { pos: await ctx.position(t), hp: await ctx.hp(t) });
    for ( const [key, value] of [["combatWindowUnlimited", false], ["combatWindowSeconds", TIMER]] ) {
      const s = await ctx.engine("setting", { key, value });
      ctx.restore(() => ctx.engine("setting", { key, value: s.before }).catch(() => {}));
    }
    const at = { x: 2900, y: 1900 };
    const B = { x: at.x, y: at.y + grid };
    const place = async (t, p) => { await ctx.call("move-token", { tokenId: t.id, x: p.x, y: p.y, elevation: 0 }); await pause(600); };
    ctx.restore(async () => {
      for ( const [id, h] of homes ) {
        const t = [mage, bard].find(x => x.id === id);
        await ctx.call("move-token", { tokenId: id, x: h.pos.x, y: h.pos.y, elevation: h.pos.elevation ?? 0 }).catch(() => {});
        await ctx.removeStatusEffects(t, "prone"); await ctx.call("set-status", { tokenId: id, statusId: "prone", active: false }).catch(() => {});
        await ctx.removeEffectsNamed(t, /Knocked Down|Renvers/i);
        await ctx.setHp(t, h.hp);
      }
    });
    await place(mage, at);
    const shield = await ctx.ensureItem(mage, SHIELD, { ready: true });
    const shoot = async () => {
      const u = await ctx.use({ tokenId: mage.id, itemId: shield, activityType: "attack", targetTokenIds: [bard.id], usageConfig: { [MODULE_ID]: { confirmed: true } } });
      return ctx.settle(u.usageMessageId, { timeoutMs: 45000 }).catch(() => null);
    };
    const hit = r => r?.targets?.find(t => t.name === bard.name)?.hit === true;
    const push = async (answer) => {
      for ( let n = 0; n < 20; n++ ) {
        await place(bard, B);
        await ctx.setHp(bard, homes.get(bard.id).hp);
        const { seen, result } = await watching([answer], async () => {
          const r = await shoot();
          if ( hit(r) ) await pause(answer ? 3500 : (TIMER + 4) * 1000);
          return r;
        });
        if ( hit(result) ) return { seen, moved: await squares(bard, B) };
      }
      return null;
    };
    const check = (name, r, answered, expected) => {
      if ( !ctx.expect(!!r, `${name}: it hits (20 tries at most)`) ) return;
      const offered = r.seen[0]?.labels ?? [];
      ctx.expect(r.seen.length === 1 && offered.length === 3 && offered[0] === "3 m" && offered[1] === "1.5 m" && /^(Don't|Ne pas)/i.test(offered[2]),
        `${name}: one question, offering 3 m, 1.5 m, then "Don't move it" (${offered.join(" | ")})`);
      ctx.expect(r.seen[0]?.answered === answered, `${name}: answered ${answered ?? "nothing (timer)"} (${r.seen[0]?.answered ?? "no answer"})`);
      ctx.expect(r.moved === expected, `${name}: the Barde moved ${r.moved} square(s) (expected ${expected})`);
    };
    check("1.5 m", await push(/^1\.5 m/), "1.5 m", 1);
    check("don't move it", await push(/^(Don't|Ne pas)/i), "Don't move it", 0);
    check("timer", await push(null), null, 2);
    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
