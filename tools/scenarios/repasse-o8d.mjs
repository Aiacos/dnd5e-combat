/**
 * §347, batch O8d of the item pass: defenses against ranged attacks only. Test arena (Fighter, Cleric, Zombie).
 * The Cleric just south of the Fighter, the Zombie 4 cells east of the Fighter, a Light Crossbow in hand.
 *  1. Missile-Deflecting Shield held: the Fighter's AC against the bolt is 2 higher attuned than not attuned.
 *  2. The Zombie shoots the Cleric: the Fighter reacts (taken automatically) and becomes the target.
 *  3. Shield of Missile Attraction held and attuned: the bolt shot at the Cleric targets the Fighter, with no Reaction; on a hit,
 *     it only takes half damage (Resistance). Not attuned: the bolt stays on the Cleric.
 * Dice: the bolts of step 3 are forced to a natural 20 (`rigD20`). The Zombi (+0 to hit, 1d8 - 2) only lands on 19 or 20 against AC 19, and
 * one hit in four deals nothing: twenty unforced tries failed about one play in five (twice in a row on 2026-12-29).
 */
const MODULE_ID = "dnd5e-combat";
const DMG = "Compendium.dnd-dungeon-masters-guide.equipment.Item.";
const PHB = "Compendium.dnd-players-handbook.equipment.Item.";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  name: "repasse-o8d — Bouclier antiprojectiles et Bouclier d'attraction : défenses contre les attaques à distance",

  async run(ctx) {
    const { tokens } = await ctx.scene();
    if ( !["Guerrier", "Clerc", "Zombi"].every(n => tokens.some(t => t.name === n)) ) { ctx.log("Guerrier, Clerc ou Zombi absent : non applicable"); return; }
    if ( !JSON.stringify((await ctx.call("list-compendiums", {}).catch(() => null)) ?? "").includes("dnd-dungeon-masters-guide.equipment") ) {
      ctx.log("Guide du maître absent : non applicable"); return;
    }
    const fighter = await ctx.token("Guerrier");
    const g = await ctx.gridSize();
    const at = await ctx.position(fighter);
    await ctx.stage({ tokens: { Clerc: [at.x, at.y + g], Zombi: [at.x + 4 * g, at.y] } });
    const cleric = await ctx.token("Clerc");
    const zombi = await ctx.token("Zombi");
    const { data: tok } = await ctx.call("get-scene-object", { type: "Token", objectId: fighter.id });
    const actorId = tok.actorId;
    const hp0 = await ctx.hp(fighter);
    const hpC = await ctx.hp(cleric);
    ctx.restore(() => ctx.setHp(fighter, hp0));
    ctx.restore(() => ctx.setHp(cleric, hpC));
    const set = (itemId, data) => ctx.call("upsert-actor-item", { actorId, itemData: data, match: { path: "_id", value: itemId } });
    const bow = await ctx.ensureItem(zombi, `${PHB}phbwepLightCross`);
    const catcher = await ctx.ensureItem(fighter, `${DMG}dmgArrowcatching`);
    const attractor = await ctx.ensureItem(fighter, `${DMG}dmgShieldOfMissi`);
    await set(attractor, { system: { equipped: false, attuned: false } });

    /** The Zombie shoots at `target` (Reactions taken automatically); returns the resolution's target and the resolution. */
    // A Reaction before the roll restarts the use: the card that carries the resolution is then the last one since the bound.
    const shoot = async (target, autoReact="first") => {
      const mark = await ctx.lastMessageId();
      const used = await ctx.use({ tokenId: zombi.id, itemId: bow, activityType: "attack", consume: false, targetTokenIds: [target.id],
        usageConfig: { [MODULE_ID]: { confirmed: true, autoReact } } });
      let r = used.usageMessageId ? await ctx.settle(used.usageMessageId).catch(() => null) : null;
      for ( let i = 0; !r && (i < 30); i++ ) {
        await pause(1000);
        const card = (await ctx.messagesSince(mark)).findLast(m => m.flags?.[MODULE_ID]?.resolution && (m.flags[MODULE_ID].resolution.targets ?? []).length);
        if ( card ) r = await ctx.settle(card.id).catch(() => null);
      }
      return { r, t: r?.targets?.[0] ?? null, used: { usageMessageId: used.usageMessageId ?? mark } };
    };

    // The Guerrier of `dnd-6` has 13 HP: two hits of step 1 (two criticals, 2026-12-15) dropped him to 0 HP, Unconscious and Prone,
    // so he could not intercept in step 2 and every bolt of step 3 had Disadvantage. Back on his feet before each shot that needs him.
    const standUp = async () => {
      await ctx.setHp(fighter, hp0);
      for ( const s of ["unconscious", "prone"] ) await ctx.removeStatusEffects(fighter, s).catch(() => {});
    };

    // 1. AC against the bolt.
    await set(catcher, { system: { equipped: true, attuned: false } });
    await pause(400);
    const plain = (await shoot(fighter, "none")).t?.ac;
    await standUp();
    await set(catcher, { system: { equipped: true, attuned: true } });
    await pause(400);
    const shielded = (await shoot(fighter, "none")).t?.ac;
    ctx.expect(Number.isFinite(plain) && (shielded === plain + 2), `Bouclier antiprojectiles : CA ${plain} → ${shielded} contre le carreau`);

    // 2. Interception.
    await standUp();
    const caught = await shoot(cleric);
    ctx.expect(caught.t?.name === "Guerrier", `Le Guerrier intercepte le carreau tiré sur le Clerc (cible : ${caught.t?.name ?? "?"})`);
    await set(catcher, { system: { equipped: false, attuned: false } });
    await standUp();

    // 3. Shield of Missile Attraction.
    await set(attractor, { system: { equipped: true, attuned: false } });
    await pause(400);
    const free = await shoot(cleric, "none");
    ctx.expect(free.t?.name === "Clerc", `Bouclier d'attraction non harmonisé : le carreau reste sur le Clerc (${free.t?.name ?? "?"})`);
    await ctx.setHp(cleric, hpC);
    await set(attractor, { system: { equipped: true, attuned: true } });
    await pause(400);
    let halved = null;
    for ( let i = 0; (i < 20) && (halved === null); i++ ) {
      await standUp();
      await ctx.engine("rigD20", { face: 20, count: 2 });   // the attack, then the first damage die (its highest face)
      const { t, used } = await shoot(cleric, "none");
      if ( i === 0 ) ctx.expect(t?.name === "Guerrier", `Bouclier d'attraction : le carreau tiré sur le Clerc vise le Guerrier (${t?.name ?? "?"})`);
      if ( !t?.hit ) continue;
      // The damage card follows the roll and its animations: at the end of a long pass, it may be several seconds late.
      let damage = null;
      for ( let w = 0; !damage && (w < 10); w++ ) {
        await pause(1000);
        damage = (await ctx.messagesSince(used.usageMessageId)).find(m => m.type === "damage");
      }
      await pause(500);
      const total = (damage?.rolls ?? []).reduce((s, roll) => s + (roll.total ?? 0), 0);
      const lost = hp0 - await ctx.hp(fighter);
      if ( total > 0 ) halved = { total, lost };
    }
    ctx.expect(!!halved && (halved.lost === Math.floor(halved.total / 2)),
      `Résistance : ${halved?.total ?? "?"} dégâts de carreau, ${halved?.lost ?? "?"} PV perdus`);
    await set(attractor, { system: { equipped: false, attuned: false } });
  }
};
