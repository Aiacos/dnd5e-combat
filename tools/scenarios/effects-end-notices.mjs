/**
 * Effects spec EFF-121 and EFF-105 (journal §400, §16.47): the name of an effect floats above its token when it is placed and,
 * struck through, when it is removed — read on the GM client, in the engine's floating-text layer (each text box is named by its
 * kind: `effectOn`, `effectOff`, `ended`). Arène de test: Zombi, Clerc (Sanctuary of the Player's Handbook, lent).
 * The settings it reads are fixed: the engine's floating texts on (`floatSystem`, `feedbackText`), the default theme (`floatTheme`).
 *  1. An effect that deafens the Zombi, created by a script: "+(name)" floats over the Zombi; deleted: the name alone, struck through.
 *     Opposites: an effect created suspended floats nothing; an effect that changes nothing on the creature floats nothing.
 *  2. Sanctuary on the Clerc, then the Clerc makes an attack roll: the engine ends Sanctuary, and its effect's name floats over the
 *     Clerc, struck through.
 * Put back: the settings, the effects created, Sanctuary's effect, the Zombi's Hit Points, the lent spell.
 */
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const TAG = "das-spec-notices";
const SANCTUARY = "Compendium.dnd-players-handbook.spells.Item.phbSanctuary0000";
const WARDED = /Warded|Protégé|Sanctua/i;

/** Runs in the GM client: records every text box of the engine's float layer, by kind, text and strike. */
const RECORD = `
  window.__dasSpecFloats?.stop?.();
  const seen = new Set();
  const list = [];
  const scan = () => {
    for ( const layer of canvas.interface?.children ?? [] ) {
      for ( const box of layer.children ?? [] ) {
        if ( !["effectOn", "effectOff", "ended"].includes(box.name) || seen.has(box) ) continue;
        seen.add(box);
        const text = box.children.find(c => typeof c.text === "string")?.text ?? "";
        const struck = box.children.some(c => c instanceof PIXI.Graphics);
        list.push({ kind: box.name, text, struck, at: Date.now() });
      }
    }
  };
  const timer = setInterval(scan, 40);
  window.__dasSpecFloats = { list, stop: () => clearInterval(timer) };
  return true;`;

export default {
  name: "effects spec — an effect's name floats when placed and, struck through, when removed; Sanctuary ended by the engine",

  async run(ctx) {
    const zombi = await ctx.token("Zombi");
    const clerc = await ctx.token("Clerc");
    const script = async (code, args={}) => (await ctx.call("run-script", { code, args: { z: zombi.id, tag: TAG, ...args } }))?.result;
    for ( const [key, value] of [["floatSystem", true], ["feedbackText", true], ["floatTheme", {}]] ) {
      const was = await ctx.engine("setting", { key, value });
      ctx.restore(() => ctx.engine("setting", { key, value: was.before }));
    }
    const cleanup = () => script(`
      const actor = canvas.tokens.get(args.z)?.actor;
      const ids = actor?.effects.filter(e => e.getFlag("world", args.tag)).map(e => e.id) ?? [];
      if ( ids.length ) await actor.deleteEmbeddedDocuments("ActiveEffect", ids);
      return ids.length;`);
    ctx.restore(cleanup);
    ctx.restore(() => script("window.__dasSpecFloats?.stop?.(); delete window.__dasSpecFloats; return true;"));
    await script(RECORD);
    /** The boxes recorded since `from` (ms), after a short wait for the texts to be drawn. */
    const floats = async from => { await pause(1500); return ((await script("return window.__dasSpecFloats?.list ?? [];")) ?? []).filter(f => f.at >= from); };
    const clientNow = () => script("return Date.now();");

    // 1. Placed, removed; opposites.
    let t0 = await clientNow();
    const [deaf] = await script(`
      const actor = canvas.tokens.get(args.z)?.actor;
      const docs = await actor.createEmbeddedDocuments("ActiveEffect", [{ name: "Spec notice", img: "icons/svg/sound-off.svg",
        statuses: ["deafened"], flags: { world: { [args.tag]: true } } }]);
      return docs.map(d => d.id);`);
    let f = await floats(t0);
    ctx.expect(f.some(x => (x.kind === "effectOn") && (x.text === "+(Spec notice)") && !x.struck),
      `placed: « +(Spec notice) » floats (${JSON.stringify(f)})`);
    t0 = await clientNow();
    await script(`await canvas.tokens.get(args.z)?.actor?.deleteEmbeddedDocuments("ActiveEffect", [args.id]); return true;`, { id: deaf });
    f = await floats(t0);
    ctx.expect(f.some(x => (x.kind === "effectOff") && (x.text === "Spec notice") && x.struck),
      `removed: « Spec notice » floats, struck through (${JSON.stringify(f)})`);
    t0 = await clientNow();
    await script(`
      const actor = canvas.tokens.get(args.z)?.actor;
      await actor.createEmbeddedDocuments("ActiveEffect", [
        { name: "Spec suspended", img: "icons/svg/aura.svg", statuses: ["deafened"], disabled: true, flags: { world: { [args.tag]: true } } },
        { name: "Spec nothing", img: "icons/svg/aura.svg", flags: { world: { [args.tag]: true } } }]);
      return true;`);
    f = await floats(t0);
    ctx.expect(!f.some(x => /Spec suspended|Spec nothing/.test(x.text)),
      `opposite: an effect created suspended, or one that changes nothing, floats nothing (${JSON.stringify(f)})`);

    // 2. Sanctuary ended by the engine when the Clerc attacks.
    const packs = await ctx.call("list-compendiums", {}).catch(() => null);
    if ( !JSON.stringify(packs ?? "").includes("dnd-players-handbook.spells") ) { ctx.log("Player's Handbook absent: part 2 not applicable"); return; }
    const hp0 = await ctx.hp(zombi);
    ctx.restore(() => ctx.setHp(zombi, hp0));
    ctx.restore(() => ctx.removeEffectsNamed(clerc, WARDED));
    const sanctuary = await ctx.ensureItem(clerc, SANCTUARY);
    const grid = await ctx.gridSize();
    const z = await ctx.position(zombi);
    const home = await ctx.position(clerc);
    ctx.restore(() => ctx.call("move-token", { tokenId: clerc.id, x: home.x, y: home.y }));
    await ctx.call("move-token", { tokenId: clerc.id, x: z.x + grid, y: z.y, elevation: 0 });
    await pause(800);
    const cast = await ctx.use({ tokenId: clerc.id, itemId: sanctuary, activityType: "utility", targetTokenIds: [clerc.id] });
    if ( cast.usageMessageId ) await ctx.settle(cast.usageMessageId, { timeoutMs: 30000 }).catch(() => null);
    await pause(1500);
    const warded = async () => (await ctx.effects(clerc)).find(e => WARDED.test(e.name ?? "")) ?? null;
    const effect = await warded();
    if ( !ctx.expect(!!effect, "Sanctuary: the Clerc carries the spell's effect") ) return;
    t0 = await clientNow();
    const attack = await ctx.use({ tokenId: clerc.id, identifier: "mace", activityType: "attack", targetTokenIds: [zombi.id] });
    await ctx.settle(attack.usageMessageId, { timeoutMs: 45000 }).catch(() => null);
    f = await floats(t0);
    ctx.expect(!(await warded()), "the Clerc made an attack roll: the engine ended Sanctuary");
    ctx.expect(f.some(x => (x.kind === "effectOff") && (x.text === effect.name) && x.struck),
      `the ended effect's name « ${effect.name} » floats, struck through (${JSON.stringify(f)})`);
  }
};
