// What a person typed into an address box, kept.
//
// The address box searches as you type and fills the address from the
// suggestion you pick. Text that was typed and not picked used to stay in the
// box and go nowhere: the form kept the old address, or none, while the box
// showed the new one. Most often that was a house number added after picking
// a street. The rule now is that the box never shows an address the form does
// not hold, and these are the three readings of a typed line that make it so.
//
// Nothing here looks anything up. Every character that ends up on the file was
// typed by the person.

import type { AddressParts } from "@/lib/types";
import { US_STATES } from "@/lib/usStates";

type Split = { street: string | null; city: string | null; state: string | null; zip: string | null };

const STATE_CODES = new Set(US_STATES.map((state) => state.code));
// Longest names first, so "West Virginia" is not read as "Virginia".
const STATE_NAMES = US_STATES.map((state) => ({ name: state.name.toLowerCase(), code: state.code })).sort((a, b) => b.name.length - a.name.length);

const COUNTRY_TAIL = /[,\s]+(?:usa|u\.s\.a\.?|us|u\.s\.?|united states(?: of america)?)$/i;
const ZIP_TAIL = /[,\s]+\d{5}(?:-\d{4})?$/;
const ZIP_ONLY = /^\d{5}(?:-\d{4})?$/;
const SPELLED_NUMBER = /^(?:one|two|three|four|five|six|seven|eight|nine|ten)\b/i;

const collapse = (text: string | null | undefined) => (text ?? "").trim().replace(/\s+/g, " ");
/** For comparing two pieces of an address: case, spacing and a closing full stop do not matter. */
const squash = (text: string | null | undefined) => collapse(text).toLowerCase().replace(/[.\s]+$/, "");

/** "12 Sample Street, Tampa, FL" → ["12 Sample Street", "Tampa, FL"]: the street part and the rest. */
function cut(line: string): [string, string] {
  const at = line.indexOf(",");
  return at < 0 ? [collapse(line), ""] : [collapse(line.slice(0, at)), collapse(line.slice(at + 1))];
}

/**
 * Whether an address is on file with no house number: no digit anywhere but
 * its ZIP code, as in "Sample Street, Tampa, FL 33602".
 *
 * Deliberately slow to say so. A line with any other digit ("5th Avenue",
 * "Route 9", "Lot 4") or a spelled-out number ("One Sample Plaza") is taken to
 * have one, so the mark this drives is rarely wrong when it does show.
 */
export function lacksHouseNumber(line: string | null | undefined): boolean {
  const rest = collapse(line).replace(COUNTRY_TAIL, "").replace(ZIP_TAIL, "").trim();
  if (!rest) return false;
  return !/\d/.test(rest) && !SPELLED_NUMBER.test(rest);
}

/** The state a piece of text ends with, and what comes before it. */
function stateAtEnd(text: string): { state: string; before: string } | null {
  const lower = text.toLowerCase();
  const code = /^(?:(.*\S)\s+)?([A-Za-z]{2})$/.exec(text);
  if (code && STATE_CODES.has(code[2].toUpperCase())) return { state: code[2].toUpperCase(), before: collapse(code[1]) };
  for (const { name, code: stateCode } of STATE_NAMES) {
    if (lower === name) return { state: stateCode, before: "" };
    if (lower.endsWith(` ${name}`)) return { state: stateCode, before: collapse(text.slice(0, text.length - name.length)) };
  }
  return null;
}

/**
 * A typed line split into street, city, state and ZIP, where the split is
 * certain: "12 Sample Street, Tampa, FL 33602" and "12 Sample Street, Tampa FL".
 *
 * Certain means commas mark the parts and the last one names a city and a US
 * state. Any other line is kept whole as the street, so a form that stores the
 * parts loses nothing that was typed; the person sees it in the split fields.
 */
export function partsFromTypedLine(line: string): Split {
  const whole = collapse(line);
  const kept: Split = { street: whole || null, city: null, state: null, zip: null };
  const segments = whole.replace(COUNTRY_TAIL, "").split(",").map(collapse).filter(Boolean);
  if (segments.length < 2) return kept;

  let zip: string | null = null;
  let last = segments.pop() as string;
  if (ZIP_ONLY.test(last) && segments.length >= 2) {
    zip = last; // "…, Tampa, FL, 33602"
    last = segments.pop() as string;
  } else {
    const withZip = /^(.*\S)\s+(\d{5}(?:-\d{4})?)$/.exec(last);
    if (withZip) {
      zip = withZip[2];
      last = withZip[1];
    }
  }
  const found = stateAtEnd(last);
  if (!found) return kept;
  // "Tampa FL" carries its own city; after a bare "FL" the city is the part
  // before it. A state with no city in front is not certain enough to split on
  // ("Sample Street, Washington" is as likely the city), so that line stays whole.
  const city = found.before || (segments.length >= 2 ? (segments.pop() as string) : null);
  const street = segments.join(" ");
  if (!city || !street) return kept;
  return { street, city, state: found.state, zip };
}

/** "12 Sample Street" and "Sample St." name the same street when the words after the number agree. */
function sameStreetName(a: string, b: string): boolean {
  // A house number is "12", "12a", "100-12" or "12 1/2"; "5th" in "5th Avenue" is the street's name.
  const name = (text: string) => squash(text).replace(/^\d{1,6}(?:-\d{1,5})?[a-z]?\s+(?:\d\/\d\s+)?/, "").replace(/[.,]/g, "");
  return name(a) !== "" && name(a) === name(b);
}

/**
 * The address after its street part was changed in the box, usually a house
 * number added in front: the city, state and ZIP stay as they were.
 *
 * `current` is the line the box showed before the change. Null when what is
 * typed is not that address with a different street part (the rest of the
 * line changed too, or the line does not begin with the street): it is then a
 * new address and the caller reads it as one. The lookup's map position is
 * kept only while the street is still the same street.
 */
export function streetEdit(parts: AddressParts, current: string, typed: string): AddressParts | null {
  const street = collapse(parts.street);
  const [head, tail] = cut(typed);
  const [currentHead, currentTail] = cut(current);
  if (!street || !head || !currentTail || squash(tail) !== squash(currentTail)) return null;
  if (!squash(currentHead).startsWith(squash(street))) return null;

  const unit = collapse(parts.line2);
  const keepsUnit = Boolean(unit) && head.length > unit.length && squash(head).endsWith(` ${squash(unit)}`);
  const nextStreet = keepsUnit ? head.slice(0, head.length - unit.length).replace(/[\s,]+$/, "") : head;
  const moved = !sameStreetName(street, nextStreet);
  return {
    ...parts,
    street: nextStreet,
    line2: keepsUnit ? unit : null,
    full: typed.trim(),
    ...(moved ? { latitude: null, longitude: null, provider: "manual" as const, provider_place: null } : {}),
  };
}
