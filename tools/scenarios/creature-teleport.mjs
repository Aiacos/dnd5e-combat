/**
 * §884: a monster's « Teleport » and a fey spirit's « Fey Step » move the token by themselves, whatever sheet they come from (Monster
 * Manual, Player's Handbook, 2014 and 2024 SRD), on the GM's client and on the player's who owns the creature, with real pointer and key
 * events, on its turn (on another's for a legendary action). For each: the aim opens after the use; Escape and a right click give up and nothing is spent (use, action, card); a click in
 * range lands there once, paid once; a space out of range, or out of sight, is refused with its reason, « do it anyway » goes there.
 * Below the level Full (a pass with `--niveau`: the level is read once, at load) the features of creatures are left to dnd5e: no rule, the
 * card and its cost, the token stays.
 */
import { creatureStage } from "../lib/creature-teleport.mjs";

const MM = "dnd-monster-manual.actors", PHB = "dnd-players-handbook.actors", SRD14 = "dnd5e.monsters", SRD24 = "dnd5e.actors24";
/** `far`: squares beyond the range; `cost`: what the turn budget must lose. */
const PLAYED = [
  { pack: MM, id: "mmBlinkDog000000", cost: "bonus", far: 10, sides: ["gm", "player"] },
  { pack: MM, id: "mmNalfeshnee0000", cost: "action", sides: ["gm"] },
  { pack: PHB, id: "phbmobFeySpirit0", cost: "bonus", far: 8, sides: ["gm", "player"] },
  { pack: SRD14, id: "6wbasdWWqtXeIAyD", cost: "legendary", sides: ["gm", "player"] },
  { pack: SRD14, id: "egsSDYbqoLCelb0J", cost: "action", sides: ["gm"] }
];
/** Read only: the sheets whose rule the engine must give, without playing them. */
const READ = [[MM, "mmArcanaloth0000"], [MM, "mmMarilith000000"], [MM, "mmMezzoloth00000"], [MM, "mmBalor000000000"], [SRD24, "mmBalor000000000"],
  [SRD24, "mmBlinkDog000000"], [SRD24, "phbostFey0000000"], [PHB, "phbostFey0000000"], [PHB, "phbmobOtherworld"], [SRD14, "nEC1BRwM8Lx9hLXW"],
  [SRD14, "jOANE6M0My6UJF4e"], [SRD14, "lOYt73eaJojBDxAV"], [SRD14, "rUg5JMnKNnZNBAq9"], [SRD14, "uZ8NrRenwYZ4qNf6"]];
const ANYWAY = "anyway|quand m[eê]me", RENOUNCE = "give up|renoncer|cancel|annuler";
const aim = { on: "teleport aim", ms: 6000 };

export default {
  name: "§884 — a creature's Teleport or Fey Step: aimed after its use, given up for nothing, refused with a reason, paid once",
  scene: "Arène des refus",
  players: true,

  async run(ctx) {
    const s = await creatureStage(ctx);
    if ( !s ) return;
    const check = (r, ok, text) => ctx.expect(ok, ok ? text : text + s.told(r));
    const full = await s.gm(`return game.modules.get("dnd5e-combat").api.levelAtLeast("full");`);
    if ( !full ) {
      for ( const { pack, id, cost, sides } of PLAYED.filter(p => p.cost !== "legendary") ) for ( const side of sides ) {
        const c = await s.bring(pack, id, { rows: -4 });
        if ( c?.missing ) { ctx.log(`${pack} ${id}: not installed`); break; }
        await s.turn(c);
        const r = await s.use(side, c, [{ do: "submit", on: "level window", ms: 3000, optional: true }]);
        const ruled = c.activities?.some(a => a.rule);
        check(r, !ruled && !r.jump?.cols && !r.jump?.rows && !r.left && /(^|; )1 chat card/.test(r.costs.join("; ")) && s.spent(r, cost),
          `below Full — ${side}, ${c.name}: no rule of the engine, one card, one ${cost} spent, the token stays (${r.costs.join("; ")})`);
        await s.leave(c);
      }
      return s.noErrors();
    }
    for ( const [pack, id] of READ ) {
      const c = await s.bring(pack, id);
      if ( c?.missing ) { ctx.log(`${pack} ${id}: not installed`); continue; }
      ctx.expect(c.activities?.some(a => a.rule), `${c.name} (${pack}): its « ${c.itemName} » is a teleportation of the engine — ${JSON.stringify(c.activities?.find(a => a.rule)?.rule ?? null)}`);
      if ( c.actor ) await s.leave(c);
    }
    for ( const { pack, id, cost, far=0, sides } of PLAYED ) for ( const side of sides ) {
      const c = await s.bring(pack, id, { rows: -4 });
      if ( c?.missing ) { ctx.log(`${pack} ${id}: not installed`); break; }
      const who = `${side}, ${c.name}`;
      await ((cost === "legendary") ? s.othersTurn(c) : s.turn(c));
      for ( const way of ["escape", "rightclick"] ) {
        const r = await s.use(side, c, [{ do: way, ...aim }]);
        check(r, r.seen[0] === "teleport aim" && !r.costs.length && !r.left, `${who}: ${way === "escape" ? "Escape" : "right click"} during the aim — nothing spent, nothing left open${r.costs.length || r.left || r.error ? ` (${[...r.costs, r.left, r.error].filter(Boolean).join("; ")})` : ""}`);
      }
      if ( far ) {
        const r = await s.use(side, c, [{ do: "click", ...aim, at: await s.square(c, -far) }, { do: "button", on: "window", label: RENOUNCE }, { do: "escape", ...aim }]);
        check(r, /^window/.test(r.seen[1] ?? "") && !r.costs.length, `${who}: ${far} squares away, out of range — refused with a window, given up, nothing spent (${[...r.costs, ...(r.notes ?? [])].join("; ")})`);
        await s.wall(c, true);
        const hidden = await s.use(side, c, [{ do: "click", ...aim, at: await s.square(c, -4) }, { do: "button", on: "window", label: RENOUNCE }, { do: "escape", ...aim }]);
        check(hidden, /^window/.test(hidden.seen[1] ?? "") && !hidden.costs.length, `${who}: a space behind a wall — refused with a window, nothing spent (${[...hidden.costs, ...(hidden.notes ?? [])].join("; ")})`);
        await s.wall(c, false);
      }
      const r = await s.use(side, c, [{ do: "click", ...aim, at: await s.square(c, -3) }]);
      const text = r.costs.join("; ");
      check(r, (r.jump?.cols === -3) && (r.jump?.rows === 0), `${who}: lands 3 squares away, where it was aimed (${JSON.stringify(r.jump ?? r.error)})`);
      check(r, /(^|; )1 chat card/.test(text) && ((cost === "legendary") ? (/legendary actions 3[^→]*→1/.test(text) && !/turn budget/.test(text)) : s.spent(r, cost)), `${who}: one card, ${cost === "legendary" ? "its two legendary actions, no Action nor Bonus Action," : `one ${cost}`} spent (${text})`);
      await s.leave(c);
      if ( !far ) continue;
      const d = await s.bring(pack, id, { rows: -4 });
      await s.turn(d);
      const forced = await s.use(side, d, [{ do: "click", ...aim, at: await s.square(d, -far) }, { do: "button", on: "window", label: ANYWAY }]);
      check(forced, (forced.jump?.cols === -far) && s.spent(forced, cost), `${who}: out of range, « do it anyway » — lands ${far} squares away, paid once (${forced.costs.join("; ")})`);
      await s.leave(d);
    }
    await s.noErrors();
  }
};
