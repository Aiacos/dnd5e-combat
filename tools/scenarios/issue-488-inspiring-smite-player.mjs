/**
 * Core#488 — Inspiring Smite from a real player client (« claude player », `players: true`), owner of the Magicien of the Arène de test.
 * The Magicien is lent the Paladin class (level 3), its Channel Divinity and Inspiring Smite, all as shipped: real formula, real cost.
 * The player uses the feature: the list of creatures opens on HIS client (the Magicien and the Guerrier ticked), then the distribution:
 * 1 to the Guerrier, whom he does not own (the active GM applies it), the rest to the Magicien. Seen on the GM: 2d8 + 3, one Channel
 * Divinity spent, no distribution window on the GM's client.
 * Put back: the lent items, Hit Points and temporary Hit Points, the player's hook.
 */
import { RESTORED_KEEP } from "../lib/stages.mjs";
import { script } from "../lib/faerun-f8.mjs";

const CLASSES = "Compendium.dnd-players-handbook.classes.Item.";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

/** On the player's client: ticks the wanted creatures in the list, then gives 1 to the other creature and the rest to the caster. */
const WATCH = `
  if ( window.__dasSmiteHook ) Hooks.off("renderDialogV2", window.__dasSmiteHook);
  window.__dasSmite = [];
  window.__dasSmiteHook = Hooks.on("renderDialogV2", app => {
    const el = app.element;
    const ok = () => setTimeout(() => el.querySelector('button[data-action="ok"]')?.click(), 500);
    const picks = Array.from(el.querySelectorAll('input[name="pick"]'));
    if ( picks.length ) {
      const nameOf = i => i.closest("label")?.querySelector(".name")?.textContent.trim();
      for ( const i of picks ) i.checked = [args.me, args.other].includes(nameOf(i));
      window.__dasSmite.push({ kind: "list", names: picks.map(nameOf) });
      return ok();
    }
    const fields = Array.from(el.querySelectorAll('input[type="number"][name^="t"]'));
    if ( !fields.length ) return;
    const total = Number(fields[0].max);
    const nameOf = f => f.closest(".form-group")?.querySelector("label")?.textContent.trim();
    window.__dasSmite.push({ kind: "divide", total, proposed: Object.fromEntries(fields.map(f => [nameOf(f), Number(f.value)])) });
    for ( const f of fields ) f.value = (nameOf(f) === args.other) ? 1 : total - 1;
    ok();
  });
  return true;`;
const UNWATCH = `if ( window.__dasSmiteHook ) Hooks.off("renderDialogV2", window.__dasSmiteHook); window.__dasSmiteHook = null; return true;`;

export default {
  name: "Core#488 — Inspiring Smite from a player: he divides 2d8 + Paladin level, one Channel Divinity spent",
  players: true,

  async run(ctx) {
    const { tokens, sceneId } = await ctx.scene();
    if ( !["Magicien", "Guerrier"].every(n => tokens.some(t => t.name === n)) ) { ctx.log("Magicien, Guerrier required: not applicable"); return; }
    await ctx.stage(RESTORED_KEEP);
    const mage = await ctx.token("Magicien");
    const fighter = await ctx.token("Guerrier");
    const read = () => script(ctx, `const hp = id => canvas.tokens.get(id).actor.system.attributes.hp.temp || 0;
      const cd = canvas.tokens.get(args.m).actor.items.get(args.cd);
      return { mage: hp(args.m), fighter: hp(args.f), spent: cd?.system.uses.spent ?? null, max: cd?.system.uses.max ?? null };`, { m: mage.id, f: fighter.id, cd: lent?.cd ?? "" });
    const saved = await script(ctx, `return [args.m, args.f].map(id => { const hp = canvas.tokens.get(id).actor.system._source.attributes.hp; return { id, value: hp.value, temp: hp.temp }; });`, { m: mage.id, f: fighter.id });
    ctx.restore(() => script(ctx, `for ( const s of args.saved ) await canvas.tokens.get(s.id).actor.update({ "system.attributes.hp.value": s.value, "system.attributes.hp.temp": s.temp }); return true;`, { saved }));
    let lent = null;
    ctx.restore(() => (lent ? script(ctx, `const a = canvas.tokens.get(args.m).actor; const ids = args.ids.filter(id => a.items.has(id));
      if ( ids.length ) await a.deleteEmbeddedDocuments("Item", ids); return true;`, { m: mage.id, ids: lent.all }) : null));
    lent = await script(ctx, `const a = canvas.tokens.get(args.m).actor;
      const data = await Promise.all(args.uuids.map(async uuid => game.items.fromCompendium(await fromUuid(uuid))));
      data[0].system.levels = 3;
      const made = await a.createEmbeddedDocuments("Item", data);
      // The created items come back in any order (5 creations out of 12 were not in the order sent): each is found by its source.
      const idOf = uuid => made.find(i => i._stats.compendiumSource === uuid)?.id ?? null;
      for ( const id of [args.m, args.f] ) await canvas.tokens.get(id).actor.update({ "system.attributes.hp.temp": 0 });
      return { cd: idOf(args.uuids[1]), smite: idOf(args.uuids[2]), all: made.map(i => i.id) };`,
    { m: mage.id, f: fighter.id, uuids: ["phbpdnPaladin000", "phbpdnChannelDiv", "phbpdnInspiringS"].map(id => `${CLASSES}${id}`) });
    await pause(1500);
    const before = await read();
    if ( !ctx.expect((before.max >= 1) && !before.spent, `the Magicien, Paladin 3, has Channel Divinity (${JSON.stringify(before)})`) ) return;

    const who = await ctx.asPlayer(`
      if ( canvas.scene?.id !== args.scene ) { await game.scenes.get(args.scene)?.view(); for ( let i = 0; (i < 40) && !canvas.ready; i++ ) await new Promise(r => setTimeout(r, 250)); }
      for ( let i = 0; (i < 20) && !canvas.tokens.get(args.m)?.actor?.items.get(args.i); i++ ) await new Promise(r => setTimeout(r, 250));
      return { gm: game.user.isGM, mage: !!canvas.tokens.get(args.m)?.actor?.isOwner, fighter: !!canvas.tokens.get(args.f)?.actor?.isOwner, item: !!canvas.tokens.get(args.m)?.actor?.items.get(args.i) };`,
    { scene: sceneId, m: mage.id, f: fighter.id, i: lent.smite });
    if ( !ctx.expect(!who.gm && who.mage && !who.fighter && who.item, `a player who owns the Magicien, not the Guerrier (${JSON.stringify(who)})`) ) return;
    ctx.restorePlayer(UNWATCH);
    await ctx.asPlayer(WATCH, { me: mage.name, other: fighter.name });

    const since = await ctx.lastMessageId();
    const known = ((await ctx.call("list-dialogs", {})).windows ?? []).map(w => w.id);
    await ctx.asPlayer(`canvas.tokens.get(args.m).control({ releaseOthers: true });
      await canvas.tokens.get(args.m).actor.items.get(args.i).system.activities.contents[0].use({}, { configure: false }, {}); return true;`, { m: mage.id, i: lent.smite });
    let asked = [];
    for ( let i = 0; (i < 20) && !asked.some(a => a.kind === "divide"); i++ ) { await pause(1000); asked = await ctx.asPlayer("return window.__dasSmite ?? [];"); }
    await pause(4000);
    const onGm = ((await ctx.call("list-dialogs", { excludeIds: known, details: true })).windows ?? []).filter(w => (w.fields ?? []).some(f => /^t\d$/.test(f.name ?? "")));
    const list = asked.find(a => a.kind === "list");
    const divide = asked.find(a => a.kind === "divide");
    ctx.expect(list?.names.includes(mage.name) && list.names.includes(fighter.name), `the list opens on the player's client, himself included (${JSON.stringify(list)})`);
    if ( !ctx.expect(!!divide && !onGm.length, `the distribution opens on the player's client, not the GM's (${JSON.stringify(divide)})`) ) return;
    const roll = (await script(ctx, `const at = game.messages.contents.findIndex(m => m.id === args.since);
      return game.messages.contents.slice(at + 1).filter(m => m.type === "healing").flatMap(m => m.rolls.map(r => ({ total: r.total, dice: r.dice.map(d => d.number + "d" + d.faces), formula: r.formula })));`, { since }))[0];
    ctx.expect((roll?.dice?.join() === "2d8") && (roll.total === divide.total) && (roll.total >= 5) && (roll.total <= 19) && /3/.test(roll.formula),
      `the total is 2d8 + 3 (${JSON.stringify(roll)})`);
    const after = await read();
    ctx.expect((after.fighter === 1) && (after.mage === divide.total - 1), `the player's shares are given: 1 and ${divide.total - 1} (${JSON.stringify(after)})`);
    ctx.expect(after.spent === 1, `one Channel Divinity spent (${after.spent})`);
  }
};
