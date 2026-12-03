/**
 * Issue #317, player side: the same weapon-set check as `issue-317-barre-main-secondaire`, played from a real player client
 * (« claude player », opened by the test bench: `players: true`) on the player's own character, the Magicien, on the « Arène de
 * test », next to the Zombi, in combat. The player controls the token, targets the Zombi and clicks the big weapon buttons of HIS
 * Bar; every attack roll is made on the player's client, so dnd5e's remembered mode (`flags.dnd5e.last.<activity>.attackMode`,
 * activity/attack.mjs:95, written at :196-200 by whoever rolls) comes from the player's own rolls. Two temporary Light weapons
 * (« Test Shortsword », « Test Dagger »); the player's d20 is rigged to 10 before each click (the core's PRNG hook,
 * `CONFIG.Dice.randomUniform`, on the player's client, as `api.mcp.rigD20` does on the GM's); the Zombi gets 300 HP.
 *  1. Turn 1, set 1 = Shortsword / Dagger: main-hand button → Shortsword « oneHanded », Bonus Action intact; off-hand button →
 *     Dagger « offhand », Bonus Action spent.
 *  2. Turn 2, set 2 = Dagger / Shortsword: the Dagger, remembered « offhand » from the player's turn-1 roll, from the main-hand
 *     button → « oneHanded », Bonus Action intact (the reported defect); off-hand button → Shortsword « offhand », Bonus Action spent,
 *     no refusal window.
 *  3. Turn 3, set 1, the other order: off-hand button first → the do-it-anyway window at the PLAYER (no Light attack yet), forced
 *     there → Dagger « offhand »; then the Shortsword, remembered « offhand » from turn 2, from the main-hand button → « oneHanded »,
 *     no off-hand spending.
 * Each step is checked on both clients: the attack card's mode as the player and the GM see it, the spending on the usage card and
 * the combatant's budget (GM). Restored: the temporary weapons, the Magicien's layout flag and equipped weapons, the player's client
 * setting `weaponSets`, position, the Zombi's HP, the targets and control on both clients.
 * Played only when Combat UI is active; off the bench (no player client), not applicable.
 */
const MODULE_ID = "dnd5e-combat";
const UI_ID = "darsh-dnd-ui";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  name: "Combat UI weapon set from a player client: the main-hand button attacks in the main-hand mode, whatever the player's earlier rolls left in dnd5e's memory (issue #317, §604)",
  players: true,

  async run(ctx) {
    const { sceneId, tokens } = await ctx.scene();
    const need = ["Magicien", "Zombi"];
    if ( need.some(n => !tokens.some(t => t.name === n)) ) { ctx.log(`${need.join(", ")} required: not applicable`); return; }
    const script = async (code, args={}) => (await ctx.call("run-script", { code: `const A = ${JSON.stringify(args)};\n${code}` }))?.result;
    if ( !(await script(`return !!game.modules.get("${UI_ID}")?.active;`)) ) { ctx.log("Combat UI not active: not applicable"); return; }
    const mage = await ctx.token("Magicien");
    const zombi = await ctx.token("Zombi");
    const size = await ctx.gridSize();

    // The player's client: on this scene, owner of the Magicien.
    const who = await ctx.asPlayer(`
      const scene = game.scenes.get(args.scene);
      if ( canvas.scene?.id !== scene.id ) { await scene.view(); await new Promise(r => setTimeout(r, 4000)); }
      const actor = game.actors.get(args.actorId);
      return { user: game.user.name, gm: game.user.isGM, owner: !!actor?.isOwner, sets: game.settings.get("${UI_ID}", "weaponSets"),
        bar: !!game.modules.get("${UI_ID}")?.api?.bar };`, { scene: sceneId, actorId: mage.actorId });
    ctx.log(`player client: ${JSON.stringify(who)}`);
    if ( !who?.owner || who.gm ) { ctx.log("the player does not own the Magicien: not applicable"); return; }
    if ( !ctx.expect(who.bar, `${who.user}'s client runs Combat UI's Bar`) ) return;
    ctx.restore(() => ctx.asPlayer(`
      await game.settings.set("${UI_ID}", "weaponSets", args.sets);
      for ( const t of Array.from(game.user.targets) ) t.setTarget(false, { releaseOthers: false });
      canvas.tokens?.releaseAll();
      return true;`, { sets: who.sets }).catch(() => {}));
    await ctx.asPlayer(`await game.settings.set("${UI_ID}", "weaponSets", 2);
      window.__dasErreurs = []; if ( !window.__dasEcoute ) { window.__dasEcoute = true;
        window.addEventListener("error", e => window.__dasErreurs.push(String(e.message)));
        window.addEventListener("unhandledrejection", e => window.__dasErreurs.push(String(e.reason?.message ?? e.reason))); }
      return true;`, {});

    // GM side: what is restored, and the two temporary Light weapons.
    const saved = await script(`
      const actor = game.actors.get(A.actorId);
      return { layout: actor.getFlag("${UI_ID}", "layout") ?? null,
        equipped: actor.items.filter(i => "equipped" in (i.system ?? {})).map(i => ({ _id: i.id, "system.equipped": !!i.system.equipped })) };`,
    { actorId: mage.actorId });
    ctx.restore(() => script(`
      const actor = game.actors.get(A.actorId);
      if ( A.saved.layout ) await actor.setFlag("${UI_ID}", "layout", A.saved.layout); else await actor.unsetFlag("${UI_ID}", "layout");
      await actor.updateEmbeddedDocuments("Item", A.saved.equipped.filter(u => actor.items.has(u._id)));
      for ( const t of Array.from(game.user.targets) ) t.setTarget(false, { releaseOthers: false });
      return true;`, { actorId: mage.actorId, saved }));
    const made = await script(`
      const actor = game.actors.get(A.actorId);
      const weapon = (name, ident, props) => ({ name, type: "weapon", system: { identifier: ident, type: { value: "simpleM" }, quantity: 1,
        proficient: 1, damage: { base: { number: 1, denomination: 6, types: ["piercing"] } }, range: { value: 20, long: 60, reach: 5, units: "ft" },
        properties: props, activities: { ["attack" + ident.slice(0, 10).padEnd(10, "0")]: { _id: "attack" + ident.slice(0, 10).padEnd(10, "0"),
          type: "attack", attack: { type: { value: "melee", classification: "weapon" } }, damage: { includeBase: true } } } } });
      const docs = await actor.createEmbeddedDocuments("Item", [weapon("Test Shortsword", "testsword317", ["fin", "lgt"]),
        weapon("Test Dagger", "testdagger317", ["fin", "lgt", "thr"])]);
      const others = actor.items.filter(i => !docs.includes(i) && i.system?.equipped && ["weapon", "equipment"].includes(i.type)
        && ((i.type === "weapon") || (i.system.type?.value === "shield")));
      if ( others.length ) await actor.updateEmbeddedDocuments("Item", others.map(i => ({ _id: i.id, "system.equipped": false })));
      // Set 1 (both weapons) in hand from the start: the Bar does not re-equip the set already active.
      await actor.updateEmbeddedDocuments("Item", docs.map(x => ({ _id: x.id, "system.equipped": true })));
      const [s, d] = docs.map(x => "Item." + x.id);
      const l = foundry.utils.deepClone(actor.getFlag("${UI_ID}", "layout") ?? {});
      l.weapons = { sets: [[s, d], [d, s]], active: 0, lost: [], summoned: [], temp: [] };
      await actor.setFlag("${UI_ID}", "layout", l);
      return docs.map(x => ({ id: x.id, modes: x.system.attackModes.map(m => m.value).filter(Boolean) }));`, { actorId: mage.actorId });
    if ( !ctx.expect(made?.length === 2, `the two temporary Light weapons exist (${JSON.stringify(made)})`) ) return;
    ctx.restore(() => script(`const a = game.actors.get(A.actorId); await a.deleteEmbeddedDocuments("Item", A.ids.filter(i => a.items.has(i))); return true;`,
      { actorId: mage.actorId, ids: made.map(m => m.id) }));
    const [sword, dagger] = made;

    // The Zombi survives every hit.
    const hp0 = await ctx.hp(zombi);
    const { data: zdata } = await ctx.call("get-scene-object", { type: "Token", objectId: zombi.id });
    const max0 = zdata.delta?.system?.attributes?.hp?.max ?? null;
    if ( !zdata.actorLink ) {
      ctx.restore(() => ctx.call("update-scene-object", { type: "Token", objectId: zombi.id,
        data: max0 === null ? { "delta.system.attributes.hp.-=max": null } : { "delta.system.attributes.hp.max": max0 } }).catch(() => {}));
      await ctx.call("update-scene-object", { type: "Token", objectId: zombi.id, data: { "delta.system.attributes.hp.max": 300, "delta.system.attributes.hp.value": 300 } });
    }
    ctx.restore(() => ctx.setHp(zombi, hp0));

    const home = await ctx.position(mage);
    ctx.restore(() => ctx.call("move-token", { tokenId: mage.id, x: home.x, y: home.y, elevation: home.elevation ?? 0 }).catch(() => {}));
    const moved = await ctx.call("move-token", { tokenId: mage.id, x: zombi.x + size, y: zombi.y, elevation: 0 });
    if ( !ctx.expect(!!moved?.moved, "Magicien next to the Zombi") ) return;
    await pause(600);

    await ctx.startCombat([mage, zombi]);
    const toMage = async () => {
      for ( let i = 0; i < 3; i++ ) {
        const state = await ctx.combat();
        const combat = state.combat ?? state.combats?.[0] ?? state;
        if ( combat.combatants?.find(c => c.id === combat.currentCombatantId)?.tokenId === mage.id ) return true;
        await ctx.nextTurn();
        await pause(800);
      }
      return false;
    };
    const budget = () => ctx.engine("budget", { tokenId: mage.id });

    /** On the player's client: the Magicien controlled, his Bar showing `active` with `item` in `hand`. */
    const holdAsPlayer = (active, hand, item) => ctx.asPlayer(`
      const pause = ms => new Promise(r => setTimeout(r, ms));
      const token = canvas.tokens.get(args.token);
      if ( !token ) return { error: "token not drawn" };
      if ( !token.controlled || (canvas.tokens.controlled.length !== 1) ) { token.control({ releaseOthers: true }); await pause(600); }
      const bar = game.modules.get("${UI_ID}").api.bar;
      for ( let n = 0; (n < 50) && (bar?.actor?.id !== token.actor.id || !bar.layout); n++ ) await pause(200);
      if ( bar?.actor?.id !== token.actor.id ) return { error: "bar not on the Magicien", on: bar?.actor?.name ?? null };
      const read = () => (bar.layout.weapons.sets[args.active] ?? []).map(x => (x ? x.split(".")[1] : null));
      for ( let i = 0; (i < 4) && ((bar.layout.weapons.active !== args.active) || (read()[args.hand] !== args.item)
        || !actor().items.get(args.item)?.system?.equipped); i++ ) {
        await bar.selectWeaponSet(args.active);
        await pause(1000);
      }
      function actor() { return token.actor; }
      return { active: bar.layout.weapons.active, held: read(), equipped: !!actor().items.get(args.item)?.system?.equipped,
        button: !!bar.element?.querySelector('.ddu-weapon--big[data-weapon-hand="' + args.hand + '"][data-action="useWeapon"]') };`,
    { token: mage.id, active, hand, item });

    /**
     * The player clicks a big weapon button of his Bar (target the Zombi, rig his next d20 to 10, `click` on the element). Then, until
     * the attack card arrives, the player answers the do-it-anyway window (`go`) and dnd5e's roll window (`normal`) if they open on
     * HIS client. Returns what the player's client saw.
     */
    const strike = async (hand, name) => {
      const since = await ctx.asPlayer(`
        for ( const t of Array.from(game.user.targets) ) t.setTarget(false, { releaseOthers: false });
        canvas.tokens.get(args.zombi)?.setTarget(true, { releaseOthers: false });
        await new Promise(r => setTimeout(r, 200));
        const original = CONFIG.Dice.randomUniform;
        const u = 1 - ((10 - 0.5) / 20);
        let left = 1;
        const rigged = () => { if ( --left <= 0 ) CONFIG.Dice.randomUniform = original; return u; };
        CONFIG.Dice.randomUniform = rigged;
        setTimeout(() => { if ( CONFIG.Dice.randomUniform === rigged ) CONFIG.Dice.randomUniform = original; }, 30000);
        const at = Date.now();
        const el = game.modules.get("${UI_ID}").api.bar?.element?.querySelector('.ddu-weapon--big[data-weapon-hand="' + args.hand + '"][data-action="useWeapon"]');
        if ( !el ) return null;
        el.click();
        return at;`, { zombi: zombi.id, hand });
      if ( !since ) return { clicked: false };
      let seen = null;
      let forced = false;
      for ( const stop = Date.now() + 35000; Date.now() < stop; await pause(500) ) {
        seen = await ctx.asPlayer(`
          let forced = false;
          for ( const app of document.querySelectorAll(".application") ) {
            const title = (app.querySelector(".window-title")?.textContent ?? "").trim();
            if ( title === args.legality ) { const b = app.querySelector('button[data-action="go"]'); if ( b ) { b.click(); forced = true; } }
            else if ( app.classList.contains("roll-configuration") ) app.querySelector('button[data-action="normal"]')?.click();
          }
          const msgs = game.messages.contents.filter(m => m.timestamp >= args.since);
          const usage = msgs.find(m => (m.type === "usage") && (m.speaker?.token === args.token));
          const attack = usage ? msgs.find(m => (m.type === "attack") && (m._source.system?.origin === usage.id)) : null;
          const last = usage?.getAssociatedItem?.()?.getFlag("dnd5e", "last") ?? null;
          return { forced, usage: usage?.id ?? null, item: usage?.getAssociatedItem?.()?.id ?? null, attack: attack?.id ?? null,
            mode: attack?.system?.mode ?? null, author: attack?.author?.name ?? null, remembered: last ? Object.values(last)[0]?.attackMode ?? null : null };`,
        { since, token: mage.id, legality: `${name} — ${mage.name}` });
        forced ||= !!seen?.forced;
        if ( seen?.attack ) break;
      }
      if ( !seen?.attack ) {
        const open = await ctx.asPlayer(`return [...document.querySelectorAll(".application")].map(a => (a.querySelector(".window-title")?.textContent ?? "").trim()).filter(Boolean);`, {});
        ctx.log(`no attack after the player's click — player windows: ${JSON.stringify(open)}`);
      }
      if ( seen?.usage ) await ctx.settle(seen.usage, { timeoutMs: 20000 }).catch(() => null);
      await pause(1500);
      // Read again on both clients once the action is resolved (the GM may correct the spending at the roll).
      const player = seen?.attack ? await ctx.asPlayer(`const m = game.messages.get(args.id); return { mode: m?.system?.mode ?? null,
        remembered: Object.values(m?.getAssociatedItem?.()?.getFlag("dnd5e", "last") ?? {})[0]?.attackMode ?? null };`, { id: seen.attack }) : null;
      const gm = await script(`return { spent: game.messages.get(A.usage)?.getFlag("${MODULE_ID}", "spent") ?? null,
        mode: game.messages.get(A.attack)?.system?.mode ?? null };`, { usage: seen?.usage ?? null, attack: seen?.attack ?? null });
      return { clicked: true, ...seen, forced, playerMode: player?.mode ?? seen?.mode ?? null, remembered: player?.remembered ?? seen?.remembered,
        gmMode: gm?.mode ?? null, spent: gm?.spent ?? null };
    };

    const round = async (n, active, first, second) => {
      if ( !ctx.expect(await toMage(), `${n}. the Magicien's turn`) ) return false;
      for ( const step of [first, second] ) {
        const held = await holdAsPlayer(active, step.hand, step.item);
        ctx.expect((held?.active === active) && (held.held?.[step.hand] === step.item) && held.equipped && held.button,
          `${n}. ${step.label}: the player's Bar holds ${step.name} in that hand (${JSON.stringify(held)})`);
        const b0 = await budget();
        const s = await strike(step.hand, step.name);
        const b1 = await budget();
        ctx.log(`${n}. ${step.label}: ${JSON.stringify({ ...s, spent: s.spent ? { offhand: s.spent.offhand, bonus: [s.spent.before?.bonus, s.spent.after?.bonus] } : null,
          budget: { before: { action: b0?.action, bonus: b0?.bonus }, after: { action: b1?.action, bonus: b1?.bonus, offhandUsed: b1?.offhandUsed, lightAttack: b1?.lightAttack } } })}`);
        if ( !ctx.expect(s.clicked && !!s.attack, `${n}. ${step.label}: the player's attack is rolled (${s.clicked ? s.attack : "button missing"})`) ) continue;
        ctx.expect(s.author === "claude player", `${n}. ${step.label}: the roll is the player's (${s.author})`);
        ctx.expect(s.item === step.item, `${n}. ${step.label}: ${step.name} attacks (${s.item})`);
        // dnd5e writes `system.mode` only from the roll's options (activity/attack.mjs:171-173): an empty mode counts as the main hand.
        const ok = mode => (mode ?? ((step.mode === "offhand") ? null : step.mode)) === step.mode;
        ctx.expect(ok(s.playerMode), `${n}. ${step.label}: attack mode « ${step.mode} » on the player's card (${s.playerMode})`);
        ctx.expect(ok(s.gmMode), `${n}. ${step.label}: attack mode « ${step.mode} » on the GM's card (${s.gmMode})`);
        if ( step.mode === "offhand" ) {
          ctx.expect((b1?.bonus === 0) && (b1?.offhandUsed === true), `${n}. ${step.label}: Bonus Action spent, Light extra attack made (bonus ${b0?.bonus} → ${b1?.bonus}, offhandUsed ${b1?.offhandUsed})`);
          ctx.expect(s.spent?.offhand === true, `${n}. ${step.label}: the card records an off-hand spending`);
          ctx.expect(s.remembered === "offhand", `${n}. ${step.label}: the player's roll left « offhand » in dnd5e's memory (${s.remembered})`);
        } else {
          ctx.expect(b1?.bonus === b0?.bonus, `${n}. ${step.label}: Bonus Action intact (${b0?.bonus} → ${b1?.bonus})`);
          ctx.expect((!!b1?.offhandUsed === !!b0?.offhandUsed) && (s.spent?.offhand !== true),
            `${n}. ${step.label}: no off-hand spending (offhandUsed ${b0?.offhandUsed} → ${b1?.offhandUsed}, card ${s.spent?.offhand})`);
          ctx.expect(b1?.lightAttack === true, `${n}. ${step.label}: the Attack action's Light attack is recorded (lightAttack ${b1?.lightAttack})`);
        }
        ctx.expect(s.forced === step.forced, `${n}. ${step.label}: do-it-anyway window at the player ${step.forced ? "opened (no Light attack yet), forced" : "not opened"}`);
      }
      await ctx.nextTurn();
      await pause(800);
      return true;
    };

    const SW = { item: sword.id, name: "Test Shortsword" };
    const DG = { item: dagger.id, name: "Test Dagger" };
    if ( !(await round(1, 0, { hand: 0, label: "main-hand button", mode: "oneHanded", forced: false, ...SW },
      { hand: 1, label: "off-hand button", mode: "offhand", forced: false, ...DG })) ) return;
    if ( !(await round(2, 1, { hand: 0, label: "main-hand button (Dagger remembered off-hand)", mode: "oneHanded", forced: false, ...DG },
      { hand: 1, label: "off-hand button", mode: "offhand", forced: false, ...SW })) ) return;
    await round(3, 0, { hand: 1, label: "off-hand button first", mode: "offhand", forced: true, ...DG },
      { hand: 0, label: "main-hand button (Shortsword remembered off-hand)", mode: "oneHanded", forced: false, ...SW });

    const errors = await ctx.asPlayer(`return (window.__dasErreurs ?? []).slice(-10);`, {});
    ctx.expect(!errors?.length, `no error in the player's console (${JSON.stringify(errors)})`);
  }
};
