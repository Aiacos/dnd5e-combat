/**
 * Heroes of Faerun F1, part A, piece 1: the dice modifiers of the Sneak Attack scale value ("9d6min3": a die below 3 counts as 3,
 * what Dread Incarnate's Murderous Intent adds with an effect on `system.scale.rogue.sneak-attack.modifiers`) must stay on the Sneak
 * Attack part of the damage roll — for the dice left after Cunning Strikes — and nowhere else. Monde `dnd-6`, « Arène de test ».
 * The Roublard (level 5: 3d6) carries a synthetic effect with that change; the dice are rigged so that every damage die shows 1:
 *  - the Sneak Attack part is "3d6min3", total 9 (a plain 3d6 would total 3); the flag of the damage message says `modifiers: "min3"`;
 *  - the weapon's own part has no modifier;
 *  - with a Cunning Strike (Trip) paid: "2d6min3", total 6;
 *  - the effect removed: the part is the plain "3d6", total 3 (the 1s are kept) — the opposite.
 * Sets `sneakAttackMode` to « auto » and puts it back; effect, items lent, level, positions and Hit Points put back.
 */
const MODULE_ID = "dnd5e-combat";
const PHB = "dnd-players-handbook.classes";
const CUNNING_STRIKE = "phbrgeCunningStr";
const EFFECT_NAME = "Essai : Intention meurtrière (min3)";
const STRIKE_TITLE = /Frappe malicieuse|Cunning Strike/i;
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
/** The attack die shows 19 (a hit that is not a Critical Hit: the dice are not doubled), then every die of the damage shows 1. */
const RIGGED = [19, ...Array(30).fill(1)];

export default {
  name: "faerun F1 — Attaque sournoise : les modificateurs de l'échelle (min3) restent sur sa part, après les Frappes rusées",

  async run(ctx) {
    { const r = await ctx.engine("setting", { key: "sneakAttackMode", value: "auto" }); ctx.restore(() => ctx.engine("setting", { key: "sneakAttackMode", value: r.before })); }
    const { tokens } = await ctx.scene();
    const need = ["Roublard", "Bandit", "Guerrier"];
    if ( need.some(n => !tokens.some(t => t.name === n)) ) { ctx.log(`${need.join(", ")} requis : non applicable`); return; }
    const packs = await ctx.call("list-compendiums", {}).catch(() => null);
    if ( !JSON.stringify(packs ?? "").includes(PHB) ) { ctx.log("Manuel des joueurs absent : non applicable"); return; }

    const rogue = await ctx.token("Roublard");
    const bandit = await ctx.token("Bandit");
    const fighter = await ctx.token("Guerrier");
    const grid = await ctx.gridSize();
    const homes = new Map();
    for ( const t of [rogue, bandit, fighter] ) homes.set(t.id, { pos: await ctx.position(t), hp: await ctx.hp(t) });
    const r0 = homes.get(rogue.id).pos;

    // The tokens under the Roublard (Moine, Druide, Rôdeur, Barde) are allies within 5 feet of the Bandit's square: moved away for the scenario.
    for ( const name of ["Moine", "Druide", "Rôdeur", "Barde"] ) {
      const t = (await ctx.scene()).tokens.find(x => x.name === name);
      if ( !t ) continue;
      const pos = await ctx.position(t);
      ctx.restore(() => ctx.call("move-token", { tokenId: t.id, x: pos.x, y: pos.y, elevation: pos.elevation ?? 0 }).catch(() => {}));
      await ctx.call("move-token", { tokenId: t.id, x: pos.x, y: pos.y + 2 * grid, elevation: pos.elevation ?? 0 });
    }
    const { data: bdata } = await ctx.call("get-scene-object", { type: "Token", objectId: bandit.id });
    const max0 = bdata.delta?.system?.attributes?.hp?.max ?? null;
    ctx.restore(() => ctx.call("update-scene-object", { type: "Token", objectId: bandit.id,
      data: max0 === null ? { "delta.system.attributes.hp.-=max": null } : { "delta.system.attributes.hp.max": max0 } }).catch(() => {}));
    const tough = () => ctx.call("update-scene-object", { type: "Token", objectId: bandit.id, data: { "delta.system.attributes.hp.max": 300, "delta.system.attributes.hp.value": 300 } });
    ctx.restore(async () => {
      await ctx.removeEffectsNamed(rogue, new RegExp(EFFECT_NAME.replace(/[()]/g, "\\$&"))).catch(() => {});
      for ( const [id, h] of homes ) {
        await ctx.call("move-token", { tokenId: id, x: h.pos.x, y: h.pos.y, elevation: h.pos.elevation ?? 0 }).catch(() => {});
        await ctx.removeStatusEffects(tokens.find(x => x.id === id), "prone").catch(() => {});
        if ( id !== bandit.id ) await ctx.setHp(tokens.find(x => x.id === id), h.hp);
      }
      await ctx.removeEffectsNamed(bandit, /Frappe malicieuse|Cunning Strike|Caché|Hidden/i).catch(() => {});
    });

    // The Roublard at level 5 (3d6), Cunning Strike lent.
    const actor = await ctx.call("get-actor", { actorId: rogue.actorId });
    const cls = (actor.items ?? []).find(i => (i.type === "class") && (i.system?.identifier === "rogue"));
    if ( !ctx.expect(!!cls, "le Roublard a sa classe de roublard") ) return;
    const setLevel = n => ctx.call("upsert-actor-item", { actorId: rogue.actorId, itemData: { "system.levels": n }, match: { path: "_id", value: cls._id } });
    ctx.restore(() => setLevel(cls.system.levels).catch(() => {}));
    await setLevel(5);
    {
      const uuid = `Compendium.${PHB}.Item.${CUNNING_STRIKE}`;
      const { data } = await ctx.call("get-compendium-entry", { uuid });
      const { _id, folder, ownership, _stats, ...itemData } = data;
      itemData.flags = { ...(itemData.flags ?? {}), dnd5e: { ...(itemData.flags?.dnd5e ?? {}), sourceId: uuid } };
      const r = await ctx.call("upsert-actor-item", { actorId: rogue.actorId, itemData, match: { path: "flags.dnd5e.sourceId", value: uuid } });
      ctx.restore(() => ctx.call("remove-embedded-item", { documentType: "Actor", id: rogue.actorId, itemId: r.id }).catch(() => {}));
    }
    const sword = await ctx.itemId(rogue.id, "shortsword");   // Finesse

    const addEffect = () => ctx.call("upsert-embedded-effect", { documentType: "Actor", id: rogue.actorId, effectData: {
      name: EFFECT_NAME, img: "icons/svg/upgrade.svg", transfer: false, disabled: false,
      changes: [{ key: "system.scale.rogue.sneak-attack.modifiers", value: "min3", type: "add", phase: "initial" }] } });
    const dropEffect = () => ctx.removeEffectsNamed(rogue, /Intention meurtrière/);
    const rollsOf = id => ctx.call("run-script", { code: `return game.messages.get(args.id)?.rolls.map(r => ({ formula: r.formula.replace(/\\s+/g, ""), total: r.total })) ?? null;`, args: { id } }).then(r => r?.result ?? []);
    const known = async () => (await ctx.call("list-dialogs", {})).windows.map(w => w.id);

    /** One hit of the Roublard on the Bandit, the dice rigged; `strikes`: answer the Cunning Strike question with these (null: none expected). */
    const hit = async ({ strikes=null }={}) => {
      for ( let n = 1; n <= 4; n++ ) {
        await tough();
        const since = await ctx.lastMessageId();
        const ids = await known();
        await ctx.engine("rigD20", { sequence: RIGGED });
        const u = await ctx.use({ tokenId: rogue.id, itemId: sword, activityType: "attack", targetTokenIds: [bandit.id] });
        let res = null;
        for ( const until = Date.now() + 20000; Date.now() < until; ) {
          res = await ctx.resolution(u.usageMessageId);
          const t = res?.targets?.find(x => x.name === "Bandit");
          if ( ((t?.hit !== null) && (t?.hit !== undefined)) || ["done", "missed", "undone"].includes(res?.step) ) break;
          await pause(400);
        }
        const hitNow = res?.targets?.find(x => x.name === "Bandit")?.hit === true;
        if ( hitNow && strikes ) {
          for ( const until = Date.now() + 8000; Date.now() < until; ) {
            const r = await ctx.call("list-dialogs", { dialogsOnly: true, excludeIds: ids, waitMs: 2000 }).catch(() => null);
            const d = (r?.windows ?? []).find(w => STRIKE_TITLE.test(w.title ?? ""));
            if ( d ) { await ctx.call("answer-dialog", { id: d.id, fields: Object.fromEntries(strikes.map(k => [k, true])), button: "strike" }); break; }
          }
        }
        await ctx.settle(u.usageMessageId, { timeoutMs: 45000 }).catch(() => null);
        await pause(1500);
        if ( !hitNow ) continue;
        const damage = (await ctx.messagesSince(since)).find(m => (m.type === "damage") && m.flags?.[MODULE_ID]?.sneak);
        return damage ? { damage, flag: damage.flags[MODULE_ID].sneak, rolls: await rollsOf(damage.id) } : null;
      }
      return null;
    };
    const sneakPart = rolls => rolls.find(r => /^\d+d6(min3)?$/.test(r.formula) && !/^1d6/.test(r.formula) && (Number(r.formula.match(/^\d+/)[0]) > 1));

    await ctx.removeStatusEffects(rogue, "prone").catch(() => {});
    await ctx.call("move-token", { tokenId: bandit.id, x: r0.x - grid, y: r0.y, elevation: 0 });
    await ctx.call("move-token", { tokenId: fighter.id, x: r0.x - 2 * grid, y: r0.y, elevation: 0 });
    await pause(800);

    // 1. With the modifier: the Sneak Attack part is 3d6min3.
    await addEffect();
    await pause(800);
    const withMod = await hit();
    if ( ctx.expect(!!withMod, "dague touche, Attaque sournoise lancée (4 essais au plus)") ) {
      ctx.expect(withMod.flag.dice === 3, `3 dés d'Attaque sournoise (${withMod.flag.dice})`);
      const part = sneakPart(withMod.rolls);
      ctx.expect(part?.formula === "3d6min3", `la part d'Attaque sournoise garde min3 (« ${withMod.rolls.map(r => r.formula).join(" | ")} »)`);
      ctx.expect(part?.total === 9, `chaque dé à 1 compte pour 3 : total 9 (${part?.total})`);
      ctx.expect(withMod.flag.modifiers === "min3", `le drapeau du jet garde les modificateurs (${withMod.flag.modifiers})`);
      ctx.expect(withMod.rolls.filter(r => r !== part).every(r => !/min/.test(r.formula)), `la part de l'arme n'a pas de modificateur (${withMod.rolls.filter(r => r !== part).map(r => r.formula).join(" | ")})`);
    }

    // 2. A Cunning Strike paid (Trip: 1 die): the 2 dice left keep it.
    const struck = await hit({ strikes: ["trip"] });
    if ( ctx.expect(!!struck, "avec Croc-en-jambe : touché, Attaque sournoise lancée") ) {
      const part = sneakPart(struck.rolls);
      ctx.expect(struck.flag.dice === 2, `2 dés lancés (3 moins 1) (${struck.flag.dice})`);
      ctx.expect(part?.formula === "2d6min3", `les dés restants gardent min3 (« ${struck.rolls.map(r => r.formula).join(" | ")} »)`);
      ctx.expect(part?.total === 6, `total 6 (${part?.total})`);
    }

    // 3. Opposite: the effect gone, the part is the plain 3d6 and the 1s stay.
    await dropEffect();
    await pause(800);
    const plain = await hit();
    if ( ctx.expect(!!plain, "sans l'effet : touché, Attaque sournoise lancée") ) {
      const part = sneakPart(plain.rolls);
      ctx.expect(part?.formula === "3d6", `sans l'effet, 3d6 tout simple (« ${plain.rolls.map(r => r.formula).join(" | ")} »)`);
      ctx.expect(part?.total === 3, `les 1 restent des 1 : total 3 (${part?.total})`);
      ctx.expect(!plain.flag.modifiers, "le drapeau ne porte aucun modificateur");
    }

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `aucune erreur dans la console du MJ${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
