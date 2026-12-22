/**
 * Core#172 from a PLAYER's client (« claude player », opened by the bench: `players: true`), "Arène des frappes": the player who owns the
 * Monk activates Elemental Attunement, strikes 15 ft away with fire, and gets the windows himself (damage type, Strength save, push or
 * pull), not the GM; the target is pulled 10 ft; then he ends the attunement for free.
 * Restored: ownership, lent items, position, HP, settings.
 */
import { ARENE_FRAPPES } from "../lib/stages.mjs";

const CLASSES = "dnd-players-handbook.classes";
const PLAYER = "claude player";
const ENCHANT = "LyWbIS0ixZog2Y3I";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

/** On the player's page: one use of an activity, dnd5e's follow-up included. */
const USE = `const a = canvas.tokens.get(args.t).actor.items.get(args.item).system.activities;
  const activity = args.a ? a.get(args.a) : a.find(x => x.type === "attack");
  if ( args.target ) { canvas.tokens.get(args.target).setTarget(true, { releaseOthers: true }); await new Promise(r => setTimeout(r, 300)); }
  activity.use({ "dnd5e-combat": { autoReact: "none" } }, { configure: false }, {}).catch(err => console.error(err));
  return true;`;
/** On the player's page: press the button whose text starts with one of these, in the windows open now; returns what was pressed. */
const PRESS = `for ( const app of foundry.applications.instances.values() ) for ( const b of (app.rendered && app.element?.querySelectorAll("button")) || [] ) {
    const text = b.textContent.trim();
    if ( args.labels.some(l => text.startsWith(l)) ) { b.click(); return text; }
  }
  return null;`;

export default {
  name: "issue-172 — Elemental Attunement at the player's client: activation, type, save, pull, end",
  scene: ARENE_FRAPPES.name,
  players: true,

  async run(ctx) {
    const packs = await ctx.call("list-compendiums", {}).catch(() => null);
    if ( !JSON.stringify(packs ?? "").includes(CLASSES) ) { ctx.log("Player's Handbook absent: not applicable"); return; }
    const { sceneId } = await ctx.scene();
    const monk = await ctx.token("Frappeur");
    const foe = await ctx.token("Cible des frappes");
    const grid = await ctx.gridSize();
    const home = await ctx.position(foe);
    const script = async (code, args={}) => (await ctx.call("run-script", { code, args, waitMs: 20000 }))?.result;
    const place = async squares => { await ctx.call("move-token", { tokenId: foe.id, x: home.x + ((squares - 1) * grid), y: home.y, elevation: 0 }); await pause(800); };
    ctx.restore(async () => { await place(1); await ctx.setHp(foe, 999).catch(() => {}); });

    const lend = async id => {
      const uuid = `Compendium.${CLASSES}.Item.${id}`;
      const { data } = await ctx.call("get-compendium-entry", { uuid });
      const { _id, folder, ownership, _stats, ...itemData } = data;
      itemData.flags = { ...(itemData.flags ?? {}), dnd5e: { ...(itemData.flags?.dnd5e ?? {}), sourceId: uuid } };
      const r = await ctx.call("upsert-actor-item", { actorId: monk.actorId, itemData, match: { path: "flags.dnd5e.sourceId", value: uuid } });
      ctx.restore(() => ctx.call("remove-embedded-item", { documentType: "Actor", id: monk.actorId, itemId: r.id }).catch(() => {}));
      return r.id;
    };
    const cls = await lend("phbmnkMonk000000");
    await ctx.call("upsert-actor-item", { actorId: monk.actorId, itemData: { "system.levels": 5 }, match: { path: "_id", value: cls } });
    await lend("phbmnkMartialArt");
    const focus = await lend("phbmnkMonksFocus");
    const strike = await lend("phbmnkUnarmedStr");
    const feature = await lend("phbmnkElementalA");

    const own = await script(`const a = canvas.tokens.get(args.t).actor; const u = game.users.getName(args.user);
      if ( !u ) return null;
      const before = a.ownership[u.id] ?? null; await a.update({ ownership: { [u.id]: 3 } }); return { id: u.id, before };`, { t: monk.id, user: PLAYER });
    if ( !ctx.expect(!!own, `the player account « ${PLAYER} » exists`) ) return;
    ctx.restore(() => script(`await canvas.tokens.get(args.t).actor.update(args.before === null ? { ["ownership.-=" + args.u]: null } : { ownership: { [args.u]: args.before } }); return true;`,
      { t: monk.id, u: own.id, before: own.before }).catch(() => {}));
    let owner = false;
    for ( let i = 0; (i < 10) && !owner; i++ ) {
      await pause(1500);
      owner = await ctx.asPlayer(`if ( canvas.scene?.id !== args.scene ) { await game.scenes.get(args.scene).view(); await new Promise(r => setTimeout(r, 4000)); }
        return !game.user.isGM && !!canvas.tokens.get(args.t)?.actor?.isOwner;`, { scene: sceneId, t: monk.id });
    }
    if ( !ctx.expect(owner, "the player owns the Monk") ) return;

    const state = () => script(`const a = canvas.tokens.get(args.t).actor; const f = a.items.get(args.f);
      return { spent: a.items.get(args.focus).system.uses.spent, on: f.effects.filter(e => e.isAppliedEnchantment && !e.disabled).length };`, { t: monk.id, f: feature, focus });
    await ctx.asPlayer(USE, { t: monk.id, item: feature, a: ENCHANT });
    await pause(3000);
    let s = await state();
    ctx.expect(s.spent === 1 && s.on === 1, `activated by the player: 1 point, on (${JSON.stringify(s)})`);

    const atGm = [];
    const pressed = {};
    const steps = { type: ["Fire"], save: ["Strength saving throw"], move: ["Pull (10 ft)"] };
    for ( let n = 0; (n < 6) && !pressed.save; n++ ) {
      await place(3);
      await ctx.setHp(foe, 999);
      await ctx.asPlayer(USE, { t: monk.id, item: strike, a: null, target: foe.id });
      for ( let i = 0; (i < 25) && !pressed.move; i++ ) {
        await pause(600);
        for ( const w of (await ctx.call("list-dialogs", { dialogsOnly: true, details: true }).catch(() => null))?.windows ?? [] ) {
          if ( (w.buttons ?? []).some(b => /Strength saving|^Pull/.test(b.label.trim())) ) atGm.push(w.title);
        }
        for ( const [step, labels] of Object.entries(steps) ) {
          if ( step === "save" ) {
            // The save is the target's: its natural 1 is prepared before the question is answered.
            const shown = await ctx.asPlayer(`return [...foundry.applications.instances.values()].some(a => a.rendered && a.element?.textContent.includes(args.l));`, { l: labels[0] });
            if ( !shown || pressed.save ) continue;
            await ctx.engine("rigD20", { face: 1, count: 1 });
          }
          pressed[step] = (await ctx.asPlayer(PRESS, { labels })) ?? pressed[step];
        }
      }
    }
    await pause(3000);
    const to = await ctx.position(foe);
    ctx.log(`pressed by the player: ${JSON.stringify(pressed)}`);
    ctx.expect(!!pressed.type && !!pressed.save && !!pressed.move, "the three windows open at the player's client");
    ctx.expect(!atGm.length, `none of them at the GM${atGm.length ? ` (${atGm[0]})` : ""}`);
    ctx.expect(to.x === home.x, `struck at 15 ft, pulled 10 ft: next to the Monk (${Math.round((to.x - home.x) / grid) * 5 + 5} ft)`);

    await ctx.asPlayer(USE, { t: monk.id, item: feature, a: ENCHANT });
    await pause(3000);
    s = await state();
    ctx.expect(s.spent === 1 && s.on === 0, `ended by the player, free (${JSON.stringify(s)})`);
    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
