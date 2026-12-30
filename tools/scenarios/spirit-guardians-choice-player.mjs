/**
 * Issue #476, step 2 — Spirit Guardians 3.0.0 cast by a player: the « creatures of your choice » question opens on the player's client,
 * not at the GM's. Test arena: the Magicien (the player's character) casts from the player's page; the Guerrier (friendly) and the Zombi
 * (hostile) stand within 15 ft.
 *  1. the window opens at the player, the Zombi ticked, the Guerrier not; none at the GM's;
 *  2. the player ticks the Guerrier and unticks the Zombi: the area keeps it, the Guerrier is slowed, the Zombi is not;
 *  3. end of turn: the Guerrier saves, the Zombi does not;
 *  4. a second cast the player leaves without an answer: the default choice, the Zombi slowed, the Guerrier not.
 */
import { pause, SPIRIT_GUARDIANS, SPIRIT_GUARDIANS_CAST, CHOICE, areaNow, speeds, replays, areaStage, setFor, gmChoice, gmScript } from "../lib/area-choice.mjs";

const USE = `const a = canvas.scene.tokens.get(args.token).actor.items.get(args.item).system.activities.get(args.activity);
  a.use({ "dnd5e-combat": { confirmed: true } }, { configure: false }).catch(err => console.error(err)); return { gm: game.user.isGM, owner: a.actor.isOwner };`;

export default {
  name: "Spirit Guardians 3.0.0 — cast by a player, the choice opens at the player's (#476)",
  players: true,

  async run(ctx) {
    const { tokens, sceneId } = await ctx.scene();
    const names = ["Magicien", "Guerrier", "Zombi"];
    if ( !names.every(n => tokens.some(t => t.name === n)) ) { ctx.log(`${names.join(", ")} required: not applicable`); return; }
    const all = await Promise.all(names.map(n => ctx.token(n)));
    const [mage, ally, foe] = all;
    const grid = await ctx.gridSize();
    const stage = await areaStage(ctx, all);
    await setFor(ctx, "zoneChoice", "mixed");
    await setFor(ctx, "combatWindowSeconds", 20);
    const c = stage.home(mage);
    await stage.move(ally, c.x, c.y + 2 * grid);
    await stage.move(foe, c.x - 2 * grid, c.y);
    for ( const t of [ally, foe] ) await ctx.setHp(t, 200);
    const itemId = await ctx.ensureItem(mage, SPIRIT_GUARDIANS, { system: { method: "atwill" } });
    await ctx.asPlayer(`if ( canvas.scene?.id !== args.scene ) { await game.scenes.get(args.scene)?.view(); await new Promise(r => setTimeout(r, 4000)); } return true;`, { scene: sceneId });
    const cast = async () => {
      const known = await gmScript(ctx, `return canvas.scene.regions.map(r => r.id);`);
      const who = await ctx.asPlayer(USE, { token: mage.id, item: itemId, activity: SPIRIT_GUARDIANS_CAST });
      return { who, region: () => gmScript(ctx, `return canvas.scene.regions.find(r => !args.known.includes(r.id))?.id ?? null;`, { known }) };
    };

    // 1, 2.
    const since = await ctx.lastMessageId();
    const first = await cast();
    ctx.expect(!first.who.gm && first.who.owner, `the player casts (${JSON.stringify(first.who)})`);
    const read = await ctx.asPlayer(CHOICE, { ticks: null, ms: 10000 });
    ctx.log(`player's window: ${JSON.stringify(read)}`);
    const atGm = await gmChoice(ctx, { ms: 0 });
    ctx.expect(!atGm.open, "1. no such window at the GM's");
    if ( !ctx.expect(read.open && !read.gm, "1. the window opens at the player's") ) return;
    ctx.expect((read.rows["Zombi"] === true) && (read.rows["Guerrier"] === false) && !("Magicien" in read.rows), `1. the enemy ticked, the ally not (${JSON.stringify(read.rows)})`);
    const others = Object.fromEntries(Object.keys(read.rows).filter(n => !names.includes(n)).map(n => [n, false]));
    const answered = await ctx.asPlayer(CHOICE, { ticks: { ...others, "Guerrier": true, "Zombi": false }, ms: 1000 });
    ctx.log(`answer: ${JSON.stringify(answered.sent)}`);
    await pause(2500);
    const area = await areaNow(ctx, await first.region());
    ctx.expect((area?.picked?.join() === "Guerrier") && area?.spared?.includes("Zombi"), `2. the area keeps the player's choice (${JSON.stringify(area)})`);
    let s = await speeds(ctx, all);
    ctx.expect((s["Guerrier"].slowed === 1) && !s["Zombi"].slowed && !s["Magicien"].slowed, `2. the ally ticked is slowed, the enemy unticked is not (${JSON.stringify(s)})`);
    ctx.expect(!(await replays(ctx, since, all)).length, "2. no save at the cast");

    // 3.
    await ctx.startCombat([mage, ally, foe]);
    await pause(1000);
    const from = await ctx.lastMessageId();
    for ( let i = 0; i < 4; i++ ) { await ctx.nextTurn(); await pause(1800); }
    const ends = (await replays(ctx, from, all)).filter(r => r.event === "turnEnd").map(r => r.name);
    ctx.expect(ends.includes("Guerrier") && !ends.includes("Zombi"), `3. at the end of their turn, the ally ticked saves, the enemy unticked does not (${ends.join(", ")})`);
    await ctx.endCombat();
    await stage.clear();

    // 4.
    await ctx.engine("setting", { key: "combatWindowSeconds", value: 5 });
    await pause(1500);
    const second = await cast();
    ctx.expect((await ctx.asPlayer(CHOICE, { ticks: null, ms: 10000 })).open, "4. the window opens again");
    await pause(9000);
    ctx.expect(!(await ctx.asPlayer(CHOICE, { ticks: null, ms: 0 })).open, "4. the delay over, it is closed");
    s = await speeds(ctx, all);
    ctx.expect(!!(await areaNow(ctx, await second.region()))?.usage && (s["Zombi"].slowed === 1) && !s["Guerrier"].slowed, `4. no answer: the default choice (${JSON.stringify(s)})`);
  }
};
