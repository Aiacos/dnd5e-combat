/**
 * Heroes of Faerun F1, Strike Fear (`strike-fear`), Terrify seen from a PLAYER's client: the premium module `dnd-heroes-faerun` 2.1.1.
 * « Arène de test »: the Roublard (raised to Rogue 9, 5d6 of Sneak Attack; Cunning Strike and Strike Fear lent) is made owned by the
 * player « claude player » for the run (a real player client, opened by the bench: `players: true`), the Guerrier stands beside the
 * Bandit (300 Hit Points; the ally that gives the Sneak Attack). The player attacks with the Roublard's shortsword from his own client
 * (the attack and damage dice are the player's, forced there; the Bandit's save is the GM's, forced there):
 *  1. Terrify picked: the Cunning Strike window opens on the PLAYER's screen (not at the GM) with the Terrify option, its label and the
 *     cost in dice; one die is paid (4d6 of 5d6), the damage card is the player's, the Bandit makes a Wisdom save against the Roublard's
 *     Strike Fear DC and, the save failed, is Frightened;
 *  2. the save made: the same, no state;
 *  3. the contrary, Terrify offered and not picked: all five dice, no save, no state.
 * Puts back: the ownership of the Roublard, its level, the lent items, the Bandit's Hit Points and effects, positions, settings, dice.
 */
import { lend } from "../lib/arcana.mjs";

const MODULE_ID = "dnd5e-combat";
const HOF = id => `Compendium.dnd-heroes-faerun.options.Item.${id}`;
const PHB = "dnd-players-handbook.classes";
const CUNNING_STRIKE = "phbrgeCunningStr";
const PLAYER = "claude player";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  name: "faerun F1 — Strike Fear: Terrify offered, paid and rolled from a player's client (window, dice, save, Frightened)",
  players: true,

  async run(ctx) {
    const { tokens, sceneId } = await ctx.scene();
    const need = ["Roublard", "Bandit", "Guerrier"];
    if ( need.some(n => !tokens.some(t => t.name === n)) ) { ctx.log(`${need.join(", ")} required: not applicable`); return; }
    const present = (await ctx.call("run-script", { code: `return !!game.packs.get("dnd-heroes-faerun.options");` }))?.result;
    if ( !present ) { ctx.log("dnd-heroes-faerun absent: not applicable"); return; }
    const rogue = await ctx.token("Roublard");
    const bandit = await ctx.token("Bandit");
    const fighter = await ctx.token("Guerrier");
    const grid = await ctx.gridSize();
    const page = async (code, args={}) => (await ctx.call("run-script", { code, args, waitMs: 30000 }))?.result;
    const homes = new Map();
    for ( const t of [rogue, bandit, fighter] ) homes.set(t.id, { pos: await ctx.position(t), hp: await ctx.hp(t) });
    const r0 = homes.get(rogue.id).pos;

    { const r = await ctx.engine("setting", { key: "sneakAttackMode", value: "auto" }); ctx.restore(() => ctx.engine("setting", { key: "sneakAttackMode", value: r.before })); }
    { const r = await ctx.engine("setting", { key: "dataFixes", value: true }); ctx.restore(() => ctx.engine("setting", { key: "dataFixes", value: r.before })); }

    // The other tokens of the arena step aside (as in the Roublard scenario).
    for ( const name of ["Moine", "Druide", "Rôdeur", "Barde"] ) {
      const t = tokens.find(x => x.name === name);
      if ( !t ) continue;
      const pos = await ctx.position(t);
      ctx.restore(() => ctx.call("move-token", { tokenId: t.id, x: pos.x, y: pos.y, elevation: pos.elevation ?? 0 }).catch(() => {}));
      await ctx.call("move-token", { tokenId: t.id, x: pos.x, y: pos.y + 2 * grid, elevation: pos.elevation ?? 0 });
    }

    const { data: bdata } = await ctx.call("get-scene-object", { type: "Token", objectId: bandit.id });
    const max0 = bdata.delta?.system?.attributes?.hp?.max ?? null;
    const tough = () => ctx.call("update-scene-object", { type: "Token", objectId: bandit.id, data: { "delta.system.attributes.hp.max": 300, "delta.system.attributes.hp.value": 300 } });
    const clean = async () => {
      await ctx.removeStatusEffects(bandit, "frightened").catch(() => {});
      await ctx.removeEffectsNamed(bandit, /Strike Fear|Frapper la peur|Terrify|Terrifier|Frightened|Effrayé/i).catch(() => {});
      await ctx.removeEffectsNamed(rogue, /Frappe malicieuse|Cunning Strike|Caché|Hidden|Vex|Ouverture/i).catch(() => {});
    };
    const closeMastery = async () => {
      for ( const w of ((await ctx.call("list-dialogs", {}).catch(() => null))?.windows ?? []) ) {
        if ( /Weapon Mastery|Maîtrise d'arme/i.test(w.title ?? "") ) await ctx.call("answer-dialog", { id: w.id, close: true }).catch(() => {});
      }
    };

    // The Roublard becomes the player's for the run: the ownership entry is put back as it was (absent: removed).
    const own = await page(`const a = game.actors.get(args.id); const u = game.users.getName(args.user);
      if ( !u ) return { error: "no user" };
      const before = a.ownership[u.id] ?? null;
      await a.update({ ownership: { [u.id]: 3 } });
      return { userId: u.id, before };`, { id: rogue.actorId, user: PLAYER });
    if ( !ctx.expect(!!own && !own.error, `the player account « ${PLAYER} » exists (${own?.error ?? "ok"})`) ) return;
    ctx.restore(() => page(`const a = game.actors.get(args.id);
      await a.update(args.before === null ? { ["ownership.-=" + args.u]: null } : { ownership: { [args.u]: args.before } }); return true;`,
    { id: rogue.actorId, u: own.userId, before: own.before }).catch(() => {}));

    ctx.restore(async () => {
      await closeMastery().catch(() => {});
      await ctx.asPlayer(`if ( window.__dasRigOrig ) CONFIG.Dice.randomUniform = window.__dasRigOrig; game.user.targets.forEach(t => t.setTarget(false, { releaseOthers: false, groupSelection: true })); return true;`).catch(() => {});
      await clean();
      await ctx.call("update-scene-object", { type: "Token", objectId: bandit.id,
        data: max0 === null ? { "delta.system.attributes.hp.-=max": null } : { "delta.system.attributes.hp.max": max0 } }).catch(() => {});
      for ( const [id, h] of homes ) {
        await ctx.call("move-token", { tokenId: id, x: h.pos.x, y: h.pos.y, elevation: h.pos.elevation ?? 0 }).catch(() => {});
        if ( id !== bandit.id ) await ctx.setHp(tokens.find(x => x.id === id), h.hp).catch(() => {});
      }
    });

    // The Roublard: Rogue 9, Cunning Strike and Strike Fear lent.
    const actor = await ctx.call("get-actor", { actorId: rogue.actorId });
    const cls = (actor.items ?? []).find(i => (i.type === "class") && (i.system?.identifier === "rogue"));
    if ( !ctx.expect(!!cls, "the Roublard has its rogue class") ) return;
    ctx.restore(() => ctx.call("upsert-actor-item", { actorId: rogue.actorId, itemData: { "system.levels": cls.system.levels }, match: { path: "_id", value: cls._id } }).catch(() => {}));
    await ctx.call("upsert-actor-item", { actorId: rogue.actorId, itemData: { "system.levels": 9 }, match: { path: "_id", value: cls._id } });
    {
      const uuid = `Compendium.${PHB}.Item.${CUNNING_STRIKE}`;
      const { data } = await ctx.call("get-compendium-entry", { uuid });
      const { _id, folder, ownership, _stats, ...itemData } = data;
      itemData.flags = { ...(itemData.flags ?? {}), dnd5e: { ...(itemData.flags?.dnd5e ?? {}), sourceId: uuid } };
      const r = await ctx.call("upsert-actor-item", { actorId: rogue.actorId, itemData, match: { path: "flags.dnd5e.sourceId", value: uuid } });
      ctx.restore(() => ctx.call("remove-embedded-item", { documentType: "Actor", id: rogue.actorId, itemId: r.id }).catch(() => {}));
    }
    await lend(ctx, rogue, HOF("hofSotStrikeFear"));
    const sword = await ctx.itemId(rogue.id, "shortsword");
    await ctx.call("move-token", { tokenId: bandit.id, x: r0.x - grid, y: r0.y, elevation: 0 });
    await ctx.call("move-token", { tokenId: fighter.id, x: r0.x - 2 * grid, y: r0.y, elevation: 0 });
    await pause(1500);
    await clean();

    // The player's client, on the scene, owner of the Roublard.
    const who = await ctx.asPlayer(`
      const scene = game.scenes.get(args.scene);
      if ( canvas.scene?.id !== scene.id ) { await scene.view(); await new Promise(r => setTimeout(r, 4000)); }
      const actor = canvas.tokens.get(args.rogue)?.actor;
      window.__dasErrors = [];
      if ( !window.__dasListening ) { window.__dasListening = true;
        window.addEventListener("error", e => window.__dasErrors.push(String(e.message)));
        window.addEventListener("unhandledrejection", e => window.__dasErrors.push(String(e.reason?.message ?? e.reason))); }
      return { user: game.user.name, gm: game.user.isGM, activeGM: game.users.activeGM?.name ?? null, owner: !!actor?.isOwner,
        active: !!game.modules.get("${MODULE_ID}")?.api?.active, sees: !!canvas.tokens.get(args.bandit),
        damageFlow: game.settings.get("${MODULE_ID}", "damageFlow") };`, { scene: sceneId, rogue: rogue.id, bandit: bandit.id });
    ctx.log(`player client: ${JSON.stringify(who)}`);
    if ( !ctx.expect(!who.gm && who.owner && who.activeGM && who.active, "a player client owning the Roublard, an active GM, the Core active") ) return;
    if ( !ctx.expect(who.sees, "the player's canvas holds the Bandit (it can be targeted)") ) return;
    if ( !["level", "auto"].includes(who.damageFlow) ) { ctx.log(`« Damage and healing » = ${who.damageFlow}: not applicable`); return; }

    const swordUuid = `Actor.${rogue.actorId}.Item.${sword}`;

    /**
     * One attack of the player (the Roublard's shortsword on the Bandit), the dice forced at his client: the attack d20 shows 19, then
     * six dice of 1 (four or five Sneak Attack dice and the weapon die). At the Cunning Strike window, `terrify` ticks or not the
     * Terrify box; the GM's d20 for the Bandit's save is forced to `save` once the window is answered. Gives what was seen at the
     * player's screen, at the GM's, and on the cards.
     */
    const attack = async ({ terrify, save=1 }) => {
      await tough();
      await clean();
      await closeMastery();
      await pause(500);
      const since = await ctx.lastMessageId();
      const gmWindowsBefore = ((await ctx.call("list-dialogs", {}).catch(() => null))?.windows ?? []).map(w => w.id);
      const kick = await ctx.asPlayer(`
        try {
          window.__dasRigOrig ??= CONFIG.Dice.randomUniform;
          const u = f => 1 - ((f - 0.5) / 20);
          const queue = [19, 1, 1, 1, 1, 1, 1].map(u);
          const rigged = () => { if ( queue.length <= 1 ) CONFIG.Dice.randomUniform = window.__dasRigOrig; return queue.shift(); };
          CONFIG.Dice.randomUniform = rigged;
          setTimeout(() => { if ( CONFIG.Dice.randomUniform === rigged ) CONFIG.Dice.randomUniform = window.__dasRigOrig; }, 60000);
          canvas.tokens.get(args.bandit)?.setTarget(true, { releaseOthers: true });
          const item = await fromUuid(args.item);
          const activity = item.system.activities.find(a => a.type === "attack") ?? item.system.activities.contents[0];
          activity.use({ "${MODULE_ID}": { confirmed: true, autoReact: "none", cost: "free" } }, { configure: false }, {});
          return { ok: true };
        } catch(err) { return { error: String(err?.stack ?? err).slice(0, 600) }; }`, { bandit: bandit.id, item: swordUuid });
      if ( kick?.error ) { ctx.expect(false, `the player's attack starts (${kick.error})`); return null; }

      // The windows of the player's client: the Cunning Strike window is read, answered; Weapon Mastery is closed.
      let strikeWindow = null, atGm = [];
      for ( const stop = Date.now() + 30000; (Date.now() < stop) && !strikeWindow; await pause(400) ) {
        strikeWindow = await ctx.asPlayer(`
          const apps = [...foundry.applications.instances.values()].filter(a => a.rendered);
          for ( const a of apps ) if ( /Weapon Mastery|Maîtrise d'arme/i.test(a.title ?? "") ) await a.close();
          const w = apps.find(a => a.element?.querySelector('input[name="terrify"]'));
          if ( !w ) return null;
          const rows = [...w.element.querySelectorAll(".das-hit-option")].map(r => ({ key: r.querySelector("input")?.name ?? null,
            label: r.querySelector(".das-hit-option__label")?.textContent.trim() ?? "", hint: r.querySelector(".das-hit-option__hint")?.textContent.trim() ?? "" }));
          const out = { title: w.title, rows, buttons: [...w.element.querySelectorAll("button[data-action]")].map(b => b.textContent.trim()) };
          w.element.querySelector('input[name="terrify"]').checked = !!args.terrify;
          w.element.querySelector('button[data-action="strike"]').click();
          return out;`, { terrify }).catch(() => null);
        atGm = atGm.concat(((await ctx.call("list-dialogs", {}).catch(() => null))?.windows ?? []).filter(w => !gmWindowsBefore.includes(w.id)
          && /Cunning Strike|Frappe malicieuse|On hit|Au toucher/i.test(w.title ?? "")).map(w => w.title));
      }
      if ( strikeWindow ) await ctx.engine("rigD20", { face: save, count: 1, ms: 40000 });
      // The card chain settles: the damage card, then the Bandit's save (when Terrify was paid).
      let msgs = [];
      for ( const stop = Date.now() + 30000; Date.now() < stop; await pause(700) ) {
        msgs = await ctx.messagesSince(since);
        if ( msgs.some(m => (m.type === "damage") && m.flags?.[MODULE_ID]?.sneak) ) break;
      }
      await pause(4000);
      await closeMastery();
      await ctx.asPlayer(`
        for ( const a of [...foundry.applications.instances.values()].filter(a => a.rendered) ) if ( /Weapon Mastery|Maîtrise d'arme/i.test(a.title ?? "") ) await a.close();
        if ( window.__dasRigOrig ) CONFIG.Dice.randomUniform = window.__dasRigOrig; return true;`).catch(() => {});
      await ctx.engine("rigD20", { face: 10, count: 1, ms: 1 }).catch(() => {});
      msgs = await ctx.messagesSince(since);
      const damage = msgs.find(m => (m.type === "damage") && m.flags?.[MODULE_ID]?.sneak);
      const rolls = damage ? ((await page(`return game.messages.get(args.id)?.rolls.map(r => ({ formula: r.formula.replace(/\\s+/g, ""), total: r.total })) ?? null;`, { id: damage.id })) ?? []) : [];
      return { strikeWindow, atGm, msgs, damage, rolls, frightened: await page("return canvas.tokens.get(args.t).actor.statuses.has('frightened');", { t: bandit.id }) };
    };
    const saveCard = r => r?.msgs.find(m => (m.type === "save") && (m.alias === "Bandit"));

    // 1. Terrify picked, the save failed.
    const failed = await attack({ terrify: true, save: 1 });
    ctx.log(`Terrify picked, save failed: ${JSON.stringify({ window: failed?.strikeWindow, atGm: failed?.atGm, flag: failed?.damage?.flags?.[MODULE_ID]?.sneak, author: failed?.damage?.author, rolls: failed?.rolls, frightened: failed?.frightened })}`);
    if ( ctx.expect(!!failed?.strikeWindow, "the Cunning Strike window opens on the player's screen") ) {
      const row = failed.strikeWindow.rows.find(r => r.key === "terrify");
      ctx.expect(!!row && /Terrify|Terrifier/i.test(row.label), `the window offers Terrify with a readable label (« ${row?.label ?? "none"} »)`);
      ctx.expect(!!row && /1\s*d\s*6/i.test(row.hint), `the cost in dice is shown (« ${row?.hint ?? "none"} »)`);
      ctx.expect(!failed.atGm.length, `the window is not at the GM's screen${failed.atGm.length ? ` (« ${failed.atGm[0]} »)` : ""}`);
    }
    if ( ctx.expect(!!failed?.damage, "Terrify picked: the hit lands, a Sneak Attack damage card is rolled") ) {
      ctx.expect(failed.damage.flags[MODULE_ID].sneak.dice === 4, `one die is paid: 4 dice of Sneak Attack out of 5 (${failed.damage.flags[MODULE_ID].sneak.dice})`);
      ctx.expect(failed.damage.author === who.user, `the damage card is the player's (${failed.damage.author})`);
      ctx.expect(failed.rolls.some(r => r.formula === "4d6" || r.formula === "4d6min3"), `the Sneak Attack part is 4d6 (${failed.rolls.map(r => r.formula).join(" | ")})`);
      const save = saveCard(failed);
      ctx.expect(!!save, "the Bandit makes his Wisdom save");
      if ( save ) {
        const dcSeen = await page("const r = game.messages.get(args.id)?.rolls?.[0]; return r?.options?.target ?? null;", { id: save.id });
        const dcWant = await page("const a = canvas.tokens.get(args.t).actor; return 8 + a.system.abilities.dex.mod + a.system.attributes.prof;", { t: rogue.id });
        ctx.expect(dcSeen === dcWant, `against the Strike Fear DC: 8 + Dexterity + proficiency (${dcSeen} / ${dcWant})`);
      }
      ctx.expect(failed.frightened === true, "the save failed: the Bandit is Frightened");
    }

    // 2. Terrify picked, the save made.
    const made = await attack({ terrify: true, save: 20 });
    if ( ctx.expect(!!made?.damage, "Terrify picked, save made: the hit lands") ) {
      ctx.expect(made.damage.flags[MODULE_ID].sneak.dice === 4 && !!saveCard(made), `one die paid and the save is rolled (${made.damage.flags[MODULE_ID].sneak.dice} dice, save ${!!saveCard(made)})`);
      ctx.expect(made.frightened === false, `the save made: the Bandit is not Frightened (${made.frightened})`);
    }

    // 3. The contrary: the window is offered, Terrify is not picked.
    const none = await attack({ terrify: false, save: 1 });
    ctx.expect(!!none?.strikeWindow, "Terrify not picked: the window was offered to the player");
    if ( ctx.expect(!!none?.damage, "Terrify not picked: the hit lands") ) {
      ctx.expect(none.damage.flags[MODULE_ID].sneak.dice === 5, `all five dice of Sneak Attack (${none.damage.flags[MODULE_ID].sneak.dice})`);
      ctx.expect(!saveCard(none) && none.frightened === false, `no save, no state (save ${!!saveCard(none)}, Frightened ${none.frightened})`);
    }

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
    const playerErrors = await ctx.asPlayer(`return (window.__dasErrors ?? []).slice(-10);`);
    ctx.expect(!playerErrors.length, `no error in the player's console (${JSON.stringify(playerErrors)})`);
  }
};
