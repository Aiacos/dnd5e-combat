/**
 * Core#26: the critical failure (fumble) table on a natural 1 — house rule, off by default, built like the critical hit table (§207,
 * scenario `critiques`). Paladin and Bandit of `dnd-6`, side by side, out of combat; the natural 1 is forced (`api.mcp.rigD20`).
 * Checks, each time that the attack still misses (verdict "fumble"):
 *  - mode "off": no table drawn;
 *  - mode "table": the table is drawn in chat, in the attacker's name — table given by name, then by UUID;
 *  - mode "choice": the question is asked (plain miss / table); "Plain miss" draws nothing, "Table" draws it;
 *  - NPC (Bandit): the NPC box unticked, no table even in mode "table"; ticked, the table is drawn;
 *  - a table that does not exist: no draw, no error in the GM console, a plain miss in the engine log.
 * The attacker's question goes to the attacker's owner; on the bench no player is connected, so the GM answers (the same window).
 * Restores settings, positions, HP; trashes the test table.
 */
const MODULE_ID = "dnd5e-combat";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const TABLE_NAME = "DAS test fumbles";

export default {
  name: "échecs critiques — table sur un 1 naturel (Core#26), PJ et PNJ, par nom et par UUID",

  async run(ctx) {
    const { tokens } = await ctx.scene();
    const need = ["Paladin", "Bandit"];
    if ( need.some(n => !tokens.some(t => t.name === n)) ) { ctx.log(`${need.join(", ")} required: not applicable`); return; }
    const pal = await ctx.token("Paladin");
    const bandit = await ctx.token("Bandit");
    const grid = await ctx.gridSize();
    const homes = new Map();
    for ( const t of [pal, bandit] ) homes.set(t.id, { pos: await ctx.position(t), hp: await ctx.hp(t) });
    const g = homes.get(pal.id).pos;

    const setting = async (key, value) => {
      const r = await ctx.engine("setting", { key, value });
      ctx.restore(() => ctx.engine("setting", { key, value: r.before }));
      return r;
    };
    const place = async (t, x, y) => { await ctx.call("move-token", { tokenId: t.id, x, y, elevation: 0 }); await pause(700); };
    const remettre = async () => {
      for ( const [id, h] of homes ) {
        const t = tokens.find(x => x.id === id);
        await ctx.call("move-token", { tokenId: id, x: h.pos.x, y: h.pos.y, elevation: h.pos.elevation ?? 0 }).catch(() => {});
        await ctx.removeStatusEffects(t, "prone");
        await ctx.setHp(t, h.hp);
      }
    };
    ctx.restore(remettre);
    const part = async (name, fn) => {
      try { await fn(); } catch ( err ) { ctx.expect(false, `${name}: ${err.message}`); }
      if ( ctx.ownCombat ) { await ctx.call("end-combat", { combatId: ctx.ownCombat }).catch(() => {}); ctx.ownCombat = null; }
      await remettre();
      await pause(1000);
      const errors = await ctx.clientErrors();
      ctx.expect(!errors.length, `${name}: no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
    };

    const known = async () => (await ctx.call("list-dialogs", {})).windows.map(w => w.id);
    /** Answers the fumble question with `button` (or only watches for one, `button` null); returns what was seen. */
    const watch = async (ids, button, ms=9000) => {
      const seen = [];
      for ( const stop = Date.now() + ms; Date.now() < stop; ) {
        const r = await ctx.call("list-dialogs", { dialogsOnly: true, excludeIds: [...ids, ...seen.map(d => d.id)], waitMs: 1500, details: true }).catch(() => null);
        for ( const d of r?.windows ?? [] ) {
          const text = `${d.title ?? ""} ${d.content ?? d.text ?? ""}`;
          const asks = /1 naturel|Natural 1/i.test(text);
          const b = (asks && button) ? (d.buttons ?? []).find(x => button.test(x.label ?? "")) : null;
          if ( b ) await ctx.call("answer-dialog", { id: d.id, button: b.action ?? b.label }).catch(() => {});
          seen.push({ id: d.id, text, asks, answered: b?.label ?? null, buttons: (d.buttons ?? []).map(x => x.label) });
        }
        if ( seen.some(d => d.answered) ) break;
      }
      return seen;
    };

    const sword = await ctx.itemId(pal.id, "longsword");
    const scimitar = await ctx.itemId(bandit.id, "scimitar");
    /** One attack whose d20 shows 1: the verdict, the fumble table messages, the question seen. */
    const fumble = async (attacker, itemId, target, { button=null, watchMs=6000 }={}) => {
      const ids = await known();
      const since = await ctx.lastMessageId();
      await ctx.engine("rigD20", { face: 1, count: 1 });
      const u = await ctx.use({ tokenId: attacker.id, itemId, activityType: "attack", targetTokenIds: [target.id] });
      const asked = await watch(ids, button, watchMs);
      const r = await ctx.settle(u.usageMessageId, { timeoutMs: 45000 }).catch(() => null);
      await pause(2500);
      const messages = await ctx.messagesSince(since);
      const roll = messages.find(m => m.type === "attack" || (m.rolls ?? []).some(x => /d20/.test(x.formula ?? "")));
      return {
        verdict: r?.targets?.find(t => t.name === target.name) ?? null,
        natural: roll?.rolls?.[0]?.terms?.[0]?.results?.find(x => x.active !== false)?.result ?? null,
        tables: messages.filter(m => m.flags?.[MODULE_ID]?.fumbleTable === true),
        asked: asked.filter(d => d.asks)
      };
    };
    const missed = (res, who) => ctx.expect(res.verdict?.hit === false && res.verdict?.reason === "fumble",
      `${who}: a natural 1 still misses (hit ${res.verdict?.hit}, ${res.verdict?.reason}, d20 ${res.natural})`);

    // Test table, one result.
    const table = await ctx.call("create-table", { tableData: { name: TABLE_NAME, formula: "1d1", replacement: true,
      results: [{ type: "text", range: [1, 1], name: "Dropped weapon (test)", description: "Dropped weapon (test)" }] } });
    const tableId = table?.id ?? table?.tableId ?? table?.table?._id;
    ctx.restore(async () => { if ( tableId ) await ctx.call("trash-document", { documentType: "RollTable", documentId: tableId }).catch(() => {}); });
    if ( !ctx.expect(!!tableId, "test table created") ) return;

    const setup = async ({ mode, ref=TABLE_NAME, npc=false }) => {
      await setting("fumbleMode", mode); await setting("fumbleTable", ref); await setting("fumbleNpc", npc);
      await place(bandit, g.x + grid, g.y);
    };

    await part("Off by default: plain miss", async () => {
      await setup({ mode: "off" });
      const res = await fumble(pal, sword, bandit);
      missed(res, "off");
      ctx.expect(!res.tables.length && !res.asked.length, `off: no question, no table (${res.tables.length} drawn)`);
    });

    await part("Always the table, by name", async () => {
      await setup({ mode: "table" });
      const res = await fumble(pal, sword, bandit);
      missed(res, "table by name");
      ctx.expect(res.tables.length === 1, `table by name: drawn once in chat (${res.tables.length})`);
      ctx.expect(res.tables[0]?.speaker?.alias === pal.name || res.tables[0]?.speaker?.token === pal.id || !res.tables.length,
        `table by name: drawn in the attacker's name (${res.tables[0]?.speaker?.alias ?? "?"})`);
      ctx.expect(!res.asked.length, "table by name: no question");
    });

    await part("Always the table, by UUID", async () => {
      await setup({ mode: "table", ref: `RollTable.${tableId}` });
      const res = await fumble(pal, sword, bandit);
      missed(res, "table by UUID");
      ctx.expect(res.tables.length === 1, `table by UUID: drawn once in chat (${res.tables.length})`);
    });

    await part("Attacker's choice: plain miss", async () => {
      await setup({ mode: "choice" });
      const res = await fumble(pal, sword, bandit, { button: /Simple raté|Plain miss/i, watchMs: 12000 });
      missed(res, "choice / plain miss");
      const buttons = res.asked.flatMap(d => d.buttons);
      ctx.expect(res.asked.length > 0 && buttons.some(b => /Table/i.test(b)), `choice: the question is asked (${buttons.join(" / ")})`);
      ctx.expect(!res.tables.length, `choice / plain miss: no table (${res.tables.length})`);
    });

    await part("Attacker's choice: table", async () => {
      await setup({ mode: "choice" });
      const res = await fumble(pal, sword, bandit, { button: /Table/i, watchMs: 12000 });
      missed(res, "choice / table");
      ctx.expect(res.tables.length === 1, `choice / table: drawn once (${res.tables.length})`);
    });

    await part("NPC, box unticked: plain miss", async () => {
      await setup({ mode: "table", npc: false });
      const res = await fumble(bandit, scimitar, pal);
      missed(res, "NPC unticked");
      ctx.expect(!res.tables.length, `NPC unticked: no table (${res.tables.length})`);
    });

    await part("NPC, box ticked: the table", async () => {
      await setup({ mode: "table", npc: true });
      const res = await fumble(bandit, scimitar, pal);
      missed(res, "NPC ticked");
      ctx.expect(res.tables.length === 1, `NPC ticked: drawn once (${res.tables.length})`);
    });

    await part("Missing table: plain miss, no crash", async () => {
      await setup({ mode: "table", ref: "DAS table that does not exist" });
      const res = await fumble(pal, sword, bandit);
      missed(res, "missing table");
      ctx.expect(!res.tables.length, "missing table: nothing drawn");
      const log = (await ctx.engineLog()).filter(l => /natural 1, plain miss/.test(l));
      ctx.expect(log.length > 0, `missing table: the engine logs a plain miss (${log.at(-1) ?? "none"})`);
    });
  }
};
