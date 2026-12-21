/**
 * Draft checks D and E (Discord replies, 2026-12-18), on the real player client ("claude player", `players: true`), Combat UI required:
 *  D. Combat UI's world setting `partyHealthExact` ("Party: exact Hit Points between players"): with it on, does a player see the exact
 *     HP of another party member on that member's Party portrait (apps/party.mjs passes `policy: "exact"`), and with it off the
 *     "Creature Hit Points shown to players" setting (`enemyHealth`, set to "tiers" here)? Two temporary characters owned by another
 *     non-GM user (the player is not Observer), created after each value so their portraits are built with it; then the setting is
 *     switched live on the first one (portraits keep the policy they were built with, apps/party.mjs).
 *  E. Names in the initiative strip (adapter/combat.mjs `nameFor`): a temporary scene and combat with a hostile NPC no player owns and
 *     an NPC the player owns; the NPC token's Display Name goes through every CONST.TOKEN_DISPLAY_MODES value and the player's strip
 *     portrait label and tooltip are read each time.
 * Put back: settings, the temporary user, actors, scene and combat, the active and viewed scene, the player's party setting.
 */
const UI_ID = "darsh-dnd-ui";
const TEST = { "dnd5e-combat": { test: true } };
const sleep = ms => new Promise(r => setTimeout(r, ms));

export default {
  name: "draft checks D and E — Combat UI: exact HP between players in the Party, names in the initiative strip",
  players: true,

  async run(ctx) {
    const gm = async (code, args) => (await ctx.call("run-script", { code, ...(args ? { args } : {}), waitMs: 30000 }))?.result;
    const show = x => JSON.stringify(x);
    if ( !(await gm(`return !!game.modules.get("${UI_ID}")?.active;`)) ) { ctx.log("Combat UI not active: not applicable"); return; }
    const me = await ctx.asPlayer(`return { id: game.user.id, name: game.user.name, gm: game.user.isGM,
      party: game.settings.get("${UI_ID}", "party"), position: game.settings.get("${UI_ID}", "partyPosition"),
      hideInCombat: game.settings.get("${UI_ID}", "partyHideInCombat") };`);
    if ( !ctx.expect(me && !me.gm, `a player client (${show(me)})`) ) return;
    ctx.restorePlayer(`await game.settings.set("${UI_ID}", "party", args.party); await game.settings.set("${UI_ID}", "partyPosition", args.position);
      await game.settings.set("${UI_ID}", "partyHideInCombat", args.hideInCombat); return true;`, me);
    await ctx.asPlayer(`await game.settings.set("${UI_ID}", "party", true); await game.settings.set("${UI_ID}", "partyPosition", "left");
      await game.settings.set("${UI_ID}", "partyHideInCombat", false); return true;`);

    // World settings of Combat UI used here.
    const worldBefore = await gm(`const s = k => game.settings.get("${UI_ID}", k);
      return { partyHealthExact: s("partyHealthExact"), enemyHealth: s("enemyHealth"), partyMembers: s("partyMembers"), partyConnectedOnly: s("partyConnectedOnly") };`);
    ctx.log(`Combat UI world settings: ${show(worldBefore)} (partyHealthExact default: true)`);
    ctx.restore(() => gm(`for ( const [k, v] of Object.entries(args) ) await game.settings.set("${UI_ID}", k, v); return true;`, worldBefore));
    const setWorld = values => gm(`for ( const [k, v] of Object.entries(args) ) await game.settings.set("${UI_ID}", k, v); return true;`, values);
    await setWorld({ enemyHealth: "tiers", partyMembers: "owned", partyConnectedOnly: false });

    // D. Another non-GM user (a temporary one if the world has none) owns two temporary characters.
    const other = await gm(`
      let u = game.users.find(x => !x.isGM && (x.id !== args.me));
      let created = false;
      if ( !u ) { u = await User.create({ name: "DAS verif other player", role: CONST.USER_ROLES.PLAYER }); created = true; }
      return { id: u.id, name: u.name, created };`, { me: me.id });
    if ( other?.created ) ctx.restore(() => gm(`await game.users.get(args.id)?.delete(); return true;`, other));
    const makeMember = name => gm(`const a = await Actor.implementation.create({ name: args.name, type: "character", img: "icons/svg/mystery-man.svg",
      ownership: { default: 0, [args.owner]: 3 }, system: { attributes: { hp: { value: 7, max: 20 } } }, flags: args.flags });
      return a.id;`, { name, owner: other.id, flags: TEST });
    const portraitOf = id => ctx.asPlayer(`
      for ( let i = 0; i < 40; i++ ) {
        const li = document.querySelector('#ddu-party [data-actor-id="' + args.id + '"]');
        if ( li ) {
          const hp = li.querySelector(".ddu-portrait__hp");
          const a = game.actors.get(args.id);
          return { found: true, hp: hp?.hidden ? null : (hp?.textContent ?? null), tier: li.querySelector(".ddu-portrait")?.dataset.tier ?? null,
            observer: !!a?.testUserPermission(game.user, "OBSERVER"), tooltip: li.dataset.tooltip ?? li.querySelector("[data-tooltip]")?.dataset.tooltip ?? null };
        }
        await new Promise(r => setTimeout(r, 150));
      }
      return { found: false, partyHidden: document.querySelector("#ddu-party")?.hidden ?? null };`, { id });

    await setWorld({ partyHealthExact: false });
    await sleep(500);
    const offId = await makeMember("DAS verif member (setting off)");
    ctx.restore(() => gm(`await game.actors.get(args.id)?.delete(); return true;`, { id: offId }));
    await sleep(1500);
    const off = await portraitOf(offId);
    ctx.log(`D, setting off: ${show(off)}`);
    ctx.expect(off.found && !off.observer && (off.hp !== "7/20"), `D: setting off, the player does not see the other member's exact HP on the Party portrait (${show(off)})`);

    await setWorld({ partyHealthExact: true });
    await sleep(500);
    const onId = await makeMember("DAS verif member (setting on)");
    ctx.restore(() => gm(`await game.actors.get(args.id)?.delete(); return true;`, { id: onId }));
    await sleep(1500);
    const on = await portraitOf(onId);
    ctx.log(`D, setting on: ${show(on)}`);
    ctx.expect(on.found && !on.observer && (on.hp === "7/20"), `D: setting on, the player sees the other member's exact HP (7/20) on the Party portrait (${show(on)})`);
    const liveOn = await portraitOf(offId);
    ctx.log(`D, the member built with the setting off, after switching it on live: ${show(liveOn)}`);

    // E. A temporary scene and combat: a hostile NPC no player owns, an NPC the player owns.
    const setup = await gm(`
      const previous = { viewed: canvas.scene?.id ?? null, active: game.scenes.active?.id ?? null };
      const scene = await Scene.create({ name: "DAS verif strip names (test)", width: 2000, height: 1000, padding: 0,
        grid: { size: 100, distance: 5, units: "ft" }, tokenVision: false, fog: { exploration: false },
        environment: { globalLight: { enabled: true } }, flags: args.flags });
      const npc = await Actor.implementation.create({ name: "DAS verif hidden-name NPC", type: "npc", img: "icons/svg/mystery-man.svg",
        ownership: { default: 0 }, system: { attributes: { hp: { value: 30, max: 30 } } }, flags: args.flags });
      const pet = await Actor.implementation.create({ name: "DAS verif player-owned NPC", type: "npc", img: "icons/svg/mystery-man.svg",
        ownership: { default: 0, [args.me]: 3 }, system: { attributes: { hp: { value: 10, max: 10 } } }, flags: args.flags });
      const [t1, t2] = await scene.createEmbeddedDocuments("Token", [
        { name: "Token name of the NPC", actorId: npc.id, actorLink: true, x: 500, y: 400, disposition: CONST.TOKEN_DISPOSITIONS.HOSTILE,
          displayName: CONST.TOKEN_DISPLAY_MODES.NONE },
        { name: "Token name of the pet", actorId: pet.id, actorLink: true, x: 700, y: 400, disposition: CONST.TOKEN_DISPOSITIONS.FRIENDLY,
          displayName: CONST.TOKEN_DISPLAY_MODES.NONE }]);
      await scene.activate();
      await scene.view();
      for ( let i = 0; (i < 40) && !(canvas.ready && (canvas.scene?.id === scene.id)); i++ ) await new Promise(r => setTimeout(r, 150));
      const combat = await Combat.implementation.create({ scene: scene.id, active: true, flags: args.flags });
      const made = await combat.createEmbeddedDocuments("Combatant", [
        { tokenId: t1.id, sceneId: scene.id, actorId: npc.id, initiative: 15 },
        { tokenId: t2.id, sceneId: scene.id, actorId: pet.id, initiative: 10 }]);
      // Picked by token: the returned order is not the order asked for (seen on the bench).
      const c1 = made.find(c => c.tokenId === t1.id) ?? combat.combatants.find(c => c.tokenId === t1.id);
      const c2 = made.find(c => c.tokenId === t2.id) ?? combat.combatants.find(c => c.tokenId === t2.id);
      await combat.startCombat();
      return { previous, scene: scene.id, npc: npc.id, pet: pet.id, token: t1.id, combat: combat.id, c1: c1.id, c2: c2.id };`, { flags: TEST, me: me.id });
    if ( !ctx.expect(setup?.c1, `E: temporary scene and started combat (${show(setup)})`) ) return;
    ctx.restore(() => gm(`
      await game.combats.get(args.combat)?.delete();
      if ( args.previous.active ) await game.scenes.get(args.previous.active)?.activate();
      if ( args.previous.viewed ) await game.scenes.get(args.previous.viewed)?.view();
      await game.scenes.get(args.scene)?.delete();
      await game.actors.get(args.npc)?.delete();
      await game.actors.get(args.pet)?.delete();
      return true;`, setup).catch(err => ctx.log(`cleanup: ${err.message}`)));

    const strip = () => ctx.asPlayer(`
      for ( let i = 0; (i < 40) && !(canvas.ready && (canvas.scene?.id === args.scene)); i++ ) await new Promise(r => setTimeout(r, 150));
      const read = id => {
        const li = document.querySelector('#ddu-frieze .ddu-frieze__slot[data-combatant-id="' + id + '"]');
        if ( !li ) return null;
        return { label: li.querySelector(".ddu-portrait img")?.alt ?? null,
          tooltip: (li.dataset.tooltipHtml ?? li.dataset.tooltip ?? li.getAttribute("aria-label") ?? "").replace(/<[^>]+>/g, " ").trim().slice(0, 80) };
      };
      for ( let i = 0; (i < 40) && !read(args.c1); i++ ) await new Promise(r => setTimeout(r, 150));
      const caption = document.querySelector("#ddu-frieze .ddu-frieze__name")?.textContent ?? null;
      return { npc: read(args.c1), pet: read(args.c2), caption };`, setup);

    const M = await gm(`return { ...CONST.TOKEN_DISPLAY_MODES };`);
    const names = {};
    for ( const [key, value] of Object.entries(M) ) {
      await gm(`await canvas.scene.tokens.get(args.t).update({ displayName: args.v }); return true;`, { t: setup.token, v: value });
      await sleep(1200);
      const r = await strip();
      names[key] = r;
      ctx.log(`E, NPC Display Name ${key} (${value}): ${show(r)}`);
    }
    const npcName = await gm(`return game.combats.get(args.combat).combatants.get(args.c1).name;`, setup);
    const petName = await gm(`return game.combats.get(args.combat).combatants.get(args.c2).name;`, setup);
    const sees = k => names[k]?.npc?.label === npcName;
    ctx.expect(sees("HOVER") && sees("ALWAYS"), `E: "Hovered by Anyone" and "Always for Everyone" show the name (${show({ HOVER: names.HOVER?.npc, ALWAYS: names.ALWAYS?.npc })})`);
    const hidden = ["NONE", "CONTROL", "OWNER_HOVER", "OWNER"].filter(k => k in names);
    ctx.expect(hidden.every(k => names[k]?.npc?.label === "???"), `E: the other modes show "???" (${show(Object.fromEntries(hidden.map(k => [k, names[k]?.npc?.label])))})`);
    ctx.expect(Object.values(names).every(r => r?.pet?.label === petName),
      `E: a creature the player owns always shows its name, its token on "Never Displayed" (${show(Object.values(names).map(r => r?.pet?.label))})`);
    ctx.log(`E: the name shown is the combatant's name: "${npcName}" (token "Token name of the NPC", actor "DAS verif hidden-name NPC")`);
  }
};
