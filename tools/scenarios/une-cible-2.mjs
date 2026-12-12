/**
 * Core#358 (DAMAGE.md DAM-11) — what the one-target part goes through on its target: the save, the Resistance, the card.
 * Spell arena: the Lanceur (an NPC: its windows open on the GM's client) with Charisma 18 (+4), Radiant Soul and Fireball (at will)
 * over the Cible and the Cible voisine (999 HP); the Cible voisine is picked for Radiant Soul each time. Both targets get the same
 * forced save (±40 to Dexterity saves) and the same Resistance, so the gap between them is the part alone:
 *  1. Both fail, no Resistance: the Cible voisine takes 4 more (the whole part), the Cible exactly the Fireball.
 *  2. Both succeed: the Cible voisine takes 2 more (the part halved with the rest), the Cible half the Fireball.
 *  3. Both fail, both resist fire (the part's type, the spell's): 2 more (the part halved by the Resistance).
 *  4. The damage card: the part's roll is labelled with the Cible voisine's name.
 * Lent items, abilities, positions, HP, effects and settings restored.
 */
import { ARENE_SORTS } from "../lib/stages.mjs";

const MODULE_ID = "dnd5e-combat";
const SRD = "Compendium.dnd5e";
const PHB = "Compendium.dnd-players-handbook";
const MARK = "Test: one-target proof";
const SOUL = /Radiant Soul|radieuse/i;
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  name: "une-cible-2 — the one-target part: halved by its target's save, reduced by its Resistance, named on the card (Core#358)",
  scene: ARENE_SORTS.name,

  async run(ctx) {
    const { tokens, sceneId } = await ctx.scene();
    if ( !["Lanceur", "Cible", "Cible voisine"].every(n => tokens.some(t => t.name === n)) ) { ctx.log("Lanceur, Cible, Cible voisine required (tools/arene-sorts.mjs): not applicable"); return; }
    const caster = await ctx.token("Lanceur");
    const target = await ctx.token("Cible");
    const second = await ctx.token("Cible voisine");
    const grid = ARENE_SORTS.grid;
    const script = code => ctx.call("run-script", { code }).then(r => r?.result);
    for ( const [key, value] of [["combatWindowUnlimited", false], ["combatWindowSeconds", 4]] ) {
      const { before } = await ctx.engine("setting", { key, value });
      ctx.restore(() => ctx.engine("setting", { key, value: before }).catch(() => {}));
    }
    const cha = (await ctx.call("get-actor", { actorId: caster.actorId }))?.system?.abilities?.cha?.value ?? 10;
    const holderOf = async tok => {
      const { data } = await ctx.call("get-scene-object", { type: "Token", objectId: tok.id });
      return data.actorLink ? { documentType: "Actor", id: data.actorId } : { uuid: `Scene.${sceneId}.Token.${tok.id}.Actor.${data.actorId}` };
    };
    const unmark = async () => {
      for ( const x of [target, second] ) {
        const holder = await holderOf(x);
        for ( const e of (await ctx.effects(x)).filter(e => e.name === MARK) ) {
          await ctx.call("remove-embedded-effect", { ...holder, effectId: e._id ?? e.id }).catch(err => ctx.log(`mark not removed: ${err.message}`));
        }
      }
    };
    ctx.restore(async () => {
      await unmark();
      await ctx.call("update-actor", { actorId: caster.actorId, actorData: { "system.abilities.cha.value": cha } }).catch(() => {});
      for ( const x of [target, second] ) await ctx.setHp(x, 999).catch(() => {});
    });
    await ctx.call("update-actor", { actorId: caster.actorId, actorData: { "system.abilities.cha.value": 18 } });
    await ctx.ensureItem(caster, `${PHB}.classes.Item.phbwlkRadiantSou`);
    const fireball = await ctx.ensureItem(caster, `${SRD}.spells24.Item.phbsplFireball00`, { system: { method: "atwill" } });
    await pause(800);
    const t = await ctx.position(target);
    const s = await ctx.position(second);
    const fireballUse = { tokenId: caster.id, itemId: fireball, activityType: "save", consume: false, targetTokenIds: [],
      area: { shape: "circle", x: (t.x + s.x) / 2 + grid / 2, y: t.y + grid / 2, radius: grid } };

    /** Both targets: the same forced save, and Resistance to fire or not. */
    const condition = async ({ save, resist }) => {
      await unmark();
      for ( const x of [target, second] ) {
        await ctx.call("upsert-embedded-effect", { ...(await holderOf(x)), effectData: { name: MARK, img: "icons/svg/aura.svg", transfer: false, disabled: false,
          changes: [{ key: "system.abilities.dex.bonuses.save", type: "add", value: (save ? "40" : "-40") },
            ...(resist ? [{ key: "system.traits.dr.value", type: "add", value: "fire" }] : [])] } });
      }
      await pause(600);
    };
    /** Fireball, Radiant Soul kept and given to the Cible voisine: HP lost by each target, saves, the damage card. */
    const cast = async () => {
      for ( const x of [target, second] ) await ctx.setHp(x, 999);
      const known = new Set(((await ctx.call("list-dialogs", {}).catch(() => null))?.windows ?? []).map(w => w.id));
      const since = await ctx.lastMessageId();
      let done = false;
      const using = (async () => {
        const u = await ctx.use(fireballUse).catch(err => ({ error: err.message }));
        return u?.usageMessageId ? await ctx.settle(u.usageMessageId, { timeoutMs: 60000 }).catch(() => null) : null;
      })().finally(() => { done = true; });
      for ( let after = 0; after < 3; ) {
        const r = await ctx.call("list-dialogs", { dialogsOnly: true, excludeIds: [...known], waitMs: 1500, details: true }).catch(() => null);
        for ( const d of r?.windows ?? [] ) {
          known.add(d.id);
          const box = (d.fields ?? []).find(f => (f.type === "checkbox") && SOUL.test(`${f.label ?? ""} ${f.name ?? ""}`));
          const list = (d.fields ?? []).find(f => String(f.name ?? "").startsWith("target-"));
          const option = (list?.options ?? []).find(o => /voisine/i.test(o.label ?? ""));
          if ( box ) await ctx.call("answer-dialog", { id: d.id, fields: { [box.name]: true, ...(list && option ? { [list.name]: option.value } : {}) }, button: "strike" }).catch(() => {});
        }
        if ( done ) after++;
      }
      const res = await using;
      await pause(2000);
      const damage = (await ctx.messagesSince(since)).filter(m => m.type === "damage").at(-1) ?? null;
      const by = name => (res?.targets ?? []).find(x => x.name === name);
      const out = { damage, cible: by("Cible"), voisine: by("Cible voisine"),
        total: (damage?.rolls ?? []).reduce((a, r) => a + (Number(r.total) || 0), 0) };
      ctx.log(`cast: ${JSON.stringify({ rolls: (damage?.rolls ?? []).map(r => `${r.formula}=${r.total}`),
        cible: { applied: out.cible?.damage?.applied, success: out.cible?.save?.success }, voisine: { applied: out.voisine?.damage?.applied, success: out.voisine?.save?.success } })}`);
      return out;
    };
    const part = d => (d?.flags?.[MODULE_ID]?.bonuses ?? []).find(b => SOUL.test(b.name ?? b.key ?? "")) ?? null;

    const cases = [
      { label: "both fail, no Resistance", save: false, resist: false, gap: 4, base: b => b },
      { label: "both succeed", save: true, resist: false, gap: 2, base: b => Math.floor(b / 2) },
      { label: "both fail, both resist fire", save: false, resist: true, gap: 2, base: b => Math.floor(b / 2) }
    ];
    let named = null;
    for ( const c of cases ) {
      await condition(c);
      const r = await cast();
      if ( !ctx.expect(!!r.damage && !!part(r.damage) && !!r.cible && !!r.voisine, `${c.label}: Fireball with the Radiant Soul part, both targets resolved`) ) continue;
      ctx.expect((r.cible.save?.success === c.save) && (r.voisine.save?.success === c.save),
        `${c.label}: the forced save holds (Cible ${r.cible.save?.success}, Cible voisine ${r.voisine.save?.success})`);
      const fireballOnly = r.total - 4;
      ctx.expect(r.cible.damage?.applied === c.base(fireballOnly), `${c.label}: the Cible takes the Fireball alone (${r.cible.damage?.applied}, expected ${c.base(fireballOnly)})`);
      const gap = (r.voisine.damage?.applied ?? 0) - (r.cible.damage?.applied ?? 0);
      ctx.expect(gap === c.gap, `${c.label}: the Cible voisine takes the part, ${c.gap} more (${gap})`);
      named ??= r.damage.id;
    }

    // --- 4. The card names the target -------------------------------------------------------------------------------------------------------
    if ( named ) {
      const flavors = (await script(`return (game.messages.get(${JSON.stringify(named)})?.rolls ?? []).map(r => r.options?.flavor ?? null);`)) ?? [];
      ctx.log(`roll labels: ${JSON.stringify(flavors)}`);
      ctx.expect(flavors.some(f => SOUL.test(f ?? "") && /Cible voisine/.test(f ?? "")), "the damage card labels the part with the Cible voisine's name");
      ctx.expect(!flavors.some(f => SOUL.test(f ?? "") && /\bCible\b(?! voisine)/.test(f ?? "")), "and not with the other target's");
    }
    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
