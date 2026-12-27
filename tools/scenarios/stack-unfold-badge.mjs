/**
 * What a trap token shows and offers (spec STACK.md STK-99 to STK-102, MENU.md MNU-03, MNU-04, MNU-72), on the GM's client and on a real
 * player's (« claude player », the Wizard in hand); real pointer events. « Statue » is an object the engine does not pilot (its object
 * flag), « secret » as a trap token is: a player may not point at it, a probe declares it to them as a neighbour module does (hook
 * `pointTargets`, with its `token`) and gives its state (hook `stackBadge`), another one on each client.
 *  1. a creature on the object. Player: the declared element's chip is the token itself, the real one not drawn meanwhile, with the
 *     badge; its label follows the name. GM: one chip for the token, not two, with the badge the GM's client was given;
 *  2. the state changes, then goes, while the pile is unfolded: the badge follows; opposite: declared with no token, no image, no badge;
 *  3. its menu, GM: nobody, the Wizard, then the object itself in hand: no Observe, roll, effect nor attack, no quick conditions;
 *     opposite: the creature's menu has them;
 *  4. the object no longer « secret » and nothing declared, so nothing to offer a player: a right click on it alone, or on its own chip,
 *     opens the square's menu; with a creature under it and the setting off, that creature's — for the GM with no token in hand too, once
 *     the two entries the engine gives them on an object are hidden (settings);
 *  5. `api.ui.showGroundMenu`: the square's menu for the token in hand, where asked; a player with none: nothing;
 *  6. a corpse over a living enemy, player: the pile just opened, the click strikes the enemy (§813); the pointer on the corpse's own
 *     chip, the click strikes nobody.
 * Restored: the placed tokens, the settings, the probes, the targets, the pause.
 */
import { stage } from "../lib/aim-stack-page.mjs";

const PAGE = String.raw`
const unfold = await import("/modules/dnd5e-combat/scripts/ui/stack-unfold.mjs");
const menus = await import("/modules/dnd5e-combat/scripts/ui/pointer-menu.mjs");
const L = key => game.i18n.localize("DND5ECOMBAT." + key);
const forbidden = { observe: L("Menu.Observer"), roll: L("JetGroupe.Menu"), effect: L("Applicateur.Menu"), bare: L("Menu.MainsNuesChoix"), help: L("Menu.Soutien") };
if ( !window.dasBadgeProbe ) {
  const probe = window.dasBadgeProbe = { give: null, badge: null };
  probe.targets = Hooks.on("dnd5e-combat.pointTargets", (targets, { point }) => {
    const doc = canvas.scene.tokens.get(A.statue);
    if ( !probe.give || !doc?.object?.bounds.contains(point.x, point.y) ) return;
    targets.push({ id: "das-probe.statue", name: "Probe trap", icon: "fa-solid fa-burst", ...((probe.give === "token") ? { token: doc } : {}),
      entries: () => [{ icon: "fa-solid fa-screwdriver-wrench", label: "Probe: disarm", run: () => {} }] });
  });
  probe.badges = Hooks.on("dnd5e-combat.stackBadge", (badges, { token }) => { if ( probe.badge && (token.id === A.statue) ) badges.unshift(probe.badge); });
}
const probe = window.dasBadgeProbe;
const now = () => { const u = unfold.unfoldedNow(); return u ? { names: u.names, things: u.things, picked: u.picked, bodies: u.bodies.map(named), veiled: u.hiddenBodies, badges: u.badges, label: u.label, slots: u.slots } : null; };
const moveTo = async p => { const at = client(p); view.dispatchEvent(mk("pointermove", at)); await pause(120); view.dispatchEvent(mk("pointermove", { x: at.x + 1, y: at.y })); await pause(280); };
const menuNow = () => { const el = document.querySelector(".dnd5e-combat-menu"); return el ? { text: el.innerText.replace(/\s+/g, " ").trim().slice(0, 300), labels: [...el.querySelectorAll(":scope > button")].map(b => b.textContent.trim()),
  drawer: !!el.querySelector(".quick-conditions"), left: Math.round(parseFloat(el.style.left)), top: Math.round(parseFloat(el.style.top)) } : null; };
const out = { words: { ...forbidden, move: L("Menu.SeDeplacer"), hud: L("Menu.Hud") } };
const keys = ["stackUnfold", "clickToAttack", "tokenHudMenu", "debugMenu"];
const was = Object.fromEntries(keys.map(k => [k, game.settings.get("dnd5e-combat", k)]));
try {
  for ( const [op, a, b] of A.steps ) {
    if ( op === "set" ) { await game.settings.set("dnd5e-combat", a, b); await pause(150); }
    else if ( op === "give" ) probe.give = a;
    else if ( op === "badge" ) probe.badge = a;
    else if ( op === "hand" ) { canvas.tokens.releaseAll(); if ( a ) canvas.tokens.get(a).control({ releaseOthers: true }); await pause(150); }
    else if ( op === "rest" ) { uses.length = 0; await hoverAt(a ?? A.point); await pause(350); }
    else if ( op === "move" ) await moveTo(a);
    else if ( op === "wait" ) await pause(a);
    else if ( op === "see" ) out[a] = { stack: now(), menu: menuNow(), used: uses.length };
    else if ( op === "click" ) await clickAt(a, b ?? 0);
    else if ( op === "used" ) { for ( let i = 0; (i < 14) && !uses.length; i++ ) await pause(250); out[a] = uses[0] ?? null; }
    else if ( op === "entries" ) out[a] = api.ui.tokenMenu(canvas.scene.tokens.get(b)).map(e => e.label);
    else if ( op === "ground" ) { const el = api.ui.showGroundMenu(a, b ?? null); out.ground = { given: !!el && (el === document.querySelector(".dnd5e-combat-menu")), menu: menuNow() }; }
    else if ( op === "away" ) { view.dispatchEvent(mk("pointermove", { x: 5, y: 5 })); await pause(900); }
    else if ( op === "escape" ) { await press("Escape"); document.querySelector(".dnd5e-combat-menu")?.remove(); }
  }
}
finally {
  for ( const k of keys ) if ( game.settings.get("dnd5e-combat", k) !== was[k] ) await game.settings.set("dnd5e-combat", k, was[k]);
  menus.closeMenu();
  clearTargets();
}
return out;`;
const UNPROBE = `if ( window.dasBadgeProbe ) { Hooks.off("dnd5e-combat.pointTargets", window.dasBadgeProbe.targets); Hooks.off("dnd5e-combat.stackBadge", window.dasBadgeProbe.badges); } delete window.dasBadgeProbe; return true;`;

const SPOTTED = { img: "icons/svg/eye.svg", label: "Spotted" };
const DISARMED = { img: "icons/svg/padlock.svg", label: "Disarmed" };
const SECRET = { img: "icons/svg/skull.svg", label: "For the GM alone" };

export default {
  name: "a trap token: its chip is its own image with its state, its menu has no creature's entry, GM and player",
  players: true,

  async run(ctx) {
    const s = await stage(ctx, { w: 4, tokens: [{ name: "Guard", j: 1, ac: 15 }, { name: "Goblin", i: 2, j: 1, ac: 13 }, { name: "Corpse", i: 2, j: 1, sort: 50, dead: true }] });
    if ( !s ) return;
    const point = s.cell(0, 1), size = s.at.size, grave = s.cell(2, 1);
    const statue = await s.script(`
      const actor = game.actors.get(canvas.scene.tokens.get(A.guard).actorId);
      const data = (await actor.getTokenDocument({ name: "Statue", actorLink: false, x: A.x, y: A.y, width: 1, height: 1, sort: -5, displayName: 50, disposition: CONST.TOKEN_DISPOSITIONS.SECRET,
        texture: { src: "icons/svg/trap.svg" }, ring: { enabled: false }, flags: { "dnd5e-combat": { object: true } } })).toObject();
      const [doc] = await canvas.scene.createEmbeddedDocuments("Token", [data]);
      await new Promise(r => setTimeout(r, 900));
      return doc.id;`, { guard: s.ids.Guard, x: s.at.x, y: s.at.y + size });
    ctx.restore(() => s.script(`if ( canvas.scene.tokens.has(A.id) ) await canvas.scene.deleteEmbeddedDocuments("Token", [A.id]); return true;`, { id: statue }));
    ctx.restore(() => s.script(UNPROBE));
    ctx.restorePlayer(UNPROBE, {});
    const set = (id, data) => s.script(`await canvas.scene.updateEmbeddedDocuments("Token", [{ _id: A.id, ...A.data }], { animate: false, teleport: true }); await new Promise(r => setTimeout(r, 900)); return true;`, { id, data });
    const play = (run, steps) => run(PAGE, { point, statue, steps: [["set", "stackUnfold", true], ...steps] });
    const [[, gm], [, player]] = s.sides;
    const chips = seen => seen?.stack?.names.join() ?? null;
    const badges = seen => JSON.stringify(seen?.stack?.badges.map(b => (b?.drawn ? b.label : b && `${b.label} (not drawn)`)) ?? null);
    const has = (labels, words) => Object.entries(words).filter(([key, word]) => !["move", "hud"].includes(key) && labels.includes(word)).map(([key]) => key);

    // 1. The chip and its badge.
    let p = await play(player, [["give", "token"], ["badge", SPOTTED], ["rest"], ["see", "open"], ["away"]]);
    if ( !ctx.expect(chips(p.open) === "Probe trap,Guard", `player: a chip for the declared trap under the creature (${chips(p.open)})`) ) return;
    ctx.expect((p.open.stack.bodies[0] === "Statue") && p.open.stack.veiled[0], `player: that chip is the token's own image, the real token is not drawn meanwhile (${JSON.stringify([p.open.stack.bodies, p.open.stack.veiled])})`);
    ctx.expect(badges(p.open) === '["Spotted",null]', `player: it wears the state given on this client, the creature none (${badges(p.open)})`);
    const lowAt = { x: p.open.stack.slots[0].x, y: p.open.stack.slots[0].y + (size * 0.25) };
    let g = await play(gm, [["give", "token"], ["badge", SECRET], ["rest"], ["see", "open"], ["move", lowAt], ["see", "low"], ["away"]]);
    ctx.expect(chips(g.open) === "Statue,Guard", `GM: the token has one chip, the declaration adds none (${chips(g.open)})`);
    ctx.expect((badges(g.open) === '["For the GM alone",null]') && (g.low.stack?.label === "Statue — For the GM alone"), `GM: the badge the GM's client was given, named on the picked chip (${badges(g.open)}; « ${g.low.stack?.label} »)`);

    // 2. The state changes under an unfolded pile.
    p = await play(player, [["rest"], ["move", lowAt], ["see", "low"], ["badge", DISARMED], ["wait", 500], ["see", "changed"], ["badge", null], ["wait", 500], ["see", "none"], ["click", lowAt], ["see", "menu"], ["escape"], ["away"],
      ["give", "plain"], ["badge", SPOTTED], ["rest"], ["see", "plain"], ["away"]]);
    ctx.expect(p.low.stack?.label === "Probe trap — Spotted", `player: the state follows the picked chip's name (« ${p.low.stack?.label} »)`);
    ctx.expect((p.changed.stack?.label === "Probe trap — Disarmed") && (badges(p.changed) === '["Disarmed",null]'), `player: another state while the pile is unfolded: the badge follows (« ${p.changed.stack?.label} »; ${badges(p.changed)})`);
    ctx.expect((p.none.stack?.label === "Probe trap") && (badges(p.none) === "[null,null]"), `player: opposite, no state given: no badge, the name alone (« ${p.none.stack?.label} »; ${badges(p.none)})`);
    ctx.expect(p.menu.menu?.labels.join() === "Probe: disarm", `player: a left click on the chip opens the declared menu (${p.menu.menu?.labels.join()})`);
    ctx.expect((chips(p.plain) === "Probe trap,Guard") && (p.plain.stack.bodies[0] === null) && !p.plain.stack.veiled[0] && (badges(p.plain) === "[null,null]"), `player: opposite, declared with no token: the declared look, nobody asked for a state (${JSON.stringify([p.plain.stack?.bodies, badges(p.plain)])})`);

    // 3. The GM's menu.
    g = await play(gm, [["give", null], ["badge", null], ["hand", null], ["entries", "nobody", statue], ["entries", "creature", s.ids.Guard], ["rest"], ["move", lowAt], ["click", lowAt, 2], ["see", "menu"], ["escape"], ["away"],
      ["hand", s.mage.id], ["entries", "wizard", statue], ["hand", statue], ["entries", "itself", statue], ["hand", null], ["rest"], ["click", point, 2], ["see", "guard"], ["escape"], ["away"]]);
    for ( const who of ["nobody", "wizard", "itself"] ) ctx.expect(g[who].includes(g.words.hud) && !has(g[who], g.words).length, `GM, ${who} in hand: the object's menu has Token HUD and no creature's entry (${g[who].join(" | ")})`);
    ctx.expect(g.menu.menu?.text.startsWith("Statue") && g.menu.menu.labels.includes(g.words.hud) && !has(g.menu.menu.labels, g.words).length && !g.menu.menu.drawer, `GM: a right click on the chip, the same, without the quick conditions (« ${g.menu.menu?.text} »)`);
    ctx.expect(has(g.creature, g.words).includes("observe") && has(g.creature, g.words).includes("roll") && has(g.creature, g.words).includes("effect") && !!g.guard.menu?.drawer, `GM: opposite, the creature's menu has them and its drawer (${g.creature.join(" | ")}; drawer ${g.guard.menu?.drawer})`);

    // 4. Nothing to offer a player.
    await set(statue, { disposition: -1, sort: 60 });
    p = await play(player, [["give", null], ["entries", "object", statue], ["rest"], ["see", "open"], ["move", lowAt], ["click", lowAt, 2], ["see", "chip"], ["escape"], ["away"],
      ["set", "stackUnfold", false], ["rest"], ["click", point, 2], ["see", "below"], ["escape"], ["away"]]);
    ctx.expect(!p.object.length, `player: the engine offers nothing on the object (${p.object.join(" | ")})`);
    ctx.expect((chips(p.open) === "Statue,Guard") && p.chip.menu?.labels.includes(p.words.move), `player: a right click on its own chip opens the square's menu (« ${p.chip.menu?.text} »)`);
    ctx.expect(p.below.menu?.labels.includes(p.words.observe), `player, the pile off, the object drawn above the creature: the creature's menu (« ${p.below.menu?.text} »)`);
    g = await play(gm, [["give", null], ["hand", null], ["set", "tokenHudMenu", false], ["set", "debugMenu", false], ["entries", "object", statue],
      ["set", "stackUnfold", false], ["rest"], ["click", point, 2], ["see", "below"], ["escape"], ["away"]]);
    ctx.expect(!g.object.length && g.below.menu?.labels.includes(g.words.observe), `GM, no token in hand, the object with nothing to offer: the creature's menu (${g.object.join(" | ")}; « ${g.below.menu?.text} »)`);
    await set(s.ids.Guard, { x: s.at.x + size, y: s.at.y });
    p = await play(player, [["rest"], ["click", point, 2], ["see", "alone"], ["escape"], ["away"]]);
    ctx.expect(p.alone.menu?.labels.includes(p.words.move) && !p.alone.menu.labels.includes(p.words.observe), `player, the object alone: the square's menu (« ${p.alone.menu?.text} »)`);

    // 5. The public opening of a square's menu.
    const at = { clientX: 320, clientY: 240 };
    for ( const [who, run] of s.sides ) {
      const a = await play(run, [["hand", s.mage.id], ["ground", s.cell(0, 0), at], ["escape"]]);
      ctx.expect(a.ground.given && a.ground.menu.labels.includes(a.words.move) && (a.ground.menu.left === at.clientX) && (a.ground.menu.top === at.clientY), `${who}: showGroundMenu opens the square's menu where asked (${JSON.stringify(a.ground.menu)})`);
    }
    p = await play(player, [["hand", null], ["ground", s.cell(0, 0)]]);
    ctx.expect(!p.ground.given && (p.ground.menu === null), "player with no token in hand: showGroundMenu gives nothing");

    // 6. A corpse over a living enemy.
    p = await play(player, [["set", "clickToAttack", "always"], ["rest", grave], ["see", "open"], ["click", grave], ["used", "first"], ["away"]]);
    ctx.expect((chips(p.open) === "Goblin,Corpse") && (p.open.stack.picked === s.ids.Corpse) && ((p.first?.targets ?? []).join() === "Goblin"), `player: the pile has just opened with the corpse picked, the click strikes the living enemy (${chips(p.open)}; ${JSON.stringify(p.first)})`);
    await s.back();
    // Under the creature now: its chip is the bottom one, where the pointer still lies on the creature's square.
    await set(s.ids.Corpse, { sort: -50 });
    p = await play(player, [["set", "clickToAttack", "always"], ["rest", grave], ["see", "open"], ["away"]]);
    const low = p.open.stack?.slots[0], onLow = { x: low.x, y: low.y + (size * 0.25) };
    p = await play(player, [["set", "clickToAttack", "always"], ["rest", grave], ["move", onLow], ["see", "chip"], ["click", onLow], ["used", "corpse"], ["away"]]);
    ctx.expect((p.chip.stack?.picked === s.ids.Corpse) && (p.corpse === null), `player: the pointer moved onto the corpse's own chip, the click strikes nobody (picked ${p.chip.stack?.label}; ${JSON.stringify(p.corpse)})`);
    await s.back();
  }
};
