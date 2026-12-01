/**
 * Where an alert leads, as a path inside this app.
 *
 * Most alerts carry a path ("/files/…"). An alert from a file's timeline
 * carries the app's full address, because the same link goes into emails.
 * That is followed when the address is this app's own and refused when it is
 * anyone else's. Anything else has no destination: another site, a
 * scheme-relative "//host", a backslash that a browser reads as a slash, a
 * script address, or nothing at all.
 */
export function alertPath(link: string | null | undefined, origin: string): string | null {
  if (!link || !(link.startsWith("/") || /^https?:\/\//i.test(link))) return null;
  let url: URL;
  try {
    url = new URL(link, origin);
  } catch {
    return null;
  }
  if (url.origin !== origin) return null;
  return `${url.pathname}${url.search}${url.hash}`;
}
