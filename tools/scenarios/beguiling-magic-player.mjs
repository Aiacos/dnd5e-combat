/**
 * Beguiling Magic seen from a PLAYER's client (« claude player », opened by the bench: `players: true`), « Arène de test »: the Barde belongs
 * to the connected player, who casts Bane from its own client.
 *  1. the offer opens at the PLAYER, not at the GM; the Bandit answered there; the condition is asked there too; the GM sets it;
 *  2. no use left: the window at the player names the Bardic Inspiration it costs; accepted, the Inspiration is spent.
 * Puts back: ownership, and what the shared set-up lends.
 */
import { pause } from "../lib/faerun-f3.mjs";
import { script, MODULE_ID } from "../lib/faerun-f8.mjs";
import { glamourBard } from "../lib/beguiling-magic.mjs";

const PLAYER = "claude player";

/** On the player's page: the next engine window whose text matches `args.re`, answered by the button or the option that matches `args.button`. */
const ANSWER = `const re = new RegExp(args.re, "i"), button = new RegExp(args.button, "i");
  for ( const stop = Date.now() + 15000; Date.now() < stop; await new Promise(r => setTimeout(r, 200)) ) {
    const w = [...foundry.applications.instances.values()].find(a => a.rendered && (a.element?.tagName === "DIALOG") && re.test(a.element.textContent));
    if ( !w ) continue;
    await new Promise(r => setTimeout(r, args.after ?? 0));
    const buttons = [...w.element.querySelectorAll("button[data-action]")].map(b => ({ action: b.dataset.action, text: b.textContent.trim() }));
    const pick = buttons.find(b => button.test(b.text));
    // More than six answers: a dropdown and its "list" button.
    const select = w.element.querySelector("select");
    const option = pick ? null : [...(select?.options ?? [])].find(o => button.test(o.textContent.trim()));
    if ( option ) { select.value = option.value; select.dispatchEvent(new Event("change", { bubbles: true })); }
    const action = pick?.action ?? (option ? "list" : null);
    const text = w.element.textContent.replace(/\\s+/g, " ").trim();
    if ( action ) w.element.querySelector('button[data-action="' + action + '"]').click();
    return { text, buttons: buttons.map(b => b.text), clicked: pick?.text ?? option?.textContent.trim() ?? null };
  }
  return null;`;

export default {
  name: "Beguiling Magic, player side — the offer and the condition are asked of the bard's player",
  players: true,

  async run(ctx) {
    const s = await glamourBard(ctx);
    if ( !s ) return;
    const { bard, bandit } = s;
    const own = await script(ctx, `const a = game.actors.get(args.id); const u = game.users.getName(args.user);
      if ( !u ) return null;
      const before = a.ownership[u.id] ?? null;
      await a.update({ ownership: { [u.id]: 3 } });
      return { userId: u.id, before };`, { id: bard.actorId, user: PLAYER });
    if ( !ctx.expect(!!own, `the account « ${PLAYER} » exists`) ) return;
    ctx.restore(() => script(ctx, `const a = game.actors.get(args.id);
      await a.update(args.before === null ? { ["ownership.-=" + args.u]: null } : { ownership: { [args.u]: args.before } }); return true;`,
    { id: bard.actorId, u: own.userId, before: own.before }).catch(() => {}));
    const who = await ctx.asPlayer(`
      if ( canvas.scene?.id !== args.scene ) { await game.scenes.get(args.scene).view(); await new Promise(r => setTimeout(r, 4000)); }
      for ( let i = 0; (i < 40) && !(canvas.tokens.get(args.t)?.actor?.isOwner && canvas.tokens.get(args.t).actor.items.get(args.i)); i++ ) await new Promise(r => setTimeout(r, 250));
      return { gm: game.user.isGM, owner: !!canvas.tokens.get(args.t)?.actor?.isOwner };`, { scene: s.sceneId, t: bard.id, i: s.magic });
    if ( !ctx.expect(!who.gm && who.owner, `a player's client owning the Barde (${JSON.stringify(who)})`) ) return;

    /** The player casts Bane on the Bandit; both windows answered at its client; what the GM's client showed meanwhile. */
    const cast = async condition => {
      const known = new Set(((await ctx.call("list-dialogs", {})).windows ?? []).map(w => w.id));
      const start = Date.now() - 500;
      await ctx.asPlayer(`canvas.tokens.setTargets([args.b]);
        canvas.tokens.get(args.t).actor.items.get(args.i).system.activities.contents[0].use({ spell: { slot: "spell1" }, "${MODULE_ID}": { confirmed: true, autoReact: "none" } }, { configure: false }).catch(err => console.error(err));
        return true;`, { t: bard.id, b: bandit.id, i: s.spells.bane });
      const offering = ctx.asPlayer(ANSWER, { re: "right after|juste après", button: "^Bandit$", after: 6000 });
      await pause(1500);
      await s.settled(s.spells.bane, { after: start, ms: 6000 });   // the spell's own save first
      const atGm = ((await ctx.call("list-dialogs", { dialogsOnly: true })).windows ?? []).filter(w => !known.has(w.id)).map(w => w.title);
      await ctx.engine("rigD20", { face: 1, count: 1 });
      const offer = await offering;
      const choice = offer?.clicked ? await ctx.asPlayer(ANSWER, { re: "Beguil", button: condition }) : null;
      if ( choice ) await s.settled(s.magic, { after: start });
      await pause(3000);
      return { offer, choice, atGm };
    };

    await s.reset();
    let r = await cast("Fear");
    ctx.log(`1: ${JSON.stringify(r)}`);
    ctx.expect(!!r.offer?.clicked, "1. the offer opens at the player's client");
    ctx.expect(!r.atGm.length, `1. and not at the GM (${r.atGm.join(", ")})`);
    ctx.expect(!!r.choice?.clicked, "1. the condition is asked at the player's client");
    let set = (await s.conditions(bandit)).flatMap(c => c.statuses);
    ctx.expect((set.length === 1) && (set[0] === "frightened"), `1. the Bandit is Frightened, not Charmed (${set.join(", ")})`);
    ctx.expect((await s.spent()).magic === 1, "1. the use is spent");

    await s.reset({ used: 1, left: 1 });
    const before = await s.spent();
    r = await cast("Charm");
    ctx.log(`2: ${JSON.stringify(r)}`);
    ctx.expect(/Bardic Inspiration|Inspiration bardique/.test(r.offer?.text ?? ""), "2. no use left: the player's window names the Bardic Inspiration");
    set = (await s.conditions(bandit)).flatMap(c => c.statuses);
    ctx.expect((set.length === 1) && (set[0] === "charmed") && ((await s.spent()).inspiration === before.inspiration + 1), `2. accepted: Charmed (${set.join(", ")}), one Inspiration spent`);
  }
};
