/**
 * Arcana Unleashed, bench campaign C3 (lot 9 6a, checks 2 and 3): items that bend the wielder's own d20.
 *  6a-2. Martialist's Quarterstaff, Trip (the added activity `dasMartialTrip00`, mark `dasMartialTripMk`): on the Magicien's turn,
 *  his
 *        attack with the staff — the attacker's own window (`attacks`, `autoReact: "first"`) takes Trip: Advantage, one charge
 *        spent, the mark on the Magicien; the hit (forced) — Trip Save on the Bandit (Strength DC 13, forced 1: Prone), no other
 *        charge spent. The mark ends at the end of the Magicien's turn (`currentTurnEnd`, fixed on the bench: it waited for his
 *        next turn).
 *  6a-3. Familiar Friend, Helpful Friend (`rollAdvantage`, `proficient`, `uses`, `self.familiarNear` 5 feet): the Magicien's
 *  familiar
 *        (Find Familiar, a stirge) next to him; an Arcana check (proficient) — dnd5e's roll dialog preselects Advantage, rolled
 *        with it: the use is spent; rolled Normal: the use is kept. An Athletics check (not proficient), or the familiar 30 feet
 *        away: no Advantage preselected.
 * Arène de test: Magicien, Bandit. Needs the module active in the bench's world copy: `ACTIVER=dnd-arcana-unleashed`.
 * Restored: lent items, familiar, positions, HP, Prone and Trip effects, combat.
 */
import { aun, available, lend } from "../lib/arcana.mjs";

const MODULE_ID = "dnd5e-combat";
const FIND_FAMILIAR = "Compendium.dnd-players-handbook.spells.Item.phbsplFindFamili";
const STIRGE = "Actor.mmStirge00000000";
const STAFF_ATTACK = "eu63YZWkNRH8HtRa";
const TRIP_MARK = "dasMartialTripMk";
const HELPFUL = "kZXZPVtaZFN11gvM";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  name: "Arcana Unleashed C3 — objets : Martialist's Quarterstaff (Trip), Familiar Friend",

  async run(ctx) {
    if ( !(await available(ctx)) ) { ctx.log("dnd-arcana-unleashed inactif : non applicable (ACTIVER=dnd-arcana-unleashed)"); return; }
    const { tokens } = await ctx.scene();
    if ( !["Magicien", "Bandit"].every(n => tokens.some(t => t.name === n)) ) { ctx.log("Magicien et Bandit requis : non applicable"); return; }
    const wizard = await ctx.token("Magicien");
    const bandit = await ctx.token("Bandit");
    const grid = await ctx.gridSize();
    const homes = new Map();
    for ( const t of [wizard, bandit] ) homes.set(t.id, { ...(await ctx.position(t)), hp: await ctx.hp(t) });
    const home = homes.get(wizard.id);
    const tokens0 = new Set((await ctx.liveTokens()).map(t => t.id));
    const actors0 = new Set((await ctx.call("list-actors", {})).map(a => a.id));
    const script = async (code, args={}) => (await ctx.call("run-script", { code, args }))?.result;
    const unrig = () => script(`CONFIG.Dice.randomUniform = foundry.dice.MersenneTwister.random; return true;`).catch(() => {});
    const rig = async (face, count) => { await unrig(); await ctx.engine("rigD20", { face, count }); };
    ctx.restore(async () => {
      await unrig();
      await ctx.call("set-status", { tokenId: bandit.id, statusId: "prone", active: false }).catch(() => {});
      await ctx.engine("familiar", { tokenId: wizard.id, clear: true }).catch(() => {});
      for ( const t of (await ctx.liveTokens()).filter(t => !tokens0.has(t.id)) ) await ctx.call("delete-scene-object", { type: "Token", objectId: t.id }).catch(() => {});
      for ( const a of await ctx.call("list-actors", {}) ) if ( !actors0.has(a.id) ) await ctx.call("trash-document", { documentType: "Actor", documentId: a.id }).catch(() => {});
      for ( const t of [wizard, bandit] ) {
        const h = homes.get(t.id);
        await ctx.call("move-token", { tokenId: t.id, x: h.x, y: h.y, elevation: h.elevation }).catch(() => {});
        await ctx.setHp(t, h.hp?.value ?? h.hp).catch(() => {});
      }
    });
    const place = (t, dx, dy) => ctx.call("move-token", { tokenId: t.id, x: home.x + (dx * grid), y: home.y + (dy * grid), elevation: 0 });
    const hasMark = () => script(`return !!canvas.tokens.get(args.t)?.actor?.effects.some(e => (e.id === args.m) || (e.origin ?? "").endsWith(args.m)
      || (e._stats?.duplicateSource ?? "").endsWith(args.m) || (e.name === "Trip"));`, { t: wizard.id, m: TRIP_MARK });
    const charges = id => script(`return canvas.tokens.get(args.t)?.actor?.items.get(args.i)?.system.uses?.spent ?? null;`, { t: wizard.id, i: id });

    await place(wizard, 0, 0);
    await place(bandit, 1, 0);
    await pause(800);

    // 6a-2. Martialist's Quarterstaff.
    const staff = (await lend(ctx, wizard, aun("items", "aunMartialistsnF"), { ready: true })).itemId;
    await ctx.startCombat([wizard, bandit]);
    const state = () => ctx.call("get-combat", { combatId: ctx.ownCombat });
    const combat = await state();
    for ( const [tok, init] of [[wizard, 20], [bandit, 5]] ) {
      const c = combat.combatants.find(x => x.tokenId === tok.id);
      if ( c ) await ctx.call("set-initiative", { combatantId: c.id, value: init, combatId: ctx.ownCombat });
    }
    const current = async () => { const c = await state(); return c.combatants?.find(x => x.id === c.currentCombatantId)?.tokenId ?? null; };
    for ( let i = 0; (i < 3) && ((await current()) !== wizard.id); i++ ) { await ctx.call("previous-turn", { combatId: ctx.ownCombat }); await pause(1500); }
    ctx.expect((await current()) === wizard.id, "tour du Magicien");
    const spent0 = await charges(staff);
    await ctx.setHp(bandit, 300);
    // Draws in order: the attack's two d20 (Advantage) show 18, then the Trip Save's d20 (offered on the hit, before the damage
    // roll) shows 1 (rigs nest: the newer one first, then the older one).
    await rig(1, 1);
    await ctx.engine("rigD20", { face: 18, count: 2 });
    const since = await ctx.lastMessageId();
    const u = await ctx.use({ tokenId: wizard.id, itemId: staff, activityType: "attack", targetTokenIds: [bandit.id],
      usageConfig: { [MODULE_ID]: { autoReact: "first" } } });
    // The attacker's own window suspends the use and relaunches it (runtime/engine/gates.mjs): the connector does not get the usage card
    // back — it is found in the chat (the attack's usage, not Trip's reaction card).
    let card = u.usageMessageId ?? null;
    for ( const stop = Date.now() + 20000; !card && (Date.now() < stop); await pause(1000) ) {
      card = (await ctx.messagesSince(since)).find(m => (m.type === "usage") && m.flags?.[MODULE_ID]?.resolution && !m.flags[MODULE_ID].reaction)?.id ?? null;
    }
    const r = card ? await ctx.settle(card, { timeoutMs: 45000 }).catch(() => null) : null;
    await pause(3000);
    let msgs = await ctx.messagesSince(since);
    // The hit's window (`attackHits`) is fired without waiting: the Trip Save comes after the verdict.
    for ( const stop = Date.now() + 15000; !msgs.some(m => (m.type === "save") && (m.alias === "Bandit")) && (Date.now() < stop); await pause(1000) ) {
      msgs = await ctx.messagesSince(since);
    }
    const attack = msgs.find(m => m.type === "attack");
    const t = r?.targets?.find(x => x.name === "Bandit");
    const save = msgs.find(m => (m.type === "save") && (m.alias === "Bandit"));
    const spent1 = await charges(staff);
    ctx.log(`Trip : ${JSON.stringify({ step: r?.step ?? null, target: t ?? null, total: r?.attack?.roll?.total ?? null, mode: attack?.rolls?.[0]?.options?.advantageMode, hit: t?.hit, charges: [spent0, spent1], save: save?.rolls?.[0]?.total ?? null,
      cards: msgs.map(m => m.flavor || m.type).filter(Boolean).slice(0, 12), dialogs: ((await ctx.call("list-dialogs", {}).catch(() => null))?.windows ?? []).map(w => w.title) })}`);
    ctx.expect(attack?.rolls?.[0]?.options?.advantageMode === 1, "attaque au bâton à son tour : Trip pris, l'attaque a l'Avantage");
    ctx.expect(spent1 === (spent0 ?? 0) + 1, `une charge du bâton dépensée, une seule (${spent0} → ${spent1})`);
    ctx.expect(await hasMark(), "la marque Trip est sur le Magicien");
    ctx.expect(t?.hit === true, "l'attaque touche");
    ctx.expect(!!save, "touché : Trip Save demandée au Bandit (Force)");
    ctx.expect((await ctx.engine("status", { tokenId: bandit.id }).catch(() => null))?.statuses?.includes?.("prone")
      ?? (await script(`return canvas.tokens.get(args.t)?.actor?.statuses.has("prone") ?? null;`, { t: bandit.id })), "sauvegarde ratée (1 naturel) : le Bandit est À terre");
    for ( let i = 0; (i < 3) && ((await current()) === wizard.id); i++ ) { await ctx.call("next-turn", { combatId: ctx.ownCombat }); await pause(1500); }
    await pause(1500);
    ctx.log(`tour suivant : ${await current() === wizard.id ? "toujours le Magicien" : "le Bandit"}`);
    ctx.expect(!(await hasMark()), "fin du tour du Magicien : la marque Trip est retirée");
    await ctx.call("set-status", { tokenId: bandit.id, statusId: "prone", active: false }).catch(() => {});
    await ctx.call("remove-embedded-item", { documentType: "Actor", id: wizard.actorId, itemId: staff });

    // 6a-3. Familiar Friend.
    const friend = (await lend(ctx, wizard, aun("feats", "aunFamiliarFri4q"))).itemId;
    const find = (await lend(ctx, wizard, FIND_FAMILIAR)).itemId;
    const s = await ctx.engine("summonAt", { tokenId: wizard.id, itemId: find, actorUuid: STIRGE, x: home.x, y: home.y + grid })
      .catch(err => ({ error: err.message }));
    await pause(2500);
    const familiar = s?.tokens?.[0];
    if ( !ctx.expect(!!familiar, `familier invoqué à côté du Magicien (${familiar?.name ?? s?.error ?? "rien"})`) ) return;
    const helpfulSpent = () => script(`const i = canvas.tokens.get(args.t)?.actor?.items.get(args.i);
      const a = i?.system.activities.get(args.a); return { item: i?.system.uses?.spent ?? null, activity: a?.uses?.spent ?? null };`, { t: wizard.id, i: friend, a: HELPFUL });
    const reset = () => ctx.call("upsert-actor-item", { actorId: wizard.actorId, itemData: { "system.uses.spent": 0 }, match: { path: "_id", value: friend } });
    /** A skill check through dnd5e's roll dialog: the dialog's preselected button, then the roll with `button`. */
    const check = async (skill, button) => {
      const before = new Set(((await ctx.call("list-dialogs", {}).catch(() => null))?.windows ?? []).map(w => w.id));
      const since = await ctx.lastMessageId();
      await script(`canvas.tokens.get(args.t).actor.rollSkill({ skill: args.s }); return true;`, { t: wizard.id, s: skill });
      let dialog = null;
      for ( const stop = Date.now() + 10000; !dialog && (Date.now() < stop); ) {
        const r = await ctx.call("list-dialogs", { excludeIds: [...before], waitMs: 1500, details: true }).catch(() => null);
        dialog = (r?.windows ?? []).find(w => (w.buttons ?? []).some(b => b.action === "advantage")) ?? null;
      }
      if ( !dialog ) return { dialog: null };
      // The mode dnd5e's dialog starts from (its roll's options), read in the GM client.
      const preselected = await script(`const app = [...foundry.applications.instances.values()].find(a => a.id === args.id);
        const roll = app?.rolls?.[0] ?? app?.config?.rolls?.[0];
        const o = roll?.options ?? {};
        return (o.advantageMode === 1) || (o.advantage && !o.disadvantage) ? "advantage" : (o.advantageMode === -1) || o.disadvantage ? "disadvantage" : "normal";`,
      { id: dialog.id }).catch(() => null);
      await ctx.call("answer-dialog", { id: dialog.id, button: button ?? preselected ?? "normal" });
      await pause(2500);
      const msg = (await ctx.messagesSince(since)).find(m => (m.rolls ?? []).some(x => /d20/.test(x.formula ?? "")));
      return { dialog: dialog.title, preselected, buttons: (dialog.buttons ?? []).map(b => `${b.action}${b.default ? "*" : ""}`),
        mode: msg?.rolls?.[0]?.options?.advantageMode ?? null };
    };
    await reset();
    const f1 = await check("arc", "advantage");
    const u1 = await helpfulSpent();
    ctx.log(`Arcanes, familier à côté : ${JSON.stringify({ ...f1, uses: u1 })}`);
    ctx.expect(f1.preselected === "advantage", `test d'Arcanes (maîtrisé), familier à 5 ft : la fenêtre de dnd5e présélectionne l'Avantage (${f1.preselected})`);
    ctx.expect(f1.mode === 1, `jeté avec l'Avantage (mode ${f1.mode})`);
    ctx.expect(((u1.item ?? 0) + (u1.activity ?? 0)) === 1, `une utilisation dépensée (${JSON.stringify(u1)})`);
    await reset();
    const f2 = await check("arc", "normal");
    const u2 = await helpfulSpent();
    ctx.expect(f2.mode === 0 && !((u2.item ?? 0) + (u2.activity ?? 0)), `jeté sans l'Avantage : l'utilisation est gardée (mode ${f2.mode}, ${JSON.stringify(u2)})`);
    const f3 = await check("ath", "normal");
    ctx.expect(!!f3.dialog && (f3.preselected !== "advantage"), `Athlétisme (non maîtrisé) : pas d'Avantage présélectionné (${f3.preselected})`);
    await ctx.call("move-token", { tokenId: familiar.id, x: home.x + (6 * grid), y: home.y + grid, elevation: 0 });
    await pause(1200);
    const f4 = await check("arc", "normal");
    ctx.expect(!!f4.dialog && (f4.preselected !== "advantage"), `familier à 30 ft : pas d'Avantage présélectionné (${f4.preselected})`);

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `aucune erreur dans la console du MJ${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
