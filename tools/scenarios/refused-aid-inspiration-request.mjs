/**
 * The other doors of a help whose cast does not happen (spec ROL-156): Bardic Inspiration, and a roll requested by the GM.
 * Out of combat, on a temporary scene, from a real player's client.
 *  1. PLAYER, dnd5e's check window, a bard's Bardic Inspiration (Player's Handbook), the bard played by the GM: accepted, then the use is
 *     vetoed on the GM's client (a `dnd5e.preUseActivity` hook, as another module may do): refused, no Inspired effect, no use spent.
 *     Opposite, no veto: granted, the effect is there, one use spent.
 *  2. The GM requests a Perception check; the PLAYER asks for their own Guidance, inside antimagic and cancelled: refused, no 1d4. Opposite,
 *     no antimagic: granted, the 1d4 in the roll. Played through Combat UI's roll window when that module is there, then as any
 *     neighbour that takes `dnd5e-combat.groupRollPrompt` does (`askAid`, then `roll`).
 * Test actors, scene, cards, settings and Combat UI's client setting are put back.
 */
import { CORE, CHECK, NEW_SCENE, gmSide } from "../lib/aid-cast.mjs";

const pause = ms => new Promise(r => setTimeout(r, ms));

/** Player: waits for the requested roll in the background; asks for the first Guidance, answers the engine's window, rolls. */
const LISTEN = `
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const until = async (test, ms) => { for ( const end = Date.now() + ms; !test() && (Date.now() < end); ) await wait(50); return !!test(); };
  const job = window.__dasAidJob = { done: false, legality: 0 }, seen = new Set();
  const watch = setInterval(() => { for ( const [id, app] of foundry.applications.instances ) {
    const button = seen.has(id) ? null : app.element?.querySelector('button[data-action="go"]') && app.element.querySelector('button[data-action="cancel"]');
    if ( button ) { seen.add(id); job.legality++; button.click(); }
  } }, 150);
  const throughUi = async () => {
    const box = () => document.querySelector(".ddu-roll"), aid = () => box()?.querySelector("[data-aid]");
    if ( !(await until(() => aid() && !aid().dataset.status, 20000)) ) return { error: "no aid in Combat UI's roll window" };
    aid().click();
    const since = Date.now();
    await until(() => ["granted", "refused"].includes(aid()?.dataset.status), 25000);
    const status = aid()?.dataset.status, waited = Date.now() - since;
    await wait(300);
    box().querySelector('button[data-act="roll"]').click();
    // Its result stays on screen until it is closed.
    const close = () => box()?.querySelector('button[data-act="cancel"]');
    await until(() => box()?.querySelector(".ddu-roll__dice.result") && close(), 15000);
    close()?.click();
    return { status, waited };
  };
  const throughHook = () => new Promise(resolve => {
    const timer = setTimeout(() => resolve({ error: "no request received" }), 20000);
    window.__dasAidHook = Hooks.once("${CORE}.groupRollPrompt", prompt => { clearTimeout(timer); prompt.result = (async () => {
      const aid = prompt.aids.find(a => a.kind === "guidance"), since = Date.now();
      const status = aid ? ((await prompt.askAid(aid)) ? "granted" : "refused") : null;
      const waited = Date.now() - since;
      await prompt.roll({});
      resolve({ status, waited });
    })(); });
  });
  (args.ui ? throughUi() : throughHook()).then(v => Object.assign(job, v), e => { job.error = e.message; })
    .finally(() => { clearInterval(watch); job.done = true; });
  return true;`;

export default {
  name: "a help whose cast is cancelled: Bardic Inspiration in the check window, Guidance on a roll requested by the GM (spec ROL-156)",
  players: true,

  async run(ctx) {
    const s = {}, show = v => JSON.stringify(v);
    const { gm, answerWindows, windowsAnswered, put, fixSettings, cleanUp } = gmSide(ctx, s);
    await fixSettings([["refusalMode", "window"], ["heroicInspiration", "off"], ["groupRollSeconds", 60]]);
    Object.assign(s, await gm(`
      const owner = game.users.find(u => u.active && !u.isGM);
      const pack = game.packs.get("dnd-players-handbook.classes");
      const entry = pack && (await pack.getIndex()).find(e => [e.name, e.originalName].includes("Bardic Inspiration"));
      if ( !owner || !entry ) return { missing: true };
      ${NEW_SCENE}
      const feature = (await pack.getDocument(entry._id)).toObject();
      const create = (name, items, player, system={}) => Actor.implementation.create({ name, type: "character", ownership: { default: 0, ...(player ? { [owner.id]: 3 } : {}) }, system, items });
      const pc = await create("Refused aid caster", [await spellNamed("Guidance")], true);
      const lone = await create("Refused aid friend", [], true);
      const bard = await create("Refused aid bard", [feature], false, { abilities: { cha: { value: 16 } } });
      // The caster is out of the bard's reach (60 feet).
      const tokens = { pc: await place(pc, 200, 200, 1), lone: await place(lone, 2100, 1200, 1) };
      await place(bard, 2200, 1200, 1);
      return { previous, scene: scene.id, pc: { actor: pc.id, token: tokens.pc }, lone: { actor: lone.id, token: tokens.lone }, bard: bard.id,
        all: [pc, lone, bard].map(a => a.id) };`, { sceneName: "DAS refused aids (test)" }));
    if ( s.missing ) { ctx.log("no player connected, or no Player's Handbook: not applicable"); return; }
    ctx.restore(cleanUp);
    const ANTIMAGIC = { name: "Antimagic (test)", img: "icons/svg/aura.svg", statuses: ["antimagic"] };

    // 1. Bardic Inspiration
    const spent = () => gm(`return game.actors.get(args.bard).items.contents.reduce((n, i) => n + (Number(i.system.uses?.spent) || 0), 0);`);
    const unveto = () => gm(`Hooks.off("dnd5e.preUseActivity", globalThis.dasAidVeto); delete globalThis.dasAidVeto; return true;`);
    ctx.restore(unveto);
    for ( const cancelled of [true, false] ) {
      const label = cancelled ? "1a. Bardic Inspiration, use vetoed" : "1b. Bardic Inspiration, used";
      if ( cancelled ) await gm(`globalThis.dasAidVeto = Hooks.on("dnd5e.preUseActivity", activity => (activity.actor?.id === args.bard) ? false : undefined); return true;`);
      const before = await spent();
      await answerWindows(["yes"]);
      const r = await ctx.asPlayer(CHECK, { ...s, ...s.lone, kind: "inspiration", noRoll: true, answer: "cancel" });
      const { texts } = await windowsAnswered(s.bard);
      const used = (await spent()) - before;
      ctx.log(`${label}: ${show({ r, texts, used })}`);
      ctx.expect((texts.length === 1) && texts[0].startsWith("yes"), `${label}: accepted by the GM (${show(texts)})`);
      ctx.expect(r?.status === (cancelled ? "refused" : "granted"), `${label}: the aid reads ${cancelled ? "refused" : "granted"} (${r?.status}: ${r?.text ?? r?.error})`);
      ctx.expect(((r?.effects?.length ?? 0) > 0) === !cancelled, `${label}: ${cancelled ? "no effect" : "the Inspired effect"} on the friend (${show(r?.effects)})`);
      ctx.expect(used === (cancelled ? 0 : 1), `${label}: ${cancelled ? "no use" : "one use"} spent (${used})`);
      await unveto();
    }

    // 2. The roll requested by the GM
    const KEY = `const key = "darsh-dnd-ui.rollWindow"; if ( !game.settings.settings.has(key) ) return null;`;
    const had = await ctx.asPlayer(`${KEY} const before = game.settings.get("darsh-dnd-ui", "rollWindow"); await game.settings.set("darsh-dnd-ui", "rollWindow", true); return before;`, {});
    // The default value, not the one found: an earlier scenario may have left it off in this client's profile.
    ctx.restorePlayer(`Hooks.off("${CORE}.groupRollPrompt", window.__dasAidHook); delete window.__dasAidHook; delete window.__dasAidJob;
      ${KEY} await game.settings.set("darsh-dnd-ui", "rollWindow", true); return true;`, {});
    const request = async (label, ui, cancelled) => {
      await gm(`const a = game.actors.get(args.pc.actor); await a.deleteEmbeddedDocuments("ActiveEffect", a.effects.map(e => e.id)); return true;`);
      if ( cancelled ) await put(s.pc.actor, ANTIMAGIC);
      await ctx.asPlayer(LISTEN, { ui });
      const card = await ctx.engine("groupRoll", { tokenIds: [s.pc.token], type: "skill", key: "prc", dc: 1, label: "DAS test: refused aid", wait: false });
      let job = null;
      for ( let i = 0; (i < 30) && !job?.done; i++ ) { await pause(1500); job = await ctx.asPlayer("return window.__dasAidJob;", {}); }
      let formula = null;
      for ( let i = 0; (i < 15) && !formula; i++ ) {
        await pause(700);
        formula = await gm(`return game.messages.contents.findLast(m => m.getFlag("${CORE}", "groupRollResult") === args.id)?.rolls?.[0]?.formula ?? null;`, { id: card.id });
      }
      ctx.log(`${label}: ${show({ job, formula })}`);
      ctx.expect(!!job?.done && !job.error && (job.legality === (cancelled ? 1 : 0)), `${label}: Guidance asked${cancelled ? ", its cast cancelled" : ""} (${show(job)})`);
      ctx.expect(job?.status === (cancelled ? "refused" : "granted"), `${label}: the aid is ${cancelled ? "refused" : "granted"} (${job?.status}, ${job?.waited} ms)`);
      ctx.expect(!!formula && (/d4/.test(formula) === !cancelled), `${label}: ${cancelled ? "no 1d4" : "the 1d4"} in the requested roll (${formula})`);
      await gm(`await ChatMessage.deleteDocuments(game.messages.filter(m => (m.id === args.id) || (m.getFlag("${CORE}", "groupRollResult") === args.id)).map(m => m.id)); return true;`, { id: card.id });
      await pause(2500);
    };
    if ( had !== null ) {
      await request("2a. requested roll, Combat UI's window, cancelled", true, true);
      await request("2b. requested roll, Combat UI's window, cast", true, false);
      await ctx.asPlayer(`await game.settings.set("darsh-dnd-ui", "rollWindow", false); return true;`, {});
    }
    else ctx.log("Combat UI absent on the player's client: its roll window is not played");
    await request("2c. requested roll, any neighbour, cancelled", false, true);
    await request("2d. requested roll, any neighbour, cast", false, false);
  }
};
