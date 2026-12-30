/**
 * Issue #476, step 2 — Spirit Guardians, Player's Handbook 3.0.0: « when you cast this spell, you can designate creatures to be unaffected ».
 * The area is laid by the utility activity « Cast Spell » (`tevaatMC9LZxVPLS`), the save is its sister: the question of §401 must be
 * asked all the same, and the answer hold for the whole spell, saves and halved Speed alike. Scene « Arène des sorts », GM's side
 * (the Lanceur is the GM's). Within 15 ft at the cast: the Allié, the Cible (enemy), the Ennemi au contact (enemy), the Mort-vivant made
 * neutral; the Cible voisine (enemy) and the Héros (ally) come later.
 *  1. the window opens, the enemies and the neutral ticked, the Allié not; the caster is not offered;
 *  2. while it is open, the area already acts by the default choice: the enemies are slowed, the Allié is not;
 *  3. answer: the Allié ticked, the Cible unticked → the area keeps it, the Speeds follow, the caster is spared;
 *  4. still nothing at the cast: no save (#142);
 *  5. end of turn inside: the Allié and the neutral save, the Cible does not;
 *  6. out and back in: the Cible still spared, the Allié still affected;
 *  7. those who come later follow the default choice: the Cible voisine saves and is slowed, the Héros neither.
 */
import { ARENE_SORTS } from "../lib/stages.mjs";
import { pause, SPIRIT_GUARDIANS, SPIRIT_GUARDIANS_CAST, areaNow, speeds, replays, lendArea, areaStage, setFor, castAnd, gmChoice } from "../lib/area-choice.mjs";

export default {
  name: "Spirit Guardians 3.0.0 — the caster chooses who is affected, saves and halved Speed follow (#476)",
  scene: ARENE_SORTS.name,

  async run(ctx) {
    const names = ["Lanceur", "Allié", "Cible", "Ennemi au contact", "Mort-vivant", "Cible voisine", "Héros"];
    const { tokens } = await ctx.scene();
    if ( !names.every(n => tokens.some(t => t.name === n)) ) { ctx.log(`${names.join(", ")} required (tools/arene-sorts.mjs): not applicable`); return; }
    const all = await Promise.all(names.map(n => ctx.token(n)));
    const [caster, ally, foe, foe2, neutral, lateFoe, lateAlly] = all;
    const grid = ARENE_SORTS.grid;
    const stage = await areaStage(ctx, all);
    await setFor(ctx, "zoneChoice", "mixed");
    await setFor(ctx, "combatWindowSeconds", 30);
    const c = stage.home(caster);
    await stage.disposition(neutral, 0);
    await stage.move(ally, c.x, c.y + 2 * grid);
    await stage.move(foe, c.x + 2 * grid, c.y);
    await stage.move(foe2, c.x, c.y - 2 * grid);
    await stage.move(neutral, c.x - 2 * grid, c.y);
    await stage.move(lateFoe, c.x + 8 * grid, c.y);
    await stage.move(lateAlly, c.x + 8 * grid, c.y + 2 * grid);
    for ( const t of all ) await ctx.setHp(t, 200);
    const itemId = await lendArea(ctx, caster, SPIRIT_GUARDIANS);
    const was = await speeds(ctx, all);
    const expectSpeed = async (what, expected) => {
      const now = await speeds(ctx, all);
      for ( const [t, slowed] of expected ) {
        const { walk, slowed: n } = now[t.name];
        ctx.expect((n === (slowed ? 1 : 0)) && (walk === (slowed ? was[t.name].walk / 2 : was[t.name].walk)), `${what}: ${t.name} ${slowed ? "slowed" : "not slowed"} (${n} effect(s), Speed ${was[t.name].walk} → ${walk})`);
      }
    };

    // 1, 2. The window, left open for a moment.
    const since = await ctx.lastMessageId();
    const cast = castAnd(ctx, { token: caster, itemId, activityId: SPIRIT_GUARDIANS_CAST, answer: false });
    const read = (await cast).window;
    ctx.log(`window: ${JSON.stringify(read)}`);
    if ( !ctx.expect(read.open, "1. the « creatures of your choice » window opens at the GM's") ) return;
    const { regionId } = await cast;
    ctx.expect((read.rows["Allié"] === false) && ["Cible", "Ennemi au contact", "Mort-vivant"].every(n => read.rows[n] === true) && (Object.keys(read.rows).length === 4),
      `1. enemies and neutral ticked, the ally not, the caster not offered (${JSON.stringify(read.rows)})`);
    await pause(1500);
    await expectSpeed("2. window open", [[foe, true], [foe2, true], [neutral, true], [ally, false], [caster, false]]);

    // 3. The answer.
    const answered = await gmChoice(ctx, { ticks: { "Allié": true, "Cible": false } });
    ctx.log(`answer: ${JSON.stringify(answered.sent)}`);
    await pause(2500);
    const area = await areaNow(ctx, regionId);
    ctx.log(`area: ${JSON.stringify(area)}`);
    ctx.expect((area?.picked?.join() === ["Allié", "Ennemi au contact", "Mort-vivant"].join()) && (area?.spared?.join() === "Cible"), `3. the area keeps the choice (picked ${area?.picked?.join(", ")}; spared ${area?.spared?.join(", ")})`);
    const chosen = [[ally, true], [foe, false], [foe2, true], [neutral, true], [caster, false]];
    await expectSpeed("3. after the answer", chosen);
    // 4.
    const atCast = await replays(ctx, since, all);
    ctx.expect(!atCast.length, `4. no save at the cast (${JSON.stringify(atCast)})`);

    // 5. A round: who saves at the end of its turn.
    await ctx.startCombat([caster, ally, foe, neutral]);
    await pause(1000);
    const from = await ctx.lastMessageId();
    for ( let i = 0; i < 5; i++ ) { await ctx.nextTurn(); await pause(1800); }
    const ends = (await replays(ctx, from, all)).filter(r => r.event === "turnEnd");
    ctx.expect(["Allié", "Mort-vivant"].every(n => ends.some(r => r.name === n)), `5. the ally ticked and the neutral save at the end of their turn (${ends.map(r => r.name).join(", ")})`);
    ctx.expect(!ends.some(r => ["Cible", "Lanceur"].includes(r.name)), "5. neither the enemy unticked nor the caster does");

    // 6. Out, then back in, on a new turn.
    await stage.move(foe, c.x + 6 * grid, c.y);
    await stage.move(ally, c.x, c.y + 6 * grid);
    await pause(1000);
    await expectSpeed("6. outside", [[ally, false], [foe, false]]);
    await ctx.nextTurn();
    await pause(1500);
    const back = await ctx.lastMessageId();
    await stage.move(foe, c.x + 2 * grid, c.y);
    await stage.move(ally, c.x, c.y + 2 * grid);
    // 7.
    await stage.move(lateFoe, c.x + 2 * grid, c.y + 2 * grid);
    await stage.move(lateAlly, c.x + 2 * grid, c.y - 2 * grid);
    await pause(2500);
    const entered = (await replays(ctx, back, all)).filter(r => r.event === "enter").map(r => r.name);
    await expectSpeed("6. back inside", [[ally, true], [foe, false]]);
    await expectSpeed("7. come later", [[lateFoe, true], [lateAlly, false]]);
    ctx.expect(entered.includes("Allié") && !entered.includes("Cible"), `6. on entering again, the ally ticked saves, the enemy unticked does not (${entered.join(", ")})`);
    ctx.expect(entered.includes("Cible voisine") && !entered.includes("Héros"), `7. an enemy come later saves, an ally come later does not (${entered.join(", ")})`);
  }
};
