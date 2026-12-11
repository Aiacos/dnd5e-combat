/**
 * ROLLS spec proofs: a feature that turns a failed save into a success (Mage Slayer's Guarded Mind, `rollBonus.succeed`) and the GM's
 * Heroic Inspiration menu entry. The adapter's offer runs with its question and Foundry's documents faked.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { readFileSync } from "node:fs";

vi.mock("../module/scripts/adapter/content/content.mjs", () => ({
  hasClassFeature: () => false,
  contentOf: item => ({ entry: item.rule ?? null }),
  identifierOf: item => ({ id: item.identifier ?? null })
}));
const asked = [];
let answer = "yes";
vi.mock("../module/scripts/adapter/engine/choices.mjs", () => ({
  askChoice: vi.fn(async (actor, question) => { asked.push(question); return { id: answer }; })
}));

const { offerRollBonus } = await import("../module/scripts/adapter/characters/inspiration.mjs");
const { SHIPPED } = await import("../module/scripts/content/index.mjs");

const cards = [];
globalThis.game = { i18n: { format: (key, data) => `${key} ${JSON.stringify(data ?? {})}`, localize: key => key } };
globalThis.ChatMessage = { create: vi.fn(async data => { cards.push(data); return data; }), implementation: { getSpeaker: () => ({}) } };

/** A Mage Slayer feat with one use left, its activity paying from the item's uses. */
function mageSlayer({ left=1 }={}) {
  const item = { name: "Mage Slayer", type: "feat", identifier: "mage-slayer", rule: SHIPPED["mage-slayer"],
    system: { uses: { max: 1, value: left, spent: 1 - left } } };
  const activity = { id: SHIPPED["mage-slayer"].rollBonus.activity, item, consumption: { targets: [{ type: "itemUses", target: "" }] },
    use: vi.fn(async () => ({})) };
  item.system.activities = { get: id => (id === activity.id ? activity : undefined) };
  return { item, activity };
}
const actorWith = item => ({ uuid: "Actor.hero", name: "Hero", items: [item] });
const failedSave = (ability, extra={}) => ({ kind: "save", what: "save", total: 11, needed: 14, ability, ...extra });

beforeEach(() => { asked.length = 0; cards.length = 0; answer = "yes"; });

describe("ROL-86 — Guarded Mind turns a failed Intelligence, Wisdom or Charisma save into a success and spends its use", () => {
  it("a failed Wisdom save: the question is asked, « yes » uses the activity, a card is posted, the gap to the DC is added", async () => {
    const { item, activity } = mageSlayer();
    const added = await offerRollBonus(actorWith(item), failedSave("wis"));
    expect(asked).toHaveLength(1);
    expect(asked[0].options.map(o => o.id)).toEqual(["no", "yes"]);
    expect(activity.use).toHaveBeenCalledTimes(1);
    expect(added).toBe(3);
    expect(cards[0].flags["dnd5e-combat"].rollBonus).toMatchObject({ item: "mage-slayer", kind: "save", added: 3, succeed: true });
  });

  it("« no »: nothing is used, nothing is added", async () => {
    answer = "no";
    const { item, activity } = mageSlayer();
    expect(await offerRollBonus(actorWith(item), failedSave("cha"))).toBe(0);
    expect(activity.use).not.toHaveBeenCalled();
    expect(cards).toHaveLength(0);
  });

  it("opposite: a Dexterity save, a success, no use left, or a check: no question", async () => {
    const cases = [
      [mageSlayer(), failedSave("dex")],
      [mageSlayer(), failedSave("int", { total: 15 })],
      [mageSlayer({ left: 0 }), failedSave("wis")],
      [mageSlayer(), { ...failedSave("wis"), kind: "check" }]
    ];
    for ( const [{ item, activity }, roll] of cases ) {
      expect(await offerRollBonus(actorWith(item), roll)).toBe(0);
      expect(activity.use).not.toHaveBeenCalled();
    }
    expect(asked).toHaveLength(0);
  });
});

describe("ROL-72 — the GM gives or removes Heroic Inspiration from a character's token menu; not for an NPC", () => {
  const menu = readFileSync(new URL("../module/scripts/ui/pointer-menu.mjs", import.meta.url), "utf8");
  const heroic = readFileSync(new URL("../module/scripts/runtime/rolls/heroic.mjs", import.meta.url), "utf8");
  const entry = menu.slice(menu.indexOf("function heroicEntry"), menu.indexOf("}", menu.indexOf("run: () => setHeroic")) + 1);

  it("the menu entry exists only for the GM and a character, and toggles the current state", () => {
    expect(entry).toMatch(/if \( !game\.user\.isGM \|\| \(actor\?\.type !== "character"\) \) return null;/);
    expect(entry).toMatch(/Heroique\.MenuRetirer.*Heroique\.MenuDonner/s);
    expect(entry).toMatch(/run: \(\) => setHeroic\(actor, !on\)/);
  });

  it("setting it writes the sheet's Heroic Inspiration and posts a chat card « given » or « removed »; an NPC is refused", () => {
    const set = heroic.slice(heroic.indexOf("export async function setHeroic"), heroic.indexOf("\n}\n", heroic.indexOf("export async function setHeroic")));
    expect(set).toMatch(/if \( \(actor\?\.type !== "character"\) \|\| .* \) return false;/);
    expect(set).toMatch(/actor\.update\(\{ "system\.attributes\.inspiration": !!on \}\)/);
    expect(set).toMatch(/ChatMessage\.create\(/);
    expect(set).toMatch(/heroic: \{ kind: on \? "given" : "removed" \}/);
  });
});
