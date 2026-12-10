/**
 * §220, Buck's Discord report « When theater of the mind is active you can't roll for damage » (2026-12-02): with the Theatre of the
 * Mind on, the dnd5e attack card rolls the attack, but no damage follows. Repro only (Arena, Warrior against the Zombie):
 *  1. Theatre on: the Warrior attacks the Zombie (dnd5e alone: no engine resolution).
 *  2. The usage card's own « Damage » button is clicked in the GM's chat log, as a player would (a macro: the connector cannot click
 *     a chat card); dnd5e's damage dialog is answered. A damage message must follow, and no error in the GM's console.
 *  3. The same click on the attack roll message, if it carries a damage button (dnd5e 6.1.2: it does not; logged).
 * Restores the setting; trashes the macro.
 */
const MODULE_ID = "dnd5e-combat";
const MACRO = "DAS test — click a chat card button";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

// Runs in the GM client: lists the buttons of a chat message, or clicks one by its data-action.
const PROBE = `
const { messageId, action } = scope;
const li = ui.chat?.element?.querySelector(\`[data-message-id="\${messageId}"]\`)
  ?? document.querySelector(\`#chat-log [data-message-id="\${messageId}"]\`);
if ( !li ) return { found: false };
const buttons = [...li.querySelectorAll("button[data-action], [data-action]")].map(b => ({ action: b.dataset.action, text: b.textContent.trim(), disabled: !!b.disabled }));
if ( !action ) return { found: true, buttons };
const button = li.querySelector(\`button[data-action="\${action}"]\`) ?? li.querySelector(\`[data-action="\${action}"]\`);
if ( !button ) return { found: true, clicked: false, buttons };
button.click();
return { found: true, clicked: true, buttons };
`;

export default {
  name: "buck-theatre-degats — Theatre of the Mind: the dnd5e card's Damage button still rolls damage",

  async run(ctx) {
    const { tokens } = await ctx.scene();
    if ( ["Guerrier", "Zombi"].some(n => !tokens.some(t => t.name === n)) ) { ctx.log("Guerrier and Zombi needed: not applicable"); return; }
    const hero = await ctx.token("Guerrier");
    const zombie = await ctx.token("Zombi");
    const before = await ctx.engine("setting", { key: "theaterOfMind" });
    ctx.restore(() => ctx.engine("setting", { key: "theaterOfMind", value: before.before ?? false }));
    const sword = await ctx.itemId(hero.id, "greatsword").catch(() => null) ?? await ctx.itemId(hero.id, "longsword");

    const made = await ctx.call("create-macro", { macroData: { name: MACRO, type: "script", command: PROBE } });
    const macroId = made?.data?.id ?? made?.data?._id ?? made?.id ?? made?._id ?? made?.macro?.id;
    if ( !macroId ) throw new Error(`macro not created: ${JSON.stringify(made).slice(0, 300)}`);
    ctx.restore(() => ctx.call("trash-document", { documentType: "Macro", documentId: macroId }).catch(() => {}));
    const probe = async args => { const r = await ctx.call("run-macro", { macroId, args, waitMs: 8000 }); return (r?.data ?? r)?.result ?? r?.data ?? r; };
    const known = async () => (await ctx.call("list-dialogs", {})).windows.map(w => w.id);
    // dnd5e's damage dialog (the button is clicked without a modifier key): answered with its roll button.
    const answer = async ids => {
      for ( const stop = Date.now() + 8000; Date.now() < stop; ) {
        const r = await ctx.call("list-dialogs", { excludeIds: ids, waitMs: 1500, details: true }).catch(() => null);
        for ( const d of r?.windows ?? [] ) {
          const buttons = d.buttons ?? [];
          const b = buttons.find(x => /normal/i.test(x.label ?? "")) ?? buttons.find(x => /roll|jet|lancer/i.test(x.label ?? "")) ?? buttons[0];
          if ( b ) { await ctx.call("answer-dialog", { id: d.id, button: b.action ?? b.label }).catch(() => {}); return { title: d.title, button: b.label }; }
        }
      }
      return null;
    };

    await ctx.engine("setting", { key: "theaterOfMind", value: true });
    await pause(1500);
    const since = await ctx.lastMessageId();
    const used = await ctx.use({ tokenId: hero.id, itemId: sword, activityType: "attack", targetTokenIds: [zombie.id] });
    await pause(4000);
    const after = await ctx.messagesSince(since);
    ctx.log(`messages after the attack: ${after.map(m => `${m.id}:${m.type ?? "?"}`).join(", ")}`);
    ctx.expect(!after.some(m => m.flags?.[MODULE_ID]?.resolution), "Theatre on: no engine resolution");
    const usage = after.find(m => m.id === used.usageMessageId) ?? after.find(m => m.type === "usage") ?? after[0];
    const attack = after.find(m => m.type === "attack");
    ctx.expect(!!attack, `the attack is rolled by dnd5e (${after.map(m => m.type).join(", ")})`);
    if ( !ctx.expect(!!usage, "the usage card is in the chat") ) return;

    const seen = await probe({ messageId: usage.id });
    ctx.log(`usage card buttons: ${JSON.stringify(seen?.buttons ?? seen)}`);
    if ( attack ) ctx.log(`attack message buttons: ${JSON.stringify((await probe({ messageId: attack.id }))?.buttons ?? null)}`);

    const ids = await known();
    const mark = await ctx.lastMessageId();
    const clicked = await probe({ messageId: usage.id, action: "rollDamage" });
    ctx.expect(clicked?.clicked === true, `the usage card's Damage button is found and clicked (${JSON.stringify(clicked).slice(0, 200)})`);
    const dialog = await answer(ids);
    ctx.log(`damage dialog: ${JSON.stringify(dialog)}`);
    await pause(3500);
    const damage = (await ctx.messagesSince(mark)).filter(m => m.type === "damage");
    ctx.expect(damage.length > 0, `a damage message follows the click (${damage.map(m => (m.rolls ?? []).map(r => r.formula).join(" + ")).join(" | ") || "none"})`);
    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM's console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 400)}` : ""}`);
  }
};
