/**
 * Helpers shared by the Heroes of Faerun F3 scenarios (`tools/scenarios/faerun-f3-*.mjs`).
 */

export const HOF = id => `Compendium.dnd-heroes-faerun.options.Item.${id}`;
export const HOF_ITEM = id => `Compendium.dnd-heroes-faerun.items.Item.${id}`;
export const PHB = id => `Compendium.dnd-players-handbook.spells.Item.${id}`;
export const pause = ms => new Promise(r => setTimeout(r, ms));

/** Whether the premium module is there (else the scenario says « not applicable »). */
export async function hasHeroes(ctx) {
  const present = (await ctx.call("run-script", { code: `return !!game.packs.get("dnd-heroes-faerun.options");` }))?.result;
  if ( !present ) ctx.log("dnd-heroes-faerun absent: not applicable");
  return !!present;
}

/** The uuid of a PHB spell by its dnd5e identifier (names are translated by Babele; ids are not guessed). */
export async function phbSpell(ctx, identifier) {
  const r = await ctx.call("run-script", { args: { identifier }, code: `
    const pack = game.packs.get("dnd-players-handbook.spells");
    const index = await pack.getIndex({ fields: ["system.identifier"] });
    return index.find(e => e.system?.identifier === args.identifier)?.uuid ?? null;` });
  return r?.result ?? null;
}

/**
 * Watches the GM client's windows while an action is in flight: each new window is recorded, and `answer(window)` gives the action of
 * the button to press (a string), or null to leave it. `stop()` ends the watch and returns every window seen, `{ title, text, buttons,
 * answered }`.
 */
export function watchWindows(ctx, answer) {
  const seen = [];
  const known = new Set();
  let running = true;
  let first = true;
  const loop = (async () => {
    while ( running ) {
      const r = await ctx.call("list-dialogs", { dialogsOnly: true, details: true, waitMs: first ? 0 : 600, excludeIds: [...known] }).catch(() => null);
      for ( const d of r?.windows ?? [] ) {
        known.add(d.id);
        // The windows already open when the watch starts belong to something else (a leftover of an earlier scenario): not ours to record.
        if ( first ) continue;
        const buttons = (d.buttons ?? []).map(b => ({ action: b.action, label: b.label }));
        const record = { title: d.title ?? "", text: String(d.content ?? d.text ?? "").replace(/\s+/g, " ").trim(), buttons: buttons.map(b => b.label), answered: null };
        const action = answer(record, buttons, d);
        if ( action ) { record.answered = action; await ctx.call("answer-dialog", { id: d.id, button: action }).catch(() => {}); }
        seen.push(record);
      }
      first = false;
      await pause(300);
    }
  })();
  return { seen, async stop() { running = false; await loop; return seen; } };
}

/** The button that says « yes » in a reaction window (`use`, then a label starting with Use / Utiliser / Yes). */
export const yes = (buttons) => (buttons.find(b => /^use/i.test(b.action ?? "")) ?? buttons.find(b => /^(use|utiliser|yes|oui|accept)/i.test(b.label ?? "")))?.action ?? null;

/** The Armor Class and the spell or weapon attack bonus of a token, to force a d20 that hits by a small margin. */
export async function aimFor(ctx, attacker, target) {
  const r = await ctx.call("run-script", { args: { a: attacker.id, t: target.id }, code: `
    const a = canvas.tokens.get(args.a).actor, t = canvas.tokens.get(args.t).actor;
    return { ac: t.system.attributes.ac.value, spell: a.system.attributes.spell?.attack ?? 0, prof: a.system.attributes.prof ?? 2 };` });
  return r?.result ?? { ac: 15, spell: 4, prof: 2 };
}

/** A die value that hits `ac` with a bonus of `bonus` (never 1, never a natural 20 unless asked). */
export const hitFace = (ac, bonus) => Math.min(19, Math.max(2, ac - bonus + 1));

/** Unforces the dice (also at the end of a scenario). */
export const unrig = ctx => ctx.call("run-script", { code: `CONFIG.Dice.randomUniform = foundry.dice.MersenneTwister.random; return true;` }).catch(() => {});

/**
 * Starts the scenario's own combat with the given initiatives (`[[token, value], ...]`), and gives `turnOf(token)` (steps until it is that
 * token's turn) and `budgetOf(token)`.
 */
export async function combatWith(ctx, order) {
  await ctx.startCombat(order.map(([t]) => t));
  const cb = await ctx.until("every combatant in the combat", async () => {
    const live = await ctx.combat(); const c = live.combat ?? live.combats?.[0] ?? live;
    return order.every(([t]) => c.combatants?.some(x => x.tokenId === t.id)) && c;
  });
  await ctx.quiet("the combat started");
  for ( const [t, n] of order ) await ctx.call("set-initiative", { combatantId: cb.combatants.find(x => x.tokenId === t.id).id, value: n, combatId: ctx.ownCombat });
  const current = async () => { const s = await ctx.combat(); const c = s.combat ?? s.combats?.[0] ?? s; return c.combatants?.find(x => x.id === c.currentCombatantId)?.tokenId ?? null; };
  // The turns passed on the way: until their follow-ups are written. The turn asked for: a fixed pause, scenarios also check there what must NOT happen.
  const turnOf = async t => {
    let now = await current();
    for ( let i = 0; (i < order.length + 2) && (now !== t.id); i++ ) {
      await ctx.nextTurn();
      now = await current();
      // Read again once quiet: the engine skips a defeated creature's turn by itself, and may have reached the turn asked for.
      if ( now !== t.id ) { await ctx.quiet("a turn passed on the way"); now = await current(); }
      if ( now === t.id ) await pause(2500);
    }
    return (await current()) === t.id;
  };
  const budgetOf = async t => (await ctx.engine("budget", { tokenId: t.id }).catch(() => null)) ?? {};
  return { turnOf, budgetOf, current };
}

/** The attack roll of the first attack message since `since` made by `name`: the advantage mode (1 advantage, -1 disadvantage, 0 none), the d20 count. */
export async function lastAttack(ctx, since, name) {
  const msgs = (await ctx.messagesSince(since)).filter(m => (m.type === "attack") && (!name || (m.alias === name)));
  const m = msgs[0];
  if ( !m ) return null;
  const r = await ctx.call("run-script", { args: { id: m.id }, code: `const roll = game.messages.get(args.id)?.rolls?.[0];
    return roll ? { mode: roll.options?.advantageMode ?? 0, d20s: roll.dice?.find(d => d.faces === 20)?.number ?? null, total: roll.total, formula: roll.formula } : null;` });
  return r?.result ?? null;
}

/** The damage rolls (formulas) of the damage messages since `since`. */
export async function damageRolls(ctx, since) {
  const msgs = (await ctx.messagesSince(since)).filter(m => m.type === "damage" || /damage/i.test(m.flavor ?? ""));
  const out = [];
  for ( const m of msgs ) {
    const r = await ctx.call("run-script", { args: { id: m.id }, code: `return (game.messages.get(args.id)?.rolls ?? []).map(r => ({ formula: r.formula, total: r.total, type: r.options?.type ?? null }));` });
    out.push(...(r?.result ?? []));
  }
  return out;
}
