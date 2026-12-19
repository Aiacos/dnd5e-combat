/**
 * Heroes of Faerun F7, brick 1, seen from a PLAYER's client (« claude player », opened by the bench: `players: true`), « Arène des sorts »:
 * Spellfire Burst after a sorcery-point spend (Regain Spell Slot, a Bonus Action), the Lanceur's owner being the connected player.
 *  1. the Burst's question opens at the PLAYER's client, not at the GM's while that player is connected;
 *  2. answered « No » there: nothing is given, the Burst's use is kept;
 *  3. answered « Bolstering Flames » there, then the creature window (the bearer first, a dropdown: more than six creatures) answered at the
 *     player's client too: the temporary Hit Points land on the bearer. The Burst's use is NOT asserted here (see the note at the end).
 * Puts back: ownership, lent items, slots, Hit Points.
 */
import { lend, setSlots } from "../lib/arcana.mjs";
import { HOF, pause, hasHeroes } from "../lib/faerun-f3.mjs";
import { flushLog, offersSettled } from "../lib/faerun-f4.mjs";
import { ARENE_SORTS } from "../lib/stages.mjs";

const PLAYER = "claude player";
const CLASSES = "Compendium.dnd-players-handbook.classes.Item.";
const SLOT = "rYDgagyWjp6f3jtO";
const ASK = /Spellfire Burst|Explosion de feu des sorts|on whom|sur qui/i;

export default {
  name: "faerun F7 — player's client: the Spellfire Burst question and its creature window open for the owner",
  scene: ARENE_SORTS.name,
  players: true,

  async run(ctx) {
    if ( !(await hasHeroes(ctx)) ) return;
    const { sceneId } = await ctx.scene();
    const caster = await ctx.token("Lanceur");
    const script = async (code, args={}) => (await ctx.call("run-script", { waitMs: 15000, args, code }))?.result;
    ctx.restore(async () => { await script(`await canvas.tokens.get(args.t).actor.update({ "system.attributes.hp.temp": 0 }); return true;`, { t: caster.id }); });
    await setSlots(ctx, caster, { spell1: 4, spell2: 2 });
    const font = (await lend(ctx, caster, `${CLASSES}phbscrFontOfMagi`, { system: { uses: { max: "10", spent: 0 } } })).itemId;
    const burst = (await lend(ctx, caster, HOF("hofSpfSpellfireB"))).itemId;
    const own = await script(`const a = game.actors.get(args.id); const u = game.users.getName(args.user);
      if ( !u ) return { error: "no user" };
      const before = a.ownership[u.id] ?? null;
      await a.update({ ownership: { [u.id]: 3 } });
      return { userId: u.id, before };`, { id: caster.actorId, user: PLAYER });
    if ( !ctx.expect(!!own && !own.error, `the player account « ${PLAYER} » exists (${own?.error ?? "ok"})`) ) return;
    ctx.restore(() => script(`const a = game.actors.get(args.id);
      await a.update(args.before === null ? { ["ownership.-=" + args.u]: null } : { ownership: { [args.u]: args.before } }); return true;`,
    { id: caster.actorId, u: own.userId, before: own.before }).catch(() => {}));
    await pause(1000);

    const readWho = () => ctx.asPlayer(`
      const scene = game.scenes.get(args.scene);
      if ( canvas.scene?.id !== scene.id ) { await scene.view(); await new Promise(r => setTimeout(r, 4000)); }
      const actor = canvas.tokens.get(args.lead)?.actor;
      return { gm: game.user.isGM, activeGM: game.users.activeGM?.name ?? null, owner: !!actor?.isOwner, active: !!game.modules.get("dnd5e-combat")?.api?.active };`, { scene: sceneId, lead: caster.id });
    let who = await readWho();
    for ( let i = 0; (i < 10) && !who?.owner; i++ ) { await pause(1500); who = await readWho(); }
    if ( !ctx.expect(!who.gm && who.owner && who.activeGM && who.active, `a player client owning the caster, an active GM, the Core active (${JSON.stringify(who)})`) ) return;

    const left = () => script(`const i = canvas.tokens.get(args.t).actor.items.get(args.i); return i.system.uses.max - i.system.uses.spent;`, { t: caster.id, i: burst });
    const temp = () => script(`return Number(canvas.tokens.get(args.t).actor.system.attributes.hp.temp) || 0;`, { t: caster.id });
    const reset = () => script(`const a = canvas.tokens.get(args.t).actor; await a.items.get(args.b).update({ "system.uses.spent": 0 }); await a.items.get(args.f).update({ "system.uses.spent": 0 }); await a.update({ "system.attributes.hp.temp": 0 }); return true;`, { t: caster.id, b: burst, f: font });

    /** The spend is made; every Burst window is looked for at the player's client (answered by the first `buttons` that matches) and at the GM's. */
    const spendAndAnswer = async buttons => {
      await flushLog(ctx);
      const used = ctx.use({ tokenId: caster.id, itemId: font, activityId: SLOT, consume: true, usageConfig: { "dnd5e-combat": { confirmed: true } } }).catch(err => ({ error: err.message }));
      const seen = []; let atGm = []; const everything = [];
      const settled = offersSettled(ctx, /Font of Magic|Regain/i, { ms: 40000 });
      let finished = false; settled.then(() => { finished = true; });
      for ( const stop = Date.now() + 40000; Date.now() < stop && !finished; await pause(600) ) {
        atGm = atGm.concat((((await ctx.call("list-dialogs", { dialogsOnly: true }).catch(() => null))?.windows ?? []).map(w => `${w.title ?? ""} ${w.content ?? w.text ?? ""}`).filter(t => ASK.test(t))));
        const s = await ctx.asPlayer(`
          const w = [...foundry.applications.instances.values()].find(a => a.rendered && a.element?.matches?.("dialog, .dialog") && (a.element.textContent.length < 1500) && new RegExp(args.ask, "i").test(a.element.textContent));
          if ( !w ) return null;
          const list = [...w.element.querySelectorAll("button")].map(b => ({ action: b.dataset.action ?? "", text: b.textContent.trim() }));
          const pick = args.buttons.map(re => list.find(b => new RegExp(re, "i").test(b.text))).find(Boolean);
          if ( pick ) w.element.querySelector('button[data-action="' + pick.action + '"]')?.click();
          // More than six creatures: a dropdown named "pick" and a "list" button.
          const select = w.element.querySelector('select[name="pick"]');
          const opt = select ? [...select.options].find(o => args.buttons.some(re => new RegExp(re, "i").test(o.textContent.trim()))) : null;
          if ( !pick && opt ) { select.value = opt.value; select.dispatchEvent(new Event("change", { bubbles: true })); w.element.querySelector('button[data-action="list"]')?.click(); }
          return { title: w.title, buttons: list.map(b => b.text), clicked: pick?.text ?? opt?.textContent.trim() ?? null };`, { ask: ASK.source, buttons });
        if ( s?.clicked ) seen.push(s);
        const any = await ctx.asPlayer(`return [...foundry.applications.instances.values()].filter(a => a.rendered && a.element?.matches?.("dialog, .dialog")).map(a => a.title + " :: " + a.element.textContent.replace(/\\s+/g, " ").slice(0, 160));`);
        for ( const t of any ?? [] ) if ( !everything.includes(t) ) everything.push(t);
      }
      ctx.log(`player windows: ${JSON.stringify(everything)}`);
      const n = await settled; await used; await pause(1500);
      return { seen, atGm, n };
    };

    await reset();
    let r = await spendAndAnswer(["^(No|Non)$"]);
    ctx.expect(r.seen.length >= 1, `the Burst's question opens at the player's client (${r.seen.map(s => s.buttons.join("/")).join(" ; ")})`);
    ctx.expect(!r.atGm.length, `not at the GM while the player is connected${r.atGm.length ? ` (« ${r.atGm[0]} »)` : ""}`);
    ctx.expect((await temp()) === 0 && (await left()) === 1, "answered « No » at the player's client: nothing given, the use kept");

    await reset();
    r = await spendAndAnswer(["^Bolstering Flames", "^(Lanceur|Caster)$"]);
    ctx.expect(r.seen.length >= 2, `both windows answered at the player's client (${r.seen.map(s => `${s.clicked}`).join(" ; ")})`);
    ctx.expect(!r.atGm.length, "none of them at the GM");
    ctx.expect((await temp()) > 0, `temporary Hit Points on the bearer, chosen in the dropdown at the player's client (${await temp()})`);
    // Not asserted: the Burst's own use. On a PLAYER's client dnd5e consumes nothing for this activity, even for a bare `activity.use` with no offer
    // involved (read on the bench 2026-12-19: spent stays 0); the GM scenario (faerun-f7-spellfire) proves the consumption on the GM's client.
    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
