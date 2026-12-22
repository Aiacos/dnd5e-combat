import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { isVanilla, concernsVanilla, markPending, clearPending, isPending, resetVanilla, PENDING_MS } from "../module/scripts/adapter/table/vanilla-state.mjs";

const ID = "dnd5e-combat";
const flagged = (extra={}) => ({ flags: { [ID]: { vanilla: true } }, ...extra });

describe("§395 : ce qui vient d'une action lancée sans DAS", () => {
  const messages = new Map();
  const uuids = new Map();
  beforeEach(() => {
    resetVanilla();
    messages.clear(); uuids.clear();
    globalThis.game = { messages: { get: id => messages.get(id) ?? null } };
    globalThis.fromUuidSync = uuid => uuids.get(uuid) ?? messages.get(uuid.split(".").pop()) ?? null;
  });
  afterEach(() => { delete globalThis.game; delete globalThis.fromUuidSync; });

  it("la configuration d'utilisation, un document marqué, une configuration de message marquée", () => {
    expect(isVanilla({ [ID]: { vanilla: true } })).toBe(true);
    expect(isVanilla(flagged())).toBe(true);
    expect(isVanilla({ data: flagged() })).toBe(true);
    expect(isVanilla({ flags: {} })).toBe(false);
    expect(isVanilla(null)).toBe(false);
  });

  it("un jet rattaché à la carte marquée, et les dégâts appliqués depuis ce jet", () => {
    messages.set("use1", flagged());
    const damage = { system: { origin: "use1" } };
    messages.set("dmg1", damage);
    expect(isVanilla({ system: { origin: "use1" } })).toBe(true);
    expect(isVanilla({ data: { system: { origin: "use1" } } })).toBe(true);
    expect(isVanilla({ originatingMessage: damage })).toBe(true);
    expect(isVanilla({ options: { originatingMessage: "dmg1" } })).toBe(true);
    expect(isVanilla({ system: { origin: "autre" } })).toBe(false);
  });

  it("un effet posé par la carte, ou rattaché à une concentration marquée", () => {
    messages.set("use1", flagged());
    expect(isVanilla({ system: { origin: { message: "ChatMessage.use1" } } })).toBe(true);
    uuids.set("Actor.a.ActiveEffect.c", flagged());
    expect(isVanilla({ flags: { dnd5e: { dependentOn: "Actor.a.ActiveEffect.c" } } })).toBe(true);
    expect(isVanilla({ flags: { dnd5e: { dependentOn: "Actor.a.ActiveEffect.x" } } })).toBe(false);
  });

  it("une activité notée sur ce client, le temps de poser sa zone ou son invocation", () => {
    markPending(["Item.i.Activity.a", "Item.i"], 1000);
    expect(isPending("Item.i.Activity.a", 1000 + PENDING_MS - 1)).toBe(true);
    expect(isPending("Item.i.Activity.a", 1000 + PENDING_MS + 1)).toBe(false);
    markPending(["Item.i.Activity.a"]);
    expect(isVanilla({ uuid: "Item.i.Activity.a" })).toBe(true);
    expect(isVanilla({ subject: { uuid: "Item.i.Activity.a" } })).toBe(true);
    clearPending(["Item.i.Activity.a"]);
    expect(isVanilla({ uuid: "Item.i.Activity.a" })).toBe(false);
  });

  it("le routeur se tait pour les arguments concernés, la carte de correction comprise (elle seule)", () => {
    messages.set("fix", { flags: { [ID]: { correction: true } } });
    expect(concernsVanilla([{ a: 1 }, flagged()])).toBe(true);
    expect(concernsVanilla([[flagged()]])).toBe(true);
    expect(concernsVanilla([messages.get("fix")])).toBe(true);
    // Un effet posé par la correction redevient l'affaire de DAS.
    expect(concernsVanilla([{ system: { origin: { message: "ChatMessage.fix" } } }])).toBe(false);
    expect(concernsVanilla([{ a: 1 }])).toBe(false);
  });

  it("SUI-83: a token placed without DAS keeps its own hooks (moving, areas, opportunity attacks); what else the hook carries still counts", () => {
    const token = flagged({ documentName: "Token" });
    expect(isVanilla(token)).toBe(true);
    expect(concernsVanilla([token, { passed: {} }, {}])).toBe(false);
    expect(concernsVanilla([token, flagged(), {}, "user"])).toBe(false);   // preCreateToken: its creation data
    expect(concernsVanilla([[token]])).toBe(false);
    expect(concernsVanilla([token, {}, flagged()])).toBe(true);
    markPending(["Item.i.Activity.a"]);
    expect(concernsVanilla([{ uuid: "Item.i.Activity.a" }, {}, [token]])).toBe(true);
  });
});

describe("the world's \"without DAS\" list (pure)", () => {
  it("keeps valid identifiers, each once, sorted", async () => {
    const { normalizeList } = await import("../module/scripts/core/content/vanilla-list.mjs");
    expect(normalizeList(["shield", "fireball", "shield", 3, "", "Not An Id", null])).toEqual(["fireball", "shield"]);
    expect(normalizeList({ fireball: true })).toEqual([]);
    expect(normalizeList(undefined)).toEqual([]);
  });

  it("adds what is not there, refuses what cannot be listed", async () => {
    const { addToList } = await import("../module/scripts/core/content/vanilla-list.mjs");
    const result = addToList(["shield"], ["fireball", "shield", "Bad Id", "dnd5e-combat-dash", "fireball"], id => id.startsWith("dnd5e-combat-"));
    expect(result.list).toEqual(["fireball", "shield"]);
    expect(result.added).toEqual(["fireball"]);
    expect(result.refused).toEqual([{ id: "Bad Id", reason: "invalid" }, { id: "dnd5e-combat-dash", reason: "reserved" }]);
  });

  it("removes what is there", async () => {
    const { removeFromList } = await import("../module/scripts/core/content/vanilla-list.mjs");
    expect(removeFromList(["fireball", "shield"], ["shield", "absent"])).toEqual({ list: ["fireball"], removed: ["shield"] });
  });
});

describe("the world's \"without DAS\" list: the verdict says it", () => {
  it("withoutDas is carried, the layers still shown", async () => {
    const { verdictFrom } = await import("../module/scripts/core/content/verdict.mjs");
    const layers = [{ layer: "shipped", entry: { triggers: [] } }];
    expect(verdictFrom({ identifier: { id: "x", from: "item" }, layers }).withoutDas).toBe(false);
    const listed = verdictFrom({ identifier: { id: "x", from: "item" }, layers, withoutDas: true });
    expect(listed.withoutDas).toBe(true);
    expect(listed.status).toBe("rules");
  });
});
