import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

/**
 * §633: the mark every user sees on an item of the world's "without DAS" list — on its row of an actor sheet, under its name on
 * its own sheet; put and taken off in place when the list changes (hook `dnd5e-combat.withoutDasList`).
 */
const routes = new Map();
vi.mock("../module/scripts/runtime/router.mjs", () => ({ route: (hook, handler, options) => routes.set(hook, { handler, options }) }));
vi.mock("../module/scripts/runtime/shared.mjs", () => ({ loc: key => key }));
vi.mock("../module/scripts/runtime/table/vanilla.mjs", () => ({ WITHOUT_DAS_HOOK: "test.withoutDasList", usedFromList: message => message?.fromList === true }));
const listed = new Set();
vi.mock("../module/scripts/adapter/content/content.mjs", () => ({ withoutDasOf: item => listed.has(item.identifier) }));

const { markRows, markItemSheet, markCard, registerVanillaMark, MARK } = await import("../module/scripts/ui/vanilla-mark.mjs");

/** The little of the DOM the marks need: nodes with a class, children, `after`, `append`, `remove`. */
class Node {
  constructor(className="") { this.className = className; this.children = []; this.parent = null; this.dataset = {}; this.attributes = {}; }
  setAttribute(k, v) { this.attributes[k] = v; }
  append(...nodes) { for ( const n of nodes ) if ( n instanceof Node ) { n.parent = this; this.children.push(n); } else this.text = n; }
  after(node) { node.parent = this.parent; this.parent.children.splice(this.parent.children.indexOf(this) + 1, 0, node); }
  remove() { this.parent.children.splice(this.parent.children.indexOf(this), 1); this.parent = null; }
  all() { return this.children.flatMap(c => [c, ...c.all()]); }
  marks() { return this.all().filter(n => n.className === MARK); }
}

/** An actor sheet: rows `[data-item-id] > .item-row > .item-name > .name`. */
function actorSheet(ids) {
  const root = new Node("sheet");
  const rows = ids.map(id => {
    const row = new Node("item"); row.dataset.itemId = id;
    const name = new Node("item-name"); const title = new Node("name");
    name.append(title); row.append(name); root.append(row);
    row.querySelector = sel => (sel.includes(".item-name") ? name : null);
    name.querySelector = () => title;
    return row;
  });
  root.querySelectorAll = sel => (sel.includes(MARK) ? root.marks() : rows);
  return root;
}

/** An item sheet: `.sheet-header > .document-name`. */
function itemSheet() {
  const root = new Node("sheet"); const header = new Node("sheet-header"); const name = new Node("document-name");
  header.append(name); root.append(header);
  root.querySelectorAll = () => root.marks();
  root.querySelector = () => name;
  return root;
}

/** A use card: `.card-header > .name-stacked > .title [+ .subtitle]`. */
function card({ subtitle=true, header=true }={}) {
  const root = new Node("chat-message"); const names = new Node("name-stacked"); const sub = new Node("subtitle");
  names.append(new Node("title"));
  if ( subtitle ) names.append(sub);
  if ( header ) root.append(names);
  root.querySelectorAll = () => root.marks();
  root.querySelector = () => (header ? names : null);
  names.querySelector = () => (subtitle ? sub : null);
  return root;
}

const item = identifier => ({ documentName: "Item", identifier });
const actorApp = items => ({ document: { documentName: "Actor", items: { get: id => items[id] ?? null } } });

describe("§633: the mark of an item on the world's \"without DAS\" list", () => {
  beforeEach(() => {
    listed.clear(); routes.clear();
    globalThis.document = { createElement: () => new Node() };
  });
  afterEach(() => { delete globalThis.document; delete globalThis.foundry; });

  it("an actor sheet: only the rows of listed items, right after the name, with the plain-words tooltip", () => {
    listed.add("fireball");
    const sheet = actorSheet(["a", "b", "gone"]);
    markRows(actorApp({ a: item("fireball"), b: item("longsword") }), sheet);
    const marks = sheet.marks();
    expect(marks).toHaveLength(1);
    expect(marks[0].parent.className).toBe("item-name");
    expect(marks[0].parent.children.map(c => c.className)).toEqual(["name", MARK]);
    expect(marks[0].dataset.tooltipText).toBe("SansDAS.Marque.Aide");
    expect(marks[0].text).toBe("SansDAS.Marque.Court");
  });

  it("an actor sheet decorated twice carries one mark per listed row; off the list, none", () => {
    listed.add("fireball");
    const sheet = actorSheet(["a"]);
    const app = actorApp({ a: item("fireball") });
    markRows(app, sheet);
    markRows(app, sheet);
    expect(sheet.marks()).toHaveLength(1);
    listed.clear();
    markRows(app, sheet);
    expect(sheet.marks()).toHaveLength(0);
  });

  it("the item's own sheet: one mark under the name, only when listed, never on another document's sheet", () => {
    const sheet = itemSheet();
    markItemSheet({ document: item("fireball") }, sheet);
    expect(sheet.marks()).toHaveLength(0);
    listed.add("fireball");
    markItemSheet({ document: item("fireball") }, sheet);
    markItemSheet({ document: item("fireball") }, sheet);
    expect(sheet.marks()).toHaveLength(1);
    expect(sheet.marks()[0].parent.children.map(c => c.className)).toEqual(["document-name", MARK]);
    markItemSheet({ document: { documentName: "Actor", identifier: "fireball" } }, sheet);
    expect(sheet.marks()).toHaveLength(0);
  });

  it("§635 — a use card made from the list: one mark at the end of its subtitle line, however often it is drawn", () => {
    const html = card();
    markCard({ fromList: true }, html);
    markCard({ fromList: true }, [html]);
    expect(html.marks()).toHaveLength(1);
    expect(html.marks()[0].parent.className).toBe("subtitle");
    expect(html.marks()[0].dataset.tooltipText).toBe("SansDAS.Marque.Aide");
  });

  it("§635 — no subtitle: under the title; no header, or a card not made from the list (a one-off use): nothing", () => {
    const bare = card({ subtitle: false });
    markCard({ fromList: true }, bare);
    expect(bare.marks()[0].parent.children.map(c => c.className)).toEqual(["title", MARK]);
    const other = card({ header: false });
    markCard({ fromList: true }, other);
    expect(other.marks()).toHaveLength(0);
    const oneOff = card();
    markCard({ flags: { "dnd5e-combat": { vanilla: true } } }, oneOff);
    markCard(null, oneOff);
    expect(oneOff.marks()).toHaveLength(0);
  });

  it("the list changes: the open sheets take and lose their marks in place, and no inscription can be skipped", () => {
    registerVanillaMark();
    expect([...routes.keys()].sort()).toEqual(["dnd5e.renderChatMessage", "renderBaseActorSheet", "renderItemSheet5e", "test.withoutDasList"]);
    for ( const { options } of routes.values() ) expect(options.always).toBe(true);
    const rows = actorSheet(["a"]);
    const own = itemSheet();
    const apps = [{ ...actorApp({ a: item("fireball") }), element: rows }, { document: item("fireball"), element: own },
      { document: item("fireball"), element: null }, { element: itemSheet() }];
    globalThis.foundry = { applications: { instances: new Map(apps.map((a, i) => [i, a])) } };
    listed.add("fireball");
    routes.get("test.withoutDasList").handler(["fireball"]);
    expect(rows.marks()).toHaveLength(1);
    expect(own.marks()).toHaveLength(1);
    listed.clear();
    routes.get("test.withoutDasList").handler([]);
    expect(rows.marks()).toHaveLength(0);
    expect(own.marks()).toHaveLength(0);
  });
});
