/**
 * Issue #476, step 2 — when the question of a « creatures of your choice » area is asked for Spirit Guardians 3.0.0 (area laid by « Cast
 * Spell », save in a sister activity), and what stands without an answer. Scene « Arène des sorts », GM's side.
 *  1. no answer in time: the default choice — the Cible slowed, the Allié not; at the end of its turn the Cible saves;
 *  2. setting `never`: no window, the same default;
 *  3. setting `mixed`, only the Cible inside: nothing to choose, no window;
 *  4. setting `always`, only the Cible inside: the window opens; unticked, the Cible is spared;
 *  5. the area gone while the window is open (concentration ended): the answer changes nothing, no error;
 *  6. the answer holds for the whole spell: the Allié left unticked, then made hostile inside, is still spared (without a question, a change
 *     of side is judged again: `spirit-guardians-allies`, point 7).
 */
import { ARENE_SORTS } from "../lib/stages.mjs";
import { pause, SPIRIT_GUARDIANS, SPIRIT_GUARDIANS_CAST, areaNow, speeds, replays, lendArea, areaStage, setFor, castAnd, gmChoice } from "../lib/area-choice.mjs";

export default {
  name: "Spirit Guardians 3.0.0 — the choice: no answer, setting never / mixed / always, area gone (#476)",
  scene: ARENE_SORTS.name,

  async run(ctx) {
    const names = ["Lanceur", "Allié", "Cible", "Ennemi au contact"];
    const { tokens } = await ctx.scene();
    if ( !names.every(n => tokens.some(t => t.name === n)) ) { ctx.log(`${names.join(", ")} required (tools/arene-sorts.mjs): not applicable`); return; }
    const all = await Promise.all(names.map(n => ctx.token(n)));
    const [caster, ally, foe, other] = all;
    const grid = ARENE_SORTS.grid;
    const stage = await areaStage(ctx, all);
    await setFor(ctx, "zoneChoice", "mixed");
    await setFor(ctx, "combatWindowSeconds", 5);
    const c = stage.home(caster);
    await stage.move(other, c.x + 16 * grid, c.y);
    await stage.move(ally, c.x, c.y + 2 * grid);
    await stage.move(foe, c.x + 2 * grid, c.y);
    await ctx.setHp(foe, 200);
    const itemId = await lendArea(ctx, caster, SPIRIT_GUARDIANS);
    const cast = opts => castAnd(ctx, { token: caster, itemId, activityId: SPIRIT_GUARDIANS_CAST, ...opts });
    const byDefault = async what => {
      const s = await speeds(ctx, all);
      ctx.expect((s["Cible"].slowed === 1) && !s["Allié"].slowed && !s["Lanceur"].slowed, `${what}: the enemy slowed, neither the ally nor the caster (${JSON.stringify(s)})`);
    };

    // 1.
    let r = await cast({ answer: false });
    ctx.expect(r.window?.open, "1. the window opens");
    await pause(9000);
    ctx.expect(!(await gmChoice(ctx, { ms: 0 })).open, "1. the delay over, the window is closed");
    let area = await areaNow(ctx, r.regionId);
    ctx.log(`no answer: ${JSON.stringify(area)}`);
    ctx.expect(!!area?.usage, "1. the area stays and acts");
    await byDefault("1. no answer");
    await ctx.startCombat([foe, caster]);
    await pause(1000);
    const from = await ctx.lastMessageId();
    for ( let i = 0; i < 2; i++ ) { await ctx.nextTurn(); await pause(1800); }
    ctx.expect((await replays(ctx, from, all)).some(x => (x.name === "Cible") && (x.event === "turnEnd")), "1. the enemy saves at the end of its turn");
    await ctx.endCombat();
    await stage.clear();

    // 2.
    await ctx.engine("setting", { key: "combatWindowSeconds", value: 30 });
    await ctx.engine("setting", { key: "zoneChoice", value: "never" });
    r = await cast({ answer: false, ms: 5000 });
    ctx.expect(!!r.regionId && !r.window?.open, "2. « never »: no window");
    area = await areaNow(ctx, r.regionId);
    ctx.expect(!!area?.usage && !area.picked && !area.spared, `2. « never »: the area acts without a noted choice (${JSON.stringify(area)})`);
    await byDefault("2. « never »");
    await stage.clear();

    // 3.
    await ctx.engine("setting", { key: "zoneChoice", value: "mixed" });
    await stage.move(ally, c.x, c.y + 8 * grid);
    r = await cast({ answer: false, ms: 5000 });
    ctx.expect(!!r.regionId && !r.window?.open, "3. « mixed », only an enemy inside: no window");
    await stage.clear();

    // 4.
    await ctx.engine("setting", { key: "zoneChoice", value: "always" });
    r = await cast({ ticks: { "Cible": false } });
    ctx.expect(r.window?.open && (r.window.rows["Cible"] === true), `4. « always »: the window opens, the enemy ticked (${JSON.stringify(r.window)})`);
    await pause(2000);
    const s = await speeds(ctx, all);
    ctx.expect(!s["Cible"].slowed, `4. unticked, the enemy is not slowed (${JSON.stringify(s["Cible"])})`);
    await stage.clear();

    // 5.
    await ctx.clientErrors();
    r = await cast({ answer: false });
    ctx.expect(r.window?.open, "5. the window opens");
    await stage.clear();
    ctx.expect((await areaNow(ctx, r.regionId)) === null, "5. the area is gone, the window still open");
    await gmChoice(ctx, { ticks: { "Cible": false }, ms: 1000 });
    await pause(1500);
    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `5. the answer changes nothing, no error (${JSON.stringify(errors).slice(0, 300)})`);

    // 6.
    await ctx.engine("setting", { key: "zoneChoice", value: "mixed" });
    await stage.move(ally, c.x, c.y + 2 * grid);
    r = await cast({ ticks: {} });
    ctx.expect(r.window?.open && (r.window.rows["Allié"] === false), `6. the window opens, confirmed as it is (${JSON.stringify(r.window)})`);
    await pause(1500);
    await stage.disposition(ally, -1);
    await pause(2000);
    const turned = await speeds(ctx, all);
    ctx.expect(!turned["Allié"].slowed && (turned["Cible"].slowed === 1), `6. the ally spared by the answer stays so once hostile (${JSON.stringify(turned)})`);
  }
};
