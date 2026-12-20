/**
 * Heroes of Faerun F8: the content keys of every lot, validated apart from entry.mjs (a file over 1,000 lines that must not grow).
 */
import { f8B1KeyErrors } from "./keys-f8-b1.mjs";
import { f8CKeyErrors } from "./keys-f8-c.mjs";
import { f8MythalKeyErrors } from "./keys-f8-mythal.mjs";

/** @returns {string[]} The errors of the F8 lots' keys found in the entry. */
export function f8KeyErrors(entry, at) {
  return [...f8B1KeyErrors(entry, at), ...f8CKeyErrors(entry, at), ...f8MythalKeyErrors(entry, at)];
}
