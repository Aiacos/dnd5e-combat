/**
 * §884: Fey Step of the three fey spirits of Summon Fey (Player's Handbook), the jump then the effect of its mood, GM's client and player's.
 *  - Fuming: Advantage on its next attack roll, spent by it, gone at the end of the turn; the jump given up leaves none.
 *  - Mirthful: no aim before the jump; then one creature near the new space, its save on the same card, Charmed until it takes damage;
 *    the list closed: the jump stands, nobody is affected; the jump given up: nothing spent.
 *  - Tricksy: then the Cube of darkness is placed with the mouse; too far, refused with its reason; Escape, no area; it goes at the end of
 *    the spirit's next turn.
 *  - The sheet with no mood: the jump, and a reminder to the GM. A spirit really summoned has the rule of its mood.
 * Mirthful is also played at the levels Essentials and Assisted.
 */
import { creatureStage } from "../lib/creature-teleport.mjs";
import { SUMMON } from "../lib/spell-cancel-page.mjs";

const PHB = "dnd-players-handbook.actors";
const CANCEL = "^\\s*(give up|renoncer|cancel|annuler)\\s*$", USE = "^\\s*(use|utiliser)\\s*$";
const aim = { on: "teleport aim", ms: 6000 };
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  name: "§884 — Fey Step of the fey spirits: the jump, then the effect of the mood",
  scene: "Arène des refus",
  players: true,

  async run(ctx) {
    const s = await creatureStage(ctx);
    if ( !s ) return;
    const effects = token => s.gm(`return (canvas.scene.tokens.get(args.id)?.actor?.effects ?? []).map(e => e.name);`, { id: token });
    const statuses = () => s.statuses(s.dummy);
    const clear = () => s.gm(`const a = canvas.scene.tokens.get(args.id).actor; const ids = a.effects.map(e => e.id); if ( ids.length ) await a.deleteEmbeddedDocuments("ActiveEffect", ids); return true;`, { id: s.dummy.id });
    const says = r => [...(r.costs ?? []), ...(r.notes ?? []), r.error].filter(Boolean).join("; ");
    const spirit = async id => { const c = await s.bring(PHB, id, { rows: -4 }); if ( !c?.missing ) await s.turn(c); return c; };

    for ( const side of ["gm", "player"] ) {
      // Fuming.
      let c = await spirit("phbelsFumingFeyS");
      if ( c?.missing ) { ctx.log("Player's Handbook missing: not applicable"); return; }
      ctx.expect(c.identifier === "fey-step-fuming", `the Fuming spirit is recognised (${c.identifier}, « ${c.itemName} »)`);
      const own = (await effects(c.token)).length;
      let r = await s.use(side, c, [{ do: "escape", ...aim }]);
      ctx.expect(!r.costs.length && ((await effects(c.token)).length === own), `${side}, Fuming: the jump given up — nothing spent, no Advantage left (${says(r)})`);
      r = await s.use(side, c, [{ do: "click", ...aim, at: await s.square(c, -3) }]);
      ctx.expect((r.jump?.cols === -3) && s.spent(r, "bonus") && ((await effects(c.token)).length === own + 1), `${side}, Fuming: jumped, one bonus action, its Advantage shown (${says(r)})`);
      const weapon = await s.gm(`return canvas.scene.tokens.get(args.id).actor.items.find(i => i.system.activities?.some(a => a.type === "attack"))?.id ?? null;`, { id: c.token });
      await s.beside(s.dummy, c);
      const reasons = await ctx.engine("attackReasons", { attackerId: c.token, targetId: s.dummy.id, itemId: weapon });
      ctx.log(`the engine's reasons for this attack: ${JSON.stringify(reasons)}`);
      const attack = await s.attack(c, weapon, s.dummy);
      ctx.expect(attack.advantage === true, `${side}, Fuming: its next attack roll has Advantage (${JSON.stringify(attack)})`);
      ctx.expect((await effects(c.token)).length === own, `${side}, Fuming: the Advantage is spent by that attack`);
      const second = await s.attack(c, weapon, s.dummy);
      ctx.expect(second.advantage !== true, `${side}, Fuming: not the attack after it (${JSON.stringify(second)})`);
      await s.leave(c);
      await s.away(s.dummy);

      // Mirthful.
      c = await spirit("phbelsMirthfulFe");
      ctx.expect(c.identifier === "fey-step-mirthful", `the Mirthful spirit is recognised (${c.identifier})`);
      r = await s.use(side, c, [{ do: "escape", ...aim }]);
      ctx.expect((r.seen[0] === "teleport aim") && !r.costs.length, `${side}, Mirthful: no aim before the jump; given up, nothing spent (${says(r)})`);
      await s.at(s.dummy, c, -5, 0);   // 25 ft from the start, 10 ft from the arrival
      r = await s.use(side, c, [{ do: "click", ...aim, at: await s.square(c, -3) }, { do: "button", on: "window", label: CANCEL }]);
      ctx.expect((r.jump?.cols === -3) && s.spent(r, "bonus") && !(await statuses()).includes("charmed"), `${side}, Mirthful: the list closed — the jump stands, nobody is affected (${says(r)})`);
      await s.leave(c);
      c = await spirit("phbelsMirthfulFe");
      await s.at(s.dummy, c, -5, 0);
      await s.rig(1, 1, 1);
      r = await s.use(side, c, [{ do: "click", ...aim, at: await s.square(c, -3) }, { do: "button", on: "window", label: USE }], { settle: 6000 });
      await s.unrig();
      ctx.expect((r.jump?.cols === -3) && s.spent(r, "bonus") && /(^|; )1 chat card/.test(r.costs.join("; ")), `${side}, Mirthful: one jump, one bonus action, one card (${says(r)})`);
      ctx.expect((await statuses()).includes("charmed"), `${side}, Mirthful: the creature picked failed its save and is Charmed (${(await statuses()).join(", ")})`);
      await ctx.engine("hurt", { tokenId: s.dummy.id, amount: 3 });
      await pause(1500);
      ctx.expect(!(await statuses()).includes("charmed"), `${side}, Mirthful: damage ends the charm`);
      await clear();
      await s.leave(c);

      // Tricksy.
      c = await spirit("phbelsTricksyFey");
      ctx.expect(c.identifier === "fey-step-tricksy", `the Tricksy spirit is recognised (${c.identifier})`);
      r = await s.use(side, c, [{ do: "escape", ...aim }]);
      ctx.expect((r.seen[0] === "teleport aim") && !r.costs.length, `${side}, Tricksy: no area asked before the jump; given up, nothing spent (${says(r)})`);
      r = await s.use(side, c, [{ do: "click", ...aim, at: await s.square(c, -3) }, { do: "escape", on: "area placement" }]);
      ctx.expect((r.jump?.cols === -3) && s.spent(r, "bonus") && !/area\(s\) created/.test(r.costs.join("; ")), `${side}, Tricksy: Escape at the area — the jump stands, no darkness (${says(r)})`);
      await s.leave(c);
      c = await spirit("phbelsTricksyFey");
      const corner = async cols => { const p = await s.square(c, cols, 1); return { x: p.x + (s.grid / 2), y: p.y + (s.grid / 2) }; };
      r = await s.use(side, c, [{ do: "click", ...aim, at: await s.square(c, -3) }, { do: "click", on: "area placement", at: await corner(4) },
        { do: "button", on: "window", label: CANCEL }, { do: "click", on: "area placement", at: await corner(-3) }], { settle: 3500 });
      ctx.expect(/^window/.test(r.seen[2] ?? ""), `${side}, Tricksy: an area too far is refused with its reason (${says(r)})`);
      const dark = await s.darkness();
      ctx.expect((dark.regions === 1) && (dark.negative === 1), `${side}, Tricksy: one Cube of magical darkness beside its new space (${JSON.stringify(dark)}; ${(r.areas ?? []).join(" ")})`);
      await ctx.nextTurn(); await pause(1700);
      ctx.expect((await s.darkness()).regions === 1, `${side}, Tricksy: still there after the turn it was placed on`);
      await ctx.nextTurn(); await pause(1700);
      ctx.expect((await s.darkness()).regions === 1, `${side}, Tricksy: still there during its next turn`);
      await ctx.nextTurn(); await pause(1700);
      const after = await s.darkness();
      ctx.expect((after.regions === 0) && (after.negative === 0), `${side}, Tricksy: gone at the end of its next turn (${JSON.stringify(after)})`);
      await s.leave(c);
    }

    // The sheet with no mood.
    const plain = await spirit("phbmobFeySpirit0");
    const alerts = await s.gm(`globalThis.__dasAlerts = game.messages.size; return true;`);
    const p = await s.use("gm", plain, [{ do: "click", ...aim, at: await s.square(plain, -3) }]);
    const told = await s.gm(`return game.messages.contents.slice(-4).some(m => m.whisper.length && m.content.includes(args.name));`, { name: plain.itemName });
    ctx.expect(alerts && (p.jump?.cols === -3) && told, `the spirit with no mood: the jump, and the GM is reminded of the mood (${says(p)})`);
    await s.leave(plain);

    // Really summoned: the copy in the world has the rule of its mood.
    const spell = await s.lend(s.mage, "Compendium.dnd-players-handbook.spells.Item.phbsplSummonFey0").catch(err => { ctx.log(`Summon Fey not lent: ${err.message}`); return null; });
    if ( spell ) {
      const known = await s.gm(`return canvas.scene.tokens.map(t => t.id);`);
      await s.gm(SUMMON, { token: s.mage.id, item: spell, x: s.home.x + (8 * s.grid), y: s.home.y - (4 * s.grid) });
      await pause(2500);
      const got = await s.gm(`const { identifierOf } = await import("/modules/dnd5e-combat/scripts/adapter/content/content.mjs");
        const t = canvas.scene.tokens.find(t => !args.known.includes(t.id)); const i = t?.actor.items.find(i => /^fey-step/.test(identifierOf(i).id));
        return t ? { token: t.id, name: t.name, identifier: i ? identifierOf(i).id : null } : null;`, { known });
      ctx.expect(/^fey-step-(fuming|mirthful|tricksy)$/.test(got?.identifier ?? ""), `a spirit summoned by the spell has the rule of its mood (${JSON.stringify(got)})`);
      if ( got ) await s.gm(`await canvas.scene.deleteEmbeddedDocuments("Token", [args.id]); return true;`, { id: got.token });
    }

    // Other automation levels.
    for ( const level of ["essentials", "assisted"] ) {
      const was = await ctx.engine("setting", { key: "automationLevel", value: level });
      const c = await spirit("phbelsMirthfulFe");
      await s.at(s.dummy, c, -5, 0);
      const r = await s.use("gm", c, [{ do: "click", ...aim, at: await s.square(c, -3) }, { do: "button", on: "window", label: USE }], { settle: 3000 });
      const card = await s.gm(`const m = game.messages.contents.slice(-20).reverse().find(m => (m.type === "usage") && (m.getAssociatedItem?.()?.id === args.item)); return (m?.system.targets ?? []).map(t => t.name);`, { item: c.item });
      ctx.expect((r.jump?.cols === -3) && /(^|; )1 chat card/.test(r.costs.join("; ")) && (card.length === 1), `level ${level}: jumped once, one card, the creature picked is its target (${card.join(", ")}; ${says(r)})`);
      await s.leave(c);
      await clear();
      await ctx.engine("setting", { key: "automationLevel", value: was.before });
    }
    await s.noErrors();
  }
};
