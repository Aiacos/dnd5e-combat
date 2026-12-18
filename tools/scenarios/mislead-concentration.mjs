/**
 * Issue #410, SUM-19: Mislead's Invisible condition is the spell's — it goes when the spell ends, so with the caster's concentration,
 * besides its own early end (attack roll, damage dealt, spell cast: `breaksOn`). Spells Arena (Lanceur, Allié, Cible).
 * Mislead is lent from the Player's Handbook and cast as a table does (DAS bar path, `castFromBar`), at will (the Lanceur has no slots).
 *  A. Concentration dropped by the caster (`endConcentration`).
 *  B. Concentration lost on a failed save after damage (10 damage, forced natural 1).
 *  C. Concentration replaced by another concentration spell (Bless cast on the Allié).
 *  D. The spell runs its course (none of the above): the caster stays Invisible, the double stays, the concentration stays.
 * Each part checks, right after the cast, that the caster's Invisible effect depends on the Mislead concentration (dnd5e `dependentOn`).
 * Each part starts clean (no effect, no status, no summoned token) and everything is removed at the end.
 */
import { ARENE_SORTS } from "../lib/stages.mjs";

const PHB = "Compendium.dnd-players-handbook.spells.Item.";
// The Lanceur is a Monster Manual Archmage: no spell slots, his spells are cast at will or per day (a slotted Mislead is refused
// by the engine's legality, seen on the bench 2026-12-11). At will, the spell keeps its Concentration property.
const AT_WILL = { "system.method": "atwill" };
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

function setPath(obj, path, value) {
  const keys = path.split(".");
  let o = obj;
  for ( const k of keys.slice(0, -1) ) o = (o[k] ??= {});
  o[keys.at(-1)] = value;
}

export default {
  name: "issue 410 — Mislead: the caster's Invisible ends with his concentration (SUM-19)",
  scene: ARENE_SORTS.name,

  async run(ctx) {
    const names = ["Lanceur", "Allié", "Cible"];
    const { tokens } = await ctx.scene();
    if ( !names.every(n => tokens.some(t => t.name === n)) ) { ctx.log(`${names.join(", ")} required: not applicable`); return; }
    const [caster, ally] = await Promise.all(names.map(n => ctx.token(n)));
    const tokens0 = new Set(tokens.map(t => t.id));
    const grid = ARENE_SORTS.grid;
    const home = await ctx.position(caster);
    const hp0 = await ctx.hp(caster);
    const gm = async (code, args={}) => (await ctx.call("run-script", { code, args, waitMs: 20000 })).result;
    const lent = [];
    const lend = async (uuid, extra={}) => {
      const { data } = await ctx.call("get-compendium-entry", { uuid });
      const { _id, folder, ownership, _stats, ...itemData } = data;
      setPath(itemData, "flags.dnd5e.sourceId", uuid);
      for ( const [k, v] of Object.entries(extra) ) setPath(itemData, k, v);
      const r = await ctx.call("upsert-actor-item", { actorId: caster.actorId, itemData, match: { path: "flags.dnd5e.sourceId", value: uuid } });
      lent.push(r.id);
      return r.id;
    };
    const clean = async () => {
      await gm(`const a = canvas.scene.tokens.get(args.id)?.actor; if ( a?.concentration?.effects?.size ) await a.endConcentration(); return true;`, { id: caster.id }).catch(() => {});
      await pause(800);
      for ( const t of await ctx.liveTokens() ) if ( !tokens0.has(t.id) ) await ctx.call("delete-scene-object", { type: "Token", objectId: t.id }).catch(() => {});
      for ( const id of lent.splice(0) ) await ctx.call("remove-embedded-item", { documentType: "Actor", id: caster.actorId, itemId: id }).catch(() => {});
      for ( const t of [caster, ally] ) {
        for ( const e of await ctx.effects(t) ) await ctx.call("remove-embedded-effect", { documentType: "Actor", id: t.actorId, effectId: e._id ?? e.id }).catch(() => {});
        for ( const s of ["invisible", "blessed"] ) await ctx.call("set-status", { tokenId: t.id, statusId: s, active: false }).catch(() => {});
      }
      await ctx.setHp(caster, hp0).catch(() => {});
      await pause(800);
    };
    ctx.restore(clean);
    await clean();

    const statuses = async t => (await ctx.engine("stats", { tokenId: t.id }))?.statuses ?? [];
    /** What links the caster's Invisible effect to his concentration, read on the GM client. */
    const links = () => gm(`
      const a = canvas.scene.tokens.get(args.id)?.actor;
      const conc = Array.from(a?.effects ?? []).filter(e => e.statuses.has("concentrating"));
      const inv = Array.from(a?.effects ?? []).filter(e => e.statuses.has("invisible") || /invisib/i.test(e.name));
      return {
        concentration: conc.map(e => ({ id: e.id, uuid: e.uuid, item: e.getFlag("dnd5e", "item")?.id ?? null, addDependent: typeof e.addDependent,
          dependents: (e.getFlag("dnd5e", "dependents") ?? []).map(d => d.uuid), resolved: e.getDependents().map(d => d.uuid) })),
        invisible: inv.map(e => ({ id: e.id, name: e.name, origin: e.origin, dependentOn: e.getFlag("dnd5e", "dependentOn") ?? null,
          duration: e.duration?.seconds ?? null }))
      };`, { id: caster.id });
    const present = async id => (await ctx.liveTokens()).some(t => t.id === id);
    const waitStatus = async (t, status, wanted) => {
      let has = !wanted;
      for ( let n = 0; (n < 20) && (has !== wanted); n++ ) { await pause(500); has = (await statuses(t)).includes(status); }
      return has;
    };
    /** Mislead through the bar path (like the DAS bar: `activity.use`, dnd5e places the double); the engine's form window answered. */
    const barCast = async itemId => {
      const issues = await ctx.engine("issues", { tokenId: caster.id, itemId, activityType: "summon" }).catch(err => [`(${err.message})`]);
      ctx.log(`legality before the bar cast: ${issues.join(" | ") || "nothing refused"}`);
      await ctx.engine("castFromBar", { tokenId: caster.id, itemId, x: home.x + (2 * grid), y: home.y });
      for ( let n = 0; n < 30; n++ ) {
        await pause(500);
        const asked = ((await ctx.call("list-dialogs", { dialogsOnly: true })).windows ?? []).find(d => (d.buttons ?? []).some(b => b.action === "summon"));
        if ( asked ) await ctx.call("answer-dialog", { id: asked.id, button: "summon" }).catch(() => {});
        const got = await ctx.engine("summonCaptured");
        if ( got?.tokens?.length ) return got.tokens[0];
      }
      return null;
    };
    const part = async (label, cast, end, { ends=true }={}) => {
      try {
        const double = await cast();
        if ( !ctx.expect(!!double, `${label}: the double appears`) ) return;
        const invisible = await waitStatus(caster, "invisible", true);
        ctx.expect(invisible, `${label}: the caster is Invisible`);
        await pause(1000);
        const before = await links();
        ctx.log(`${label}: after the cast — ${JSON.stringify(before)}`);
        ctx.expect(before.concentration.length === 1, `${label}: the caster concentrates on Mislead (${before.concentration.length})`);
        ctx.expect(before.invisible.length > 0 && before.invisible.every(e => e.dependentOn && (e.dependentOn === before.concentration[0]?.uuid)),
          `${label}: the caster's Invisible depends on the Mislead concentration`);
        await end();
        await pause(1500);
        const after = await links();
        const still = ends ? await waitStatus(caster, "invisible", false) : (await statuses(caster)).includes("invisible");
        const doubleLeft = await present(double.id);
        const kept = after.concentration.some(c => c.item && before.concentration.some(b => b.item === c.item));
        ctx.log(`${label}: after — still Invisible: ${still}, double still there: ${doubleLeft} — ${JSON.stringify(after)}`);
        if ( ends ) {
          ctx.expect(!kept, `${label}: the concentration on Mislead is gone`);
          ctx.expect(!still, `${label}: the caster is no longer Invisible`);
          ctx.expect(!doubleLeft, `${label}: the double is gone`);
        } else {
          ctx.expect(kept, `${label}: the concentration on Mislead stays`);
          ctx.expect(still, `${label}: the caster stays Invisible`);
          ctx.expect(doubleLeft, `${label}: the double stays`);
        }
      } catch ( err ) { ctx.expect(false, `${label}: ${err.message}`); }
      finally { await clean(); }
    };
    const dropByHand = () => gm(`const a = canvas.scene.tokens.get(args.id)?.actor; await a.endConcentration(); return true;`, { id: caster.id });

    // A. Bar cast, dropped by hand.
    await part("A (bar, dropped)", async () => barCast(await lend(PHB + "phbsplMislead000", AT_WILL)), dropByHand);

    // B. Bar cast, broken by damage (failed save).
    await part("B (bar, damage)", async () => barCast(await lend(PHB + "phbsplMislead000", AT_WILL)), async () => {
      await ctx.setHp(caster, 999);
      await ctx.engine("rigD20", { face: 1, count: 1 });
      await ctx.engine("hurt", { tokenId: caster.id, amount: 10 });
      await pause(3000);
    });

    // C. Bar cast, replaced by another concentration spell.
    await part("C (bar, replaced by Bless)", async () => barCast(await lend(PHB + "phbsplMislead000", AT_WILL)), async () => {
      const bless = await lend(PHB + "phbsplBless00000");
      const used = await ctx.use({ tokenId: caster.id, itemId: bless, targetTokenIds: [ally.id], consume: false });
      if ( used?.usageMessageId ) await ctx.settle(used.usageMessageId, { timeoutMs: 30000 }).catch(() => null);
      await pause(2000);
    });

    // D. The spell runs its course: nothing ends it.
    await part("D (bar, runs its course)", async () => barCast(await lend(PHB + "phbsplMislead000", AT_WILL)), () => pause(3000), { ends: false });
  }
};
