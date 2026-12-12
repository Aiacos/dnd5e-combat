/**
 * §652, issue #346: the Bladesinger's Extra Attack (Heroes of Faerûn, `hofBldExtraAttac`) — two attacks with the Attack action, and
 * one of them may be a Wizard cantrip with a casting time of an action. Arène des sorts (Héros: pre-built Barbarian, Cible).
 * First parts: a stand-in, the Player's Handbook's Extra Attack (identifier `extra-attack`, no activity, like the real item) lent with
 * the Bladesinger item's compendium source, which is how the engine recognises it.
 * §662, the real item (Heroes of Faerûn 2.1.1, read on disk: `extra-attack`, no activity, no effect), imported as a drop from the
 * compendium does it, with the Player's Handbook's Fire Bolt / Ray of Sickness noted as Wizard spells. Needs the module active: the
 * bench turns it on for a pass (`ACTIVER=dnd-heroes-faerun`); without it these parts say "not applicable".
 *  - read as `bladesinger-extra-attack` by its compendium source alone; weapon then Fire Bolt = two attacks, a third refused;
 *  - Fire Bolt first, a second Fire Bolt refused (one casting), given up / forced;
 *  - contraries: Ray of Sickness (level 1) after a weapon attack is refused as a Magic action, forced it is no attack; Ray first does
 *    not open the Attack action; Mending (a Wizard cantrip cast in 1 minute) takes no attack; a Sorcerer cantrip is refused.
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

    // The real Heroes of Faerûn item (2.1.1: identifier `extra-attack`, no activity, no effect). The module is not active in `dnd-6`:
    // the bench turns it on in its world copy (`ACTIVER=dnd-heroes-faerun`); without it these parts are not applicable.
    const hof = (await ctx.call("run-script", { code: `return !!game.modules.get("dnd-heroes-faerun")?.active;` }).catch(() => null))?.result === true;
    if ( !hof ) { ctx.log("dnd-heroes-faerun inactive: the real item's parts are not applicable (ACTIVER=dnd-heroes-faerun)"); }
    else {
      // Imported as a drop from the compendium does it (`fromCompendium`: `_stats.compendiumSource`, no `flags.dnd5e.sourceId`).
      const importReal = async (t, uuid, system={}) => {
        const r = await ctx.call("run-script", { code: `
          const actor = canvas.tokens.get(args.tokenId)?.actor;
          const doc = await fromUuid(args.uuid);
          if ( !actor || !doc ) return { error: "absent" };
          const data = game.items.fromCompendium(doc, { keepId: false });
          foundry.utils.mergeObject(data, { system: args.system });
          if ( (data.type === "spell") && !data.system.prepared ) data.system.prepared = 1;
          const [item] = await actor.createEmbeddedDocuments("Item", [data]);
          return { itemId: item.id, identifier: item.system.identifier, source: item._stats?.compendiumSource ?? null,
            sourceId: item.flags?.dnd5e?.sourceId ?? null, activities: item.system.activities?.size ?? 0, effects: item.effects.size };`,
        args: { tokenId: t.id, uuid, system }, waitMs: 20000 });
        const res = r?.result;
        if ( !res?.itemId ) throw new Error(`import ${uuid}: ${res?.error ?? "no item"}`);
        lent.push([t, res.itemId]);
        return res;
      };
      const wizardSpell = (id, extra={}) => importReal(hero, `${PHB}.spells.Item.${id}`, { sourceItem: "class:wizard", ...extra });
      const weaponOf = async () => { const actor = await ctx.call("get-actor", { actorId: hero.actorId });
        return (actor.items ?? []).find(i => (i.type === "weapon") && i.system?.equipped && (i.system?.type?.value !== "natural")); };
      const fightNext = async () => {
        const p = await ctx.position(target);
        await ctx.call("move-token", { tokenId: hero.id, x: p.x - grid, y: p.y, elevation: 0 }); await pause(800);
        await startFight([hero, target]);
      };

      await part("Real item: imported as from the compendium, read as the Bladesinger's", async () => {
        const feat = await importReal(hero, BLADESINGER);
        ctx.expect(feat.identifier === "extra-attack" && feat.source === BLADESINGER && !feat.sourceId && feat.activities === 0 && feat.effects === 0,
          `the installed item: identifier extra-attack, no activity or effect, compendium source only (${JSON.stringify(feat)})`);
        const entry = (await ctx.call("run-script", { code: `
          const item = canvas.tokens.get(args.tokenId)?.actor?.items.get(args.itemId);
          const c = game.modules.get("dnd5e-combat").api.content.of(item);
          return (c?.entry ?? c)?.spellsInAttack ?? null;`,
        args: { tokenId: hero.id, itemId: feat.itemId } }).catch(() => null))?.result;
        ctx.expect(entry?.maxLevel === 0 && entry?.class === "wizard" && !(entry?.attacks > 1),
          `api.content.of: the Bladesinger's rule, one Wizard cantrip for one attack (${JSON.stringify(entry)})`);
      });

      await part("Real item: a weapon attack, then a Wizard cantrip as the second attack", async () => {
        await importReal(hero, BLADESINGER);
        const bolt = (await wizardSpell("phbsplFireBolt00")).itemId;
        const weapon = await weaponOf();
        if ( !ctx.expect(!!weapon, `an equipped weapon (${weapon?.name ?? "none"})`) ) return;
        await fightNext();
        await settled(await ctx.use({ tokenId: hero.id, itemId: weapon._id, activityType: "attack", targetTokenIds: [target.id] }));
        await pause(1500);
        const mid = await budget(hero);
        ctx.expect(mid?.attacks?.granted === 2 && mid?.attacks?.used === 1, `two attacks, one made (${JSON.stringify(mid?.attacks)})`);
        ctx.expect(!(await issuesOf(bolt)).length, "Fire Bolt (Wizard) in place of the second attack: allowed");
        await settled(await ctx.use({ tokenId: hero.id, itemId: bolt, activityType: "attack", targetTokenIds: [target.id] }));
        await pause(1500);
        const after = await budget(hero);
        ctx.expect(after?.attacks?.used === 2 && after?.action === 0 && after?.bonus === mid?.bonus
          && JSON.stringify(after?.spellsInAttack) === JSON.stringify(["bladesinger-extra-attack"]),
          `Fire Bolt counts as the second attack, through the Bladesinger's feature (${JSON.stringify(after?.attacks)}, action ${after?.action}, bonus ${after?.bonus}, ${JSON.stringify(after?.spellsInAttack)})`);
        ctx.expect((await issuesOf(weapon._id)).length > 0, "both attacks made: a third attack is refused");
      });

      await part("Real item: one cantrip per Attack action, forceable", async () => {
        await importReal(hero, BLADESINGER);
        const bolt = (await wizardSpell("phbsplFireBolt00")).itemId;
        const weapon = await weaponOf();
        if ( !ctx.expect(!!weapon, `an equipped weapon (${weapon?.name ?? "none"})`) ) return;
        await fightNext();
        await settled(await ctx.use({ tokenId: hero.id, itemId: bolt, activityType: "attack", targetTokenIds: [target.id] }));
        await pause(1500);
        let b = await budget(hero);
        ctx.expect(b?.attacks?.granted === 2 && b?.attacks?.used === 1 && b?.action === 0,
          `Fire Bolt first opens the Attack action (${JSON.stringify(b?.attacks)}, action ${b?.action})`);
        const second = await issuesOf(bolt);
        ctx.expect(second.some(isReason), `a second Fire Bolt: refused, one casting per Attack action (${second.join(" | ")})`);
        ctx.expect(!(await issuesOf(weapon._id)).length, "a weapon attack after the cantrip: allowed");
        const giveUp = await attempt(bolt, "cancel", isReason);
        if ( ctx.expect(!!giveUp.window, "second Fire Bolt: the do-it-anyway window opens") ) {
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

      await part("Real item: a levelled Wizard spell does not replace an attack (contrary)", async () => {
        await importReal(hero, BLADESINGER);
        const ray = (await wizardSpell("phbsplRayofSickn", { method: "atwill" })).itemId;
        const weapon = await weaponOf();
        if ( !ctx.expect(!!weapon, `an equipped weapon (${weapon?.name ?? "none"})`) ) return;
        await fightNext();
        await settled(await ctx.use({ tokenId: hero.id, itemId: weapon._id, activityType: "attack", targetTokenIds: [target.id] }));
        await pause(1500);
        const mid = await budget(hero);
        ctx.expect(mid?.attacks?.granted === 2 && mid?.attacks?.used === 1 && mid?.action === 0, `one attack made, the action spent (${JSON.stringify(mid?.attacks)}, action ${mid?.action})`);
        const refusals = await issuesOf(ray);
        ctx.expect(refusals.length > 0 && !refusals.some(isReason) && !refusals.some(isLevelReason),
          `Ray of Sickness (level 1): refused as a Magic action once the action is spent, not as an attack (${refusals.join(" | ")})`);
        const forced = await attempt(ray, "go", t => refusals.some(r => String(t ?? "").includes(r.split(" (")[0])));
        if ( ctx.expect(!!forced.window, "Ray of Sickness: the do-it-anyway window opens") ) {
          const b = await budget(hero);
          ctx.expect(b?.attacks?.used === 1 && !(b?.spellsInAttack ?? []).length,
            `forced: not counted as an attack, the feature unused (${JSON.stringify(b?.attacks)}, ${JSON.stringify(b?.spellsInAttack)})`);
        }
      });

      await part("Real item: a levelled Wizard spell first does not open the Attack action (contrary)", async () => {
        await importReal(hero, BLADESINGER);
        const ray = (await wizardSpell("phbsplRayofSickn", { method: "atwill" })).itemId;
        const weapon = await weaponOf();
        if ( !ctx.expect(!!weapon, `an equipped weapon (${weapon?.name ?? "none"})`) ) return;
        await fightNext();
        await settled(await ctx.use({ tokenId: hero.id, itemId: ray, activityType: "attack", targetTokenIds: [target.id] }));
        await pause(1500);
        const b = await budget(hero);
        ctx.expect(b?.action === 0 && !(b?.attacks?.used > 0) && !(b?.spellsInAttack ?? []).length,
          `Ray of Sickness is a Magic action (${JSON.stringify(b?.attacks)}, action ${b?.action}, ${JSON.stringify(b?.spellsInAttack)})`);
        ctx.expect((await issuesOf(weapon._id)).length > 0, "a weapon attack after it: refused, no Attack action was taken");
      });

      await part("Real item: a Wizard cantrip cast in 1 minute does not replace an attack (contrary)", async () => {
        await importReal(hero, BLADESINGER);
        const mending = (await wizardSpell("phbsplMending000")).itemId;
        const weapon = await weaponOf();
        if ( !ctx.expect(!!weapon, `an equipped weapon (${weapon?.name ?? "none"})`) ) return;
        await fightNext();
        await settled(await ctx.use({ tokenId: hero.id, itemId: weapon._id, activityType: "attack", targetTokenIds: [target.id] }));
        await pause(1500);
        ctx.log(`Mending after a weapon attack: ${(await issuesOf(mending)).join(" | ") || "no refusal"}`);
        // `ctx.use` confirms for the engine: a refusal is forced, so only the count matters here.
        await settled(await ctx.use({ tokenId: hero.id, itemId: mending, activityType: "utility" }).catch(err => ({ error: err.message })));
        await pause(1500);
        const b = await budget(hero);
        ctx.expect(b?.attacks?.used === 1 && !(b?.spellsInAttack ?? []).length,
          `Mending (casting time 1 minute) is not taken in place of the second attack (${JSON.stringify(b?.attacks)}, ${JSON.stringify(b?.spellsInAttack)})`);
      });

      await part("Real item: a Sorcerer cantrip (contrary)", async () => {
        await importReal(hero, BLADESINGER);
        const bolt = (await importReal(hero, `${PHB}.spells.Item.phbsplFireBolt00`, { sourceItem: "class:sorcerer" })).itemId;
        const weapon = await weaponOf();
        if ( !ctx.expect(!!weapon, `an equipped weapon (${weapon?.name ?? "none"})`) ) return;
        await fightNext();
        await settled(await ctx.use({ tokenId: hero.id, itemId: weapon._id, activityType: "attack", targetTokenIds: [target.id] }));
        await pause(1500);
        const refusals = await issuesOf(bolt);
        ctx.expect(refusals.length > 0, `Fire Bolt noted as a Sorcerer cantrip: not in the Attack action, refused (${refusals.join(" | ")})`);
      });
    }

    await part("Plain Extra Attack (contrary)", async () => {
      const r = await attackThenBolt({ source: `${PHB}.classes.Item.phbbrbExtraAttac`, spellClass: "wizard" });
      if ( !r ) return;
      ctx.expect(r.mid?.attacks?.granted === 2, `two attacks (${JSON.stringify(r.mid?.attacks)})`);
      ctx.expect(r.refused, `no cantrip in place of an attack without the Bladesinger's feature (${r.issues})`);
    });
  }
};
