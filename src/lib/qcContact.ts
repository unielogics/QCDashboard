export const QC_SUPPORT_EMAIL = "support@qualifiedcommercial.com";

// This is a denylist, never a default. Keep the source records intact and
// check the number again at contact, preview and new-document boundaries.
const retiredLine = /^(?:(?:00|011)?1)?8623841951$/;
const retiredReference = /\bQC\s*(?:[\u2022*]|(?:(?:business\s+)?(?:phone|line)\s+)?ending in)\s*1951\b/i;

function decoded(value: string) {
  try {
    return decodeURIComponent(value).normalize("NFKC");
  } catch {
    // A stray percent sign in a note must not throw or hide an encoded dial prefix.
    return value.replace(/%2b/gi, "+").normalize("NFKC");
  }
}

export function isRetiredLine(value: string | null | undefined) {
  if (!value) return false;
  const normalized = decoded(value);
  const targets = [normalized, ...Array.from(normalized.matchAll(/[?&]phone=([^&#]*)/gi), match => match[1])];
  return retiredReference.test(normalized) || targets.some(target => {
    const number = target.split(/[?,;#&]|(?:ext(?:ension)?\.?|x)\s*\d/i, 1)[0];
    return retiredLine.test(number.replace(/\D/g, ""));
  });
}

export function contactPhone(value: string | null | undefined) {
  return isRetiredLine(value) ? "" : value?.trim() ?? "";
}

// Drafts and guidance can predate the new contact policy. Never rewrite a
// saved script, its STOP instructions or the activity history in place.
export function mentionsRetiredLine(text: string | null | undefined) {
  if (!text) return false;
  const normalized = decoded(text);
  const numbers = normalized.match(/\d[\d\s().\u2010-\u2015-]*\d/g) ?? [];
  return retiredReference.test(normalized) || numbers.some(isRetiredLine);
}
