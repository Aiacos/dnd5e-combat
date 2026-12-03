/**
 * Table report (2026-12-03, Bramo in Ravenloft-local): after a Long Rest, Arcane Ward could not be created again — "Arcane Ward: no
 * uses left", the GM had to force it. The Player's Handbook item loses the ward at a Long Rest (item uses: recovery "loseAll", so 0
 * left) and gives "Create Ward" back; "Create Ward" refills the ward by consuming "-@item.uses.max" item uses. The engine's resource
 * check (§410) counted that formula as a cost of 1, so with 0 left it refused. Fix §607: a formula with a leading minus is a gain.
 * Second part (§607): "when you cast an Abjuration spell with a spell slot, you can simultaneously create the ward" — while the ward
 * is not created, such a cast offers to create it (default: create).
 * Played on the "Arène de l'abjuration" (`node tools/arene-abjuration.mjs`):
 *  1. Created and partly spent, then a Long Rest: the ward is gone (0 left) and not created.
 *  2. A plain click creates it without any refusal, full.
 *  3. Another Long Rest, then Mage Armor (Abjuration) cast with a level 1 slot: the engine offers to create the ward; answered
 *     "create", the ward is created, full.
 *  4. Created: casting Mage Armor again offers nothing (the ward recharges as before).
 * Everything is put back: HP, ward, creation, spell slots, new effects.
 */
const MODULE_ID = "dnd5e-combat";
const CREATE = "Hha69hPMTYWhDE4A";
const pause = ms => new Promise(r => setTimeout(r, ms));

export default {
  name: "arcane ward — after a Long Rest it can be created again, and an Abjuration spell offers to create it",
  scene: "Arène de l'abjuration",

  async run(ctx) {
    const { tokens } = await ctx.scene();
    if ( !tokens.some(t => t.name === "Abjurateur") ) {
      ctx.log("Abjurateur missing (node tools/arene-abjuration.mjs): not applicable");
      return;
    }
    const abj = await ctx.token("Abjurateur");
    const ward = await ctx.itemId(abj.id, "arcane-ward").catch(() => null);
    const armor = await ctx.itemId(abj.id, "mage-armor").catch(() => null);
    if ( !ctx.expect(!!ward && !!armor, "the Abjurer has Arcane Ward and Mage Armor") ) return;

    const live = async () => (await ctx.call("run-script", { waitMs: 8000, args: { abj: abj.id, ward }, code: `
      const A = canvas.tokens.get(args.abj).actor, w = A.items.get(args.ward);
      const c = w.system.activities.get("${CREATE}");
      return { max: A.system.attributes.hp.max,
        ward: { max: Number(w.system.uses.max) || 0, value: Number(w.system.uses.value) || 0, spent: Number(w.system.uses.spent) || 0,
          created: (c?.uses?.spent ?? 0) > 0, recovery: (w.system.uses.recovery ?? []).map(r => r.period + ":" + r.type).join(",") },
        slots: { 1: A.system.spells.spell1.value, 2: A.system.spells.spell2.value },
        effects: A.effects.map(e => e.name) };` })).result;
    const set = ({ spent, created } = {}) => ctx.call("run-script", { waitMs: 8000, args: { abj: abj.id, ward, spent, created }, code: `
      const w = canvas.tokens.get(args.abj).actor.items.get(args.ward);
      const upd = {};
      if ( args.spent != null ) upd["system.uses.spent"] = args.spent;
      if ( args.created != null ) upd["system.activities.${CREATE}.uses.spent"] = args.created ? 1 : 0;
      if ( Object.keys(upd).length ) await w.update(upd);
      return true;` });
    const rest = () => ctx.engine("longRest", { tokenId: abj.id });
    /** A plain click on the item; a refusal window ("no uses left") is closed after 8 s and reported. */
    const click = async () => (await ctx.call("run-script", { waitMs: 15000, args: { abj: abj.id, ward }, code: `
      const w = canvas.tokens.get(args.abj).actor.items.get(args.ward);
      const before = game.messages.contents.at(-1)?.id;
      const done = await Promise.race([w.use({}, { configure: false }).then(() => true), new Promise(r => setTimeout(() => r(false), 8000))]);
      let refused = null;
      if ( !done ) for ( const app of foundry.applications.instances.values() ) {
        const text = app.element?.textContent ?? "";
        if ( (app instanceof foundry.applications.api.DialogV2) && text.includes(w.name) ) { refused = text.replace(/\\s+/g, " ").trim(); await app.close(); }
      }
      await new Promise(r => setTimeout(r, 1500));
      const msgs = game.messages.contents;
      const fresh = msgs.slice(msgs.findIndex(m => m.id === before) + 1);
      const usage = fresh.find(m => m.getAssociatedItem?.() === w);
      return { done, refused, activity: usage?.getAssociatedActivity?.()?.id ?? null };` })).result ?? {};
    /** Mage Armor with a level 1 slot; the engine's "create the ward?" window, if any, is answered `answer`. */
    const castArmor = async answer => {
      const casting = ctx.use({ tokenId: abj.id, itemId: armor, activityType: "utility", targetTokenIds: [abj.id], consume: true,
        usageConfig: { spell: { slot: "spell1" } } });
      let offered = null;
      for ( let i = 0; i < 16 && !offered; i++ ) {   // the offer comes after the spell's own resolution
        await pause(500);
        offered = (await ctx.call("run-script", { args: { answer }, code: `
          const api = game.modules.get("${MODULE_ID}").api.mcp;
          const line = (api.gmQueue().mine ?? []).find(l => l.prompt && (l.prompt.buttons ?? []).some(b => b.action === "yes")
            && /ward|égide|egide/i.test(\`\${l.label ?? ""} \${l.prompt.text ?? ""}\`));
          if ( !line ) return null;
          if ( args.answer ) api.gmQueueAnswer({ id: line.id, action: args.answer });
          return line.label || line.prompt.text;` })).result;
      }
      await casting;
      await pause(2000);
      return offered;
    };

    const s0 = await live();
    ctx.log(`ward item recovery: ${s0.ward.recovery} (Player's Handbook: lr:loseAll)`);
    const effects0 = new Set(s0.effects);
    ctx.restore(() => set({ spent: 0, created: false }));
    ctx.restore(() => ctx.call("run-script", { args: { abj: abj.id, slots: s0.slots }, code: `
      await canvas.tokens.get(args.abj).actor.update({ "system.spells.spell1.value": args.slots[1], "system.spells.spell2.value": args.slots[2] });
      return true;` }));
    ctx.restore(async () => {
      for ( const e of (await ctx.effects(abj)).filter(e => !effects0.has(e.name)) ) {
        await ctx.call("remove-embedded-effect", { documentType: "Actor", id: abj.actorId, effectId: e._id ?? e.id }).catch(() => {});
      }
    });

    // 1. Created, partly spent, then a Long Rest.
    await set({ spent: 4, created: true });
    await rest();
    await pause(1000);
    const s1 = await live();
    ctx.log(`after the Long Rest: ward ${s1.ward.value}/${s1.ward.max}, created ${s1.ward.created}`);
    ctx.expect(!s1.ward.created, "after the Long Rest: the ward can be created again");

    // 2. A plain click creates it, no refusal.
    const c2 = await click();
    ctx.expect(!c2.refused, `after the Long Rest: no refusal on a plain click${c2.refused ? ` (window: ${c2.refused})` : ""}`);
    ctx.expect(c2.activity === CREATE, `the plain click ran "Create Ward" (ran: ${c2.activity})`);
    const s2 = await live();
    ctx.expect(s2.ward.created && (s2.ward.value === s2.ward.max), `the ward is created, full (${s2.ward.value}/${s2.ward.max})`);

    // 3. Another Long Rest, then an Abjuration spell with a slot: the engine offers to create the ward.
    await rest();
    await pause(1000);
    const offered = await castArmor("yes");
    ctx.expect(!!offered, `Mage Armor with a slot, ward not created: the engine offers to create it (${offered ?? "no window"})`);
    const s3 = await live();
    ctx.expect(s3.ward.created && (s3.ward.value === s3.ward.max), `answered "create": the ward is created, full (${s3.ward.value}/${s3.ward.max})`);

    // 4. Created: the next Abjuration spell offers nothing, the ward recharges as before.
    await set({ spent: 6 });
    const again = await castArmor(null);
    ctx.expect(!again, `ward already created: no offer (${again ?? "none"})`);
    const s4 = await live();
    ctx.expect(s4.ward.spent === 4, `ward already created: Mage Armor at level 1 recharges 2 (spent 6 → ${s4.ward.spent})`);
  }
};
