import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";

const origin = "https://app.qualifiedcommercial.com";
const signIn = new URL("/sign-in", origin);
const selectors = [".uw-client-decision", ".uw-decision-heading", ".uw-delivery-disclosure", ".terms-schedule-download", ".terms-schedule-archive", ".client-terms-content", ".client-terms-footer"];

async function verifyRelease() {
  const response = await fetch(signIn, { signal: AbortSignal.timeout(15_000) });
  assert.equal(response.status, 200, "The public sign-in page is unavailable");
  assert.equal(new URL(response.url).origin, origin, "Unexpected sign-in redirect");
  const html = await response.text();
  const stylesheets = new Set();
  for (const [tag] of html.matchAll(/<link\b[^>]*>/gi)) {
    if (!/\brel=["']stylesheet["']/i.test(tag)) continue;
    const href = tag.match(/\bhref=["']([^"']+)["']/i)?.[1];
    if (!href) continue;
    const url = new URL(href.replaceAll("&amp;", "&"), origin);
    if (url.origin === origin && url.pathname.startsWith("/_next/static/css/")) stylesheets.add(url.href);
  }
  assert.ok(stylesheets.size, "No dashboard stylesheets found");
  const results = await Promise.all([...stylesheets].map(async url => {
    const asset = await fetch(url, { signal: AbortSignal.timeout(15_000), redirect: "error" });
    assert.equal(asset.status, 200, "A dashboard stylesheet is unavailable");
    return asset.text();
  }));
  assert.ok(results.some(css => selectors.every(selector => css.includes(selector))), "Awaiting the updated client terms and financing schedules");
}

for (let attempt = 1; ; attempt++) {
  try {
    await verifyRelease();
    console.log("Verified the updated underwriting styles served by the public dashboard.");
    break;
  } catch (error) {
    if (attempt >= 30) throw error;
    console.log(error.message);
    await delay(30_000);
  }
}
