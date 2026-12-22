/**
 * Heroes of Faerun F8 and later (`transformsOnFail`, issue #463): the content keys validated apart from entry.mjs (a file over 1,000 lines that must not grow).
 */
import { f8B1KeyErrors } from "./keys-f8-b1.mjs";
import { f8CKeyErrors } from "./keys-f8-c.mjs";
import { f8MythalKeyErrors } from "./keys-f8-mythal.mjs";
import { validateTransformsOnFail } from "../spells/polymorph.mjs";

/** @returns {string[]} The errors of the F8 lots' keys found in the entry. */
export function f8KeyErrors(entry, at) {
  return [...f8B1KeyErrors(entry, at), ...f8CKeyErrors(entry, at), ...f8MythalKeyErrors(entry, at),
    ...validateTransformsOnFail(entry, at)];
}
