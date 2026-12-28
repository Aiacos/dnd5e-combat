/**
 * Dispel Magic on the area of a spell (report by Vaen, 2026-12-28): cast by hand, the engine went straight to aiming at a creature and the
 * area could never be chosen. « Arène des sorts »: the Cible voisine concentrates on Hunger of Hadar, the Lanceur dispels. Nothing is
 * given by the connector: the activity is used as from the sheet or the bar, on the GM's client, then on a real player's (« claude
 * player », owner of the Lanceur for the scenario). On each:
 *  1. the spell: a window opens BEFORE the use, with the area and "a creature"; closed: nothing is posted;
 *  2. "a creature": the usual aim opens;
 *  3. a scroll, the area chosen: the area and the concentration that holds it end, the card says so, no second question;
 *  4. opposite: no area in range, the aim opens at once, with no window;
 *  5. opposite: a creature already targeted, no window; Hunger of Hadar is not a spell ON its caster, it stays.
 * Restored: areas, effects, lent items, ownership, targets.
 */
import { ARENE_SORTS } from "../lib/stages.mjs";

const PLAYER = "claude player";
const PHB = "Compendium.dnd-players-handbook.spells.Item.";
const AREA = "Hunger of Hadar|Voracité d'Hadar|Hadar";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

/** Page side, either client: `A` = { caster, item, area, target }. */
const TOOLS = String.raw`
const pause = ms => new Promise(r => setTimeout(r, ms));
const api = game.modules.get("dnd5e-combat").api;
const windows = () => [...foundry.applications.instances.values()].filter(a => a.rendered && a.element?.matches?.("dialog, .dialog"));
const ours = () => windows().find(a => new RegExp(A.area, "i").test(a.element.textContent)) ?? null;
const show = w => w ? { title: w.title, buttons: [...w.element.querySelectorAll("footer button, .form-footer button")].map(b => b.textContent.trim()) } : null;
const press = re => { const b = [...(ours()?.element.querySelectorAll("footer button, .form-footer button") ?? [])].find(b => new RegExp(re, "i").test(b.textContent)); b?.click(); return !!b; };
const stopAim = async () => { if ( api.ui.targeting() ) { document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", code: "Escape", bubbles: true, cancelable: true })); await pause(300); } };
const clear = () => { for ( const t of [...game.user.targets] ) t.setTarget(false, { releaseOthers: false }); };
const last = () => game.messages.contents.at(-1)?.id ?? null;
/** Uses the item as the sheet does, and waits for the first thing it opens. */
const open = async () => {
  const item = canvas.scene.tokens.get(A.caster).actor.items.get(A.item);
  item.system.activities.contents[0].use({}, { configure: false }, {}).catch(() => null);
  for ( let i = 0; (i < 25) && !ours() && !api.ui.targeting(); i++ ) await pause(100);
  await pause(300);
  return { window: show(ours()), aim: !!api.ui.targeting(), others: windows().filter(w => w !== ours()).map(w => w.title) };
};
clear(); await stopAim();
`;

export default {
  name: "Dispel Magic cast by hand: the area of a spell can be chosen before the use, spell and scroll, GM and player",
  scene: ARENE_SORTS.name,
  players: true,

  async run(ctx) {
    const { sceneId } = await ctx.scene();
    const caster = await ctx.token("Lanceur");
    const holder = await ctx.token("Cible voisine");
    const grid = await ctx.gridSize();
    const script = async (code, args={}) => {
      const r = await ctx.call("run-script", { code: `const A = ${JSON.stringify(args)};\n${code}`, waitMs: 20000 });
      if ( r?.error ) throw new Error(r.error);
      return r?.result;
    };

    const spell = await ctx.ensureItem(caster, `${PHB}phbsplDispelMagi`, { system: { method: "atwill" } });
    await ctx.ensureItem(holder, `${PHB}phbsplHungerofHa`);
    const scroll = await script(`const actor = canvas.scene.tokens.get(A.t).actor;
      const made = await Item.implementation.createScrollFromSpell(actor.items.get(A.spell), {}, { dialog: false });
      const data = made.toObject(); data.system.quantity = 2;   // the GM's side uses one, the player's side the last one: the item is gone when the card is read
      const [item] = await actor.createEmbeddedDocuments("Item", [data]);
      return { id: item.id, type: item.type, activity: item.system.activities.contents[0].type, itemRange: item.system.range?.value ?? null, activityRange: item.system.activities.contents[0].range?.value ?? null };`,
    { t: caster.id, spell });
    ctx.log(`scroll: ${JSON.stringify(scroll)}`);
    ctx.restore(() => script(`const a = canvas.scene.tokens.get(A.t).actor; if ( a.items.has(A.id) ) await a.deleteEmbeddedDocuments("Item", [A.id]); return true;`, { t: caster.id, id: scroll.id }));
    const cleanArea = () => script(`const ids = canvas.scene.regions.filter(r => new RegExp(A.area, "i").test(r.name)).map(r => r.id);
      if ( ids.length ) await canvas.scene.deleteEmbeddedDocuments("Region", ids);
      const a = canvas.scene.tokens.get(A.t).actor;
      const conc = a.effects.filter(e => e.statuses.has("concentrating")).map(e => e.id);
      if ( conc.length ) await a.deleteEmbeddedDocuments("ActiveEffect", conc);
      return true;`, { area: AREA, t: holder.id });
    ctx.restore(cleanArea);

    const own = await script(`const actor = canvas.scene.tokens.get(A.t).actor; const u = game.users.getName(A.user);
      const doc = actor.isToken ? game.actors.get(actor.id) : actor;
      const before = doc.ownership[u.id] ?? null;
      await doc.update({ ownership: { [u.id]: 3 } });
      return { user: u.id, actor: doc.id, before };`, { t: caster.id, user: PLAYER });
    ctx.restore(() => script(`await game.actors.get(A.actor).update(A.before === null ? { ["ownership.-=" + A.user]: null } : { ownership: { [A.user]: A.before } }); return true;`, own));
    let ready = null;
    for ( let i = 0; (i < 12) && !ready?.owner; i++ ) {
      ready = await ctx.asPlayer(`const s = game.scenes.get(args.scene); if ( canvas.scene?.id !== s.id ) { await s.view(); await new Promise(r => setTimeout(r, 3000)); }
        return { gm: game.user.isGM, owner: !!canvas.scene.tokens.get(args.t)?.isOwner };`, { scene: sceneId, t: caster.id }).catch(() => null);
      if ( !ready?.owner ) await pause(1000);
    }
    if ( !ctx.expect(!!ready?.owner && !ready.gm, `a player's client, owner of the Lanceur (${JSON.stringify(ready)})`) ) return;

    /** The Cible voisine casts Hunger of Hadar two squares away from itself; returns the region's id. */
    const cast = async () => {
      await cleanArea();
      const p = await ctx.position(holder);
      const used = await ctx.use({ tokenId: holder.id, identifier: "hunger-of-hadar", consume: false, area: { shape: "circle", x: p.x + (3 * grid), y: p.y + (grid / 2), radius: 4 * grid } });
      let state = null;
      for ( let i = 0; (i < 30) && !state?.held; i++ ) {
        state = await script(`const r = canvas.scene.regions.get(A.id); return r ? { held: !!r.getFlag("dnd5e-combat", "concentration"), name: r.name } : null;`, { id: used.regionId ?? "" });
        if ( !state?.held ) await pause(500);
      }
      ctx.expect(!!state?.held, `Hunger of Hadar is placed and held by a concentration (${JSON.stringify(state)})`);
      return used.regionId;
    };
    const standing = id => script(`return { area: canvas.scene.regions.has(A.id), concentration: canvas.scene.tokens.get(A.t).actor.effects.some(e => e.statuses.has("concentrating")) };`, { id, t: holder.id });
    const left = () => script(`return canvas.scene.tokens.get(A.t).actor.items.get(A.id)?.system.quantity ?? 0;`, { t: caster.id, id: scroll.id });
    const cardSince = async since => {
      for ( let i = 0; i < 16; i++ ) {
        const flag = (await ctx.messagesSince(since)).find(m => m.flags?.["dnd5e-combat"]?.dispel)?.flags["dnd5e-combat"].dispel;
        if ( flag ) return flag;
        await pause(500);
      }
      return null;
    };

    const base = { caster: caster.id, area: AREA, target: holder.id };
    const sides = [["GM", (code, args) => script(TOOLS + code, { ...base, ...args })],
      ["player", (code, args) => ctx.asPlayer(`const A = args;\n${TOOLS}${code}`, { ...base, ...args })]];
    const only = process.env.SIDE;
    for ( const [who, run] of sides.filter(([w]) => !only || (w === only)) ) {
      const region = await cast();

      const closed = await run(`const before = last(); const r = await open(); await ours()?.close(); await stopAim(); await pause(800); return { ...r, posted: last() !== before };`, { item: spell });
      ctx.expect(!!closed.window && !closed.aim, `${who}, spell: a window offers the area before the aim (${JSON.stringify(closed)})`);
      ctx.expect(!closed.posted, `${who}: window closed, nothing is posted`);

      const creature = await run(`const r = await open(); const pressed = press("creature|créature"); await pause(900); const aim = !!api.ui.targeting(); await stopAim(); return { ...r, pressed, aimAfter: aim };`, { item: spell });
      ctx.expect(creature.pressed && creature.aimAfter, `${who}: « a creature » opens the usual aim (${JSON.stringify(creature)})`);

      const quantity = await left();
      const since = await ctx.lastMessageId();
      const chosen = await run(`const r = await open(); const pressed = press(A.area); await pause(3500); const again = show(ours()); await stopAim(); return { ...r, pressed, again };`, { item: scroll.id });
      const card = await cardSince(since);
      await pause(1000);
      const after = await standing(region);
      ctx.expect(chosen.pressed, `${who}, scroll: the area can be chosen (${JSON.stringify(chosen)})`);
      ctx.expect(!!card?.zone && (card.ended?.length === 1), `${who}, scroll: the card says the area ends (${JSON.stringify(card)})`);
      ctx.expect(!after.area && !after.concentration, `${who}, scroll: the area and its concentration are gone (${JSON.stringify(after)})`);
      ctx.expect(!chosen.again, `${who}, scroll: no second question after the use (${JSON.stringify(chosen.again)})`);
      ctx.expect((await left()) === (quantity - 1), `${who}: one scroll used, the closed window and the cancelled aim used none`);

      await cleanArea();
      const none = await run(`const r = await open(); await stopAim(); return r;`, { item: spell });
      ctx.expect(!none.window && none.aim, `${who}, opposite: no area in range, straight to the aim (${JSON.stringify(none)})`);

      const second = await cast();
      const from = await ctx.lastMessageId();
      const named = await run(`canvas.tokens.get(A.target).setTarget(true, { releaseOthers: true }); await pause(300); const r = await open(); await pause(1200); clear(); return r;`, { item: spell });
      const onCreature = await cardSince(from);
      const still = await standing(second);
      ctx.expect(!named.window && !named.aim && !!onCreature?.target && !onCreature.ended.length, `${who}, opposite: a creature already targeted, no window (${JSON.stringify({ named, onCreature })})`);
      ctx.expect(still.area && still.concentration, `${who}, opposite: the area is not a spell on its caster, it stays (${JSON.stringify(still)})`);
    }
    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
