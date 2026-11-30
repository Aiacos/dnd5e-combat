/**
 * The item verdict (`api.content.verdict`, core/content/verdict.mjs), world `dnd-6`, on the tokens of the displayed scene.
 *  - for every item of every token, the verdict's keys are the keys `contentOf` merges: the verdict tells what the engine reads;
 *  - an item with rules has the status `rules` and names the layer that brings each key; an item with none and activities is `data`;
 *  - a table registered under the identifier of a `data` item makes it `rules`, the layer `registered` naming its source;
 *  - a second table declaring the same key with the same value is told `redundant`, and so is the same value in the world override;
 *  - tables withdrawn and override removed: the item is `data` again.
 * Nothing is played: no roll, no chat card. Restores the tables and the override.
 */

const A = "scenario-verdict-a";
const B = "scenario-verdict-b";
const same = (a, b) => JSON.stringify([...a].sort()) === JSON.stringify([...b].sort());

export default {
  name: "item-verdict — what the engine reads for an item, layer by layer; a registered table, a redundant one",

  async run(ctx) {
    const { tokens } = await ctx.scene();
    const rows = [];
    for ( const token of tokens ) {
      const list = await ctx.engine("verdict", { tokenId: token.id }).catch(() => []);
      for ( const row of list ) rows.push({ ...row, tokenId: token.id, token: token.name });
    }
    if ( !rows.length ) { ctx.log("no item on the tokens of this scene: not applicable"); return; }

    // 1. The verdict and `contentOf` give the same reading, for every item.
    const apart = rows.filter(r => r.verdict.applies && !same(r.read, r.verdict.keys));
    ctx.expect(!apart.length, `verdict keys = keys read by contentOf on ${rows.length} items (${apart.slice(0, 3).map(r => `${r.token}/${r.item}`).join(", ") || "all equal"})`);

    // 2. Statuses follow the keys.
    const ruled = rows.filter(r => r.verdict.status === "rules");
    const wrong = rows.filter(r => (r.verdict.status === "rules") !== r.verdict.keys.some(k => !["dataFixes", "spellFixes"].includes(k)));
    ctx.expect(!wrong.length, `"rules" exactly when a rule key is read (${ruled.length} items with rules)`);
    ctx.expect(ruled.every(r => r.verdict.layers.length && r.verdict.layers.every(l => l.keys.length)), "an item with rules names its layers and their keys");
    const noData = rows.filter(r => (r.verdict.status === "data") && !Object.keys(r.verdict.data.activities).length);
    ctx.expect(!noData.length, `"data" only with activities (${noData.map(r => r.item).join(", ") || "ok"})`);

    // 3. A registered table, on an item that had no rule.
    const plain = rows.find(r => (r.verdict.status === "data") && !r.verdict.keys.length && r.verdict.identifier
      && (rows.filter(o => o.verdict.identifier === r.verdict.identifier).length === 1));
    if ( !plain ) { ctx.log("no item without rule and with activities: registered-table steps skipped"); return; }
    const id = plain.verdict.identifier;
    const read = async () => (await ctx.engine("verdict", { tokenId: plain.tokenId, itemId: plain.id }))[0].verdict;
    ctx.restore(() => ctx.engine("contentTable", { source: A }).catch(() => {}));
    ctx.restore(() => ctx.engine("contentTable", { source: B }).catch(() => {}));
    ctx.restore(() => ctx.engine("overrideContent", { identifier: id, entry: null }).catch(() => {}));

    const reg = await ctx.engine("contentTable", { source: A, table: { [id]: { noReactions: true } } });
    ctx.expect((reg.accepted ?? []).includes(id), `table registered under "${id}" (${plain.token}/${plain.item})`);
    let v = await read();
    ctx.expect(v.status === "rules", `registered table: status "rules" (${v.status})`);
    ctx.expect(same(v.layers.map(l => `${l.layer}:${l.source}`), [`registered:${A}`]) && same(v.layers[0]?.keys ?? [], ["noReactions"]),
      `the layer names its source and its key (${JSON.stringify(v.layers)})`);
    ctx.expect(!v.layers[0]?.redundant.length, "a first declaration is not redundant");

    // 4. The same key, same value, from a second table then from the world override: redundant.
    await ctx.engine("contentTable", { source: B, table: { [id]: { noReactions: true } } });
    v = await read();
    const second = v.layers.find(l => l.source === B);
    ctx.expect(same(second?.redundant ?? [], ["noReactions"]), `second table, same value: redundant (${JSON.stringify(second)})`);
    await ctx.engine("overrideContent", { identifier: id, entry: { noReactions: true } });
    v = await read();
    const world = v.layers.find(l => l.layer === "world");
    ctx.expect(same(world?.redundant ?? [], ["noReactions"]), `world override, same value: redundant (${JSON.stringify(world)})`);

    // 5. Everything withdrawn: back to data.
    await ctx.engine("overrideContent", { identifier: id, entry: null });
    await ctx.engine("contentTable", { source: A });
    await ctx.engine("contentTable", { source: B });
    v = await read();
    ctx.expect((v.status === "data") && !v.layers.length, `tables withdrawn: status "data", no layer (${v.status}, ${v.layers.length})`);
  }
};
