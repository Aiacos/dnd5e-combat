/**
 * An object a module marked attackable (`flags.dnd5e-combat.attackable`: a destructible trap) — spec STACK.md STK-103, STK-104, AREAS.md
 * AOE-221, MENU.md MNU-162. A trap token, shown, hostile and marked, drawn above the creatures by its sort; on the GM's client and on a
 * real player's (« claude player », the Wizard in hand); real pointer and key events. The uses are recorded and stopped, nothing is rolled.
 *  1. a creature on it, an aim open: a pile of two, the creature picked and attacked; the pointer on the trap's chip: the trap;
 *  2. the player's click attack: the creature; on the trap's chip: the trap;
 *  3. the trap alone: the aim, the player's click attack and the target key are about it;
 *  4. its menu holds the attacks on it, neither Grapple, Shove nor Help; the target key with the creature back on it takes the creature;
 *  5. an area being aimed counts it, and the marked trap is no combatant; opposite, the mark gone: none of this.
 * Restored: the placed tokens, the world actor, the settings, the targets, the selection, the pause.
 */
import { stage } from "../lib/aim-stack-page.mjs";
import { makeTrap, PAGE } from "../lib/stack-objects-page.mjs";

const TRAP = "Spikes";

/** The tokens a 5-ft circle at `A.point` would take while aimed, and what the combats' own rule says of the trap. */
const AREA = `
  const { wouldTake } = await import("/modules/dnd5e-combat/scripts/adapter/areas/area-preview.mjs");
  const { neverCombatant } = await import("/modules/dnd5e-combat/scripts/adapter/turn/object-combatants.mjs");
  const doc = canvas.scene.tokens.get(A.trap), activity = canvas.scene.tokens.get(A.mage).actor.items.contents.flatMap(i => [...(i.system.activities ?? [])])[0];
  const data = { name: "test", shapes: [{ type: "circle", x: A.point.x, y: A.point.y, radius: canvas.grid.size * 0.45 }], levels: doc.level ? [doc.level] : [], elevation: { bottom: -5, top: 5 } };
  return { taken: wouldTake(activity, data, canvas.scene).map(t => t.name), never: neverCombatant(doc) };`;

export default {
  name: "the dynamic stack: a trap marked attackable — aimed at, attacked by a click, targeted, in the menu, in an area; the creature on it first; GM and player",
  players: true,

  async run(ctx) {
    const { before } = await ctx.engine("setting", { key: "hitChancePlayers", value: "full" });
    ctx.restore(() => ctx.engine("setting", { key: "hitChancePlayers", value: before }));
    const s = await stage(ctx, { tokens: [{ name: "Guard", j: 1, ac: 15 }] });
    if ( !s ) return;
    if ( !ctx.expect(!!s.items.attack, `the Wizard has a ranged attack (${s.items.attack?.name ?? "none"})`) ) return;
    const point = s.cell(0, 1), size = s.at.size, mage = await ctx.token("Magicien");
    const made = await makeTrap(ctx, s, { name: TRAP, x: s.at.x, y: s.at.y + size });
    const set = (id, data) => s.script(`await canvas.scene.updateEmbeddedDocuments("Token", [{ _id: A.id, ...A.data }], { animate: false, teleport: true }); await new Promise(r => setTimeout(r, 900)); return true;`, { id, data });
    const mark = value => s.script(`await canvas.scene.tokens.get(A.trap).setFlag("dnd5e-combat", "attackable", A.value); await new Promise(r => setTimeout(r, 600)); return true;`, { trap: made.trap, value });
    const guardTo = i => set(s.ids.Guard, { x: s.at.x + (i * size) });
    await set(made.trap, { hidden: false, disposition: -1 });
    await mark(true);
    const on = [["set", "stackUnfold", true]], always = [...on, ["set", "clickToAttack", "always"]];
    const play = (run, steps) => run(PAGE, { point, trap: made.trap, steps });
    const [[, gm], [, player]] = s.sides;
    const chips = seen => seen?.stack?.names.join() ?? null;
    const about = use => (use?.targets ?? []).join();
    const ac = (badge, value) => { const shown = /(?:AC|CA) (\d+)/.exec(badge ?? ""); const cover = /\+(\d) (?:AC|CA)/.exec(badge ?? ""); return !!shown && ((Number(shown[1]) - Number(cover?.[1] ?? 0)) === value); };
    const lowAt = { x: point.x, y: point.y + (size * 0.25) };

    // 1. A creature on it, an aim open.
    for ( const [who, run] of s.sides ) {
      let a = await play(run, [...on, ["aim"], ["see", "aim"], ["click", point], ["used", "use"], ["close"]]);
      ctx.expect(a.opened && (chips(a.aim) === `${TRAP},Guard`) && (a.aim.stack.picked === "Guard") && ac(a.aim.badge, 15), `${who}, in an aim: a pile of two, the creature picked, the badge is the creature's (${chips(a.aim)}; ${a.aim.stack?.picked}; « ${a.aim.badge} »)`);
      ctx.expect(about(a.use) === "Guard", `${who}, in an aim: the click takes the creature (${JSON.stringify(a.use)})`);
      await s.back();
      a = await play(run, [...on, ["aim"], ["move", lowAt], ["see", "low"], ["click", lowAt], ["used", "use"], ["close"]]);
      ctx.expect((a.low.stack?.picked === TRAP) && ac(a.low.badge, 10), `${who}, in an aim: the pointer on the trap's chip, the badge is the trap's (${a.low.stack?.picked}; « ${a.low.badge} »)`);
      ctx.expect(about(a.use) === TRAP, `${who}, in an aim: the click on that chip takes the trap (${JSON.stringify(a.use)})`);
      await s.back();
    }

    // 2. The player's click attack, the Wizard beside the trap: a module that has the trap noticed on the way (DAS · Loot & Trade) stops a walk.
    const beside = () => set(mage.id, { x: s.at.x + size, y: s.at.y + size });
    await beside();
    let p = await play(player, [...always, ["rest"], ["see", "open"], ["click", point], ["used", "use"], ["away"]]);
    ctx.expect((p.open.stack?.picked === "Guard") && (about(p.use) === "Guard"), `player: the click attack strikes the creature standing on the trap (${p.open.stack?.picked}; ${JSON.stringify(p.use)})`);
    p = await play(player, [...always, ["rest"], ["move", lowAt], ["see", "low"], ["click", lowAt], ["used", "use"], ["away"]]);
    ctx.expect((p.low.stack?.picked === TRAP) && (about(p.use) === TRAP), `player: on the trap's own chip, it strikes the trap (${p.low.stack?.picked}; ${JSON.stringify(p.use)})`);
    await s.back();

    // 3. Alone.
    await guardTo(2);
    for ( const [who, run] of s.sides ) {
      const a = await play(run, [...on, ["aim"], ["see", "aim"], ["click", point], ["used", "use"], ["close"]]);
      ctx.expect(a.opened && (a.aim.stack === null) && ac(a.aim.badge, 10) && (about(a.use) === TRAP), `${who}, the trap alone, in an aim: the badge and the click are about it (« ${a.aim.badge} »; ${JSON.stringify(a.use)})`);
      await s.back();
      const b = await play(run, [...on, ["rest"], ["target", "key"], ["see", "targeted"], ["away"]]);
      ctx.expect(b.targeted.targets.join() === TRAP, `${who}, the trap alone: the target key takes it (${b.targeted.targets.join()})`);
    }
    await beside();
    p = await play(player, [...always, ["rest"], ["click", point], ["used", "use"], ["away"]]);
    ctx.expect(about(p.use) === TRAP, `player, the trap alone: the click attack strikes it (${JSON.stringify(p.use)})`);
    await s.back();

    // 4. The menu, then the creature back on it and the target key.
    const labels = await player(`const t = game.i18n.localize.bind(game.i18n), list = api.ui.tokenMenu(canvas.scene.tokens.get(A.trap));
      return { groups: list.map(e => e.group ?? null), names: list.map(e => e.label), help: t("DND5ECOMBAT.Menu.Soutien"), bare: t("DND5ECOMBAT.Menu.MainsNuesChoix") };`, { trap: made.trap });
    const strikes = labels.groups.filter(g => g === "attack").length;
    ctx.expect((strikes > 0) && (labels.groups[0] === "attack") && !labels.names.includes(labels.help) && !labels.names.includes(labels.bare), `player: the trap's menu begins with the attacks on it, without Help nor the Grapple and Shove choice (${labels.names.join(" / ")})`);
    await guardTo(0);
    for ( const [who, run] of s.sides ) {
      const c = await play(run, [...on, ["rest"], ["target", "key"], ["see", "targeted"], ["away"]]);
      ctx.expect(c.targeted.targets.join() === "Guard", `${who}: the target key takes the creature standing on it (${c.targeted.targets.join()})`);
    }

    // 5. An area, the combats, and the mark gone.
    await guardTo(2);
    let area = await gm(AREA, { point, trap: made.trap });
    ctx.expect((area.taken.join() === TRAP) && area.never, `an area being aimed counts the trap, which is still no combatant (${area.taken.join()}; never a combatant: ${area.never})`);
    await mark(false);
    area = await gm(AREA, { point, trap: made.trap });
    ctx.expect(!area.taken.length, `opposite, the mark gone: the area takes nothing (${area.taken.join()})`);
    p = await play(player, [...always, ["aim"], ["see", "aim"], ["close"], ["rest"], ["target", "key"], ["see", "targeted"], ["click", point], ["see", "clicked"], ["away"]]);
    ctx.expect(p.opened && !ac(p.aim.badge, 10) && !p.targeted.targets.length && !p.clicked.used, `player, opposite, the mark gone: no badge, no target, no attack (« ${p.aim.badge} »; ${p.targeted.targets.join()}; uses ${p.clicked.used})`);
  }
};
