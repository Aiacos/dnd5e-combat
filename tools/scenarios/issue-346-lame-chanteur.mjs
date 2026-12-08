/**
 * §652, issue #346: the Bladesinger's Extra Attack (Heroes of Faerûn, `hofBldExtraAttac`) — two attacks with the Attack action, and
 * one of them may be a Wizard cantrip with a casting time of an action. Arène des sorts (Héros: pre-built Barbarian, Cible).
 * Heroes of Faerûn is not installed here: the item is a stand-in, the Player's Handbook's Extra Attack (identifier `extra-attack`, no
 * activity, like the real item) lent with the Bladesinger item's compendium source, which is how the engine recognises it.
 *  - Wizard cantrip: a weapon attack, then Fire Bolt (a Wizard cantrip) counts as the second attack, not as a second action;
 *  - contrary: the same Fire Bolt noted as a Sorcerer cantrip is not taken in the Attack action (the action is spent);
 *  - contrary: without the Bladesinger's source, the PHB Extra Attack alone does not let a cantrip replace an attack.
 */
import { ARENE_SORTS } from "../lib/stages.mjs";

const PHB = "Compendium.dnd-players-handbook";
const BLADESINGER = "Compendium.dnd-heroes-faerun.options.Item.hofBldExtraAttac";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

function setPath(obj, path, value) {
  const keys = path.split(".");
  let o = obj;
  for ( const k of keys.slice(0, -1) ) o = (o[k] ??= {});
  o[keys.at(-1)] = value;
}

export default {
  name: "issue-346 — Bladesinger's Extra Attack: a Wizard cantrip in place of an attack (Arène des sorts)",
  scene: ARENE_SORTS.name,

  async run(ctx) {
    const names = ["Héros", "Cible"];
    const { tokens } = await ctx.scene();
    if ( !names.every(n => tokens.some(t => t.name === n)) ) { ctx.log(`${names.join(", ")} required (tools/arene-sorts.mjs): not applicable`); return; }
    const [hero, target] = await Promise.all(names.map(n => ctx.token(n)));
    const all = [hero, target];
    const grid = ARENE_SORTS.grid;
    const homes = new Map();
    for ( const t of all ) homes.set(t.id, await ctx.position(t));

    const lent = [];
    // `source`: the compendium source written on the lent copy (the Bladesinger's for the stand-in).
    const lend = async (t, uuid, extra={}, source=uuid) => {
      const { data } = await ctx.call("get-compendium-entry", { uuid });
      const { _id, folder, ownership, _stats, ...itemData } = data;
      setPath(itemData, "flags.dnd5e.sourceId", source);
      for ( const [k, v] of Object.entries(extra) ) setPath(itemData, k, v);
      const r = await ctx.call("upsert-actor-item", { actorId: t.actorId, itemData, match: { path: "flags.dnd5e.sourceId", value: source } });
      lent.push([t, r.id]);
      return r.id;
    };
    const unlend = async () => { for ( const [t, id] of lent.splice(0) ) await ctx.call("remove-embedded-item", { documentType: "Actor", id: t.actorId, itemId: id }).catch(() => {}); };
    const reset = async () => {
      if ( ctx.ownCombat ) await ctx.call("end-combat", { combatId: ctx.ownCombat }).catch(() => {});
      ctx.ownCombat = null;
      await unlend();
      for ( const t of all ) {
        const h = homes.get(t.id);
        await ctx.call("move-token", { tokenId: t.id, x: h.x, y: h.y, elevation: 0 }).catch(() => {});
        await ctx.setHp(t, 999);
      }
      await pause(800);
    };
    ctx.restore(reset);
    const part = async (name, fn) => {
      try { await fn(); } catch ( err ) { ctx.expect(false, `${name}: ${err.message}`); }
      await reset();
    };
    const settled = async used => (used?.usageMessageId ? ctx.settle(used.usageMessageId, { timeoutMs: 40000 }).catch(() => null) : null);
    const combatOf = async () => { const s = await ctx.combat(); return s.combat ?? s.combats?.[0] ?? s; };
    const startFight = async order => {
      await ctx.startCombat(order);
      const c = await combatOf();
      for ( const [i, t] of order.entries() ) {
        await ctx.call("set-initiative", { combatantId: c.combatants.find(x => x.tokenId === t.id).id, value: 20 - 5 * i, combatId: ctx.ownCombat });
      }
      for ( let i = 0; i < 6; i++ ) {
        const now = await combatOf();
        if ( now.combatants?.find(x => x.id === now.currentCombatantId)?.tokenId === order[0].id ) break;
        await ctx.call("previous-turn", { combatId: ctx.ownCombat }); await pause(1200);
      }
      await pause(1500);
    };
    const budget = t => ctx.engine("budget", { tokenId: t.id });

    // One weapon attack, then Fire Bolt noted as a cantrip of `spellClass`. Returns the budget after the first attack and whether
    // the engine refuses Fire Bolt at that point (null without an equipped weapon).
    const attackThenBolt = async ({ source, spellClass }) => {
      await lend(hero, `${PHB}.classes.Item.phbbrbExtraAttac`, {}, source);
      const bolt = await lend(hero, `${PHB}.spells.Item.phbsplFireBolt00`, { "system.method": "atwill", "system.sourceItem": `class:${spellClass}` });
      const actor = await ctx.call("get-actor", { actorId: hero.actorId });
      const weapon = (actor.items ?? []).find(i => (i.type === "weapon") && i.system?.equipped && (i.system?.type?.value !== "natural"));
      if ( !ctx.expect(!!weapon, `an equipped weapon (${weapon?.name ?? "none"})`) ) return null;
      const p = await ctx.position(target);
      await ctx.call("move-token", { tokenId: hero.id, x: p.x - grid, y: p.y, elevation: 0 }); await pause(800);
      await startFight([hero, target]);
      await settled(await ctx.use({ tokenId: hero.id, itemId: weapon._id, activityType: "attack", targetTokenIds: [target.id] }));
      await pause(1500);
      const mid = await budget(hero);
      const issues = await ctx.engine("issues", { tokenId: hero.id, itemId: bolt }).catch(() => null);
      // The engine answers with the refusal texts (localised), an empty list when the use is allowed.
      const refusals = Array.isArray(issues) ? issues : [String(issues ?? "")].filter(Boolean);
      return { mid, refused: refusals.length > 0, issues: JSON.stringify(refusals), bolt };
    };

    await part("Bladesinger, Wizard cantrip", async () => {
      const r = await attackThenBolt({ source: BLADESINGER, spellClass: "wizard" });
      if ( !r ) return;
      ctx.expect(r.mid?.attacks?.granted === 2 && r.mid?.attacks?.used === 1, `the Attack action opens two attacks, one made (${JSON.stringify(r.mid?.attacks)})`);
      ctx.expect(!r.refused, `Fire Bolt inside the Attack action: not refused (${r.issues})`);
      await settled(await ctx.use({ tokenId: hero.id, itemId: r.bolt, activityType: "attack", targetTokenIds: [target.id] }));
      await pause(1500);
      const after = await budget(hero);
      ctx.expect(after?.attacks?.used === 2 && after?.action === 0 && after?.bonus === r.mid?.bonus,
        `Fire Bolt counts as the second attack (${JSON.stringify(after?.attacks)}, action ${after?.action}, bonus action ${after?.bonus})`);
    });

    await part("Bladesinger, Sorcerer cantrip (contrary)", async () => {
      const r = await attackThenBolt({ source: BLADESINGER, spellClass: "sorcerer" });
      if ( !r ) return;
      ctx.expect(r.mid?.attacks?.granted === 2, `still two attacks (${JSON.stringify(r.mid?.attacks)})`);
      ctx.expect(r.refused, `a Sorcerer cantrip is a Magic action: refused once the action is spent (${r.issues})`);
    });

    await part("Plain Extra Attack (contrary)", async () => {
      const r = await attackThenBolt({ source: `${PHB}.classes.Item.phbbrbExtraAttac`, spellClass: "wizard" });
      if ( !r ) return;
      ctx.expect(r.mid?.attacks?.granted === 2, `two attacks (${JSON.stringify(r.mid?.attacks)})`);
      ctx.expect(r.refused, `no cantrip in place of an attack without the Bladesinger's feature (${r.issues})`);
    });
  }
};
