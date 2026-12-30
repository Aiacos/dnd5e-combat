/**
 * Issue #476, step 2, the general rule: a « creatures of your choice » area asks the caster whoever places it — the activity that saves, or
 * one that only lays the area for its sister's save. Scene « Arène des sorts », GM's side, setting `mixed`, the Allié and the Cible inside:
 *  1. Spirit Guardians, form whose save lays the area itself (the Monster Manual's);
 *  2. Yolande's Regal Presence (« Surround Self » lays it);
 *  3. Cordon of Arrows (« Cast » lays it; its text: designate the creatures the spell ignores);
 *  4. Cacophonic Shield (Heroes of Faerûn, « Cast Spell » lays it) when the module is there.
 * For each: the window opens, the Cible ticked and the Allié not; the Allié ticked and the Cible unticked, the area keeps it and, at
 * the end of their turns, only the Allié saves.
 */
import { ARENE_SORTS } from "../lib/stages.mjs";
import { pause, SPIRIT_GUARDIANS, areaNow, replays, lendArea, areaStage, setFor, castAnd } from "../lib/area-choice.mjs";

const PHB = id => `Compendium.dnd-players-handbook.spells.Item.${id}`;
/** The older form: the save itself carries the area (Monster Manual creatures); the utility activity removed. */
const oldForm = item => {
  delete item.system.activities.tevaatMC9LZxVPLS;
  const save = item.system.activities.dnd5eactivity000;
  for ( const key of ["target", "range", "duration"] ) if ( save[key] ) save[key].override = false;
};
const CASES = [
  { name: "1. Spirit Guardians, older form", uuid: SPIRIT_GUARDIANS, activity: "dnd5eactivity000", patch: oldForm, radius: 3.5 },
  { name: "2. Yolande's Regal Presence", uuid: PHB("phbsplYolandesRe"), activity: "OJHRKWz8JvLzyl9R" },
  { name: "3. Cordon of Arrows", uuid: PHB("phbsplCordonofAr"), activity: "7FxhT4svBreaSOvk", radius: 3.5 },
  { name: "4. Cacophonic Shield", uuid: "Compendium.dnd-heroes-faerun.options.Item.hofCacophonicShi", activity: "Kp4FocISru3OyCeK", optional: "dnd-heroes-faerun" }
];

export default {
  name: "« creatures of your choice » area laid by another activity than the save — the caster is asked (#476)",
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
    await setFor(ctx, "combatWindowSeconds", 30);
    const c = stage.home(caster);
    await stage.move(other, c.x + 16 * grid, c.y);
    for ( const { name, uuid, activity, patch=null, optional=null, radius=null } of CASES ) {
      if ( optional && !(await ctx.call("run-script", { code: `return !!game.modules.get(args.id)?.active;`, args: { id: optional } }))?.result ) { ctx.log(`${name}: ${optional} absent, skipped`); continue; }
      await stage.move(ally, c.x, c.y + grid);
      await stage.move(foe, c.x + grid, c.y);
      for ( const t of [ally, foe] ) await ctx.setHp(t, 200);
      const itemId = await lendArea(ctx, caster, uuid, patch);
      const r = await castAnd(ctx, { token: caster, itemId, activityId: activity, ticks: { "Allié": true, "Cible": false },
        area: radius ? { shape: "circle", x: c.x + (grid / 2), y: c.y + (grid / 2), radius: radius * grid } : null });
      ctx.log(`${name}: ${JSON.stringify(r.window)}; region ${r.regionId}`);
      if ( ctx.expect(r.window?.open, `${name}: the window opens`) ) {
        ctx.expect((r.window.rows["Cible"] === true) && (r.window.rows["Allié"] === false), `${name}: the enemy ticked, the ally not (${JSON.stringify(r.window.rows)})`);
        await pause(2000);
        const area = await areaNow(ctx, r.regionId);
        ctx.expect((area?.picked?.join() === "Allié") && (area?.spared?.join() === "Cible"), `${name}: the area keeps the choice (${JSON.stringify(area)})`);
        await ctx.startCombat([ally, foe]);
        await pause(800);
        const from = await ctx.lastMessageId();
        for ( let i = 0; i < 2; i++ ) { await ctx.nextTurn(); await pause(1800); }
        const ends = (await replays(ctx, from, all)).filter(x => x.event === "turnEnd").map(x => x.name);
        ctx.expect(ends.includes("Allié") && !ends.includes("Cible"), `${name}: at the end of their turn, only the ally saves (${ends.join(", ")})`);
        await ctx.endCombat();
      }
      await stage.clear();
    }
  }
};
