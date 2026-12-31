/**
 * Summons spec (prive/specs/SUMMONS.md), pulses and a familiar's pocket, GM side, Arène de test. Spells lent from the Player's Handbook;
 * summons placed by `summonAt`. Each pulse is read on the summon's memory (`flags.dnd5e-combat.pulse`: the turn and who was hit).
 *  1. Flaming Sphere, the Magicien's turn: moved next to the Zombi, with a dead creature (Âme-en-peine), a hidden one (Bandit) and an
 *     object (the Clerc's Spiritual Weapon) next to it too — only the Zombi is hit (SUM-60); moved away and back the same turn, it is not hit
 *     again: same Hit Points (SUM-61).
 *  2. The turns go on: the end of the Magicien's turn hits nobody (he is not next to the sphere); the end of the Zombi's own turn, next
 *     to the sphere, hits it (SUM-53: any creature that ends its turn within 5 ft, not only at the caster's turn); on his next turn the
 *     Magicien ends it next to his own sphere — hit (SUM-53, the caster included).
 *  3. Conjure Elemental, the Magicien's turn: the Guerrier (the caster's ally) enters the spirit's reach — not affected; the Zombi
 *     enters — affected (SUM-56, SUM-60 enemies judged from the caster); the Zombi starts its turn there — affected again (SUM-56).
 *  4. Find Familiar in combat, the Magicien's turn: the familiar joins the combat with its own Initiative (SUM-29, SUM-62); Blinded and
 *     hurt, it goes to its pocket — token and combat entry removed (SUM-64); recalled on his next turn next to him — same Hit Points,
 *     still Blinded, back in the combat with its own Initiative (SUM-67).
 *  5. Out of combat: a familiar carrying a pebble sent to its pocket — the pebble, not its natural weapons, handed to be dropped (the
 *     `dnd5e-combat.dropItems` hook; SUM-65); then a new familiar summoned — the pocket is empty (SUM-68).
 * Fixed: initiative, NPC saves ("best"), Legendary Resistance ("never"). Restored: combat, HP, statuses, hidden, positions, summoned
 * tokens, the familiar's pocket, effects, concentration.
 */
const PHB = "Compendium.dnd-players-handbook.spells.Item.";
const STIRGE = "Actor.mmStirge00000000";
const CONC_MARK = "Spec: sure Concentration";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  name: "summons spec — pulses: who is hit, once per turn, end of any turn, the elemental's enemies; a new familiar empties the pocket (SUM-53, 56, 60, 61, 65, 68)",

  async run(ctx) {
    const { tokens } = await ctx.scene();
    const names = ["Magicien", "Zombi", "Guerrier", "Bandit", "Âme-en-peine", "Clerc"];
    if ( !names.every(n => tokens.some(t => t.name === n)) ) { ctx.log(`${names.join(", ")} required: not applicable`); return; }
    const [mage, zombi, fighter, bandit, wraith, cleric] = await Promise.all(names.map(n => ctx.token(n)));
    const gm = async (code, args={}) => (await ctx.call("run-script", { code, args, waitMs: 20000 })).result;
    const grid = await ctx.gridSize();
    const tokens0 = new Set(tokens.map(t => t.id));
    const hp0 = new Map();
    for ( const t of [zombi, fighter, wraith, mage] ) hp0.set(t, await ctx.hp(t));
    const effects0 = new Set((await ctx.effects(mage)).map(e => e._id ?? e.id));
    // `successAtCost` off: with it on, a near-miss save (the Magicien vs his own sphere) holds its result for `successAtCostHold` seconds,
    // so the damage and the Concentration save land late and can end the next spirit mid-check (SUM-56).
    for ( const [key, value] of [["npcSaveChoice", "best"], ["legendaryResistance", "never"], ["automationLevel", "full"], ["successAtCost", false]] ) {
      const was = await ctx.engine("setting", { key, value });
      ctx.restore(() => ctx.engine("setting", { key, value: was?.before ?? value }));
    }
    ctx.restore(async () => {
      if ( ctx.ownCombat ) await ctx.call("end-combat", { combatId: ctx.ownCombat }).catch(() => {});
      ctx.ownCombat = null;
      await ctx.engine("familiar", { tokenId: mage.id, clear: true }).catch(() => {});
      for ( const id of [mage.id, cleric.id] ) {
        await gm(`const a = canvas.scene.tokens.get(args.id)?.actor; if ( a?.concentration?.effects?.size ) await a.endConcentration(); return true;`, { id }).catch(() => {});
      }
      await ctx.quiet("concentrations ended, put back").catch(err => ctx.log(err.message));
      for ( const t of await ctx.liveTokens() ) if ( !tokens0.has(t.id) ) await ctx.call("delete-scene-object", { type: "Token", objectId: t.id }).catch(() => {});
      await ctx.call("update-scene-object", { type: "Token", objectId: bandit.id, data: { hidden: false } }).catch(() => {});
      for ( const s of ["dead", "restrained", "prone"] ) await ctx.call("set-status", { tokenId: wraith.id, statusId: s, active: false }).catch(() => {});
      for ( const s of ["restrained", "prone"] ) await ctx.call("set-status", { tokenId: zombi.id, statusId: s, active: false }).catch(() => {});
      for ( const [t, hp] of hp0 ) await ctx.setHp(t, hp).catch(() => {});
      const { data } = await ctx.call("get-scene-object", { type: "Token", objectId: mage.id });
      for ( const e of (await ctx.effects(mage)).filter(e => !effects0.has(e._id ?? e.id)) ) {
        await ctx.call("remove-embedded-effect", { documentType: "Actor", id: data.actorId, effectId: e._id ?? e.id }).catch(() => {});
      }
    });
    const sphereSpell = await ctx.ensureItem(mage, PHB + "phbsplFlamingSph");
    const weaponSpell = await ctx.ensureItem(cleric, PHB + "phbsplSpiritualW");
    const elementalSpell = await ctx.ensureItem(mage, PHB + "phbsplConjureEle");
    const familiarSpell = await ctx.ensureItem(mage, PHB + "phbsplFindFamili");
    const summon = async (itemId, x, y, actorUuid=null, caster=mage) => {
      const s = await ctx.engine("summonAt", { tokenId: caster.id, itemId, x, y, ...(actorUuid ? { actorUuid } : {}) });
      await ctx.quiet("the summon placed");
      return s?.tokens?.[0] ?? null;
    };
    const memory = id => gm(`return canvas.scene.tokens.get(args.id)?.getFlag("dnd5e-combat", "pulse") ?? null;`, { id });
    /** `absence`: the caller then checks who must NOT be hit (a fixed pause). */
    const put = async (t, x, y, { absence=false }={}) => {
      await ctx.call("move-token", { tokenId: t.id, x, y, elevation: 0 });
      // A move onto a cell already taken is refused without an error: "not hit" would then prove nothing.
      await ctx.until(`${t.name} at ${x} × ${y}`, async () => { const at = await ctx.position(t); return (at.x === x) && (at.y === y); });
      if ( absence ) await pause(2500); else await ctx.quiet(`${t.name} put in place`);
    };
    const endConcentration = () => gm(`const a = canvas.scene.tokens.get(args.id)?.actor; if ( a?.concentration?.effects?.size ) await a.endConcentration(); return true;`, { id: mage.id });
    const state = async () => { const s = await ctx.combat(); return s.combat ?? s.combats?.[0] ?? s; };
    const current = async () => { const s = await state(); return s.combatants?.find(x => x.id === s.currentCombatantId)?.tokenId; };
    const advanceTo = async t => { for ( let i = 0; (i < 6) && ((await current()) !== t.id); i++ ) { await ctx.nextTurn(); await ctx.quiet("a turn passed on the way"); } return (await current()) === t.id; };

    // A free row: the Zombi at Z, the others around the square east of it (D), the Magicien far away.
    // Not the cell south of D: the arena's Paladin stands there, and the Bandit's move onto it was refused (seen on 2026-12-31).
    await ctx.setHp(zombi, 300);
    const m = await ctx.position(mage);
    const Z = { x: m.x, y: m.y + (4 * grid) };
    await ctx.stage({ tokens: { Zombi: [Z.x, Z.y], "Âme-en-peine": [Z.x + (2 * grid), Z.y], Bandit: [Z.x + (2 * grid), Z.y + grid], Guerrier: [m.x - (6 * grid), m.y] } });
    await ctx.call("set-status", { tokenId: wraith.id, statusId: "dead", active: true });
    await ctx.call("update-scene-object", { type: "Token", objectId: bandit.id, data: { hidden: true } });
    await ctx.startCombat([mage, zombi, fighter]);
    for ( const [i, t] of [mage, zombi, fighter].entries() ) {
      const c = (await state()).combatants.find(x => x.tokenId === t.id);
      await ctx.call("set-initiative", { combatId: ctx.ownCombat, combatantId: c.id, value: 20 - (5 * i) });
    }
    for ( let i = 0; (i < 4) && ((await current()) !== mage.id); i++ ) { await ctx.call("previous-turn", { combatId: ctx.ownCombat }); await pause(1200); }
    if ( !ctx.expect((await current()) === mage.id, "the Magicien's turn") ) return;

    // 1. SUM-60, SUM-61: Flaming Sphere moved next to them.
    const light = await summon(weaponSpell, Z.x + grid, Z.y - grid, null, cleric);
    const sphere = await summon(sphereSpell, m.x + (4 * grid), m.y);
    if ( ctx.expect(!!sphere && !!light, `the sphere and the Clerc's weapon are placed (${sphere?.name}, ${light?.name})`) ) {
      await put(sphere, Z.x + grid, Z.y, { absence: true });
      await pause(3000);
      const first = await memory(sphere.id);
      const hit = first?.hit ?? [];
      ctx.expect(hit.includes(zombi.id), `the sphere rolled next to the Zombi hits it (${JSON.stringify(first)})`);
      ctx.expect(![sphere.id, wraith.id, bandit.id, light?.id].some(id => hit.includes(id)),
        "SUM-60: not the sphere itself, the dead Âme-en-peine, the hidden Bandit or the weapon (an object)");
      const once = await ctx.hp(zombi);
      await put(sphere, Z.x + (4 * grid), Z.y);
      await put(sphere, Z.x + grid, Z.y, { absence: true });
      await pause(3000);
      ctx.expect((await ctx.hp(zombi)) === once && ((await memory(sphere.id))?.hit ?? []).filter(id => id === zombi.id).length === 1,
        `SUM-61: away and back in the same turn, the Zombi is not hit again (HP ${once} → ${await ctx.hp(zombi)})`);

      // 2. SUM-53: the end of the Zombi's own turn.
      const zHp = await ctx.hp(zombi);
      await ctx.nextTurn();
      await pause(3000);
      const afterMage = await memory(sphere.id);
      ctx.expect(!(afterMage?.hit ?? []).includes(mage.id), `the end of the Magicien's turn (not next to the sphere) hits nobody (${JSON.stringify(afterMage)})`);
      if ( ctx.expect((await current()) === zombi.id, "the Zombi's turn") ) {
        await ctx.nextTurn();
        const afterZombi = await ctx.until("the sphere hits the Zombi at the end of its turn", async () => {
          const now = await memory(sphere.id);
          return (now?.turn !== afterMage?.turn) && (now?.hit ?? []).includes(zombi.id) && ((await ctx.hp(zombi)) < zHp) && now;
        });
        ctx.expect((afterZombi?.turn !== afterMage?.turn) && (afterZombi?.hit ?? []).includes(zombi.id) && ((await ctx.hp(zombi)) < zHp),
          `SUM-53: the Zombi ends its own turn next to the sphere — hit (${JSON.stringify(afterZombi)}, HP ${zHp} → ${await ctx.hp(zombi)})`);
        // SUM-53, the caster included: on his next turn the Magicien ends it next to his own sphere — hit.
        if ( ctx.expect(await advanceTo(mage), "the Magicien's next turn, next to his sphere") ) {
          await put(mage, Z.x + (2 * grid), Z.y - grid);
          // The caster is hurt by his own sphere and rolls a Concentration save (DC 10): a failure would end the sphere and empty its
          // pulse memory. A temporary +20 on that save keeps it (the check below reads the memory, not the save).
          const mageDoc = (await ctx.call("get-scene-object", { type: "Token", objectId: mage.id })).data;
          const mageWhere = mageDoc.actorLink ? { documentType: "Actor", id: mageDoc.actorId }
            : { uuid: `Scene.${(await ctx.scene()).sceneId}.Token.${mage.id}.Actor.${mageDoc.actorId}` };
          await ctx.call("upsert-embedded-effect", { ...mageWhere, effectData: { name: CONC_MARK, img: "icons/svg/aura.svg", transfer: false,
            disabled: false, changes: [{ key: "system.attributes.concentration.roll.bonus", mode: 2, value: "20" }] } });
          await pause(500);
          const before = await memory(sphere.id);
          await ctx.nextTurn();
          const afterCaster = await ctx.until("the sphere hits its caster at the end of his turn", async () => {
            const now = await memory(sphere.id);
            return (now?.turn !== before?.turn) && (now?.hit ?? []).includes(mage.id) && now;
          });
          await ctx.quiet("the caster's damage under way");
          ctx.expect((afterCaster?.turn !== before?.turn) && (afterCaster?.hit ?? []).includes(mage.id),
            `SUM-53: the caster ends his turn next to his own sphere — hit (${JSON.stringify(afterCaster)})`);
          // Let the caster's damage and Concentration save finish before the next step, then drop the bonus.
          for ( let i = 0, last = null; i < 6; i++ ) {
            const now = await ctx.hp(mage);
            if ( now === last ) break;
            last = now;
            await pause(1500);
          }
          await ctx.removeEffectsNamed(mage, new RegExp(CONC_MARK));
          await put(mage, m.x, m.y);
        }
      }
    }
    await endConcentration();
    await ctx.quiet("the concentration ended");

    // 3. SUM-56, SUM-60: Conjure Elemental's spirit, enemies judged from the caster.
    if ( ctx.expect(await advanceTo(mage), "the Magicien's next turn") ) {
      await put(zombi, Z.x, Z.y + (4 * grid));
      const spirit = await summon(elementalSpell, Z.x + (4 * grid), Z.y + (3 * grid));
      if ( ctx.expect(!!spirit, `the elemental spirit is placed (${spirit?.name ?? "nothing"})`) ) {
        await put(fighter, Z.x + (4 * grid), Z.y + (2 * grid), { absence: true });   // free: the Ensorceleur stands one cell to the west
        ctx.expect(!((await memory(spirit.id))?.hit ?? []).includes(fighter.id), "SUM-60: the Guerrier, the caster's ally, enters its reach — not affected");
        await put(zombi, Z.x + (3 * grid), Z.y + (4 * grid));
        const entered = await ctx.until("the spirit affects the Zombi that enters its reach", async () => {
          const now = await memory(spirit.id);
          return (now?.hit ?? []).includes(zombi.id) && now;
        });
        await ctx.quiet("the spirit's effect on the Zombi");
        ctx.expect((entered?.hit ?? []).includes(zombi.id), `SUM-56: the Zombi enters its reach — affected (${JSON.stringify(entered)})`);
        for ( const s of ["restrained", "prone"] ) await ctx.call("set-status", { tokenId: zombi.id, statusId: s, active: false }).catch(() => {});
        await ctx.nextTurn();
        const started = await ctx.until("the spirit affects the Zombi at the start of its turn", async () => {
          const now = await memory(spirit.id);
          return (now?.turn !== entered?.turn) && (now?.hit ?? []).includes(zombi.id) && now;
        });
        await ctx.quiet("the spirit's effect on the Zombi");
        ctx.expect(((await current()) === zombi.id) && (started?.turn !== entered?.turn) && (started?.hit ?? []).includes(zombi.id),
          `SUM-56: the Zombi starts its turn there — affected again (${JSON.stringify(started)})`);
      }
    }
    await endConcentration();
    await ctx.quiet("the concentration ended");

    // 4. SUM-29, SUM-62, SUM-64, SUM-67: a familiar in combat, to its pocket and back.
    const entry = async id => (await state()).combatants?.find(c => c.tokenId === id) ?? null;
    if ( ctx.expect(await advanceTo(mage), "the Magicien's turn, for the familiar") ) {
      const fighting = await summon(familiarSpell, m.x + (2 * grid), m.y, STIRGE);
      const joined = fighting ? await ctx.until("the familiar in the combat with its Initiative", async () => {
        const c = await entry(fighting.id);
        return Number.isFinite(c?.initiative) && c;
      }) : null;
      ctx.expect(Number.isFinite(joined?.initiative), `SUM-29, SUM-62: the familiar joins the combat with its own Initiative (${joined?.initiative ?? "none"})`);
      if ( fighting ) {
        await ctx.call("set-status", { tokenId: fighting.id, statusId: "blinded", active: true });
        const famHp = (await ctx.hp(fighting)) - 1;
        await ctx.setHp(fighting, famHp);
        await pause(1000);
        await ctx.engine("familiarPocket", { tokenId: fighting.id });
        await ctx.until("the familiar's token and combat entry removed", async () => !(await ctx.liveTokens()).some(t => t.id === fighting.id) && !(await entry(fighting.id)));
        ctx.expect(!(await ctx.liveTokens()).some(t => t.id === fighting.id) && !(await entry(fighting.id)), "SUM-64: in its pocket, its token and its combat entry are removed");
        if ( ctx.expect(await advanceTo(fighter) && await advanceTo(mage), "the Magicien's next turn (an Action again)") ) {
          const back = await ctx.engine("familiarRecall", { tokenId: mage.id, point: { x: m.x + (2 * grid) + (grid / 2), y: m.y - grid + (grid / 2) } });
          const recalled = async () => (await ctx.liveTokens()).find(t => !tokens0.has(t.id) && (t.name === fighting.name));
          const again = await ctx.until("the familiar recalled, back in the combat with its Initiative", async () => {
            const t = await recalled();
            return t && Number.isFinite((await entry(t.id))?.initiative) && t;
          });
          await ctx.quiet("the familiar recalled");
          const statuses = again ? await gm(`return Array.from(canvas.scene.tokens.get(args.id)?.actor?.statuses ?? []);`, { id: again.id }) : [];
          const rejoined = again ? await entry(again.id) : null;
          ctx.expect(back?.done === true && !!again && ((await ctx.hp(again)) === famHp) && statuses.includes("blinded"),
            `SUM-67: recalled, it keeps its Hit Points (${again ? await ctx.hp(again) : "?"} / ${famHp}) and its effects (${statuses.join(", ")})`);
          ctx.expect(Number.isFinite(rejoined?.initiative), `SUM-67: back in the combat with its own Initiative (${rejoined?.initiative ?? "none"})`);
        }
      }
    }
    await ctx.call("end-combat", { combatId: ctx.ownCombat });
    ctx.ownCombat = null;
    await ctx.engine("familiar", { tokenId: mage.id, clear: true });
    for ( const t of await ctx.liveTokens() ) if ( !tokens0.has(t.id) ) await ctx.call("delete-scene-object", { type: "Token", objectId: t.id }).catch(() => {});
    await ctx.quiet("the combat ended, the summons removed");

    // 5. SUM-68: a new familiar empties the old one's pocket.
    const fam = await summon(familiarSpell, m.x + (2 * grid), m.y, STIRGE);
    if ( ctx.expect(!!fam, `a familiar (${fam?.name ?? "nothing"})`) ) {
      // SUM-65: it carries a pebble (an object): on pocketing, the engine hands the pebble — not its natural weapons — to be dropped.
      await gm(`await canvas.scene.tokens.get(args.id).actor.createEmbeddedDocuments("Item", [{ name: "Spec pebble", type: "loot" }]);
        globalThis.__sumDropped = null; if ( globalThis.__sumDrop ) Hooks.off("dnd5e-combat.dropItems", globalThis.__sumDrop);
        globalThis.__sumDrop = Hooks.on("dnd5e-combat.dropItems", (takers, { items }) => { globalThis.__sumDropped = items.map(i => i.name); });
        return true;`, { id: fam.id });
      ctx.restore(() => gm(`if ( globalThis.__sumDrop ) Hooks.off("dnd5e-combat.dropItems", globalThis.__sumDrop); delete globalThis.__sumDrop; return true;`).catch(() => {}));
      const natural = await gm(`return canvas.scene.tokens.get(args.id).actor.items.filter(i => i.type === "weapon").map(i => i.name);`, { id: fam.id });
      await ctx.engine("familiarPocket", { tokenId: fam.id });
      const dropped = await ctx.until("the familiar's objects handed to be dropped", () => gm("return globalThis.__sumDropped;"));
      await ctx.until("the familiar in its pocket", async () => (await ctx.engine("familiar", { tokenId: mage.id })).pocket);
      ctx.expect(JSON.stringify(dropped) === JSON.stringify(["Spec pebble"]),
        `SUM-65: on pocketing, the pebble is handed to be dropped, not its natural weapons (${JSON.stringify(dropped)}; weapons ${natural.join(", ")})`);
      const pocketed = (await ctx.engine("familiar", { tokenId: mage.id })).pocket;
      ctx.expect(!!pocketed, `the familiar is in its pocket (${pocketed?.name ?? "empty"})`);
      const other = await summon(familiarSpell, m.x + (2 * grid), m.y + grid, STIRGE);
      const pocket = (await ctx.engine("familiar", { tokenId: mage.id })).pocket;
      ctx.expect(!!other && !pocket, `SUM-68: a new familiar summoned, the pocket is empty (${pocket?.name ?? "empty"})`);
    }
    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
