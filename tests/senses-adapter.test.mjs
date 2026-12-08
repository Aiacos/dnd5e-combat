/**
 * Sens déclarés lus sur les acteurs (adapter/vision/senses.mjs) : par la possession d'un item, par un effet qu'il a posé, depuis le
 * contenu qu'un autre module enregistre ; protections portées par la cible.
 */
import { describe, it, expect, beforeAll, afterEach } from "vitest";
import { CONTENT_VERSION } from "../module/scripts/core/content/content.mjs";
import { registerTable, unregisterTable } from "../module/scripts/content/index.mjs";

let declaredSensesOf, detectionWardsOf, sensedBy, detectedTypesOf, mutedSensesOf, forgetSenses;
const uuids = new Map();

function itemOf(actor, identifier, extra={}) {
  const system = { identifier, activities: new Map(), description: { value: "" } };
  const item = { id: `id-${identifier}`, name: identifier, type: "feat", documentName: "Item", flags: {}, effects: [], actor,
    uuid: `Actor.${actor.id}.Item.${identifier}`, system, ...extra };
  uuids.set(item.uuid, item);
  return item;
}
function actorOf(id, identifiers, { type="npc", creatureType="humanoid" }={}) {
  const actor = { id, type, items: [], effects: [], statuses: new Set(), system: { details: { type: { value: creatureType } } } };
  actor.items = identifiers.map(identifier => itemOf(actor, identifier));
  return actor;
}
/** Un effet actif posé par un item (son origine), copie de l'effet `id` de cet item. */
const effectFrom = (item, id) => ({ id: `applied-${id}`, disabled: false, isSuppressed: false, origin: item.uuid,
  statuses: new Set(), _stats: { duplicateSource: `${item.uuid}.ActiveEffect.${id}` }, system: {} });
const tokenOf = (actor, x) => ({ actor, x, parent: { grid: { units: "ft" } } });
/** La scène entre deux tokens du test : la distance le long de x ; un mur, ou non. */
const between = (a, b, walled) => ({ distance: () => Math.abs(a.x - b.x), walled });

beforeAll(async () => {
  globalThis.Hooks ??= { on() {}, once() {}, callAll() {}, call: () => true };
  const stored = { v: CONTENT_VERSION, entries: {} };
  const settings = { register() {}, get: (scope, key) => (key === "contentOverrides") ? stored : undefined };
  globalThis.game = { user: { isGM: true }, users: {}, modules: { get: () => null }, settings,
    i18n: { localize: k => k, format: k => k, lang: "en" } };
  globalThis.foundry = { utils: { throttle: fn => fn, debounce: fn => fn, isNewerVersion: () => false } };
  globalThis.fromUuidSync = uuid => uuids.get(uuid) ?? null;
  const movementUnits = { ft: { conversion: 1 }, m: { conversion: 3.28084 } };
  globalThis.CONFIG = { DND5E: { movementUnits }, specialStatusEffects: {}, queries: {} };
  ({ declaredSensesOf, detectionWardsOf, sensedBy, detectedTypesOf, mutedSensesOf, forgetSenses }
    = await import("../module/scripts/adapter/vision/senses.mjs"));
}, 60000);

const PACK = "test-pack";
const TABLE = {
  "trait-sense": { sense: { kind: "locate", range: 60, walls: false, detects: { "target.creatureType": ["undead", "fiend"] } } },
  "spell-sense": { sense: { kind: "locate", range: 30, via: "effect", magic: "div" } },
  "two-effects": { sense: { kind: "locate", range: 60, via: "effect", fromEffect: "aaaaaaaaaaaaaaaa", magic: true } },
  "trait-sight": { sense: { kind: "sight", range: 30, walls: false, needs: "sight" } },
  "trait-dark-sight": { sense: { kind: "sight", range: 60, through: ["darkness"] } },
  "trait-echo": { sense: { kind: "locate", range: 30, needs: "hearing" } },
  "gift-as-undead": { detectedAs: ["undead"] },
  "trait-echolocation": { senseNeeds: { blindsight: "hearing" } },
  "ward-school": { wardsDetection: ["div"] },
  "ward-magic": { wardsDetection: ["magic"] }
};
afterEach(() => { unregisterTable(PACK); uuids.clear(); });

describe("sens déclarés d'un acteur", () => {
  it("par la possession de l'item — depuis une table enregistrée par un autre module", () => {
    registerTable(PACK, TABLE);
    expect(declaredSensesOf(actorOf("a", ["trait-sense", "multiattack"]))).toEqual([TABLE["trait-sense"].sense]);
    expect(declaredSensesOf(actorOf("b", ["multiattack"]))).toEqual([]);
  });
  it("un sens porté par un effet ne vaut que tant que l'effet est là", () => {
    registerTable(PACK, TABLE);
    const caster = actorOf("c", ["spell-sense"]);
    expect(declaredSensesOf(caster)).toEqual([]);
    // Comme en jeu : l'effet créé, puis modifié, fait oublier ce qui a été lu de l'acteur (runtime/vision/vision.mjs).
    caster.effects = [effectFrom(caster.items[0], "bbbbbbbbbbbbbbbb")];
    forgetSenses(caster);
    expect(declaredSensesOf(caster)).toEqual([TABLE["spell-sense"].sense]);
    caster.effects[0].disabled = true;
    forgetSenses(caster);
    expect(declaredSensesOf(caster)).toEqual([]);
  });
  it("`fromEffect` : cet effet-là de l'item, pas un autre", () => {
    registerTable(PACK, TABLE);
    const actor = actorOf("d", ["two-effects"]);
    actor.effects = [effectFrom(actor.items[0], "cccccccccccccccc")];
    expect(declaredSensesOf(actor)).toEqual([]);
    actor.effects = [effectFrom(actor.items[0], "aaaaaaaaaaaaaaaa")];
    forgetSenses(actor);
    expect(declaredSensesOf(actor)).toEqual([TABLE["two-effects"].sense]);
  });
});

// Revue de #119 : `canSee` demande ces lectures pour chaque paire de tokens — elles sont gardées par acteur.
describe("ce qui a été lu d'un acteur est gardé, jusqu'à ce que quelque chose change", () => {
  /** Compte les items d'origine cherchés (`fromUuidSync`) pendant `fn`. */
  const lookups = fn => {
    const real = globalThis.fromUuidSync;
    let count = 0;
    globalThis.fromUuidSync = (...args) => { count++; return real(...args); };
    try { fn(); } finally { globalThis.fromUuidSync = real; }
    return count;
  };
  const warded = () => {
    const warder = actorOf("w", ["ward-school"]);
    const actor = actorOf("t", ["multiattack", "claw", "bite"]);
    actor.effects = [effectFrom(warder.items[0], "dddddddddddddddd"), effectFrom(warder.items[0], "eeeeeeeeeeeeeeee")];
    return actor;
  };

  it("cent demandes : les items d'origine des effets ne sont cherchés qu'à la première", () => {
    registerTable(PACK, TABLE);
    const actor = warded();
    const first = lookups(() => { declaredSensesOf(actor); detectionWardsOf(actor); });
    expect(first).toBeGreaterThan(0);
    const again = lookups(() => { for ( let n = 0; n < 100; n++ ) { declaredSensesOf(actor); detectionWardsOf(actor); } });
    expect(again).toBe(0);
    expect(detectionWardsOf(actor)).toEqual(["div"]);
    expect(declaredSensesOf(actor)).toBe(declaredSensesOf(actor));
  });

  it("oublié pour l'acteur dont un item ou un effet change, pas pour les autres", () => {
    registerTable(PACK, TABLE);
    const [one, other] = [warded(), warded()];
    detectionWardsOf(one);
    detectionWardsOf(other);
    one.effects = [];
    expect(detectionWardsOf(one)).toEqual(["div"]);   // rien ne l'a dit : la lecture gardée
    forgetSenses(one);
    expect(detectionWardsOf(one)).toEqual([]);
    expect(lookups(() => detectionWardsOf(other))).toBe(0);
  });

  it("oublié pour tous quand le tour ou l'heure avance (`forgetSenses()`)", () => {
    registerTable(PACK, TABLE);
    const actor = warded();
    detectionWardsOf(actor);
    actor.effects[0].isSuppressed = true;
    actor.effects[1].isSuppressed = true;
    forgetSenses();
    expect(detectionWardsOf(actor)).toEqual([]);
  });

  it("relu de lui-même quand une table du contenu est enregistrée ou retirée", () => {
    const actor = actorOf("a", ["trait-sense"]);
    expect(declaredSensesOf(actor)).toEqual([]);
    registerTable(PACK, TABLE);
    expect(declaredSensesOf(actor)).toEqual([TABLE["trait-sense"].sense]);
    unregisterTable(PACK);
    expect(declaredSensesOf(actor)).toEqual([]);
  });

  it("le tableau rendu est partagé : il ne se modifie pas", () => {
    registerTable(PACK, TABLE);
    const senses = declaredSensesOf(actorOf("a", ["trait-sense"]));
    expect(Object.isFrozen(senses)).toBe(true);
    expect(() => senses.push({})).toThrow();
  });
});

describe("ce que ces sens disent d'une cible", () => {
  const walled = () => true;
  it("localise la créature du bon type dans la portée, à travers un mur si le sens les traverse", () => {
    registerTable(PACK, TABLE);
    const observer = tokenOf(actorOf("o", ["trait-sense"]), 0);
    const see = target => sensedBy(observer, target, between(observer, target, walled));
    expect(see(tokenOf(actorOf("u", [], { creatureType: "undead" }), 50))).toBe("locate");
    expect(see(tokenOf(actorOf("h", [], { creatureType: "humanoid" }), 50))).toBe(null);
    expect(see(tokenOf(actorOf("f", [], { creatureType: "fiend" }), 65))).toBe(null);
  });
  it("un mur arrête le sens qui ne les traverse pas", () => {
    registerTable(PACK, TABLE);
    const caster = actorOf("c", ["spell-sense"]);
    caster.effects = [effectFrom(caster.items[0], "bbbbbbbbbbbbbbbb")];
    const observer = tokenOf(caster, 0);
    const target = tokenOf(actorOf("t", []), 20);
    expect(sensedBy(observer, target, between(observer, target, () => false))).toBe("locate");
    expect(sensedBy(observer, target, between(observer, target, walled))).toBe(null);
  });
  it("la cible protégée contre l'école du sort n'est pas trouvée par lui ; un sens naturel la trouve", () => {
    registerTable(PACK, TABLE);
    const caster = actorOf("c", ["spell-sense"]);
    caster.effects = [effectFrom(caster.items[0], "bbbbbbbbbbbbbbbb")];
    const warder = actorOf("w", ["ward-school"]);
    const hidden = actorOf("t", [], { creatureType: "undead" });
    hidden.effects = [effectFrom(warder.items[0], "dddddddddddddddd")];
    expect(detectionWardsOf(hidden)).toEqual(["div"]);
    const [spell, natural, target] = [tokenOf(caster, 0), tokenOf(actorOf("o", ["trait-sense"]), 0), tokenOf(hidden, 20)];
    expect(sensedBy(spell, target, between(spell, target, () => false))).toBe(null);
    expect(sensedBy(natural, target, between(natural, target, () => false))).toBe("locate");
  });
  it("une vue déclarée : à travers un mur si elle les traverse, pas une cible Invisible, pas si son porteur est Aveuglé", () => {
    registerTable(PACK, TABLE);
    const observer = tokenOf(actorOf("o", ["trait-sight"]), 0);
    const target = tokenOf(actorOf("t", []), 20);
    const scene = extra => ({ ...between(observer, target, walled), ...extra });
    expect(sensedBy(observer, target, scene({}))).toBe("sight");
    expect(sensedBy(observer, target, scene({ invisible: () => true }))).toBe(null);
    expect(sensedBy(observer, target, scene({ blind: () => true }))).toBe(null);
    expect(sensedBy(observer, target, scene({ deaf: () => true }))).toBe("sight");
    expect(sensedBy(observer, target, scene({ blocked: () => ({ fog: false, darkness: true }) }))).toBe(null);
  });
  it("des ténèbres n'arrêtent pas la vue qui les perce ; une brume, si", () => {
    registerTable(PACK, TABLE);
    const observer = tokenOf(actorOf("o", ["trait-dark-sight"]), 0);
    const target = tokenOf(actorOf("t", []), 40);
    const scene = blocked => ({ ...between(observer, target, () => false), blocked: () => blocked });
    expect(sensedBy(observer, target, scene({ fog: false, darkness: true }))).toBe("sight");
    expect(sensedBy(observer, target, scene({ fog: true, darkness: true }))).toBe(null);
  });
  it("un sens qui localise ne lit ni la zone ni l'état Invisible ; `needs: \"hearing\"` l'éteint pour un porteur Assourdi", () => {
    registerTable(PACK, TABLE);
    const observer = tokenOf(actorOf("o", ["trait-echo"]), 0);
    const target = tokenOf(actorOf("t", []), 20);
    const unread = () => { throw new Error("read"); };
    const scene = extra => ({ ...between(observer, target, () => false), invisible: unread, blocked: unread, ...extra });
    expect(sensedBy(observer, target, scene({}))).toBe("locate");
    expect(sensedBy(observer, target, scene({ deaf: () => true }))).toBe(null);
  });
  it("`detectedAs` : le sens qui cherche des morts-vivants trouve aussi qui est perçu comme tel", () => {
    registerTable(PACK, TABLE);
    const observer = tokenOf(actorOf("o", ["trait-sense"]), 0);
    const plain = tokenOf(actorOf("h", [], { creatureType: "humanoid" }), 30);
    const gifted = tokenOf(actorOf("g", ["gift-as-undead"], { creatureType: "humanoid" }), 30);
    expect(detectedTypesOf(plain.actor)).toEqual([]);
    expect(detectedTypesOf(gifted.actor)).toEqual(["undead"]);
    expect(sensedBy(observer, plain, between(observer, plain, () => false))).toBe(null);
    expect(sensedBy(observer, gifted, between(observer, gifted, () => false))).toBe("locate");
  });
  it("`senseNeeds` : la vision aveugle par écholocalisation s'éteint pour un porteur Assourdi", () => {
    registerTable(PACK, TABLE);
    const actor = actorOf("b", ["trait-echolocation"]);
    const token = { ...tokenOf(actor, 0), hasStatusEffect: () => false };
    expect(mutedSensesOf(token)).toEqual([]);
    actor.statuses.add("deafened");
    expect(mutedSensesOf(token)).toEqual(["blindsight"]);
    const other = actorOf("p", []);
    other.statuses.add("deafened");
    expect(mutedSensesOf({ ...tokenOf(other, 0), hasStatusEffect: () => false })).toEqual([]);
  });
  it("sans sens déclaré : rien, et la scène n'est même pas lue", () => {
    let asked = 0;
    const scene = { distance: () => { asked++; return 5; }, walled: () => { asked++; return false; } };
    expect(sensedBy(tokenOf(actorOf("o", ["multiattack"]), 0), tokenOf(actorOf("t", []), 5), scene)).toBe(null);
    expect(asked).toBe(0);
  });
});

describe("contenu livré : Détection de la magie", () => {
  let CONTENT, validateEntry, KNOWN_FACTS, senseVerdict, carriesMagic;
  beforeAll(async () => {
    ({ CONTENT } = await import("../module/scripts/content/index.mjs"));
    ({ validateEntry } = await import("../module/scripts/core/content/entry.mjs"));
    ({ KNOWN_FACTS } = await import("../module/scripts/adapter/content/content.mjs"));
    ({ senseVerdict } = await import("../module/scripts/core/vision/senses.mjs"));
    ({ carriesMagic } = await import("../module/scripts/adapter/engine/facts.mjs"));
  });
  it("l'entrée : une aura à 30 ft, par l'effet du sort, une divination, sur qui porte de la magie", () => {
    const entry = CONTENT["detect-magic"];
    expect(validateEntry(entry, { facts: KNOWN_FACTS })).toEqual([]);
    expect(entry.sense).toMatchObject({ range: 30, via: "effect", magic: "div", reveals: "aura" });
    expect(entry.sense.detects).toEqual({ "target.carriesMagic": true });
    const at = (distance, extra={}) => ({ distance, walled: false, matches: true, wards: [], ...extra });
    expect(senseVerdict(entry.sense, at(30))).toBe("aura");
    expect(senseVerdict(entry.sense, at(35))).toBe(null);
    expect(senseVerdict(entry.sense, at(10, { walled: true }))).toBe(null);
    expect(senseVerdict(entry.sense, at(10, { wards: ["div"] }))).toBe(null);
  });
  it("porter de la magie : un effet magique actif, ou un objet magique sur soi — ni rangé dans un sac, ni un effet coupé", () => {
    const effect = extra => ({ disabled: false, isSuppressed: false, system: { magical: true }, ...extra });
    const item = (equipped, properties, container=null) => ({ system: { equipped, properties: new Set(properties), container } });
    expect(carriesMagic({ effects: [], items: [] })).toBe(false);
    expect(carriesMagic({ effects: [effect()], items: [] })).toBe(true);
    expect(carriesMagic({ effects: [effect({ disabled: true })], items: [] })).toBe(false);
    expect(carriesMagic({ effects: [effect({ isSuppressed: true })], items: [] })).toBe(false);
    expect(carriesMagic({ effects: [effect({ system: { magical: false } })], items: [] })).toBe(false);
    expect(carriesMagic({ effects: [], items: [item(true, ["mgc"])] })).toBe(true);
    // Porté sans être équipé (une potion, une baguette, un anneau au fond d'une poche) : il se voit.
    expect(carriesMagic({ effects: [], items: [item(false, ["mgc"])] })).toBe(true);
    expect(carriesMagic({ effects: [], items: [item(undefined, ["mgc"])] })).toBe(true);
    // Rangé dans un contenant : pas d'aura ; équipé, il se voit même si la donnée le dit dans un contenant.
    expect(carriesMagic({ effects: [], items: [item(false, ["mgc"], "sacAdosAdosAdos0")] })).toBe(false);
    expect(carriesMagic({ effects: [], items: [item(true, ["mgc"], "sacAdosAdosAdos0")] })).toBe(true);
    expect(carriesMagic({ effects: [], items: [item(false, ["fin"])] })).toBe(false);
    expect(carriesMagic({ effects: [], items: [item(true, ["fin"])] })).toBe(false);
    expect(carriesMagic(null)).toBe(false);
  });
});

describe("contenu livré : sorts et pouvoirs qui déclarent un sens ou une protection", () => {
  let CONTENT, factsFor, validateEntry, KNOWN_FACTS;
  beforeAll(async () => {
    ({ CONTENT } = await import("../module/scripts/content/index.mjs"));
    ({ factsFor } = await import("../module/scripts/adapter/engine/facts.mjs"));
    ({ validateEntry } = await import("../module/scripts/core/content/entry.mjs"));
    ({ KNOWN_FACTS } = await import("../module/scripts/adapter/content/content.mjs"));
  });
  const SENSES = ["detect-evil-and-good", "detect-poison-and-disease", "detect-thoughts", "channel-divinity-paladin",
    "channel-divinity"];
  const WARDS = { nondetection: ["div"], "mind-blank": ["magic"], sequester: ["div", "magic"] };

  it("chaque entrée est valide, et son sens localise sans voir", () => {
    for ( const id of SENSES ) {
      expect(validateEntry(CONTENT[id], { facts: KNOWN_FACTS }), id).toEqual([]);
      expect(CONTENT[id].sense.kind, id).toBe("locate");
      expect(CONTENT[id].sense.via, id).toBe("effect");
    }
    for ( const [id, wards] of Object.entries(WARDS) ) expect(CONTENT[id].wardsDetection, id).toEqual(wards);
  });
  it("portées et cibles : six types à 30 ft, trois à 60 ft à travers les murs, la présence seule de qui pense", () => {
    const types = id => CONTENT[id].sense.detects["target.creatureType"];
    expect(CONTENT["detect-evil-and-good"].sense.range).toBe(30);
    expect([...types("detect-evil-and-good")].sort()).toEqual(["aberration", "celestial", "elemental", "fey", "fiend", "undead"]);
    expect(CONTENT["channel-divinity-paladin"].sense).toMatchObject({ range: 60, walls: false, fromEffect: "hr8wnlgs3uXphCnI" });
    expect([...types("channel-divinity-paladin")].sort()).toEqual(["celestial", "fiend", "undead"]);
    expect(CONTENT["detect-thoughts"].sense.reveals).toBe("presence");
    expect(CONTENT["detect-thoughts"].dataFixes).toHaveLength(1);
  });
  it("faits : une créature qui connaît une langue ou est télépathe ; une créature venimeuse", () => {
    const languages = (value, custom="", telepathy=0) => ({ value: new Set(value), custom,
      communication: { telepathy: { value: telepathy } } });
    const targetWith = traits => ({ system: { traits: { languages: traits } }, items: [] });
    const speaks = traits => factsFor({ target: targetWith(traits) })["target.speaksLanguage"](true);
    expect(speaks(languages(["common"]))).toBe(true);
    expect(speaks(languages([], "Deep Speech"))).toBe(true);
    expect(speaks(languages([], "", 60))).toBe(true);
    expect(speaks(languages([]))).toBe(false);
    const weapon = (kind, types, parts=[]) => ({ type: "weapon", system: { type: { value: kind },
      damage: { base: { types: new Set(types) } },
      activities: [{ type: "attack", damage: { parts: parts.map(t => ({ types: new Set([t]) })) } }] } });
    const natural = (types, parts) => weapon("natural", types, parts);
    const poisonous = items => factsFor({ target: { system: {}, items } })["target.poisonous"](true);
    expect(poisonous([natural(["piercing"], ["poison"])])).toBe(true);
    expect(poisonous([natural(["poison"])])).toBe(true);
    expect(poisonous([natural(["piercing"])])).toBe(false);
    expect(poisonous([weapon("simpleM", ["poison"])])).toBe(false);
  });
});
