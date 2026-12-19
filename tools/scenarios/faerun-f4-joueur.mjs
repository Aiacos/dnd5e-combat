/**
 * Heroes of Faerun F4, step 2, seen from a PLAYER's client (« claude player », opened by the bench: `players: true`), « Arène des sorts »:
 * Moon's Inspiration, Inspired Eclipse, offered by the brick `afterItem` (the Lanceur stands in for the bard, the Cible voisine is inspired).
 *  1. right after the die is given, the Eclipse question opens at the PLAYER who owns the bard, not at the GM while that player is connected;
 *  2. answered « No » at the player's client: nothing happens, the bard is not Invisible;
 *  3. answered « Yes » at the player's client: the activity is used on that client, and the GM places the Invisible effect from the player's answer
 *     (what the GM accepts of that answer is checked by the GM itself: core/items/after-item.mjs, `acceptedAnswer`): the bard is Invisible, the
 *     creature given the die is not;
 *  4. the GM's engine says each offer was settled once (« after <item>: 1 offer(s) asked »).
 * Not played: the aim of the teleport (a click on the player's canvas). Puts back: ownership, statuses, lent items.
 */
import { lend } from "../lib/arcana.mjs";
import { HOF, pause, hasHeroes } from "../lib/faerun-f3.mjs";
import { flushLog, offersSettled } from "../lib/faerun-f4.mjs";
import { ARENE_SORTS } from "../lib/stages.mjs";

const PLAYER = "claude player";
const CLASSES = "Compendium.dnd-players-handbook.classes.Item.";
const ASK = /Moon's Inspiration|Inspiration lunaire/i;

export default {
  name: "faerun F4 — player's client: the Eclipse question after a Bardic Inspiration die opens for the owner, who answers",
  scene: ARENE_SORTS.name,
  players: true,

  async run(ctx) {
    if ( !(await hasHeroes(ctx)) ) return;
    const { sceneId } = await ctx.scene();
    const bard = await ctx.token("Lanceur");
    const inspired = await ctx.token("Cible voisine");
    const script = async (code, args={}) => (await ctx.call("run-script", { waitMs: 15000, args, code }))?.result;
    const invisible = t => script(`return canvas.tokens.get(args.t).actor.statuses.has("invisible");`, { t: t.id });
    const clean = async () => { for ( const t of [bard, inspired] ) { await ctx.removeStatusEffects(t, "invisible").catch(() => {}); await ctx.removeEffectsNamed(t, /Invisible|Inspired/i).catch(() => {}); } };
    ctx.restore(clean);
    const { before: fixes0 } = await ctx.engine("setting", { key: "dataFixes", value: true });
    ctx.restore(() => ctx.engine("setting", { key: "dataFixes", value: fixes0 }));

    const die = (await lend(ctx, bard, `${CLASSES}phbbrdBardicInsp`, { system: { uses: { max: "4", spent: 0 } } })).itemId;
    await lend(ctx, bard, HOF("hofComMoonsInspi"));
    const own = await script(`const a = game.actors.get(args.id); const u = game.users.getName(args.user);
      if ( !u ) return { error: "no user" };
      const before = a.ownership[u.id] ?? null;
      await a.update({ ownership: { [u.id]: 3 } });
      return { userId: u.id, before };`, { id: bard.actorId, user: PLAYER });
    if ( !ctx.expect(!!own && !own.error, `the player account « ${PLAYER} » exists (${own?.error ?? "ok"})`) ) return;
    ctx.restore(() => script(`const a = game.actors.get(args.id);
      await a.update(args.before === null ? { ["ownership.-=" + args.u]: null } : { ownership: { [args.u]: args.before } }); return true;`,
    { id: bard.actorId, u: own.userId, before: own.before }).catch(() => {}));
    await pause(1000);

    // The ownership reaches the player's client a little after the GM's update: read it again until it shows (10 tries at most).
    const readWho = () => ctx.asPlayer(`
      const scene = game.scenes.get(args.scene);
      if ( canvas.scene?.id !== scene.id ) { await scene.view(); await new Promise(r => setTimeout(r, 4000)); }
      const actor = canvas.tokens.get(args.lead)?.actor;
      return { gm: game.user.isGM, activeGM: game.users.activeGM?.name ?? null, owner: !!actor?.isOwner, active: !!game.modules.get("dnd5e-combat")?.api?.active };`, { scene: sceneId, lead: bard.id });
    let who = await readWho();
    for ( let i = 0; (i < 10) && !who?.owner; i++ ) { await pause(1500); who = await readWho(); }
    if ( !ctx.expect(!who.gm && who.owner && who.activeGM && who.active, `a player client owning the bard, an active GM, the Core active (${JSON.stringify(who)})`) ) return;

    /** The die is given; the question is looked for at the player's client (answered there by `button`) and at the GM's. */
    const give = async button => {
      await clean();
      await flushLog(ctx);
      const used = ctx.use({ tokenId: bard.id, itemId: die, activityId: "dnd5eactivity000", targetTokenIds: [inspired.id], consume: false }).catch(err => ({ error: err.message }));
      let seen = null;
      let atGm = [];
      for ( const stop = Date.now() + 30000; Date.now() < stop && !seen; await pause(700) ) {
        atGm = atGm.concat((((await ctx.call("list-dialogs", { dialogsOnly: true }).catch(() => null))?.windows ?? []).map(w => w.title ?? "").filter(t => ASK.test(t))));
        seen = await ctx.asPlayer(`
          const w = [...foundry.applications.instances.values()].find(a => a.rendered && a.element?.tagName === "DIALOG" && ASK.test(a.element?.textContent ?? ""));
          if ( !w ) return null;
          const buttons = [...w.element.querySelectorAll("button")].map(b => ({ action: b.dataset.action ?? "", text: b.textContent.trim() }));
          const pick = buttons.find(b => new RegExp(args.button, "i").test(b.text));
          if ( pick ) w.element.querySelector('button[data-action="' + pick.action + '"]')?.click();
          return { title: w.title, app: w.constructor.name, buttons: buttons.map(b => b.text), clicked: pick?.text ?? null };`.replace("ASK.test", "/Moon's Inspiration|Inspiration lunaire/i.test"), { button });
      }
      await used;
      const settled = await offersSettled(ctx, /Bardic Inspiration|Inspiration bardique/i, { ms: 30000 });
      await pause(2500);
      return { seen, atGm, settled };
    };

    let r = await give("^(No|Non)$");
    ctx.log(`« No »: ${JSON.stringify(r)}`);
    ctx.expect(!!r.seen, "the Eclipse question opens at the player's client");
    ctx.expect(!r.atGm.length, `not at the GM while the player is connected${r.atGm.length ? ` (« ${r.atGm[0]} »)` : ""}`);
    ctx.expect(!!r.seen?.clicked && r.settled === 1, `answered « No » at the player's client: the offer is settled once (${r.settled})`);
    ctx.expect(!(await invisible(bard)) && !(await invisible(inspired)), "« No »: nobody is Invisible");

    r = await give("^(Yes|Oui)$");
    ctx.log(`« Yes »: ${JSON.stringify(r)}`);
    ctx.expect(!!r.seen?.clicked && r.settled === 1 && !r.atGm.length, `answered « Yes » at the player's client: the offer is settled once, never at the GM (${r.settled})`);
    ctx.expect(await invisible(bard), "« Yes »: the bard is Invisible (the effect placed by the GM from the player's answer)");
    ctx.expect(!(await invisible(inspired)), "the creature given the die is not Invisible");
    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
