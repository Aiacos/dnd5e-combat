/**
 * #519: Bladesong ends on the grip rolled, not on the one dnd5e's attack window opens on (premium module `dnd-heroes-faerun`),
 * « Arène des sorts », the Lanceur (Wizard 7, Bladesong lent, a Versatile test staff alone in hand), « Ennemi au contact » targeted.
 *  A. The window opens on two hands (asked for), the player picks one hand: one-handed rolled, the song stays.
 *  B. The window opens on two hands, closed without attacking: no attack, the song stays.
 *  C. Dueling style (the window opens on one hand), the player picks two hands: two-handed rolled, the song ends.
 * The plain pick of two hands, without Dueling, is in issue-519-bladesong-grip-rolls (step 5).
 * Restores: lent items, class level, effects, settings, the enemy's HP.
 */
import { lend } from "../lib/arcana.mjs";
import { HOF, pause, hasHeroes } from "../lib/faerun-f3.mjs";
import { ARENE_SORTS } from "../lib/stages.mjs";

const INVOKE = "ZRx69wF5iJCuT7TG";
const SONG = `a => a.appliedEffects.some(e => e.flags?.["dnd-heroes-faerun"]?.bladesong && !e.disabled)`;

export default {
  name: "#519 — Bladesong ends on the grip rolled in dnd5e's attack window",
  scene: ARENE_SORTS.name,

  async run(ctx) {
    if ( !(await hasHeroes(ctx)) ) return;
    const lead = await ctx.token("Lanceur");
    const foe = await ctx.token("Ennemi au contact");
    const page = async (code, args={}) => (await ctx.call("run-script", { code, args, waitMs: 30000 }))?.result;
    const setting = async (key, value) => { const r = await ctx.engine("setting", { key, value }); ctx.restore(() => ctx.engine("setting", { key, value: r.before })); };
    await setting("dataFixes", true);
    await setting("autoRollAttackNpc", false);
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
    const endSong = () => page(`const a = canvas.tokens.get(args.t).actor; const ids = a.effects.filter(e => e.flags?.["dnd-heroes-faerun"]?.bladesong).map(e => e.id);
      if ( ids.length ) await a.deleteEmbeddedDocuments("ActiveEffect", ids); return true;`, { t: lead.id });
    ctx.restore(endSong);
    await pause(1500);

    const singing = () => page(`return (${SONG})(canvas.tokens.get(args.t).actor);`, { t: lead.id });
    const sing = async () => {
      if ( await singing() ) return true;
      await ctx.use({ tokenId: lead.id, itemId: song, activityId: INVOKE, consume: false }).catch(err => ({ error: err.message }));
      await pause(3500);
      return ctx.expect(await singing(), "Bladesong is on");
    };

    /**
     * Opens dnd5e's attack window (`asked`: the grip it opens on, as a choice already made), picks `pick` in it, then rolls, or closes
     * it (`close`). Answers the damage window if one follows.
     */
    const windowRoll = async (label, { asked=null, pick=null, close=false }) => {
      if ( !(await sing()) ) return {};
      const since = Date.now();
      const seen = await page(`const pause = ms => new Promise(r => setTimeout(r, ms));
        const token = canvas.tokens.get(args.t); token.control({ releaseOthers: true });
        canvas.tokens.get(args.foe).setTarget(true, { releaseOthers: true });
        const windows = () => [...document.querySelectorAll(".application.roll-configuration")];
        const attackWindow = () => windows().find(e => e.querySelector('[name="attackMode"]') && e.querySelector('[name="roll.0.situational"], [data-action="advantage"]'));
        const activity = token.actor.items.get(args.w).system.activities.find(a => a.type === "attack");
        const done = activity.rollAttack({ ...(args.asked ? { attackMode: args.asked } : {}),
          "dnd5e-combat": { confirmed: true, modeChosen: !!args.asked } }, { configure: true });
        let opened = null;
        for ( let i = 0; (i < 60) && !opened; i++ ) { await pause(250); opened = attackWindow() ?? null; }
        if ( !opened ) return { window: false };
        await pause(500);
        const select = () => opened.querySelector('[name="attackMode"]');
        const preselected = select().value;
        if ( args.pick ) { select().value = args.pick; select().dispatchEvent(new Event("change", { bubbles: true })); await pause(1200); }
        const chosen = select()?.value ?? null;
        if ( args.close ) opened.querySelector('[data-action="close"]')?.click();
        else opened.querySelector('button[data-action="normal"]')?.click();
        await Promise.race([done, pause(10000)]);
        for ( let i = 0; (i < 16) && !args.close; i++ ) {
          await pause(250);
          const damage = windows().find(e => e.querySelector('button[data-action="critical"]'));
          if ( damage ) { damage.querySelector('button[data-action="normal"]')?.click(); break; }
        }
        return { window: true, preselected, chosen };`, { t: lead.id, w: staff, foe: foe.id, asked, pick, close });
      await pause(3000);
      const r = await page(`const a = canvas.tokens.get(args.t).actor;
        const atk = game.messages.contents.filter(m => (m.timestamp >= args.since) && (m.type === "attack")).at(-1);
        return { mode: atk?.rolls?.[0]?.options?.attackMode ?? null, song: (${SONG})(a) };`, { t: lead.id, since });
      ctx.log(`${label}: ${JSON.stringify({ ...seen, ...r })}`);
      return { ...seen, ...r };
    };

    const a = await windowRoll("A. opened on two hands, one hand picked", { asked: "twoHanded", pick: "oneHanded" });
    ctx.expect(a.preselected === "twoHanded", `A. the window opens on two hands (${a.preselected})`);
    ctx.expect(a.mode === "oneHanded" && a.song === true, `A. one hand rolled, the song stays (${a.mode}, ${a.song})`);
    const b = await windowRoll("B. opened on two hands, closed", { asked: "twoHanded", close: true });
    ctx.expect(b.window === true && b.mode === null && b.song === true, `B. window closed: no attack, the song stays (${b.window}, ${b.mode}, ${b.song})`);
    await endSong(); await pause(1500);
    const duel = await page(`const [f] = await canvas.tokens.get(args.t).actor.createEmbeddedDocuments("Item", [{ name: "Test Dueling", type: "feat", system: { identifier: "dueling" } }]); return f.id;`, { t: lead.id });
    ctx.restore(() => page(`await canvas.tokens.get(args.t).actor.items.get(args.f)?.delete(); return true;`, { t: lead.id, f: duel }));
    const c = await windowRoll("C. Dueling style, two hands picked", { pick: "twoHanded" });
    ctx.expect(c.preselected === "oneHanded", `C. the window opens on one hand (${c.preselected})`);
    ctx.expect(c.mode === "twoHanded" && c.song === false, `C. two hands rolled, the song ends (${c.mode}, ${c.song})`);
    await page(`for ( const t of Array.from(game.user.targets) ) t.setTarget(false, { releaseOthers: false }); canvas.tokens?.releaseAll(); return true;`);

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(x => x.message ?? x.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
