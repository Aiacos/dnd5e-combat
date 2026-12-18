/**
 * Heroes of Faerun F5, brick 3a — emanations at the start of the bearer's turn that affect its allies and itself, only those it sees
 * (Boon of the Bright Sun, Fortifying Light), or the creatures of its choice (Songal's Elemental Suffusion, Elemental Pulse).
 * Arène de test: the Magicien bears them, the Guerrier (ally) at 10 feet, the Mage (enemy) at 15 feet.
 *  1. Bright Sun lent, Daylight Presence not active: the Magicien's turn starts — no pulse, no Temporary Hit Points;
 *  2. Daylight Presence on (its own activity): the Magicien's turn — 10 Temporary Hit Points to the Magicien and the Guerrier, none to the Mage;
 *  3. the Guerrier Invisible (the Magicien no longer sees him): the Magicien's turn — the Magicien only;
 *  4. Elemental Suffusion cast (at will, concentration): the Magicien's turn — the list « creatures of your choice » opens, the Mage
 *     checked; everyone ticked: the pulse takes the Guerrier and the Mage, never the Magicien;
 *  5. next turn, the default answer: the enemies only (the Mage, not the Guerrier).
 * Puts back: lent items, effects, statuses, positions, Hit Points and Temporary Hit Points, the zone choice setting, combat.
 */
import { answerChoice, lend } from "../lib/arcana.mjs";

const MODULE_ID = "dnd5e-combat";
const HOF = id => `Compendium.dnd-heroes-faerun.options.Item.${id}`;
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const tickOf = m => m.flags?.[MODULE_ID]?.areaTick ?? null;
const pickFields = d => (d.fields ?? []).filter(f => /^pick\d+$/.test(f.name ?? ""));

export default {
  name: "faerun F5 — emanations: Bright Sun (you and the allies you see), Elemental Suffusion (creatures of your choice)",

  async run(ctx) {
    const present = (await ctx.call("run-script", { code: `return !!game.packs.get("dnd-heroes-faerun.options");` }))?.result;
    if ( !present ) { ctx.log("dnd-heroes-faerun absent: not applicable"); return; }
    const { tokens } = await ctx.scene();
    const need = ["Magicien", "Guerrier", "Mage"];
    if ( !need.every(n => tokens.some(t => t.name === n)) ) { ctx.log(`${need.join(", ")} required: not applicable`); return; }
    const wizard = await ctx.token("Magicien");
    const fighter = await ctx.token("Guerrier");
    const mage = await ctx.token("Mage");
    const all = [wizard, fighter, mage];
    const grid = await ctx.gridSize();
    const script = async (code, args) => (await ctx.call("run-script", { code, args, waitMs: 20000 }))?.result;
    const homes = new Map();
    for ( const t of all ) homes.set(t.id, { ...(await ctx.position(t)), hp: await ctx.hp(t),
      temp: await script(`return canvas.tokens.get(args.t).actor.system.attributes.hp.temp ?? 0;`, { t: t.id }) });
    const home = homes.get(wizard.id);
    const place = (t, dx) => ctx.call("move-token", { tokenId: t.id, x: home.x + (dx * grid), y: home.y, elevation: 0 });
    const setTemp = (t, v) => script(`await canvas.tokens.get(args.t).actor.update({ "system.attributes.hp.temp": args.v }); return true;`, { t: t.id, v });
    const temp = async t => Number(await script(`return canvas.tokens.get(args.t).actor.system.attributes.hp.temp ?? 0;`, { t: t.id })) || 0;
    ctx.restore(async () => {
      await ctx.call("set-status", { tokenId: fighter.id, statusId: "invisible", active: false }).catch(() => {});
      for ( const t of all ) {
        const h = homes.get(t.id);
        await ctx.call("move-token", { tokenId: t.id, x: h.x, y: h.y, elevation: h.elevation }).catch(() => {});
        await ctx.setHp(t, h.hp?.value ?? h.hp).catch(() => {});
        await setTemp(t, h.temp || 0).catch(() => {});
        await ctx.removeEffectsNamed(t, /^(Prone|À terre|Daylight Presence|Concentrating|Concentration)/i).catch(() => {});
      }
    });
    const choice = await ctx.engine("setting", { key: "zoneChoice", value: "mixed" });
    ctx.restore(() => ctx.engine("setting", { key: "zoneChoice", value: choice?.before ?? "mixed" }).catch(() => {}));

    await place(wizard, 0);
    await place(fighter, 2);
    await place(mage, -3);
    await pause(1000);
    const boon = (await lend(ctx, wizard, HOF("hofBoonoftheBrig"))).itemId;
    if ( !ctx.expect(!!boon, "Boon of the Bright Sun lent to the Magicien") ) return;
    await ctx.startCombat(all);
    const cid = ctx.ownCombat;
    const current = () => script(`return game.combats.get(args.cid)?.combatant?.tokenId ?? null;`, { cid });
    /** Next turns until the Magicien's starts (at most one round); `answer` is called meanwhile for the questions. */
    const toWizardTurn = async () => {
      for ( let i = 0; i < 4; i++ ) {
        await ctx.nextTurn();
        await pause(1500);
        if ( (await current()) === wizard.id ) return true;
      }
      return false;
    };
    const pulses = async since => (await ctx.messagesSince(since)).filter(m => (m.type === "usage") && (tickOf(m)?.event === "emanation")
      && (tickOf(m)?.source ?? "").endsWith(wizard.id));
    const zeroTemps = async () => { for ( const t of all ) await setTemp(t, 0); };

    // ---- 1. Bright Sun, Daylight Presence not active ----
    await zeroTemps();
    let since = await ctx.lastMessageId();
    ctx.expect(await toWizardTurn(), "the Magicien's turn starts");
    await pause(3000);
    const off = await pulses(since);
    ctx.expect(!off.length && ((await temp(wizard)) === 0), `Daylight Presence off: no pulse (${off.length}), no Temporary Hit Points (${await temp(wizard)})`);

    // ---- 2. Daylight Presence on ----
    // Through dnd5e itself, as a player would: the connector's use turns off dnd5e's subsequent actions, where the self enchantment is made.
    const toggled = await script(`const item = canvas.tokens.get(args.t).actor.items.get(args.i);
      const r = await item.system.activities.get("ZeKpRLJ6CYpvPNQf").use({ consume: false }, { configure: false });
      return r ? { used: true } : { error: "not used" };`, { t: wizard.id, i: boon }).catch(err => ({ error: err.message }));
    await pause(2000);
    const state = await script(`const a = canvas.tokens.get(args.t).actor; const item = a.items.get(args.i);
      const show = e => ({ id: e.id, name: e.name, parent: e.parent?.documentName, transfer: e.transfer, disabled: e.disabled,
        suppressed: e.isSuppressed, origin: e.origin, sysOrigin: e.system?.origin ?? null, type: e.type });
      return { applied: [...(a.appliedEffects ?? [])].filter(e => /Daylight/i.test(e.name)).map(show),
        item: item ? [...item.effects].map(show) : null, riders: item?.getFlag("dnd5e", "riders") ?? null, activities: item ? [...item.system.activities].map(x => x.id + ":" + x.name) : null };`,
      { t: wizard.id, i: boon });
    ctx.log(`after the toggle: ${JSON.stringify(state)}`);
    const daylight = (state?.applied ?? []).some(e => !e.disabled && !e.suppressed);
    ctx.expect(daylight, `Daylight Presence active (${toggled?.error ?? toggled?.reason ?? "used"})`);
    const brightTurn = async label => {
      await zeroTemps();
      since = await ctx.lastMessageId();
      ctx.expect(await toWizardTurn(), `${label}: the Magicien's turn starts`);
      await pause(3000);
      const tick = (await pulses(since))[0];
      if ( tick ) await ctx.settle(tick.id, { timeoutMs: 30000 }).catch(() => null);
      await pause(1500);
      return { tick, wizard: await temp(wizard), fighter: await temp(fighter), mage: await temp(mage) };
    };
    const on = await brightTurn("Daylight Presence on");
    ctx.log(`Bright Sun: ${JSON.stringify({ ...on, tick: !!on.tick })}`);
    ctx.expect(!!on.tick, "Fortifying Light: the pulse at the start of the Magicien's turn");
    ctx.expect((on.wizard === 10) && (on.fighter === 10), `the Magicien and the Guerrier gain 10 Temporary Hit Points (${on.wizard}, ${on.fighter})`);
    ctx.expect(on.mage === 0, `the Mage (an enemy) gains none (${on.mage})`);

    // ---- 3. the Guerrier unseen ----
    await ctx.call("set-status", { tokenId: fighter.id, statusId: "invisible", active: true });
    await pause(800);
    const unseen = await brightTurn("Guerrier Invisible");
    ctx.expect((unseen.wizard === 10) && (unseen.fighter === 0), `the Guerrier unseen: the Magicien only (${unseen.wizard}, ${unseen.fighter})`);
    await ctx.call("set-status", { tokenId: fighter.id, statusId: "invisible", active: false });
    await script(`const a = canvas.tokens.get(args.t).actor; await a.items.get(args.i)?.delete(); return true;`, { t: wizard.id, i: boon });
    await ctx.removeEffectsNamed(wizard, /Daylight Presence/i).catch(() => {});

    // ---- 4. Elemental Suffusion: the creatures of the caster's choice ----
    const suffusion = (await lend(ctx, wizard, HOF("hofSongalsElemen"), { system: { method: "atwill" } })).itemId;
    if ( !ctx.expect(!!suffusion, "Songal's Elemental Suffusion lent to the Magicien") ) return;
    // The cast's own area (§401) and its damage type: the default answers.
    const background = (re, pick, ms) => answerChoice(ctx, re, pick, { ms }).catch(() => null);
    const castAnswers = background(/Elemental Suffusion|Suffusion/i, b => b.find(x => x.action === "ok")?.action ?? b[0]?.action, 20000);
    const cast = await ctx.use({ tokenId: wizard.id, itemId: suffusion, activityId: "GbTUQsgsSpSvAz4F" }).catch(err => ({ error: err.message }));
    if ( cast?.usageMessageId ) await ctx.settle(cast.usageMessageId, { timeoutMs: 45000 }).catch(() => null);
    await castAnswers;
    ctx.expect(!!cast?.usageMessageId, `Elemental Suffusion cast (${cast?.error ?? cast?.reason ?? "ok"})`);
    const suffusionTurn = async (label, tickAll) => {
      since = await ctx.lastMessageId();
      // The list of the pulse: every box ticked, or the default answer.
      const asked = answerChoice(ctx, /Elemental Suffusion|Suffusion/i, (buttons, d) => {
        const fields = pickFields(d);
        if ( !fields.length ) return buttons.find(x => x.action === "ok")?.action ?? buttons[0]?.action;
        return tickAll ? { fields: Object.fromEntries(fields.map(f => [f.name, true])), button: "ok" } : { button: "ok" };
      }, { ms: 25000 }).catch(() => null);
      ctx.expect(await toWizardTurn(), `${label}: the Magicien's turn starts`);
      const question = await asked;
      const tick = (await pulses(since))[0];
      const types = background(/damage|dégâts|Acid|Acide/i, b => b[0]?.action, 20000);
      const r = tick ? await ctx.settle(tick.id, { timeoutMs: 45000 }).catch(() => null) : null;
      await types;
      return { question, tick, names: (r?.targets ?? tick?.system?.targets ?? []).map(t => t.name).sort() };
    };
    const ticked = await suffusionTurn("everyone ticked", true);
    ctx.expect(!!ticked.question, `the list « creatures of your choice » opens at the pulse (${ticked.question?.title ?? "none"})`);
    ctx.expect(!!ticked.tick, "Elemental Pulse at the start of the Magicien's turn");
    ctx.expect(ticked.names.includes("Guerrier") && ticked.names.includes("Mage") && !ticked.names.includes("Magicien"),
      `everyone ticked: the Guerrier and the Mage, never the Magicien (${ticked.names.join(", ")})`);
    const byDefault = await suffusionTurn("default answer", false);
    ctx.expect(byDefault.names.includes("Mage") && !byDefault.names.includes("Guerrier") && !byDefault.names.includes("Magicien"),
      `default answer: the enemies (the Mage), not the Guerrier (${byDefault.names.join(", ")})`);
  }
};
