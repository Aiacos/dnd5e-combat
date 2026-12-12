# Selector fixtures

What the role selectors (`@save`, `@save:wis`, `@effect:restrained`, `@save:2`, `@save/effect:prone`…) must resolve to on the same
item as two tools bring it into a world. Read by `tests/selector-fixtures.test.mjs`.

**Source.** Written by Lorenzo ([Aiacos](https://github.com/Aiacos)) in [Aiacos/das-rulepack](https://github.com/Aiacos/das-rulepack),
`fixtures/selectors/`, copied as they are from commit `1dfa82583dec19a30d04ceef6ff957dcc3367175` (2026-12-01, "Selector fixtures:
the maintainer's full grammar"). Shape agreed on issue #315. Do not edit them here: changes go upstream, then are copied again.

| File | Origin | Version read |
|---|---|---|
| `official.json` | the official *Player's Handbook* (2024) Foundry module | 3.0.0 |
| `ddb-importer.json` | DDB Importer | 7.5.11 |

The files hold document ids, item identifiers, activity and effect types, and the data a selector discriminates on (save and check
abilities, damage types, attack type and classification, statuses). No name, no description, nothing from a book.

`expects` gives, for each selector, the id it must resolve to on that origin; `null` means it must not resolve there (no match, or
several without a rank).
