/**
 * More rows for the table of tools/lib/spell-cancel.mjs (issue #532, the owner's words of 2026-12-30: « tout ce qui consomme une
 * charge ne doit jamais l'être avant validation de l'action », and « que cela fonctionne avec les piles dynamiques »):
 *
 *  - group "charges": what a use counts otherwise than by a spell slot — the arrows of a bow, a potion, a spell scroll, the uses of
 *    a class feature (the charges of a wand and the uses of a monster's feature are in the first table);
 *  - group "stack": the dynamic stack on (ui/stack-unfold.mjs), a flier standing over the creature aimed at — an area placed on the
 *    pile, a target taken in the pile, given up and confirmed.
 */

/**
 * @param {object} with
 * @param {(cols: number, rows?: number) => {x: number, y: number}} with.at  A point of the scene, in squares from the caster.
 * @param {object} with.dummy   The creature aimed at (the bottom of the pile in the group "stack").
 * @param {object[]} with.placeAndConfirm  The steps that place an area and force the engine's question about the place.
 * @param {object} with.attackWindows  World settings: the attack roll's window shows. `attackAlone`: it does not.
 * @param {object} with.damageWindows  World settings: the damage and healing rolls' window shows.
 * @returns {object[]}  Casts, as tools/lib/spell-cancel.mjs plays them.
 */
export function moreCasts({ at, dummy, placeAndConfirm, attackWindows, attackAlone, damageWindows }) {
  const pile = { stackUnfold: true };
  const target = { do: "pick", on: "aim", token: dummy.id };
  const escapeAtPlacement = [{ do: "escape", on: "area placement" }];
  return [
    { id: "bow", group: "charges", item: "Longbow", kind: "weapon attack, one arrow per attack", world: attackWindows, tries: [
      { how: "bar", where: "aim, Escape", steps: [{ do: "escape", on: "aim" }] },
      { how: "bar", where: "attack roll window, right click", steps: [target, { do: "rightclick", on: "roll window", at: at(-4, -3) }] },
      { how: "bar", where: "attack roll window closed", steps: [target, { do: "close", on: "roll window" }] },
      { how: "sheet", where: "attack roll window closed", steps: [target, { do: "close", on: "roll window" }] },
      { how: "bar", where: "CONFIRMED (attack rolled in its window)", confirm: { quantity: "Arrows" }, settle: 9000, steps: [target, { do: "roll", on: "roll window" }] }
    ] },
    { id: "bow-quick", group: "charges", item: "Longbow", kind: "weapon attack, one arrow per attack, rolls without window", world: attackAlone, tries: [
      { how: "bar", where: "aim, right click", steps: [{ do: "rightclick", on: "aim" }] },
      { how: "bar", where: "CONFIRMED (target clicked)", confirm: { quantity: "Arrows" }, settle: 9000, steps: [target] }
    ] },
    // The house rule `potionHealing` (a world setting, fixed by the table): the potion asks how it is drunk before anything is taken.
    // Without that rule the drinker's click is the whole use: there is nothing to give up.
    { id: "potion", group: "charges", item: "Potion of Healing", kind: "consumable, « how do you use it? » asked", tries: [
      { how: "bar", where: "question closed", steps: [{ do: "close", on: "window" }] },
      { how: "sheet", where: "question closed", steps: [{ do: "close", on: "window" }] },
      { how: "bar", where: "CONFIRMED (Bonus Action chosen)", confirm: { quantity: "Potion of Healing", spend: "bonus" }, settle: 9000,
        steps: [{ do: "button", on: "window", label: "Bonus Action" }] },
      { how: "sheet", where: "CONFIRMED (Action chosen)", confirm: { quantity: "Potion of Healing", spend: "action" }, settle: 9000,
        steps: [{ do: "button", on: "window", label: "^\\s*Action" }] }
    ] },
    { id: "scroll", group: "charges", item: "Spell Scroll", kind: "spell scroll (consumable), area at a point", tries: [
      { how: "bar", where: "placement, Escape", steps: escapeAtPlacement },
      { how: "sheet", where: "placement, Escape", steps: escapeAtPlacement },
      { how: "bar", where: "placement, right click", steps: [{ do: "rightclick", on: "area placement" }] },
      { how: "bar", where: "CONFIRMED", confirm: { quantity: "Spell Scroll" }, steps: placeAndConfirm, settle: 9000 }
    ] },
    // An item thrown on the ground: dnd5e plans no placement for it (`target.prompt` false), the engine places its area on use (§188).
    { id: "caltrops", group: "charges", item: "Caltrops", kind: "item thrown on the ground, its area placed on use", tries: [
      { how: "bar", where: "placement, Escape", steps: escapeAtPlacement },
      { how: "sheet", where: "placement, Escape", steps: escapeAtPlacement },
      { how: "bar", where: "placement, right click", steps: [{ do: "rightclick", on: "area placement" }] },
      { how: "bar", where: "CONFIRMED", confirm: { quantity: "Caltrops" }, steps: placeAndConfirm, settle: 9000 }
    ] },
    // A summon by challenge rating: dnd5e asks which creature in its compendium browser once the use is paid.
    { id: "summon-cr", group: "charges", item: "Call a Beast (test)", kind: "summon by challenge rating, uses", tries: [
      { how: "bar", where: "creature not chosen (browser closed)", steps: [{ do: "submit", on: "level window", optional: true, ms: 3000 }, { do: "close", on: "^window", ms: 12000 }] },
      { how: "sheet", where: "creature not chosen (browser closed)", steps: [{ do: "submit", on: "level window", optional: true, ms: 3000 }, { do: "close", on: "^window", ms: 12000 }] }
    ] },
    { id: "wind", group: "charges", item: "Second Wind", kind: "class feature with uses", world: damageWindows, tries: [
      { how: "bar", where: "healing roll window closed", steps: [{ do: "close", on: "roll window" }] },
      { how: "bar", where: "healing roll window, right click", steps: [{ do: "rightclick", on: "roll window", at: at(-4, -3) }] },
      { how: "bar", where: "CONFIRMED (healing rolled in its window)", confirm: { uses: true, spend: "bonus" }, settle: 9000, steps: [{ do: "roll", on: "roll window" }] }
    ] },

    { id: "pile-fireball", group: "stack", pile: true, item: "Fireball", slot: "spell3", kind: "area at a point, placed on a pile", settings: pile, tries: [
      { how: "bar", where: "placement, the pointer resting on the pile, Escape", pile: false,
        steps: [{ do: "rest", on: "area placement", token: dummy.id }, { do: "escape", on: "area placement" }] },
      { how: "bar", where: "CONFIRMED (placed on the pile)", pile: false, confirm: { slot: "spell3" }, settle: 9000,
        steps: [{ do: "rest", on: "area placement", token: dummy.id }, { do: "click", on: "area placement", token: dummy.id },
          { do: "button", on: "^window", label: "Use anyway", optional: true, ms: 3000 }] }
    ] },
    { id: "pile-hold", group: "stack", pile: true, item: "Hold Person", slot: "spell2", kind: "one target, taken in a pile, concentration", settings: pile, tries: [
      { how: "bar", where: "aim, the pile unfolded, Escape", pile: true, steps: [{ do: "rest", on: "aim", token: dummy.id }, { do: "escape", on: "aim" }] },
      { how: "bar", where: "aim, the pile unfolded, right click", pile: true, steps: [{ do: "rest", on: "aim", token: dummy.id }, { do: "rightclick", on: "aim", at: at(-4, -3) }] }
    ] },
    { id: "pile-bolt", group: "stack", pile: true, item: "Witch Bolt", slot: "spell1", kind: "spell attack on a creature of a pile, concentration", settings: pile, tries: [
      { how: "bar", where: "CONFIRMED (a creature of the pile clicked)", pile: true, confirm: { slot: "spell1", concentration: true }, settle: 9000,
        steps: [{ do: "rest", on: "aim", token: dummy.id }, { do: "click", on: "aim", token: dummy.id }] }
    ] },
    { id: "pile-summon", group: "stack", pile: true, item: "Summon Beast", slot: "spell2", kind: "summon placed near a pile, concentration", settings: pile, tries: [
      { how: "bar", where: "placement of the creature, the pointer resting on the pile, Escape", pile: false,
        steps: [{ do: "button", on: "window", label: "Land" }, { do: "rest", on: "token placement", token: dummy.id, ms: 12000 }, { do: "escape", on: "token placement" }] }
    ] }
  ];
}
