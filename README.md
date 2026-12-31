# DAS · Core (`dnd5e-combat`)

**[Website](https://darshyne.github.io)** · **[Discord](https://discord.gg/PDSq8dYdTP)** (questions, bugs, ideas)

> **Beta.** Not every spell and feature is covered yet: some still need a click or a roll by hand. If one doesn't behave
> as it should, tell us on [Discord](https://discord.gg/PDSq8dYdTP) or [open an issue](https://github.com/Darshyne/dnd5e-combat/issues).

A D&D 5.5 (2024 rules) rules and combat engine for **Foundry VTT V14** and **dnd5e 6.x**. It is the core of
**Darshyne's Automation Suite (DAS)**: a single module owns the whole combat loop, replacing Midi-QOL, CPR and the like.

- **Action economy and legality**: per-turn budget, range and reach, soft checks on what is allowed.
- **Resolution**: attacks, saving throws (NPC saves are rolled by the engine, player saves open on the player's
  own screen), areas and lingering zones, concentration, conditions → advantage/disadvantage.
- **Reactions** before and after the opposing roll (Shield, Hellish Rebuke, opportunity attacks resolved
  *before* the move…), auras, start- and end-of-turn triggers.
- **Mouse-driven movement** in the style of Baldur's Gate 3: click the ground to move along a path (custom A*),
  click an enemy to make a basic attack, context menus, targeting mode (a banner at the top of the screen keeps the
  instruction and the number of targets picked while the engine waits for clicks).
- **Vision and light rules**: who sees whom, bright light / dim light / darkness, Search, passive Perception.
- **The Ethereal Plane** (dnd5e's Ethereal condition, on the same map; a GM switch turns it off): an Ethereal creature affects
  and is affected only by what is Ethereal too, is unseen from the Material Plane without a way to see into the Ethereal
  Plane, passes through walls (not walls of force) and floats; back on an occupied space, it is shunted and takes force damage.
- **Optional critical hit house rules** (off by default): a hit that beats the target's AC by a set margin (10, say) is a
  critical hit, and a critical hit table the attacker can choose instead of doubled dice (or always used).
- Every class and species of the *Player's Handbook 2024* is automated, along with many monster abilities.
  Rules are declared per dnd5e identifier, so they apply to any creature, PC or NPC.
  **[See the full list of what Core automates](https://darshyne.github.io/automated.html)** (spells, class features,
  feats, species traits, monster abilities, items).

The engine patches neither the Foundry core nor the system: it only uses public hooks. It exposes an API for
neighbouring modules (`game.modules.get("dnd5e-combat").api`): UI state (`api.ui`, including the pending target
pick, `api.ui.targeting()`), walking a token up to a
target (`api.approach`), stopping this client's walks (`api.stopWalks`), the turn budget (`api.budget.issues` /
`api.budget.spend`), content by identifier (`api.content`), and generic hooks (`dnd5e-combat.claimClick`,
`dnd5e-combat.tokenMenu` — on other tokens and on one's own —, `dnd5e-combat.dropItems`, `dnd5e-combat.targeting`,
`dnd5e-combat.summonOnTargets` — take over a summon cast on targets —, `dnd5e-combat.criticalHit` — decide how a critical hit is handled —,
`dnd5e-combat.groundMenu` / `dnd5e-combat.doorMenu` — add entries to the context menu of a cell or a door —, `dnd5e-combat.pointTargets` — give what lies under a token its own portrait and menu —, `dnd5e-combat.doorUnlocked` /
`dnd5e-combat.lockAttempt` — every judged lock attempt on a door —…). It does not know any of its
neighbours by name.

The complete list — every API function with its arguments, every hook emitted and listened to, every setting, the
content keys in use and the in-game scenarios — is in [`docs/reference/`](docs/reference/README.md). Those pages are
generated from the code (`npm run reference`) and checked by the test suite; descriptions are the code's own comments,
in French. `docs/reference/surface.json` is the bare contract a neighbouring module can check in its own tests.

A creature module can declare the rules for its own abilities, by dnd5e identifier, without touching the
engine:

```js
Hooks.once("dnd5e-combat.registerContent", register => register("my-module", {
  "my-identifier": { /* keys documented at the top of module/scripts/core/content/content.mjs */ }
}));
```

Or call `api.content.register(source, table)` later on. Each entry is validated just like the bundled content.

Items that carry no usable identifier (an item whose identifier dnd5e derived from its name, a premium item without one) can
be mapped by document id in the same call: `register(source, table, { sources: { "<16-character document id>": "my-identifier" } })`.
The engine recognises the item by the id of its compendium source, or by its own id. `api.content.sources()` lists what was
registered; `unregister(source)` removes the table and its sources.

For tools that build rules without code, `api.content.recipes` describes the common building blocks (bonus damage,
advantage, condition on a hit or a failed save, push/pull, repeated save, lasting zone, aura, reaction, teleport,
summon…) as typed form fields, and `api.content.recipes.build(recipes, { identifier })` turns them into an entry
(`module/scripts/core/content/recipes.mjs`). [DAS · Homebrew](https://github.com/Darshyne/darsh-homebrew) uses it.

## Automation levels

The first setting of the module picks one of three levels (changing it reloads the world):

- **Essentials** — mouse-driven movement, context menus, turn budget, vision and interface; rolls stay dnd5e's own.
- **Assisted** — rolls are also chained and resolved (attack, damage applied, saving throws), with the general rules
  (conditions, cover, Concentration, 0 Hit Points, Opportunity Attacks).
- **Full** (default) — plus the automation specific to each spell, feature and monster, and content registered by other
  modules.

`api.level()` / `api.levelAtLeast(level)` tell neighbour modules which level is active.

## Supported content

The per-item automation (Full level) is written for the **official Foundry content**: the SRD 5.2 bundled with dnd5e and
the official premium modules (*Player's Handbook*, *Monster Manual*, *Dungeon Master's Guide*…). A rule recognises its
item by its dnd5e identifier, and often finds the right activity or effect inside it by its id in the official data.

Items imported from elsewhere — **D&D Beyond (DDB Importer)**, other modules, homebrew — carry other activities and
effects under other ids. The general rules (attacks, saving throws, damage, conditions, Concentration…) still apply to
them, but their own automation may do nothing, or only part of it. To get it, replace the item on the sheet with the
official one: drag it from the SRD or premium compendium onto the sheet, then delete the imported copy.

For items imported with DDB Importer, the world diagnostic does it for you (Configure Settings → DAS · Core → Open
settings → General → World diagnostic, section "D&D Beyond"): it replaces each imported item with the official one found
in this world's compendiums, keeping the item's id and its state on the sheet, after a backup. A new D&D Beyond sync
brings the imported versions back, unless you tick "Keep the official items at the next D&D Beyond sync", which sets
DDB Importer's own "Ignore this item" on them: D&D Beyond then no longer updates those items. Classes, subclasses and
origins are only listed, as their choices can't be carried over.

Some spells and features are not in the SRD (Armor of Agathys, Blade Ward, Wrathful or Thunderous Smite, the Summon
spells…): without the premium module they come from, there is no official item to automate. For your own items,
[DAS · Homebrew](https://github.com/Darshyne/darsh-homebrew) builds automated ones without code.

## Welcome screen and world diagnostic

The first time the module runs in a world, the GM sees a **welcome screen**: the three automation levels as big buttons,
and the **world diagnostic**. It opens again from **Configure Settings → DAS · Core → Welcome and diagnostic**.

The diagnostic scans the world for what needs repairing — Midi-QOL, DAE and CPR traces on sheets, Player's Handbook
effects and item effects lost on import, old-format spell scrolls, CPR copies of basic actions, untranslated creature
identifiers. **Scanning changes nothing.** You tick what to repair. Lines that only correct
data are ticked for you in most checks; a line that would give a character a power at once (a resistance, a light, a language, a bonus…) says
what it adds and is not ticked for you: read it first. Replacing an item by its official version is different: you ask for it (the option **Replace with
the official version**, off by default, or a D&D Beyond, importer or Player's Handbook line, never ticked for you), and an official effect you had switched off on that item is on
again. A repair after which a sheet has lost levels, choices, items, coins or free castings it did not announce, or gained a power nothing on it gives, is
undone on the spot and the report says why. Every document about to change (actor, world item, or unlinked token) is first copied into the world compendium **"DAS · Backups"**, then read
back and checked — if the copy is incomplete, nothing is modified. The **Backups** tab restores any repair exactly as it was (the current state is backed up
first, so a restore can be undone too). The macros of the "GM tools" compendium open the same diagnostic.

## Darshyne's Automation Suite

| Module | Role |
|---|---|
| [`dnd5e-combat`](https://github.com/Darshyne/dnd5e-combat) | This module: rules, combat, movement, vision |
| [`darsh-dnd-ui`](https://github.com/Darshyne/darsh-dnd-ui) | Combat UI (action bar, party portraits, initiative strip) |
| [`darsh-loot`](https://github.com/Darshyne/darsh-loot) | Loot, containers, theft, merchants |
| [`dnd5e-lumiere`](https://github.com/Darshyne/dnd5e-lumiere) | Shadows and ambience, purely visual |
| [`darsh-animations`](https://github.com/Darshyne/darsh-animations) | Boss Loot (BLFX) animations for abilities it does not recognise |
| [`darsh-homebrew`](https://github.com/Darshyne/darsh-homebrew) | Step-by-step creator of automated items, no code |

## Reporting a bug

DAS · Core has a built-in bug report. Right after the problem, before reloading: *Game Settings* tab → **DAS Settings** →
*General* → **DAS bug report** → *Open the report* (or right-click a token → **Bug report…**). It gathers your Foundry,
dnd5e and DAS versions, your active modules, the errors DAS recorded (on the active GM, the players' too) and the engine's
latest actions. Player names become roles and the world name is hidden; nothing leaves your computer until you click.

Then [open a bug report](https://github.com/Darshyne/dnd5e-combat/issues/new?template=bug-report.yml): say what happens, what you
expected and how to make it happen again, and paste the report (**Copy** in its window). The window's **Open on GitHub**
button also opens a new issue with the report already in it. Never paste text from a book: this tracker is public.

Questions are welcome on [Discord](https://discord.gg/PDSq8dYdTP); a bug reported there is copied here, so GitHub stays the
one list to follow.

## Installation

In Foundry (or on The Forge), *Install Module* → paste the manifest URL:

```
https://github.com/Darshyne/dnd5e-combat/releases/latest/download/module.json
```

From source: the Foundry module is the `module/` subfolder, to copy or link into `Data/modules/dnd5e-combat`.
Compendiums are not versioned: run `npm install` then `npm run packs`, with Foundry closed.

- Requires: Foundry V14, dnd5e ≥ 6.0.0. Incompatible with Midi-QOL.
- Tests: `npm test` (Vitest; the rules core is pure and can be tested outside Foundry).

Status: under active development, used at the author's table.

## Translations

The module ships English, French, Brazilian Portuguese (pt-BR translation by Henrique, [@henriquebot](https://github.com/henriquebot)), Italian, and Simplified Chinese (cn). To add a language, copy `module/lang/en.json` to `module/lang/<code>.json`,
translate the values (keep the `{placeholders}`), and add an entry to `languages` in `module/module.json`; missing keys
fall back to English. `tests/das-i18n.test.mjs` checks that every key used in the code exists, and that a translation has no
extra key, empty value or different `{placeholder}`.

A few automations read the rules text of items (durations such as "until the end of its next turn", ability drains,
swallowing): they understand English and French descriptions. In a world whose item descriptions are in another language,
those few fall back to dnd5e's native behaviour.

## License

Code under the MIT license (see `LICENSE`).

This work includes material from the System Reference Document 5.2 ("SRD 5.2") by Wizards of the Coast LLC,
available at https://www.dndbeyond.com/srd. The SRD 5.2 is licensed under the Creative Commons Attribution 4.0
International License, available at https://creativecommons.org/licenses/by/4.0/legalcode.

This module is not affiliated with, nor endorsed by, Wizards of the Coast. It contains no content from the
premium books or modules: it automates the items those modules provide, based on their dnd5e identifier.
