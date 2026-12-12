/**
 * §185 — a creature Hidden by the engine's Hide effect (no core Invisible status) is not drawn on its enemies' screens; its allies
 * still see it. Discord reports of 2026-12-03 (illathid, player client: `sneak.is` true, `canSee` false, yet the token drawn) and
 * 2026-12-04 (Buck: the GM looking through an NPC sees Hidden player tokens). In the « Arène de la vision »
 * (`node tools/arene-vision.mjs` first). The screen is read through each observer's eyes (`visionMatrix`, `Token#isVisible` with
 * that token controlled: the player's view, and the GM's view through a selected token).
 *  1. Baseline: the Human sees the Target in the dark (lit), on screen too.
 *  2. The Target gets the Hide effect exactly as the Hide action writes it (`statuses: []`, `flags.dnd5e-combat.hidden`).
 *     Rules and screen: the Human (enemy) neither sees nor draws it; Blindsight (a sight) neither; Tremorsense draws its outline
 *     (issue #107: its square is known).
 *  3. The Human hides in turn: the Elf Ranger, its ally, still sees and draws it.
 */
const HIDDEN_NAME = "Furtivité (scénario furtivité écran)";
const hiddenEffect = () => ({
  name: HIDDEN_NAME, img: "icons/svg/cowled.svg", transfer: false, disabled: false, statuses: [], changes: [],
  flags: { "dnd5e-combat": { hidden: { dc: 20 } } }
});
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  name: "furtivité écran — une créature cachée n'est plus dessinée chez ses ennemis, ses alliés la voient (§185)",
  scene: "Arène de la vision",

  async run(ctx) {
    const { sceneId } = await ctx.scene();
    const human = await ctx.token("Humain");
    const ranger = await ctx.token("Rôdeur elfe");
    const blind = await ctx.token("Vision aveugle");
    const vib = await ctx.token("Vibrations");
    const target = await ctx.token("Cible dans le noir");
    const rules = await ctx.engine("setting", { key: "stealthRules", value: "2024" });
    ctx.restore(() => ctx.engine("setting", { key: "stealthRules", value: rules.before }).catch(() => {}));

    const ownerOf = async token => {
      const { data: tok } = await ctx.call("get-scene-object", { type: "Token", objectId: token.id });
      return tok.actorLink ? { documentType: "Actor", id: tok.actorId } : { uuid: `Scene.${sceneId}.Token.${token.id}.Actor.${tok.actorId}` };
    };
    const hide = async token => {
      ctx.restore(() => ctx.removeEffectsNamed(token, /scénario furtivité écran/));
      await ctx.call("upsert-embedded-effect", { ...(await ownerOf(token)), effectData: hiddenEffect() });
      await pause(1500);
      return (await ctx.effects(token)).some(e => (e.name === HIDDEN_NAME) && !(e.statuses ?? []).includes("invisible"));
    };
    const matrix = async (observers, targets) => {
      const rows = (await ctx.engine("visionMatrix", { observerIds: observers.map(t => t.id), targetIds: targets.map(t => t.id) })).rows;
      for ( const r of rows ) ctx.log(`  ${r.observer} → ${r.target} : voit ${r.rules.sees}, case connue ${r.rules.pinpoints} ; écran ${r.screen}`);
      return (observer, tgt) => rows.find(r => (r.observerId === observer.id) && (r.targetId === tgt.id));
    };

    // 1. Baseline: seen, and drawn.
    const before = (await matrix([human], [target]))(human, target);
    if ( !ctx.expect(before?.rules.sees === true && before?.screen === "seen",
      `avant : l'Humain voit la Cible dans le noir, à l'écran aussi (règles ${before?.rules.sees}, écran ${before?.screen})`) ) return;

    // 2. Hidden from its enemies.
    if ( !ctx.expect(await hide(target), "la Cible est cachée par l'effet de Furtivité du moteur, sans l'état Invisible du cœur") ) return;
    const row = await matrix([human, blind, vib], [target]);
    const h = row(human, target), b = row(blind, target), v = row(vib, target);
    ctx.expect(h.rules.sees === false, "règles : l'Humain (ennemi) ne la voit plus");
    ctx.expect(h.screen === "hidden", `écran : l'Humain ne la voit plus dessinée (écran : ${h.screen})`);
    ctx.expect(b.rules.sees === false && b.screen === "hidden", `vision aveugle (une vue) : ni vue ni dessinée (écran : ${b.screen})`);
    ctx.expect(v.rules.pinpoints === true && v.screen === "outline",
      `vibrations : sa case est connue, dessinée en contour (#107) (case ${v.rules.pinpoints}, écran : ${v.screen})`);

    // 3. Its allies still see a Hidden creature.
    if ( !ctx.expect(await hide(human), "l'Humain se cache à son tour") ) return;
    const ally = (await matrix([ranger], [human]))(ranger, human);
    ctx.expect(ally.rules.sees === true && ally.screen === "seen",
      `le Rôdeur elfe (allié) voit l'Humain caché, à l'écran aussi (règles ${ally.rules.sees}, écran ${ally.screen})`);
  }
};
