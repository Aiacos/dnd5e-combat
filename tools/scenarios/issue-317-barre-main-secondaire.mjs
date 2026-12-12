/**
 * Issue #317 (Combat UI 0.41.0): a weapon set with a Light weapon in each hand. The main-hand weapon, used from the Bar's big
 * main-hand button, must attack in its main-hand mode and cost the Action; the off-hand button's attack is dnd5e's `offhand` mode
 * and costs the Bonus Action (§532). Before the fix, dnd5e reused the attack mode it remembers per activity
 * (`flags.dnd5e.last.<activity>.attackMode`, activity/attack.mjs:95) when the main-hand button sent none: a weapon last swung from the
 * off hand attacked « Offhand » again from the main hand, and the engine moved the Action's attack to the Bonus Action.
 * Played only when Combat UI is active, on the « Arène de test », the Guerrier's Bar (his token controlled by the GM), next to the
 * Zombi, in combat. Two temporary weapons: « Test Shortsword » (Light, Finesse) and « Test Dagger » (Light, Finesse, Thrown). Every
 * attack is a d20 rigged to 10 (`rigD20`); the Zombi gets 300 HP; Savage Attacker is set to `auto` (no question window).
 *  1. Turn 1, set 1 = Shortsword / Dagger: the main-hand button → Shortsword `oneHanded`, Bonus Action intact; then the off-hand
 *     button → Dagger `offhand`, Bonus Action spent.
 *  2. Turn 2, set 2 = Dagger / Shortsword: the Dagger, remembered « offhand » from turn 1, from the main-hand button → `oneHanded`,
 *     Bonus Action intact (the reported defect); then the Shortsword from the off-hand button → `offhand`, Bonus Action spent.
 *  3. Turn 3, set 1 again, the other order: the off-hand button first (no Light attack yet: the do-it-anyway window, forced) → Dagger
 *     `offhand`, Bonus Action spent; then the Shortsword, remembered « offhand » from turn 2, from the main-hand button → `oneHanded`,
 *     the Action's attack, no off-hand spending.
 * Restored: the temporary weapons deleted, the Guerrier's layout flag, his equipped weapons, the client setting `weaponSets`, the
 * setting `savageAttackerMode`, position,
 * the Zombi's HP, the token's control.
 */
const MODULE_ID = "dnd5e-combat";
const UI_ID = "darsh-dnd-ui";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  name: "Combat UI weapon set, two Light weapons: the main-hand button attacks in the main-hand mode, the off-hand button in dnd5e's off-hand mode, whatever dnd5e remembers (issue #317, §532)",

  async run(ctx) {
    const { tokens } = await ctx.scene();
    const need = ["Guerrier", "Zombi"];
    if ( need.some(n => !tokens.some(t => t.name === n)) ) { ctx.log(`${need.join(", ")} required: not applicable`); return; }
    const script = async (code, args={}) => (await ctx.call("run-script", { code: `const A = ${JSON.stringify(args)};\n${code}` }))?.result;
    if ( !(await script(`return !!game.modules.get("${UI_ID}")?.active;`)) ) { ctx.log("Combat UI not active: not applicable"); return; }
    const fighter = await ctx.token("Guerrier");
    const zombi = await ctx.token("Zombi");
    const size = await ctx.gridSize();

    // What is restored: the layout flag, the equipped state of every item, the client's number of sets.
    const saved = await script(`
      const actor = canvas.tokens.get(A.id)?.actor;
      return { actorId: actor.id, layout: actor.getFlag("${UI_ID}", "layout") ?? null, sets: game.settings.get("${UI_ID}", "weaponSets"),
        equipped: actor.items.filter(i => "equipped" in (i.system ?? {})).map(i => ({ _id: i.id, "system.equipped": !!i.system.equipped })) };`,
    { id: fighter.id });
    ctx.restore(() => script(`
      const actor = game.actors.get(A.saved.actorId);
      if ( A.saved.layout ) await actor.setFlag("${UI_ID}", "layout", A.saved.layout);
      await actor.updateEmbeddedDocuments("Item", A.saved.equipped.filter(u => actor.items.has(u._id)));
      await game.settings.set("${UI_ID}", "weaponSets", A.saved.sets);
      canvas.tokens.releaseAll();
      for ( const t of Array.from(game.user.targets) ) t.setTarget(false, { releaseOthers: false });
      return true;`, { saved }));

    // Two temporary Light weapons (no compendium needed). Melee, one hand: dnd5e's modes are oneHanded, offhand (+ thrown for the dagger).
    const made = await script(`
      const actor = game.actors.get(A.actorId);
      const weapon = (name, ident, props) => ({ name, type: "weapon", system: { identifier: ident, type: { value: "simpleM" }, quantity: 1,
        proficient: 1, damage: { base: { number: 1, denomination: 6, types: ["piercing"] } }, range: { value: 20, long: 60, reach: 5, units: "ft" },
        properties: props, activities: { ["attack" + ident.slice(0, 10).padEnd(10, "0")]: { _id: "attack" + ident.slice(0, 10).padEnd(10, "0"),
          type: "attack", attack: { type: { value: "melee", classification: "weapon" } }, damage: { includeBase: true } } } } });
      const docs = await actor.createEmbeddedDocuments("Item", [weapon("Test Shortsword", "testsword317", ["fin", "lgt"]),
        weapon("Test Dagger", "testdagger317", ["fin", "lgt", "thr"])]);
      return docs.map(d => ({ id: d.id, activity: d.system.activities.contents[0]?.id ?? null, modes: d.system.attackModes.map(m => m.value).filter(Boolean) }));`,
    { actorId: saved.actorId });
    if ( !ctx.expect(made?.length === 2, `the two temporary Light weapons exist (${JSON.stringify(made)})`) ) return;
    ctx.restore(() => script(`const a = game.actors.get(A.actorId); await a.deleteEmbeddedDocuments("Item", A.ids.filter(i => a.items.has(i))); return true;`,
      { actorId: saved.actorId, ids: made.map(m => m.id) }));
    const [sword, dagger] = made;
    ctx.expect(sword.modes.includes("offhand") && dagger.modes.includes("offhand"), `both have dnd5e's off-hand mode (${sword.modes} / ${dagger.modes})`);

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

    const home = await ctx.position(fighter);
    ctx.restore(() => ctx.call("move-token", { tokenId: fighter.id, x: home.x, y: home.y, elevation: home.elevation ?? 0 }).catch(() => {}));
    const moved = await ctx.call("move-token", { tokenId: fighter.id, x: zombi.x + size, y: zombi.y, elevation: 0 });
    if ( !ctx.expect(!!moved?.moved, "Guerrier next to the Zombi") ) return;
    await pause(600);

    // The Bar: two sets — set 1 Shortsword / Dagger, set 2 Dagger / Shortsword; nothing else in hand.
    const arrange = async active => script(`
      const pause = ms => new Promise(r => setTimeout(r, ms));
      await game.settings.set("${UI_ID}", "weaponSets", 2);
      canvas.tokens.get(A.id)?.control({ releaseOthers: true });
      const actor = canvas.tokens.get(A.id).actor;
      const bar = game.modules.get("${UI_ID}").api.bar;
      for ( const end = Date.now() + 10000; Date.now() < end; await pause(200) ) if ( bar?.actor?.id === actor.id && bar.layout ) break;
      if ( bar?.actor?.id !== actor.id ) return null;
      const others = actor.items.filter(i => !A.ours.includes(i.id) && i.system?.equipped && ["weapon", "equipment"].includes(i.type)
        && ((i.type === "weapon") || (i.system.type?.value === "shield")));
      if ( others.length ) await actor.updateEmbeddedDocuments("Item", others.map(i => ({ _id: i.id, "system.equipped": false })));
      for ( const [s, h] of [[0, 1], [0, 0], [1, 1], [1, 0]] ) await bar.setWeaponSlot(s, h, null);
      await bar.setWeaponSlot(0, 0, "Item." + A.sword);
      await bar.setWeaponSlot(0, 1, "Item." + A.dagger);
      await bar.setWeaponSlot(1, 0, "Item." + A.dagger);
      await bar.setWeaponSlot(1, 1, "Item." + A.sword);
      await bar.selectWeaponSet(A.active);
      await pause(800);
      const short = r => (r ? r.split(".")[1] : null);
      for ( const t of Array.from(game.user.targets) ) t.setTarget(false, { releaseOthers: false });
      canvas.tokens.get(A.zombi)?.setTarget(true, { releaseOthers: false });
      return { active: bar.layout.weapons.active, held: bar.layout.weapons.sets[A.active].map(short),
        buttons: [0, 1].map(h => !!bar.element?.querySelector('.ddu-weapon--big[data-weapon-hand="' + h + '"][data-action="useWeapon"]')) };`,
    { id: fighter.id, zombi: zombi.id, sword: sword.id, dagger: dagger.id, ours: [sword.id, dagger.id], active });

    await ctx.startCombat([fighter, zombi]);
    const toFighter = async () => {
      for ( let i = 0; i < 3; i++ ) {
        const state = await ctx.combat();
        const combat = state.combat ?? state.combats?.[0] ?? state;
        if ( combat.combatants?.find(c => c.id === combat.currentCombatantId)?.tokenId === fighter.id ) return true;
        await ctx.nextTurn();
        await pause(800);
      }
      return false;
    };
    const budget = () => ctx.engine("budget", { tokenId: fighter.id });
    // Savage Attacker (the Guerrier has it) would ask its question at the first hit of a turn: decided without a window here.
    const savage = await ctx.engine("setting", { key: "savageAttackerMode", value: "auto" });
    ctx.restore(() => ctx.engine("setting", { key: "savageAttackerMode", value: savage.before }).catch(() => {}));

    const dialogs = async () => (await ctx.call("list-dialogs", { dialogsOnly: true, waitMs: 500 }).catch(() => null))?.windows ?? [];
    ctx.restore(async () => { for ( const w of await dialogs() ) await ctx.call("answer-dialog", { id: w.id, button: "cancel" }).catch(() => {}); });

    /**
     * Clicks a big weapon button of the Bar (hand 0 main, 1 off), as the mouse does (`click` on the element: the Bar's `useWeapon`
     * action). Answers the do-it-anyway window (`go`) and dnd5e's roll window (`normal`) if they open; returns the usage card and the
     * attack roll it led to (`system.mode`), read in the GM page.
     */
    const strike = async (hand, name) => {
      const since = await script(`return Date.now();`);
      await ctx.engine("rigD20", { face: 10, count: 1, ms: 20000 });
      // The engine releases the targets after each action (`releaseTargets`): the Zombi is targeted again before each click.
      const clicked = await script(`
        for ( const t of Array.from(game.user.targets) ) t.setTarget(false, { releaseOthers: false });
        canvas.tokens.get(A.zombi)?.setTarget(true, { releaseOthers: false });
        await new Promise(r => setTimeout(r, 200));
        const el =game.modules.get("${UI_ID}").api.bar?.element?.querySelector('.ddu-weapon--big[data-weapon-hand="' + A.hand + '"][data-action="useWeapon"]');
        if ( !el ) return false;
        el.click();
        return true;`, { hand, zombi: zombi.id });
      if ( !clicked ) return { clicked: false };
      let forced = false;
      let out = null;
      for ( const stop = Date.now() + 35000; Date.now() < stop; await pause(400) ) {
        for ( const w of await dialogs() ) {
          if ( (w.title ?? "") === `${name} — ${fighter.name}` ) { forced = true; await ctx.call("answer-dialog", { id: w.id, button: "go" }).catch(() => {}); }
          else if ( /attack/i.test(w.title ?? "") || /attack/i.test(w.className ?? w.class ?? "") ) await ctx.call("answer-dialog", { id: w.id, button: "normal" }).catch(() => {});
        }
        out = await script(`
          const msgs = game.messages.contents.filter(m => m.timestamp >= A.since);
          const usage = msgs.find(m => m.type === "usage" && m.speaker?.token === A.token);
          const attack = usage ? msgs.find(m => (m.type === "attack") && (m._source.system?.origin === usage.id)) : null;
          return { usage: usage?.id ?? null, item: usage?.getAssociatedItem?.()?.id ?? null, spent: usage?.getFlag("${MODULE_ID}", "spent") ?? null,
            mode: attack?.system?.mode ?? null, attack: attack?.id ?? null };`, { since, token: fighter.id });
        if ( out?.attack ) break;
      }
      if ( !out?.attack ) {
        const open = (await ctx.call("list-dialogs", {}).catch(() => null))?.windows ?? [];
        ctx.log(`no attack after the click — open windows: ${open.map(w => w.title ?? w.id).join(" | ") || "none"}`);
      }
      if ( out?.usage ) await ctx.settle(out.usage, { timeoutMs: 20000 }).catch(() => null);
      await pause(1200);
      const after = await script(`return { spent: game.messages.get(A.id)?.getFlag("${MODULE_ID}", "spent") ?? null,
        mode: game.messages.get(A.attack)?.system?.mode ?? null };`, { id: out?.usage ?? null, attack: out?.attack ?? null });
      return { clicked: true, forced, ...out, spent: after?.spent ?? out?.spent, mode: after?.mode ?? out?.mode };
    };

    const round = async (n, active, first, second) => {
      if ( !ctx.expect(await toFighter(), `${n}. the Guerrier's turn`) ) return false;
      const r = await arrange(active);
      ctx.log(`${n}. Bar ${JSON.stringify(r)}`);
      if ( !ctx.expect(r?.active === active && r.buttons?.every(Boolean), `${n}. set ${active + 1} in hand, both big buttons usable`) ) return false;
      for ( const step of [first, second] ) {
        // The set in hand, read again just before the click (the layout flag is written in the background by the slot changes).
        const held = await script(`
          const pause = ms => new Promise(r => setTimeout(r, ms));
          const bar = game.modules.get("${UI_ID}").api.bar;
          const read = () => (bar.layout.weapons.sets[A.active] ?? []).map(x => (x ? x.split(".")[1] : null));
          for ( let i = 0; (i < 3) && ((bar.layout.weapons.active !== A.active) || (read()[A.hand] !== A.item)); i++ ) {
            await bar.selectWeaponSet(A.active);
            await pause(900);
          }
          return { active: bar.layout.weapons.active, held: read() };`, { active, hand: step.hand, item: step.item });
        ctx.expect((held?.active === active) && (held.held?.[step.hand] === step.item),
          `${n}. ${step.label}: ${step.name} in that hand before the click (${JSON.stringify(held)})`);
        const b0 = await budget();
        const s = await strike(step.hand, step.name);
        const b1 = await budget();
        ctx.log(`${n}. ${step.label}: ${JSON.stringify({ ...s, before: { action: b0?.action, bonus: b0?.bonus }, after: { action: b1?.action, bonus: b1?.bonus, offhandUsed: b1?.offhandUsed } })}`);
        if ( !ctx.expect(s.clicked && !!s.attack, `${n}. ${step.label}: the attack is rolled (${s.clicked ? s.attack : "button missing"})`) ) continue;
        ctx.expect(s.item === step.item, `${n}. ${step.label}: ${step.name} attacks (${s.item})`);
        // dnd5e writes `system.mode` only from the roll's options (activity/attack.mjs:171-173); seen empty on a weapon's very first
        // attack on the bench (the roll then used dnd5e's first mode, activity/attack.mjs:111-113). Empty counts as the main hand.
        const mode = s.mode ?? ((step.mode === "offhand") ? null : `${step.mode} (empty)`);
        ctx.expect((s.mode ?? step.mode) === step.mode, `${n}. ${step.label}: attack mode « ${step.mode} » (${mode})`);
        if ( step.mode === "offhand" ) {
          ctx.expect((b1?.bonus === 0) && (b1?.offhandUsed === true), `${n}. ${step.label}: Bonus Action spent, Light extra attack made (bonus ${b0?.bonus} → ${b1?.bonus}, offhandUsed ${b1?.offhandUsed})`);
          ctx.expect(s.spent?.offhand === true, `${n}. ${step.label}: the card records an off-hand spending`);
        } else {
          ctx.expect(b1?.bonus === b0?.bonus, `${n}. ${step.label}: Bonus Action intact (${b0?.bonus} → ${b1?.bonus})`);
          ctx.expect((!!b1?.offhandUsed === !!b0?.offhandUsed) && (s.spent?.offhand !== true),
            `${n}. ${step.label}: no off-hand spending (offhandUsed ${b0?.offhandUsed} → ${b1?.offhandUsed}, card ${s.spent?.offhand})`);
          ctx.expect(b1?.lightAttack === true, `${n}. ${step.label}: the Attack action's Light attack is recorded (lightAttack ${b1?.lightAttack})`);
        }
        if ( step.forced !== undefined ) ctx.expect(s.forced === step.forced, `${n}. ${step.label}: do-it-anyway window ${step.forced ? "opened (no Light attack yet), forced" : "not opened"}`);
      }
      // Next turn of the Guerrier: through the Zombi's turn.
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
  }
};
