#!/usr/bin/env node
/**
 * How much fixed waiting is WRITTEN in the bench scenarios: `pause(1500)`, `sleep(…)`, `wait(…)`, `await new Promise(r => setTimeout(r, …))`.
 * Reads the files, plays nothing.
 *
 *   node tools/pause-budget.mjs                  totals, the shared helpers, the 30 heaviest scenarios
 *   node tools/pause-budget.mjs --top 60         more scenarios
 *   node tools/pause-budget.mjs <name> [<name>]  only those scenarios, every pause with its line
 *   node tools/pause-budget.mjs --dir <folder>   another checkout (before / after)
 *   node tools/pause-budget.mjs --json           everything, for a comparison
 *
 * Counting rules, all of them on the text:
 *  - each written pause counts once, whatever the loop around it ("written"); "calls" counts it once per call site of the local function
 *    that holds it (a `strike` helper with a pause of 2.5 s, called six times, costs 15 s): still a floor, loops are not unrolled;
 *  - the step of a polling loop (`for ( const stop = …; Date.now() < stop; await pause(300) )`, `for ( …; !found; … ) await pause(250)`)
 *    is a wait on a condition, not a fixed pause: counted apart;
 *  - the other side of a `Promise.race([work, pause(25000)])` is a ceiling, not a pause: left out;
 *  - a pause of tools/lib/ is charged to every scenario that uses the exported function (or constant) holding it, through other helpers too;
 *  - a pause whose length is not a number in the text is listed as "computed" and adds nothing.
 * The pauses of the runner itself (tools/scenario.mjs) are paid outside this count.
 */
import { readFileSync, readdirSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const CALL = /\b(?:pause|sleep|wait)\(\s*([^()]*?)\s*\)|setTimeout\(\s*(?:r|res|resolve|done|ok)\s*,\s*([^()]*?)\s*\)/g;
const DEFINITION = /\b(?:const|let|function)\s+(?:pause|sleep|wait)\b/;
/** A loop header that tests something: what it sleeps on is its polling step. */
const POLLING = /\b(?:for|while)\s*\(.*(?:Date\.now\(\)|!|<).*?(?:pause|sleep|wait|setTimeout)\(/;

/** The pauses of a text: `{ line, ms, polling, computed }`. */
export function pausesOf(text) {
  const out = [];
  text.split("\n").forEach((line, i) => {
    if ( /^\s*(?:\*|\/\/|\/\*)/.test(line) || DEFINITION.test(line) ) return;
    for ( const m of line.matchAll(CALL) ) {
      const raw = (m[1] ?? m[2] ?? "").replace(/_/g, "");
      if ( !raw ) continue;
      const before = line.slice(0, m.index + m[0].length);
      if ( /Promise\.race\(\[/.test(before) && !/\]\)/.test(before.slice(before.lastIndexOf("Promise.race([")).replace(/\[\]|\w\[[^\]]*\]/g, "")) ) continue;
      const header = before.lastIndexOf("for (") >= 0 ? before.slice(before.lastIndexOf("for (")) : before.lastIndexOf("while (") >= 0 ? before.slice(before.lastIndexOf("while (")) : "";
      // `for ( … ) { await next(); await pause(1500); }`: a loop body doing something else is a repeated fixed pause, not a polling step.
      const polling = !!header && POLLING.test(header) && !/\)\s*\{.*await\s+(?!pause|sleep|wait)/.test(header);
      const ms = /^\d+$/.test(raw) ? Number(raw) : null;
      out.push({ line: i + 1, ms, polling, computed: ms === null ? raw : null });
    }
  });
  return out;
}

/** The top-level declarations of a module: name → its lines (up to the next top-level declaration). */
export function chunksOf(text) {
  const lines = text.split("\n");
  const starts = [];
  lines.forEach((line, i) => {
    const m = line.match(/^(?:export\s+)?(?:default\s+)?(?:async\s+)?(?:function\*?|const|let|class)\s+(\w+)/);
    if ( m ) starts.push({ name: m[1], at: i });
  });
  return starts.map((s, i) => ({ name: s.name, from: s.at + 1, text: lines.slice(s.at, starts[i + 1]?.at ?? lines.length).join("\n") }));
}

const uses = (text, name) => new RegExp(`(?<![\\w.])${name}\\b`).test(text);
/** The names a module takes from another file: `[{ file, name, local }]`. */
function importsOf(text, file) {
  const out = [];
  for ( const m of text.matchAll(/import\s*\{([^}]*)\}\s*from\s*["'](\.[^"']+)["']/g) ) {
    for ( const part of m[1].split(",").map(s => s.trim()).filter(Boolean) ) {
      const [name, local = name] = part.split(/\s+as\s+/);
      out.push({ file: resolve(dirname(file), m[2]), name, local });
    }
  }
  return out;
}

/** How many times the local function holding a pause is called in the text (1 outside any local function). */
function callsAt(text, line) {
  const lines = text.split("\n");
  for ( let i = line - 1; i >= 0; i-- ) {
    const m = lines[i].match(/^(\s*)(?:const\s+(\w+)\s*=\s*(?:async\s*)?(?:\([^=]*\)|\w+)\s*=>|(?:async\s+)?function\s+(\w+)\s*\()/);
    if ( !m ) continue;
    // Still inside it: no line at its own indentation closes it before the pause.
    const closed = lines.slice(i + 1, line - 1).some(l => l.startsWith(`${m[1]}}`));
    if ( closed || ((i !== line - 1) && !/\{\s*(?:\/\/.*)?$/.test(lines[i])) ) continue;
    const name = m[2] ?? m[3];
    return Math.max(1, [...text.matchAll(new RegExp(`(?<![\\w.])${name}\\(`, "g"))].length - (m[3] ? 1 : 0));
  }
  return 1;
}

export function budget(root) {
  const cache = new Map();
  const read = file => { if ( !cache.has(file) ) { const text = readFileSync(file, "utf8"); cache.set(file, { text, chunks: chunksOf(text), imports: importsOf(text, file) }); } return cache.get(file); };
  /** The (file, chunk) pairs a text reaches through its imports. */
  const reach = (file, text, seen = new Map()) => {
    for ( const imp of read(file).imports ) {
      if ( !imp.file.includes(`${join("tools", "lib")}`) || !uses(text.replace(/import[^;]*;/g, ""), imp.local) ) continue;
      visit(imp.file, imp.name, seen);
    }
    return seen;
  };
  const visit = (file, name, seen) => {
    const key = `${file}#${name}`;
    if ( seen.has(key) ) return;
    let mod;
    try { mod = read(file); } catch { return; }
    const chunk = mod.chunks.find(c => c.name === name);
    if ( !chunk ) return;
    seen.set(key, { file, chunk });
    for ( const other of mod.chunks ) if ( (other !== chunk) && uses(chunk.text, other.name) ) visit(file, other.name, seen);
    reach(file, chunk.text, seen);
  };
  const dir = join(root, "tools", "scenarios");
  const scenarios = [];
  const helpers = new Map();
  for ( const f of readdirSync(dir).filter(f => f.endsWith(".mjs")).sort() ) {
    const file = join(dir, f);
    const { text } = read(file);
    const own = pausesOf(text);
    const fixed = own.filter(p => !p.polling && p.ms);
    const shared = [...reach(file, text).values()].map(({ file: lib, chunk }) => {
      const ms = pausesOf(chunk.text).filter(p => !p.polling && p.ms).reduce((s, p) => s + p.ms, 0);
      if ( ms ) {
        const key = `${basename(lib)} ${chunk.name}`;
        const h = helpers.get(key) ?? { key, ms, scenarios: 0 };
        h.scenarios++;
        helpers.set(key, h);
      }
      return ms;
    }).reduce((s, ms) => s + ms, 0);
    const written = fixed.reduce((s, p) => s + p.ms, 0);
    scenarios.push({ id: basename(f, ".mjs"), written, called: fixed.reduce((s, p) => s + p.ms * callsAt(text, p.line), 0), shared, total: written + shared,
      count: fixed.length, polling: own.filter(p => p.polling).length, computed: own.filter(p => p.computed && !p.polling).length, pauses: own });
  }
  return { scenarios, helpers: [...helpers.values()].map(h => ({ ...h, total: h.ms * h.scenarios })).sort((a, b) => b.total - a.total) };
}

if ( process.argv[1] && (import.meta.url === pathToFileURL(process.argv[1]).href) ) {
  const argv = process.argv.slice(2);
  const take = flag => { const i = argv.indexOf(flag); return i < 0 ? null : argv.splice(i, 2)[1]; };
  const top = Number(take("--top") ?? 30);
  const root = resolve(take("--dir") ?? join(import.meta.dirname, ".."));
  const json = argv.includes("--json");
  const names = argv.filter(a => !a.startsWith("--"));
  const { scenarios, helpers } = budget(root);
  const s = ms => `${(ms / 1000).toFixed(1)} s`, min = ms => `${(ms / 60000).toFixed(1)} min`;
  const sum = (list, key) => list.reduce((n, x) => n + x[key], 0);
  if ( json ) console.log(JSON.stringify({ scenarios: scenarios.map(({ pauses, ...rest }) => rest), helpers }));
  else if ( names.length ) {
    for ( const x of scenarios.filter(x => names.includes(x.id)) ) {
      console.log(`${x.id}: ${s(x.written)} written (${x.count}), ${s(x.called)} by call sites, ${s(x.shared)} from helpers, ${x.polling} polling step(s), ${x.computed} computed`);
      for ( const p of x.pauses ) console.log(`  ${String(p.line).padStart(4)}  ${p.polling ? "polling step" : (p.ms ?? `computed: ${p.computed}`)}`);
    }
    const chosen = scenarios.filter(x => names.includes(x.id));
    console.log(`Total of these ${chosen.length}: ${s(sum(chosen, "written"))} written, ${s(sum(chosen, "called"))} by call sites, ${s(sum(chosen, "shared"))} from helpers`);
  } else {
    const all = sum(scenarios, "total");
    const heavy = [...scenarios].sort((a, b) => (b.called + b.shared) - (a.called + a.shared));
    console.log(`${scenarios.length} scenarios: ${min(all)} of fixed pauses written (${min(sum(scenarios, "written"))} in the scenarios, ${min(sum(scenarios, "shared"))} charged from tools/lib/); ${min(sum(scenarios, "called") + sum(scenarios, "shared"))} by call sites`);
    console.log(`${sum(scenarios, "count")} fixed pauses, ${sum(scenarios, "polling")} polling steps, ${sum(scenarios, "computed")} of computed length`);
    const first = heavy.slice(0, top);
    console.log(`The ${first.length} heaviest: ${min(sum(first, "called") + sum(first, "shared"))} by call sites (${Math.round(100 * (sum(first, "called") + sum(first, "shared")) / (sum(scenarios, "called") + sum(scenarios, "shared")))} %), ${min(sum(first, "total"))} written`);
    console.log("\nShared helpers (pause × scenarios that use it)");
    for ( const h of helpers.slice(0, 20) ) console.log(`  ${s(h.total).padStart(9)}  ${s(h.ms).padStart(7)} × ${String(h.scenarios).padEnd(4)} ${h.key}`);
    console.log("\nHeaviest scenarios (by call sites | written | from helpers)");
    for ( const x of first ) console.log(`  ${s(x.called).padStart(8)} | ${s(x.written).padStart(7)} | ${s(x.shared).padStart(6)}  ${x.id}`);
  }
}
