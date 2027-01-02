/**
 * §889: the rules the Core reads in a monster feature's English text, on a sheet a translation module translated. Every installed feature
 * concerned (Monster Manual 2024 and SRD 5.2, Ravenloft: The Horrors Within), found by reading each in both languages (2026-12-31).
 * The activity's condition: Babele keeps the English beside the description's (`originalPayload.activities[<id>].condition`).
 * Its target and its range: Babele keeps nothing, those four teleports are declared (content/teleports.mjs).
 * The conditions of features outside the SRD are written in our own words.
 */
import { describe, it, expect, beforeAll } from "vitest";
import { CONTENT_VERSION } from "../module/scripts/core/content/content.mjs";

const HELD = who => [`with Advantage if the target is Grappled by the ${who}`, "avec Avantage si la cible est Agrippée par lui"];
const WOUNDED = ["with Advantage if the target doesn’t have all its Hit Points", "avec Avantage si la cible n'a pas tous ses pv"];
const SPLIT = ["is Large or Medium and has 10+ Hit Points, it becomes Bloodied or is subjected to Lightning or Slashing damage.",
  "est de taille G ou M et dispose d'au moins 10 points de vie, il se retrouve En péril ou subit des dégâts de foudre ou tranchants."];
const AIMED = ["A creature it sees makes an attack roll against her.", "Une créature qu'elle voit effectue un jet d'attaque contre elle."];

/** [creature, feature, identifier, activity type, the moment read, [English, French]] */
const CONDITIONS = [
  ["Ankheg", "Bite", "bite", "attack", "preAttackRoll", HELD("ankheg")],
  ["Bugbear Stalker", "Morningstar", "morningstar", "attack", "preAttackRoll", HELD("bugbear")],
  ["Bugbear Warrior", "Light Hammer", "light-hammer", "attack", "preAttackRoll", HELD("bugbear")],
  ["Mimic", "Bite", "bite", "attack", "preAttackRoll", HELD("mimic")],
  ["Doppelganger", "Slam", "slam", "attack", "preAttackRoll", ["with Advantage during the first round of each combat", "avec Avantage au premier round de chaque combat"]],
  ["Giant Shark", "Bite", "bite", "attack", "preAttackRoll", WOUNDED],
  ["Hunter Shark", "Bite", "bite", "attack", "preAttackRoll", WOUNDED],
  ["Piranha", "Bite", "bite", "attack", "preAttackRoll", WOUNDED],
  ["Swarm of Piranhas", "Bites", "bites", "attack", "preAttackRoll", WOUNDED],
  ["Black Pudding", "Split", "split", "summon", "isDamaged", SPLIT],
  ["Ochre Jelly", "Split", "split", "summon", "isDamaged", SPLIT],
  ["Stone Giant", "Deflect Missile", "deflect-missile", "heal", "isDamaged", ["hit by a ranged attack roll and takes Bludgeoning, Piercing, or Slashing damage from it",
    "touché par un jet d'attaque à distance qui lui inflige des dégâts contondants, perforants ou tranchants"]],
  ["Elemental Cultist", "Elemental Absorption", "elemental-absorption", "heal", "isDamaged", ["takes Cold or Fire damage", "subit des dégâts de froid ou de feu"]],
  ["Shoggoth", "Cold Sprint", "cold-sprint", "utility", "isDamaged", ["It takes Cold damage.", "Il subit des dégâts de froid."]],
  ["Bodytaker Plant", "Transfer Harm", "transfer-harm", "utility", "isHit", ["An attack roll hits it.", "Un jet d'attaque la touche."]],
  ["Gremishka", "Magic Allergy", "magic-allergy", "heal", "castsSpell", ["A creature near it casts a spell.", "Une créature proche lance un sort."]],
  ["Viktra Mordenheim", "Redirect Attack", "redirect-attack", "utility", "isAttacked", AIMED],
  ["Vladeska Drakov", "Redirect Attack", "redirect-attack", "utility", "isAttacked", AIMED],
  ["Wilfred Godefroy", "Redirect Attack", "redirect-attack", "utility", "isAttacked", AIMED]
];

const SEEN = ["to an unoccupied space it can see", "dans un espace inoccupé qu'elle voit"];
/** [creature, identifier, activity id, type, the text's sentence, target special, range special, the rule, the radius of its area]. */
const TELEPORTS = [
  ["Dire Worg", "warp-step", "xKCUfhoRUHj6f8TE", "utility", "<p>It teleports, along with one willing creature of its choice within [[lookup @target.affects.special activity=ID]] of it, up to [[lookup @range.value activity=ID]] feet [[lookup @range.special activity=ID]].</p>",
    ["within 5 feet", "dans un rayon de 1,50 m"], SEEN, { passengers: { count: 1, within: 5, units: "ft" } }],
  ["Lich", "deathly-teleport", "zvj61Na7MlcIN2xw", "damage", "<p>The lich teleports up to [[lookup @range.value activity=ID]] [[lookup @range.units activity=ID]]. [[lookup @range.special activity=ID]], and each creature within 10 ft. of the space it left takes [[/damage average]] damage.</p>",
    ["", ""], SEEN, { area: "left" }, "10"],
  ["Mummy Lord", "whirlwind-of-sand", "EsBmMUQMO4b0g6Yw", "utility", "<p>The mummy lord adds 2 to its AC against the attack, possibly causing the attack to miss, and the mummy lord teleports up to [[lookup @range.value activity=ID]] [[lookup @range.units activity=ID]]. [[lookup @target.affects.special activity=ID]]. Each creature of its choice that it can see within 5 ft. of its destination space has the &amp;Reference[Blinded apply=false] condition until the end of the mummy lord's next turn.</p>",
    SEEN, ["", ""], { area: "arrival" }, "5"],
  ["Nalfeshnee", "pursuit", "blUXkjLhs9kD2ofo", "utility", "<p>The nalfeshnee uses Teleport, but its destination space must be [[lookup @target.affects.special activity=ID]].</p>",
    ["within 10 feet of the triggering creature", "dans un rayon de 3 m de la créature qui a déclenché la poursuite"], ["", ""], { destination: { near: "creature", within: 10, units: "ft", trigger: true } }]
];

describe("rules read in a monster's text, on a translated sheet", () => {
  let contentOf, monsterTextLayer;
  beforeAll(async () => {
    globalThis.Hooks ??= { on() {}, once() {}, callAll() {}, call: () => true };
    globalThis.game = { user: { isGM: true }, users: {}, modules: { get: () => null }, i18n: { localize: k => k, format: k => k, lang: "fr" },
      settings: { register() {}, get: (scope, key) => ((key === "contentOverrides") ? { v: CONTENT_VERSION, entries: {} } : undefined) } };
    globalThis.foundry = { utils: { throttle: fn => fn, debounce: fn => fn, isNewerVersion: () => false } };
    globalThis.fromUuidSync = () => null;
    globalThis.CONFIG = { DND5E: {}, specialStatusEffects: {}, queries: {} };
    if ( !String.prototype.slugify ) {
      String.prototype.slugify = function() { return this.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, ""); };
    }
    ({ contentOf } = await import("../module/scripts/adapter/content/content.mjs"));
    ({ monsterTextLayer } = await import("../module/scripts/core/monsters/monster-layer.mjs"));
  }, 60000);

  let serial = 0;
  /** A monster's feature. `kept`: what Babele keeps of the activity (`{ condition }`), null for a sheet never translated. */
  const feature = ({ identifier, html, activity, kept }) => {
    const id = `feature${String(++serial).padStart(9, "0")}`;
    const it = { id, name: kept ? "Aptitude" : "Feature", type: "feat", uuid: `Actor.a.Item.${id}`, effects: [],
      flags: kept ? { babele: { translated: true, originalName: "Feature", originalPayload: { description: html, activities: { [activity.id]: kept } } } } : {},
      system: { identifier, activities: new Map([[activity.id, activity]]), description: { value: kept ? "<p>Texte traduit.</p>" : html } } };
    it.system.activities[Symbol.iterator] = function* () { yield* this.values(); };
    it.actor = { id: "actor", type: "npc", items: [it] };
    return it;
  };

  it.each(CONDITIONS)("%s, %s: the same trigger in French as in English", (creature, name, identifier, type, on, [english, french]) => {
    const activity = condition => ({ id: "conditionActivity", name: "", type, activation: { type: (type === "attack") ? "action" : "reaction", condition }, effects: [], range: {}, target: {} });
    const html = (type === "attack") ? "<p>[[/attack]] ([[lookup @activation.condition activity=conditionActivity]]), reach 5 ft. [[/damage average extended]]</p>"
      : "<p><em>Trigger:</em> [[lookup @activation.condition activity=conditionActivity]] <em>Response:</em> It reacts.</p>";
    const here = contentOf(feature({ identifier, html, activity: activity(english), kept: null })).entry?.triggers;
    expect(here?.some(t => t.on === on)).toBe(true);
    expect(contentOf(feature({ identifier, html, activity: activity(french), kept: { name: "Attack", condition: english } })).entry?.triggers).toEqual(here);
    // Without the English kept, the French condition gives nothing: what this test guards against.
    expect((contentOf(feature({ identifier, html, activity: activity(french), kept: { name: "Attack" } })).entry?.triggers ?? []).some(t => t.on === on)).toBe(false);
  });

  it.each(TELEPORTS)("%s, %s: the same teleport in French as in English, the one its English text says", (creature, identifier, id, type, text, target, range, rule, radius) => {
    const html = text.replaceAll("ID", id);
    const activity = k => ({ id, name: "", type, activation: { type: "bonus", condition: "" }, effects: [], range: { value: "60", units: "ft", special: range[k] },
      target: { affects: { type: "creature", count: "1", special: target[k] }, template: radius ? { type: "circle", size: radius, units: "ft" } : {} } });
    const expected = { activity: id, ...rule };
    expect(contentOf(feature({ identifier, html, activity: activity(0), kept: null })).entry?.teleport).toEqual(expected);
    expect(contentOf(feature({ identifier, html, activity: activity(1), kept: { name: "Expend Use" } })).entry?.teleport).toEqual(expected);
    const a = activity(0);
    const read = monsterTextLayer({ html, identifier: "", swallow: false, effects: [], activities: [{ ...a, template: radius ? a.target.template : false, target: a.target.affects }] })?.teleport;
    expect(read).toEqual(expected);
  });
});
