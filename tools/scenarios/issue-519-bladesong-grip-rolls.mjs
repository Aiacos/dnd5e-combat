/**
 * Review of #519 / PR #521: Bladesong and the grip of a Versatile weapon, with real attack rolls (premium module `dnd-heroes-faerun`),
 * « Arène des sorts », the Lanceur (Wizard 7, Bladesong lent, a Versatile test staff alone in hand), next to « Ennemi au contact ».
 *  1. No song: two hands (dnd5e remembers « twoHanded » from this roll).
 *  2. The song on: a plain attack is one-handed although dnd5e remembers two hands, the song stays; same on the next one.
 *  3. Two hands asked for in the use configuration (as a neighbour or a menu does): two-handed, the song ends.
 *  4. dnd5e's attack window (« Rolls without dialog » off), left as it opens: one-handed, the song stays.
 *  5. dnd5e's attack window, the player picks two hands there: two-handed, the song ends.
 *  6. Player side (`players: true`): from « claude player », owner of the Lanceur, a plain attack is one-handed and the song stays;
 *     two hands asked for ends it; two hands picked in the player's own attack window ends it too.
 * Restores: lent items, class level, effects, settings, ownership, the enemy's HP.
 */
import { lend } from "../lib/arcana.mjs";
import { HOF, pause, hasHeroes } from "../lib/faerun-f3.mjs";
import { ARENE_SORTS } from "../lib/stages.mjs";

const INVOKE = "ZRx69wF5iJCuT7TG";
const SONG = `a => a.appliedEffects.some(e => e.flags?.["dnd-heroes-faerun"]?.bladesong && !e.disabled)`;

export default {
  name: "#519 — Bladesong and a Versatile weapon with real attack rolls, GM and player clients",
  scene: ARENE_SORTS.name,
  players: true,

  async run(ctx) {
    if ( !(await hasHeroes(ctx)) ) return;
    const lead = await ctx.token("Lanceur");
    const foe = await ctx.token("Ennemi au contact");
    const page = async (code, args={}) => (await ctx.call("run-script", { code, args, waitMs: 30000 }))?.result;
    const setting = async (key, value) => { const r = await ctx.engine("setting", { key, value }); ctx.restore(() => ctx.engine("setting", { key, value: r.before })); };
    await setting("refusalMode", "strict");
    await setting("dataFixes", true);
    await setting("quickRolls", true);
    const foeHp = await ctx.hp(foe);
    await ctx.setHp(foe, 300).catch(() => {});
    ctx.restore(() => ctx.setHp(foe, foeHp).catch(() => {}));

    const cls = await page(`const a = canvas.tokens.get(args.t).actor; const [c] = await a.createEmbeddedDocuments("Item", [{ name: "Wizard", type: "class", system: { identifier: "wizard", levels: 7 } }]); return c.id;`, { t: lead.id });
    ctx.restore(() => page(`await canvas.tokens.get(args.t).actor.items.get(args.c)?.delete(); return true;`, { t: lead.id, c: cls }));
    const song = (await lend(ctx, lead, HOF("hofBldBladesong0"))).itemId;
    await ctx.freeHands(lead);
    const staff = await page(`const a = canvas.tokens.get(args.t).actor; const act = foundry.utils.randomID();
      const [w] = await a.createEmbeddedDocuments("Item", [{ name: "Test Staff 519", type: "weapon", system: { type: { value: "simpleM" }, proficient: 1, equipped: true, properties: ["ver"],
        damage: { base: { number: 1, denomination: 6, types: ["bludgeoning"] }, versatile: { number: 1, denomination: 8, types: ["bludgeoning"] } },
        activities: { [act]: { _id: act, type: "attack", attack: { type: { value: "melee", classification: "weapon" } }, damage: { includeBase: true } } } } }]); return w.id;`, { t: lead.id });
    ctx.restore(() => page(`await canvas.tokens.get(args.t).actor.items.get(args.w)?.delete(); return true;`, { t: lead.id, w: staff }));
    ctx.restore(() => page(`const a = canvas.tokens.get(args.t).actor; const ids = a.effects.filter(e => e.flags?.["dnd-heroes-faerun"]?.bladesong).map(e => e.id);
      if ( ids.length ) await a.deleteEmbeddedDocuments("ActiveEffect", ids); return true;`, { t: lead.id }));
    await pause(1500);

    const singing = () => page(`return (${SONG})(canvas.tokens.get(args.t).actor);`, { t: lead.id });
    const sing = async () => {
      if ( await singing() ) return true;
      await ctx.use({ tokenId: lead.id, itemId: song, activityId: INVOKE, consume: false }).catch(err => ({ error: err.message }));
      await pause(3500);
      return ctx.expect(await singing(), "Bladesong is on");
    };
    /** The last attack message of the Lanceur since `since`: the mode rolled, the song, the damage formulas. */
    const read = since => page(`const a = canvas.tokens.get(args.t).actor; const ms = game.messages.contents.filter(m => (m.timestamp >= args.since) && (m.speaker?.token === args.t));
      const atk = ms.filter(m => m.type === "attack").at(-1);
      return { mode: atk?.rolls?.[0]?.options?.attackMode ?? null, author: atk?.author?.name ?? null, attack: atk?.rolls?.[0]?.formula ?? null,
        damage: ms.flatMap(m => m.rolls.filter(r => r.constructor?.name === "DamageRoll").map(r => r.formula)), song: (${SONG})(a),
        remembered: Object.values(a.items.get(args.w)?.getFlag("dnd5e", "last") ?? {})[0]?.attackMode ?? null };`, { t: lead.id, w: staff, since });
    const attack = async (label, usageConfig=undefined) => {
      const since = Date.now();
      await ctx.use({ tokenId: lead.id, itemId: staff, activityType: "attack", targetTokenIds: [foe.id], ...(usageConfig ? { usageConfig } : {}) });
      await pause(5000);
      const r = await read(since);
      ctx.log(`${label}: ${JSON.stringify(r)}`);
      return r ?? {};
    };

    // 1. No song.
    const plain = await attack("1. no song");
    ctx.expect(plain.mode === "twoHanded", `1. no song: two hands (${plain.mode})`);
    ctx.expect(plain.remembered === "twoHanded", `1. dnd5e remembers two hands (${plain.remembered})`);

    // 2. The song on.
    if ( !(await sing()) ) return;
    const first = await attack("2. song on, plain attack");
    ctx.expect(first.mode === "oneHanded", `2. song on: one hand although two were remembered (${first.mode})`);
    ctx.expect(first.song === true, "2. the song is still on after the attack");
    const second = await attack("2. song on, second attack");
    ctx.expect(second.mode === "oneHanded" && second.song === true, `2. second attack: one hand, the song on (${second.mode}, ${second.song})`);

    // 3. Two hands asked for in the use configuration.
    const asked = await attack("3. two hands asked for", { "dnd5e-combat": { attackMode: "twoHanded" } });
    ctx.expect(asked.mode === "twoHanded", `3. the asked-for grip is obeyed (${asked.mode})`);
    ctx.expect(asked.song === false, "3. two hands asked for: the song ends");

    // 4 and 5. dnd5e's attack window.
    await setting("quickRolls", false);
    const windowRoll = async (label, pick) => {
      const since = Date.now();
      const seen = await page(`const pause = ms => new Promise(r => setTimeout(r, ms));
        const token = canvas.tokens.get(args.t); token.control({ releaseOthers: true });
        canvas.tokens.get(args.foe).setTarget(true, { releaseOthers: true });
        const activity = token.actor.items.get(args.w).system.activities.find(a => a.type === "attack");
        const done = activity.rollAttack({ "dnd5e-combat": { confirmed: true } }, { configure: true });
        let opened = null;
        const windows = () => [...document.querySelectorAll(".application.roll-configuration")];
        for ( let i = 0; (i < 60) && !opened; i++ ) { await pause(250); opened = windows().find(e => e.querySelector('[name="attackMode"]') && !e.querySelector('button[data-action="critical"]')); }
        if ( !opened ) { await done.catch(() => null); return { window: false }; }
        await pause(500);
        const select = opened.querySelector('[name="attackMode"]');
        const preselected = select.value;
        if ( args.pick ) { select.value = args.pick; select.dispatchEvent(new Event("change", { bubbles: true })); await pause(1200); }
        const after = opened.querySelector('[name="attackMode"]')?.value ?? null;
        opened.querySelector('button[data-action="normal"]')?.click();
        await Promise.race([done, pause(10000)]);
        for ( let i = 0; i < 16; i++ ) {
          await pause(250);
          const damage = windows().find(e => e.querySelector('button[data-action="critical"]'));
          if ( damage ) { damage.querySelector('button[data-action="normal"]')?.click(); break; }
        }
        return { window: true, preselected, chosen: after };`, { t: lead.id, w: staff, foe: foe.id, pick });
      await pause(3000);
      const r = await read(since);
      ctx.log(`${label}: ${JSON.stringify({ ...seen, ...r })}`);
      return { ...seen, ...r };
    };
    if ( !(await sing()) ) return;
    const kept = await windowRoll("4. window, left as it opens", null);
    ctx.expect(kept.window, "4. dnd5e's attack window opens");
    ctx.expect(kept.preselected === "oneHanded" && kept.mode === "oneHanded", `4. the window opens on one hand (${kept.preselected}, ${kept.mode})`);
    ctx.expect(kept.song === true, "4. the song stays");
    ctx.expect(kept.damage.every(f => f.startsWith("1d6")), `4. damage, when it hits: the one-handed die (${kept.damage.join(", ")})`);

    if ( !(await sing()) ) return;
    const picked = await windowRoll("5. window, two hands picked", "twoHanded");
    ctx.expect(picked.mode === "twoHanded", `5. the grip picked in the window is rolled (${picked.mode})`);
    ctx.expect(picked.song === false, "5. two hands picked in the window: the song ends");
    ctx.expect(picked.damage.every(f => f.startsWith("1d8")), `5. damage, when it hits: the two-handed die (${picked.damage.join(", ")})`);
    await setting("quickRolls", true);

    // 6. Player side.
    await page(`const a = canvas.tokens.get(args.t).actor; const ids = a.effects.filter(e => e.flags?.["dnd-heroes-faerun"]?.bladesong).map(e => e.id);
      if ( ids.length ) await a.deleteEmbeddedDocuments("ActiveEffect", ids); return true;`, { t: lead.id });
    await pause(1500);
    const own = await page(`const token = canvas.tokens.get(args.t).document; const a = game.actors.get(token.actorId); const u = game.users.getName("claude player");
      if ( !u || !a ) return null;
      const before = a.ownership[u.id] ?? null;
      await a.update({ ownership: { [u.id]: 3 } });
      return { u: u.id, actor: a.id, before, scene: canvas.scene.id };`, { t: lead.id });
    if ( !ctx.expect(!!own, "6. the player's account exists") ) return;
    ctx.restore(() => page(`await game.actors.get(args.actor).update(args.before === null ? { ["ownership.-=" + args.u]: null } : { ownership: { [args.u]: args.before } }); return true;`, own));
    if ( !(await sing()) ) return;
    const who = await ctx.asPlayer(`
      if ( canvas.scene?.id !== args.scene ) { await game.scenes.get(args.scene).view(); await new Promise(r => setTimeout(r, 4000)); }
      for ( let i = 0; (i < 40) && !(canvas.tokens.get(args.t)?.actor?.isOwner && canvas.tokens.get(args.t).actor.items.get(args.w)); i++ ) await new Promise(r => setTimeout(r, 250));
      return { gm: game.user.isGM, owner: !!canvas.tokens.get(args.t)?.actor?.isOwner };`, { scene: own.scene, t: lead.id, w: staff });
    if ( !ctx.expect(!who.gm && who.owner, `6. a player's client owning the Lanceur (${JSON.stringify(who)})`) ) return;
    const playerAttack = async (label, ours) => {
      const since = Date.now();
      await ctx.asPlayer(`const token = canvas.tokens.get(args.t); token.control({ releaseOthers: true });
        canvas.tokens.get(args.foe).setTarget(true, { releaseOthers: true });
        const activity = token.actor.items.get(args.w).system.activities.find(a => a.type === "attack");
        await activity.use({ "dnd5e-combat": { confirmed: true, autoReact: "none", ...args.ours } }, { configure: false });
        return true;`, { t: lead.id, w: staff, foe: foe.id, ours });
      await pause(6000);
      const r = await read(since);
      ctx.log(`${label}: ${JSON.stringify(r)}`);
      return r ?? {};
    };
    const byPlayer = await playerAttack("6. player, plain attack", {});
    ctx.expect(byPlayer.author === "claude player", `6. the roll is the player's (${byPlayer.author})`);
    ctx.expect(byPlayer.mode === "oneHanded" && byPlayer.song === true, `6. player: one hand, the song stays (${byPlayer.mode}, ${byPlayer.song})`);
    ctx.expect(byPlayer.damage.every(f => f.startsWith("1d6")), `6. player damage, when it hits: the one-handed die only (${byPlayer.damage.join(", ")})`);
    const byPlayerTwo = await playerAttack("6. player, two hands asked for", { attackMode: "twoHanded" });
    ctx.expect(byPlayerTwo.mode === "twoHanded" && byPlayerTwo.song === false, `6. player: two hands ends the song (${byPlayerTwo.mode}, ${byPlayerTwo.song})`);
    // 7. The player's own attack window.
    if ( !(await sing()) ) return;
    const since = Date.now();
    const seen = await ctx.asPlayer(`const pause = ms => new Promise(r => setTimeout(r, ms));
      const before = game.settings.get("dnd5e-combat", "quickRolls");
      await game.settings.set("dnd5e-combat", "quickRolls", false);
      try {
        const token = canvas.tokens.get(args.t); token.control({ releaseOthers: true });
        canvas.tokens.get(args.foe).setTarget(true, { releaseOthers: true });
        const activity = token.actor.items.get(args.w).system.activities.find(a => a.type === "attack");
        const done = activity.rollAttack({ "dnd5e-combat": { confirmed: true } }, { configure: true });
        let opened = null;
        for ( let i = 0; (i < 60) && !opened; i++ ) { await pause(250); opened = [...document.querySelectorAll(".application.roll-configuration")].find(e => e.querySelector('[name="attackMode"]') && !e.querySelector('button[data-action="critical"]')); }
        if ( !opened ) return { window: false };
        await pause(500);
        const select = opened.querySelector('[name="attackMode"]');
        const preselected = select.value;
        select.value = "twoHanded"; select.dispatchEvent(new Event("change", { bubbles: true })); await pause(1200);
        opened.querySelector('button[data-action="normal"]')?.click();
        await Promise.race([done, pause(10000)]);
        return { window: true, preselected };
      } finally { await game.settings.set("dnd5e-combat", "quickRolls", before); }`, { t: lead.id, w: staff, foe: foe.id });
    await pause(5000);
    const own2 = { ...seen, ...(await read(since)) };
    ctx.log(`7. player, two hands picked in the window: ${JSON.stringify(own2)}`);
    ctx.expect(own2.window && own2.preselected === "oneHanded", `7. the player's window opens on one hand (${own2.window}, ${own2.preselected})`);
    ctx.expect(own2.mode === "twoHanded" && own2.song === false, `7. two hands picked by the player: the song ends (${own2.mode}, ${own2.song})`);
    await ctx.asPlayer(`for ( const t of Array.from(game.user.targets) ) t.setTarget(false, { releaseOthers: false }); canvas.tokens?.releaseAll(); return true;`, {});

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(x => x.message ?? x.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
