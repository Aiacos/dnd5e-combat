/**
 * Petits tests partagés par les validateurs du contenu. Fonctions pures, aucune dépendance à Foundry.
 */
export const isObject = v => (typeof v === "object") && (v !== null) && !Array.isArray(v);
/** A 16-character document id, and nothing else: a document, an actor (never a role selector). */
export const isDocId = v => (typeof v === "string") && /^[A-Za-z0-9]{16}$/.test(v);

/**
 * A role selector (`@save`, `@attack:2`, `@effect:prone`): see ./selectors.mjs, which owns the grammar. Written here too so that
 * this file stays without import (selectors.mjs imports it); tests/selectors.test.mjs holds the two in step.
 */
const SELECTOR = /^@(attack|cast|check|damage|enchant|forward|heal|order|save|summon|transform|utility|any|effect)(?::([1-9][0-9]*|[a-z][a-z0-9]*(?:-[a-z0-9]+)*))?$/;

/**
 * What an entry accepts wherever it cites an activity or an effect of the item: its 16-character id, or a role selector that is
 * turned into that id when the entry is read for an item (adapter/content.mjs).
 */
export const isId = v => (typeof v === "string") && (/^[A-Za-z0-9]{16}$/.test(v) || ((v.charCodeAt(0) === 64) && SELECTOR.test(v)));
