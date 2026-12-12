/**
 * Spells spec SPL-07 and SPL-10 (§22, §17.3, §225, §408, §411): what stops a spell before it goes, read in the legality window.
 * « Arène des refus » (`node tools/arene-refus.mjs`), GM side. The Mage des refus gets Mind Sliver (a save, 60 ft, "one creature you can
 * see") at will, and the Rage of the Player's Handbook, lent.
 *  0. Opposite: Mind Sliver on the Mannequin, nothing wrong — no window.
 *  1. Charmed by the Guerrier des refus (an effect whose origin is one of its items; the Mannequin has none): Mind Sliver on the
 *     Guerrier, the window names the charm.
 *  2. The Mannequin on the Ethereal plane: the window says it is not on the same plane.
 *  3. The Mage Blinded: the window says the target cannot be seen.
 *  4. The Cible lointaine (155 ft): out of range; "Use anyway" — the spell goes, its card marked with the reason.
 *  5. Blinded and the Mannequin Ethereal at once: ONE window holds both reasons, and one "Use anyway" forces them together.
 *  6. Rage: before it, no rage reason; raging, "can't cast spells while raging"; the rage ended, the reason is gone.
 * Every refusal is given up ("Give up") except in 4 and 5. Restores statuses, effects, the lent items and Hit Points.
 */
const MODULE_ID = "dnd5e-combat";
const PHB = "Compendium.dnd-players-handbook.";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

const CHARM = /Charmed by|Charmé par/i;
const PLANE = /same plane|même plan/i;
const SIGHT = /can't be seen|pas en vue/i;
const RANGE = /out of range|hors de portée/i;
const RAGE = /While raging|En Rage/i;

export default {
  name: "spells spec — what stops a spell: charm, plane, sight, range in one forceable window; no spell while raging",
  scene: "Arène des refus",

  async run(ctx) {
    const mage = await ctx.token("Mage des refus");
    const dummy = await ctx.token("Mannequin des refus");
    const far = await ctx.token("Cible lointaine des refus");
    const fighter = await ctx.token("Guerrier des refus");
    const hp = { dummy: await ctx.hp(dummy), far: await ctx.hp(far), fighter: await ctx.hp(fighter) };
    ctx.restore(async () => { await ctx.setHp(dummy, hp.dummy); await ctx.setHp(far, hp.far); await ctx.setHp(fighter, hp.fighter); });
    const sliver = await ctx.ensureItem(mage, `${PHB}spells.Item.phbsplMindSliver`, { system: { method: "atwill" } });
    const before = new Set((await ctx.effects(mage)).map(e => e._id ?? e.id));
    const others = new Map();
    for ( const t of [dummy, far, fighter] ) others.set(t.id, new Set((await ctx.effects(t)).map(e => e._id ?? e.id)));
    ctx.restore(async () => {
      for ( const t of [dummy, far, fighter] ) {
        for ( const e of (await ctx.effects(t)).filter(e => !others.get(t.id).has(e._id ?? e.id)) ) {
          await ctx.call("remove-embedded-effect", { documentType: "Actor", id: t.actorId, effectId: e._id ?? e.id }).catch(() => {});
        }
      }
    });
    const status = (t, statusId, active) => ctx.call("set-status", { tokenId: t.id, statusId, active });
    ctx.restore(async () => {
      await status(mage, "blinded", false).catch(() => {});
      await status(dummy, "ethereal", false).catch(() => {});
      for ( const e of (await ctx.effects(mage)).filter(e => !before.has(e._id ?? e.id)) ) {
        await ctx.call("remove-embedded-effect", { documentType: "Actor", id: mage.actorId, effectId: e._id ?? e.id }).catch(() => {});
      }
    });

    /** The legality window of the Mage, or null after `ms`. */
    const legality = async (ms=5000) => {
      for ( const stop = Date.now() + ms; Date.now() < stop; ) {
        const r = await ctx.call("list-dialogs", { dialogsOnly: true, waitMs: 1000 }).catch(() => null);
        const d = (r?.windows ?? []).find(w => (w.title ?? "").endsWith(` — ${mage.name}`) && (w.buttons ?? []).some(b => b.action === "go"));
        if ( d ) return d;
      }
      return null;
    };
    ctx.restore(async () => { const d = await legality(300); if ( d ) await ctx.call("answer-dialog", { id: d.id, button: "cancel" }).catch(() => {}); });
    const textOf = d => [d?.title, d?.content, d?.text, ...(d?.lines ?? [])].filter(Boolean).join(" ");
    /** Mind Sliver at `target`, as a click would (nothing confirmed); the window, answered with `button`, or null. */
    const attempt = async (target, button="cancel") => {
      await ctx.call("use-activity", { tokenId: mage.id, itemId: sliver, activityType: "save", configure: false, targetTokenIds: [target.id],
        usageConfig: { [MODULE_ID]: { autoReact: "none" } } });
      const d = await legality();
      if ( d ) await ctx.call("answer-dialog", { id: d.id, button });
      await pause(1500);
      return d;
    };
    const overriddenSince = async since => (await ctx.messagesSince(since)).filter(m => m.flags?.[MODULE_ID]?.overridden?.length);

    // 0. Nothing wrong: no window.
    let d = await attempt(dummy);
    ctx.expect(!d, `Mind Sliver on the Mannequin, nothing wrong: no window${d ? ` (${textOf(d).slice(0, 200)})` : ""}`);

    // 1. Charmed by the Guerrier.
    // The engine reads the charmer through the effect's origin item (adapter/engine/facts.mjs, `originActorOf`).
    // The Guerrier is the charmer: the Mannequin carries no item.
    const charmerItem = ((await ctx.call("get-actor", { actorId: fighter.actorId })).items ?? [])[0]?._id;
    if ( !ctx.expect(!!charmerItem, "the Guerrier has an item to stand as the charm's origin") ) return;
    await ctx.call("upsert-embedded-effect", { documentType: "Actor", id: mage.actorId,
      effectData: { name: "Bench charm (SPL-10)", statuses: ["charmed"], origin: `Actor.${fighter.actorId}.Item.${charmerItem}`,
        flags: { [MODULE_ID]: { benchCharm: true } } },
      match: { path: `flags.${MODULE_ID}.benchCharm`, value: true } });
    await pause(800);
    d = await attempt(fighter);
    ctx.expect(!!d && CHARM.test(textOf(d)), `charmed by the Guerrier: Mind Sliver on it, the window names the charm (${textOf(d).slice(0, 200) || "no window"})`);
    for ( const e of (await ctx.effects(mage)).filter(e => e.flags?.[MODULE_ID]?.benchCharm || (e.name === "Bench charm (SPL-10)")) ) await ctx.call("remove-embedded-effect", { documentType: "Actor", id: mage.actorId, effectId: e._id ?? e.id });
    await pause(800);

    // 2. The Mannequin on the Ethereal plane.
    await status(dummy, "ethereal", true);
    await pause(800);
    d = await attempt(dummy);
    ctx.expect(!!d && PLANE.test(textOf(d)), `the Mannequin Ethereal: the window says another plane (${textOf(d).slice(0, 200) || "no window"})`);
    await status(dummy, "ethereal", false);

    // 3. The Mage Blinded: Mind Sliver targets a creature the caster can see.
    await status(mage, "blinded", true);
    await pause(800);
    d = await attempt(dummy);
    ctx.expect(!!d && SIGHT.test(textOf(d)), `the Mage Blinded: the window says the target is not seen (${textOf(d).slice(0, 200) || "no window"})`);
    await status(mage, "blinded", false);
    await pause(800);

    // 4. Out of range, forced.
    let since = await ctx.lastMessageId();
    d = await attempt(far, "go");
    ctx.expect(!!d && RANGE.test(textOf(d)), `the Cible lointaine (155 ft): the window says out of range (${textOf(d).slice(0, 200) || "no window"})`);
    await pause(2500);
    let marked = await overriddenSince(since);
    ctx.expect(marked.length > 0 && marked.some(m => m.flags[MODULE_ID].overridden.some(r => RANGE.test(r))),
      `"Use anyway": the spell goes, its card marked with the range reason (${marked.length} marked card(s))`);

    // 5. Two target reasons in one window, forced together.
    await status(mage, "blinded", true);
    await status(dummy, "ethereal", true);
    await pause(800);
    since = await ctx.lastMessageId();
    d = await attempt(dummy, "go");
    const both = textOf(d);
    ctx.expect(!!d && SIGHT.test(both) && PLANE.test(both), `blinded and the target Ethereal: one window with both reasons (${both.slice(0, 240) || "no window"})`);
    await pause(2500);
    const again = await legality(1500);
    ctx.expect(!again, "one \"Use anyway\" is enough: no second window for the other reason");
    marked = await overriddenSince(since);
    const reasons = marked.flatMap(m => m.flags[MODULE_ID].overridden);
    ctx.expect(reasons.some(r => SIGHT.test(r)) && reasons.some(r => PLANE.test(r)), `the card carries both forced reasons (${reasons.join(" | ") || "none"})`);
    await status(mage, "blinded", false);
    await status(dummy, "ethereal", false);
    await pause(800);

    // 6. Rage.
    const issues = async () => ctx.engine("issues", { tokenId: mage.id, itemId: sliver });
    ctx.expect(!(await issues()).some(l => RAGE.test(l)), "before the Rage: no rage reason");
    const rage = await ctx.ensureItem(mage, `${PHB}classes.Item.phbbrbRage000000`);
    await ctx.use({ tokenId: mage.id, itemId: rage });
    await pause(2500);
    const raging = await issues();
    ctx.expect(raging.some(l => RAGE.test(l)), `raging: "can't cast spells while raging" (${raging.join(" | ") || "no reason"})`);
    for ( const e of (await ctx.effects(mage)).filter(e => !before.has(e._id ?? e.id)) ) {
      await ctx.call("remove-embedded-effect", { documentType: "Actor", id: mage.actorId, effectId: e._id ?? e.id }).catch(() => {});
    }
    await pause(1500);
    const after = await issues();
    ctx.expect(!after.some(l => RAGE.test(l)), `the Rage ended: the reason is gone (${after.join(" | ") || "no reason"})`);

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(x => x.message ?? x.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
