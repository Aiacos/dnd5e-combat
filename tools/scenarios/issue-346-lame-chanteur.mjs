/**
 * §652, issue #346: the Bladesinger's Extra Attack (Heroes of Faerûn, `hofBldExtraAttac`) — two attacks with the Attack action, and
 * one of them may be a Wizard cantrip with a casting time of an action. Arène des sorts (Héros: pre-built Barbarian, Cible).
 * Heroes of Faerûn is not installed here: the item is a stand-in, the Player's Handbook's Extra Attack (identifier `extra-attack`, no
 * activity, like the real item) lent with the Bladesinger item's compendium source, which is how the engine recognises it.
 *  - Wizard cantrip: a weapon attack, then Fire Bolt (a Wizard cantrip) counts as the second attack, not as a second action;
 *  - contrary: the same Fire Bolt noted as a Sorcerer cantrip is not taken in the Attack action (the action is spent);
 *  - contrary: without the Bladesinger's source, the PHB Extra Attack alone does not let a cantrip replace an attack.
 * §652: one casting per feature in an Attack action ("in place of ONE of those attacks"):
 *  - Fire Bolt first opens the Attack action; a second Fire Bolt is refused with its own reason, a weapon attack is not;
 *  - the « do it anyway » window: given up, nothing spent; forced, counted as the second attack, the card carries the reason and
 *    the GM is alerted.
 * §652, Improved War Magic: only a level 1 or 2 Wizard spell replaces two attacks (installed English text). Héros with Devouring Blade
 * (three attacks) and Improved War Magic, after a weapon attack: Ray of Sickness (level 1) is allowed and takes the two attacks left;
 * Fire Bolt (a cantrip) is refused with its own reason, given up then forced (counted as two attacks, reason on the card, GM alerted).
 */
import { readFileSync } from "node:fs";
import { ARENE_SORTS } from "../lib/stages.mjs";

const MODULE_ID = "dnd5e-combat";
const LANGS = ["en", "fr", "pt-BR", "it"].map(l => JSON.parse(readFileSync(new URL(`../../module/lang/${l}.json`, import.meta.url), "utf-8")));
/** A refusal's text in every language, cut before the parenthesis (enough to recognise it). */
const reasonOf = key => { const all = LANGS.map(l => l[`DND5ECOMBAT.Souci.${key}`]?.split(" (")[0]).filter(Boolean);
  return text => all.some(r => String(text ?? "").includes(r)); };
const isReason = reasonOf("spellInAttackUsed");
const isLevelReason = reasonOf("spellInAttackLevel");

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

    const issuesOf = async itemId => { const r = await ctx.engine("issues", { tokenId: hero.id, itemId }).catch(() => null); return Array.isArray(r) ? r : [String(r ?? "")].filter(Boolean); };
    // The do-it-anyway window of a use, given up (`cancel`) or forced (`go`); `reason` recognises the refusal's text.
    const legality = async (reason, ms=10000) => {
      for ( const stop = Date.now() + ms; Date.now() < stop; ) {
        const r = await ctx.call("list-dialogs", { dialogsOnly: true, waitMs: 1000 }).catch(() => null);
        const d = (r?.windows ?? []).find(w => (w.title ?? "").endsWith(` — ${hero.name}`) || reason(`${w.content ?? w.text ?? ""}`));
        if ( d ) return d;
      }
      return null;
    };
    ctx.restore(async () => { const d = await legality(() => false, 300); if ( d ) await ctx.call("answer-dialog", { id: d.id, button: "cancel" }).catch(() => {}); });
    const usages = (messages, reason) => messages.filter(m => (m.type === "usage") && (m.flags?.[MODULE_ID]?.overridden ?? []).some(reason));
    const alerts = (messages, reason) => messages.filter(m => reason(m.flags?.[MODULE_ID]?.gmAlert?.text));
    const attempt = async (itemId, button, reason) => {
      const since = await ctx.lastMessageId();
      // `ctx.use` confirms for the engine by default: here the legality must ask.
      const using = ctx.use({ tokenId: hero.id, itemId, activityType: "attack", targetTokenIds: [target.id],
        usageConfig: { [MODULE_ID]: { confirmed: false } } }).catch(err => ({ error: err.message }));
      const d = await legality(reason);
      if ( !d ) { await using; return { window: null, messages: await ctx.messagesSince(since) }; }
      const lines = `${d.content ?? d.text ?? ""}`;
      await ctx.call("answer-dialog", { id: d.id, button });
      const used = await using;
      if ( button === "go" ) await settled(used);
      let messages = [];
      for ( const stop = Date.now() + ((button === "go") ? 15000 : 2500); Date.now() < stop; await pause(500) ) {
        messages = await ctx.messagesSince(since);
        if ( (button === "go") && usages(messages, reason).length && alerts(messages, reason).length ) break;
      }
      return { window: d, lines, messages };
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

    await part("One cantrip per Attack action, forceable", async () => {
      await lend(hero, `${PHB}.classes.Item.phbbrbExtraAttac`, {}, BLADESINGER);
      const bolt = await lend(hero, `${PHB}.spells.Item.phbsplFireBolt00`, { "system.method": "atwill", "system.sourceItem": "class:wizard" });
      const actor = await ctx.call("get-actor", { actorId: hero.actorId });
      const weapon = (actor.items ?? []).find(i => (i.type === "weapon") && i.system?.equipped && (i.system?.type?.value !== "natural"));
      if ( !ctx.expect(!!weapon, `an equipped weapon (${weapon?.name ?? "none"})`) ) return;
      const p = await ctx.position(target);
      await ctx.call("move-token", { tokenId: hero.id, x: p.x - grid, y: p.y, elevation: 0 }); await pause(800);
      await startFight([hero, target]);
      ctx.expect(!(await issuesOf(bolt)).length, "Fire Bolt first: allowed");
      await settled(await ctx.use({ tokenId: hero.id, itemId: bolt, activityType: "attack", targetTokenIds: [target.id] }));
      await pause(1500);
      let b = await budget(hero);
      ctx.expect(b?.attacks?.granted === 2 && b?.attacks?.used === 1 && b?.action === 0,
        `Fire Bolt opens the Attack action (${JSON.stringify(b?.attacks)}, action ${b?.action})`);
      ctx.expect(JSON.stringify(b?.spellsInAttack) === JSON.stringify(["bladesinger-extra-attack"]), `the feature's casting is recorded (${JSON.stringify(b?.spellsInAttack)})`);
      const second = await issuesOf(bolt);
      ctx.expect(second.some(isReason), `a second Fire Bolt: one casting per Attack action (${second.join(" | ")})`);
      ctx.expect(!(await issuesOf(weapon._id)).length, "a weapon attack after the cantrip: allowed");

      const giveUp = await attempt(bolt, "cancel", isReason);
      if ( ctx.expect(!!giveUp.window, "second Fire Bolt: the do-it-anyway window opens") ) {
        if ( giveUp.lines ) ctx.expect(isReason(giveUp.lines), `the window gives the reason (${giveUp.lines.replace(/<[^>]+>/g, " ").slice(0, 200)})`);
        b = await budget(hero);
        ctx.expect(b?.attacks?.used === 1, `given up: nothing spent (${JSON.stringify(b?.attacks)})`);
      }
      const forced = await attempt(bolt, "go", isReason);
      if ( !ctx.expect(!!forced.window, "again: the window opens") ) return;
      ctx.expect(usages(forced.messages, isReason).length > 0, "forced: the card carries the reason");
      ctx.expect(alerts(forced.messages, isReason).length > 0, "forced: the GM is alerted with the reason");
      b = await budget(hero);
      ctx.expect(b?.attacks?.used === 2 && b?.action === 0, `forced: counted as the second attack (${JSON.stringify(b?.attacks)}, action ${b?.action})`);
    });

    await part("Improved War Magic: a level 1 or 2 spell, not a cantrip (forceable)", async () => {
      await lend(hero, `${PHB}.classes.Item.phbbrbExtraAttac`);
      await lend(hero, `${PHB}.classes.Item.phbinvDevouringB`);
      await lend(hero, `${PHB}.classes.Item.phbftrImprovedWa`);
      const bolt = await lend(hero, `${PHB}.spells.Item.phbsplFireBolt00`, { "system.method": "atwill", "system.sourceItem": "class:wizard" });
      const ray = await lend(hero, `${PHB}.spells.Item.phbsplRayofSickn`, { "system.method": "atwill", "system.sourceItem": "class:wizard" });
      const actor = await ctx.call("get-actor", { actorId: hero.actorId });
      const weapon = (actor.items ?? []).find(i => (i.type === "weapon") && i.system?.equipped && (i.system?.type?.value !== "natural"));
      if ( !ctx.expect(!!weapon, `an equipped weapon (${weapon?.name ?? "none"})`) ) return;
      const p = await ctx.position(target);
      await ctx.call("move-token", { tokenId: hero.id, x: p.x - grid, y: p.y, elevation: 0 }); await pause(800);
      await startFight([hero, target]);
      await settled(await ctx.use({ tokenId: hero.id, itemId: weapon._id, activityType: "attack", targetTokenIds: [target.id] }));
      await pause(1500);
      let b = await budget(hero);
      if ( !ctx.expect(b?.attacks?.granted === 3 && b?.attacks?.used === 1, `the Attack action opens three attacks, one made (${JSON.stringify(b?.attacks)})`) ) return;
      ctx.expect(!(await issuesOf(ray)).length, "Ray of Sickness (level 1) in place of the two attacks left: allowed");
      const cantrip = await issuesOf(bolt);
      ctx.expect(cantrip.some(isLevelReason), `Fire Bolt through Improved War Magic: refused, a level 1 or 2 spell (${cantrip.join(" | ")})`);
      const giveUp = await attempt(bolt, "cancel", isLevelReason);
      if ( ctx.expect(!!giveUp.window, "Fire Bolt: the do-it-anyway window opens") ) {
        if ( giveUp.lines ) ctx.expect(isLevelReason(giveUp.lines), `the window gives the reason (${giveUp.lines.replace(/<[^>]+>/g, " ").slice(0, 200)})`);
        b = await budget(hero);
        ctx.expect(b?.attacks?.used === 1, `given up: nothing spent (${JSON.stringify(b?.attacks)})`);
      }
      const forced = await attempt(bolt, "go", isLevelReason);
      if ( !ctx.expect(!!forced.window, "again: the window opens") ) return;
      ctx.expect(usages(forced.messages, isLevelReason).length > 0, "forced: the card carries the reason");
      ctx.expect(alerts(forced.messages, isLevelReason).length > 0, "forced: the GM is alerted with the reason");
      b = await budget(hero);
      ctx.expect(b?.attacks?.used === 3, `forced: counted as the two attacks left (${JSON.stringify(b?.attacks)})`);
    });

    await part("Improved War Magic: Ray of Sickness takes two attacks", async () => {
      await lend(hero, `${PHB}.classes.Item.phbbrbExtraAttac`);
      await lend(hero, `${PHB}.classes.Item.phbinvDevouringB`);
      await lend(hero, `${PHB}.classes.Item.phbftrImprovedWa`);
      const ray = await lend(hero, `${PHB}.spells.Item.phbsplRayofSickn`, { "system.method": "atwill", "system.sourceItem": "class:wizard" });
      const actor = await ctx.call("get-actor", { actorId: hero.actorId });
      const weapon = (actor.items ?? []).find(i => (i.type === "weapon") && i.system?.equipped && (i.system?.type?.value !== "natural"));
      if ( !ctx.expect(!!weapon, `an equipped weapon (${weapon?.name ?? "none"})`) ) return;
      const p = await ctx.position(target);
      await ctx.call("move-token", { tokenId: hero.id, x: p.x - grid, y: p.y, elevation: 0 }); await pause(800);
      await startFight([hero, target]);
      await settled(await ctx.use({ tokenId: hero.id, itemId: weapon._id, activityType: "attack", targetTokenIds: [target.id] }));
      await pause(1500);
      await settled(await ctx.use({ tokenId: hero.id, itemId: ray, activityType: "attack", targetTokenIds: [target.id] }));
      await pause(1500);
      const b = await budget(hero);
      ctx.expect(b?.attacks?.used === 3 && b?.action === 0 && JSON.stringify(b?.spellsInAttack) === JSON.stringify(["improved-war-magic"]),
        `Ray of Sickness counts as two attacks (${JSON.stringify(b?.attacks)}, action ${b?.action}, ${JSON.stringify(b?.spellsInAttack)})`);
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
