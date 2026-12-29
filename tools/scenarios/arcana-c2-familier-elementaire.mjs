/**
 * Arcana Unleashed, bench campaign C2 (theme C, check 13; lot 9 6b, check 4): Elemental Familiar.
 *  13. Its "Elemental Energy" enchantment put on Find Familiar adds five summon activities (acid, cold, fire, lightning, thunder),
 *      once each; each familiar they summon is recognized as a familiar (§107: basic actions without the attack).
 *  6b-4. Energy Pulse (`summonZone`): refused (forceable) while no familiar is on the scene; with the familiar 10 feet away,
 *  nothing in
 *      the way, the 5-foot emanation is laid on the familiar (not on the wizard) and the familiar's Reaction is spent; used again,
 *      the refusal names the Reaction; with the familiar more than 120 feet away, the refusal names the distance.
 * Arène de test: Magicien (wizard). Find Familiar and the feat lent; the familiars summoned by `api.mcp.summonAt` (the world's
 * Stirge for the "by CR" summon). Needs the module active in the bench's world copy: `ACTIVER=dnd-arcana-unleashed`.
 * Restored: summons (tokens and actors), lent items, placed areas, combat.
 */
import { aun, available, lend } from "../lib/arcana.mjs";

const FIND_FAMILIAR = "Compendium.dnd-players-handbook.spells.Item.phbsplFindFamili";
const CR0 = "Actor.mmStirge00000000";
const ENCHANT = "zAyEWaJHR3KtwzoR";
const PULSE = "t5cMcYfW4Cq6gy1N";
const ELEMENTS = ["Acid", "Cold", "Fire", "Lightning", "Thunder"];
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  name: "Arcana Unleashed C2 — Elemental Familiar : cinq familiers reconnus, Energy Pulse posée sur le familier (Réaction, distance)",

  async run(ctx) {
    if ( !(await available(ctx)) ) { ctx.log("dnd-arcana-unleashed inactive: not applicable (ACTIVER=dnd-arcana-unleashed)"); return; }
    const { tokens } = await ctx.scene();
    if ( !tokens.some(t => t.name === "Magicien") ) { ctx.log("Magicien missing: not applicable"); return; }
    const wizard = await ctx.token("Magicien");
    const grid = await ctx.gridSize();
    const home = await ctx.position(wizard);
    const tokens0 = new Set((await ctx.liveTokens()).map(t => t.id));
    const actors0 = new Set((await ctx.call("list-actors", {})).map(a => a.id));
    const regions0 = new Set(((await ctx.call("run-script", { code: `return canvas.scene.regions.map(r => r.id);` }))?.result ?? []));
    const clear = async () => {
      for ( const t of (await ctx.liveTokens()).filter(t => !tokens0.has(t.id)) ) await ctx.call("delete-scene-object", { type: "Token", objectId: t.id }).catch(() => {});
    };
    const newRegions = async () => (await ctx.call("run-script", { code: `return canvas.scene.regions.filter(r => !args.old.includes(r.id)).map(r => {
        const s = r.shapes[0];
        const c = (s?.type === "circle" || s?.type === "ellipse") ? { x: s.x, y: s.y } : s?.type === "rectangle" ? { x: s.x + s.width / 2, y: s.y + s.height / 2 }
          : s?.points ? { x: s.points.filter((v, i) => !(i % 2)).reduce((a, b) => a + b, 0) / (s.points.length / 2),
            y: s.points.filter((v, i) => i % 2).reduce((a, b) => a + b, 0) / (s.points.length / 2) } : null;
        const attached = r.attachment?.token;
        return { id: r.id, name: r.name, type: s?.type ?? null, center: c, attachedTo: attached?.id ?? attached ?? null };
      });`, args: { old: [...regions0] } }))?.result ?? [];
    ctx.restore(async () => {
      for ( const r of await newRegions() ) await ctx.call("delete-scene-object", { type: "Region", objectId: r.id }).catch(() => {});
      await ctx.engine("familiar", { tokenId: wizard.id, clear: true }).catch(() => {});
      await clear();
      for ( const a of await ctx.call("list-actors", {}) ) if ( !actors0.has(a.id) ) await ctx.call("trash-document", { documentType: "Actor", documentId: a.id }).catch(() => {});
    });

    // 13. The enchantment and its five summons.
    const spell = await lend(ctx, wizard, FIND_FAMILIAR);
    const feat = await lend(ctx, wizard, aun("feats", "aunElementalFami"));
    const before = new Set(((await ctx.call("run-script", { code: `return [...(canvas.tokens.get(args.t)?.actor?.items.get(args.i)?.system.activities ?? [])].map(a => a.id);`,
      args: { t: wizard.id, i: spell.itemId } }))?.result ?? []));
    const ench = await ctx.engine("enchant", { tokenId: wizard.id, itemId: feat.itemId, activityId: ENCHANT, targetItemId: spell.itemId })
      .catch(err => ({ error: err.message }));
    await pause(1500);
    const acts = (await ctx.call("run-script", { code: `return [...(canvas.tokens.get(args.t)?.actor?.items.get(args.i)?.system.activities ?? [])].map(a => ({ id: a.id, name: a.name, type: a.type }));`,
      args: { t: wizard.id, i: spell.itemId } }))?.result ?? [];
    const added = acts.filter(a => !before.has(a.id) && (a.type === "summon"));
    ctx.log(`enchantment ${JSON.stringify(ench)} — added: ${added.map(a => a.name).join(", ")}`);
    ctx.expect(added.length === 5, `Elemental Energy adds five summons to Appel de familier, one per element (${added.length})`);
    let familiar = null;
    for ( const element of ELEMENTS ) {
      const rider = added.find(a => a.name === `${element} Elemental Familiar`);
      if ( !ctx.expect(!!rider, `${element}: the summon is on the spell`) ) continue;
      await clear();
      const s = await ctx.engine("summonAt", { tokenId: wizard.id, itemId: spell.itemId, activityId: rider.id, actorUuid: CR0, x: home.x + (2 * grid), y: home.y })
        .catch(err => ({ error: err.message }));
      await pause(2500);
      familiar = s?.tokens?.[0] ?? null;
      if ( !ctx.expect(!!familiar, `${element}: summoned (${familiar?.name ?? s?.error ?? "nothing"})`) ) continue;
      const st = await ctx.engine("familiar", { tokenId: familiar.id });
      ctx.expect(st.familiar === true, `${element}: recognised as a familiar`);
      ctx.expect(st.basics.includes("help") && !st.basics.includes("unarmed"), `${element}: base actions without the attack (${st.basics.join(", ")})`);
    }
    if ( !familiar ) return;

    // 6b-4. Energy Pulse.
    const issues = () => ctx.engine("issues", { tokenId: wizard.id, itemId: feat.itemId, activityId: PULSE });
    const familiarId = familiar.id;
    await ctx.startCombat([wizard, familiar]);
    const state = async () => { const s = await ctx.combat(); return s.combat ?? s.combats?.[0] ?? s; };
    const current = async () => { const c = await state(); return c.combatants?.find(x => x.id === c.currentCombatantId)?.tokenId ?? null; };
    for ( let i = 0; (i < 4) && ((await current()) !== wizard.id); i++ ) { await ctx.call("next-turn", { combatId: ctx.ownCombat }); await pause(1200); }
    const ready = await issues();
    ctx.log(`Energy Pulse, familiar at 10 ft: ${JSON.stringify(ready)}`);
    ctx.expect(!ready.some(l => /familiar|familier|summon|invoc|reaction|réaction|far|loin/i.test(l)), `Energy Pulse: nothing opposes it with the familiar at 10 ft (${ready.join(" | ") || "nothing"})`);
    // As a click (`api.mcp.use`): the connector's `use-activity` turns dnd5e's area placement off.
    const used = await ctx.engine("use", { tokenId: wizard.id, itemId: feat.itemId, activityId: PULSE }).catch(err => ({ error: err.message }));
    ctx.log(`Energy Pulse used: ${JSON.stringify(used).slice(0, 300)}`);
    await pause(4000);
    const placed = await newRegions();
    const at = (await ctx.call("run-script", { code: `const t = canvas.tokens.get(args.f); const w = canvas.tokens.get(args.w);
      return { familiar: t?.center ? { x: t.center.x, y: t.center.y } : null, wizard: w?.center ? { x: w.center.x, y: w.center.y } : null };`,
    args: { f: familiarId, w: wizard.id } }))?.result ?? {};
    ctx.log(`zones placed: ${JSON.stringify(placed)} — centres ${JSON.stringify(at)}`);
    const near = (c, p) => !!c && !!p && (Math.hypot(c.x - p.x, c.y - p.y) < grid / 2);
    ctx.expect(placed.length === 1, `Energy Pulse: one zone placed (${placed.length})`);
    // An emanation is attached to its token (no center of its own): read the token it follows, else its center.
    const origin = placed[0]?.attachedTo ?? null;
    ctx.expect((origin === familiarId) || (!origin && near(placed[0]?.center, at.familiar)), `Energy Pulse: the emanation starts from the familiar (${origin ?? JSON.stringify(placed[0]?.center)})`);
    ctx.expect((origin !== wizard.id) && !near(placed[0]?.center, at.wizard), "Energy Pulse: not from the magician");
    const budget = await ctx.engine("budget", { tokenId: familiarId }).catch(err => ({ error: err.message }));
    ctx.expect(budget?.reaction === 0, `Energy Pulse: the familiar's Reaction is spent (${JSON.stringify(budget?.reaction ?? budget)})`);
    const again = await issues();
    ctx.log(`Energy Pulse, Reaction taken: ${JSON.stringify(again)}`);
    ctx.expect(again.some(l => /reaction|réaction/i.test(l)), `Energy Pulse: forceable refusal, the familiar's Reaction is taken (${again.join(" | ") || "nothing"})`);
    // Far: the familiar 125 feet away (25 squares).
    await ctx.call("move-token", { tokenId: familiarId, x: home.x + (26 * grid), y: home.y, elevation: 0 });
    await pause(1500);
    const far = await issues();
    ctx.log(`Energy Pulse, familiar at 130 ft: ${JSON.stringify(far)}`);
    ctx.expect(far.some(l => /120|far|loin|range|portée/i.test(l)), `Energy Pulse: forceable refusal, familiar more than 120 ft away (${far.join(" | ") || "nothing"})`);
    // Absent.
    await ctx.call("delete-scene-object", { type: "Token", objectId: familiarId }).catch(() => {});
    await pause(1500);
    const absent = await issues();
    ctx.log(`Energy Pulse, without a familiar: ${JSON.stringify(absent)}`);
    ctx.expect(absent.some(l => /scene|scène/i.test(l)), `Energy Pulse: forceable refusal without a familiar on the scene (${absent.join(" | ") || "nothing"})`);

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
