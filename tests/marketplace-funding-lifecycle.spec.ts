import { expect, test, type Page } from "@playwright/test";
import { createRequire } from "node:module";
import path from "node:path";

const origin = "https://marketplace-funding.test";
let script: string, css: string;

test.beforeAll(async () => {
  const root = process.cwd(), resolve = createRequire(path.join(root, "package.json"));
  const esbuild = createRequire(createRequire(resolve.resolve("vitest/package.json")).resolve("vite/package.json"))("esbuild");
  const result = await esbuild.build({
    stdin: { resolveDir: root, loader: "tsx", contents: `
      import React from'react';import{createRoot}from'react-dom/client';import{QueryClient,QueryClientProvider}from'@tanstack/react-query';
      import Listings from'@/app/admin/marketplace/page';import'@/app/globals.css';import'@/app/app-extras.css';
      const client=new QueryClient({defaultOptions:{queries:{retry:false}}});client.setQueryData(['cp-listing','initial'],{status:'open'});window.fixtureClient=client;
      createRoot(document.getElementById('root')).render(<QueryClientProvider client={client}><Listings/></QueryClientProvider>);` },
    bundle: true, write: false, outdir: "fixture", format: "iife", platform: "browser", jsx: "automatic",
    alias: { "@": path.join(root, "src") }, external: ["/images/*", "/fonts/*", "/icons/*"],
    define: { "process.env": "{}", "process.env.NODE_ENV": '"production"', "process.env.NEXT_PUBLIC_API_URL": JSON.stringify(origin) },
    plugins: [{ name: "marketplace-staff", setup(build: { onResolve: Function; onLoad: Function }) {
      build.onResolve({ filter: /^next\/link$/ }, () => ({ path: "link", namespace: "fixture" }));
      build.onResolve({ filter: /^next\/navigation$/ }, () => ({ path: "router", namespace: "fixture" }));
      build.onResolve({ filter: /^@\/hooks\/useApi$/ }, () => ({ path: "api", namespace: "fixture" }));
      build.onLoad({ filter: /.*/, namespace: "fixture" }, (args: { path: string }) => ({ resolveDir: root, loader: "tsx", contents: args.path === "router" ? "export const useRouter=()=>({push:()=>{}})" : args.path === "link" ? "export default function Link({href,children,...props}){return <a href={href} {...props}>{children}</a>}" : `
        import{api}from'@/lib/api';export const useAuthedApi=()=>((p,o)=>api(p,{...o,retryDelaysMs:[],authToken:'staff'}));
        export const useCurrentUser=()=>({data:{id:'staff',role:location.search.includes('underwriter')?'loan_exec':'super_admin'},authScope:'staff',authReady:true});` }));
    } }],
  });
  script = result.outputFiles.find((file: { path: string }) => file.path.endsWith(".js")).text;
  css = result.outputFiles.find((file: { path: string }) => file.path.endsWith(".css")).text;
});

async function setup(page: Page, failFirst = false) {
  const writes: { path: string; body: string | null }[] = [];
  const errors: string[] = [];
  let synced = false, reads = 0;
  page.on("pageerror", error => errors.push(error.message));
  await page.route(origin + "/**", async route => {
    const request = route.request(), p = new URL(request.url()).pathname;
    if (p === "/fixture.js") return route.fulfill({ contentType: "text/javascript", body: script });
    if (p === "/fixture.css") return route.fulfill({ contentType: "text/css", body: css });
    if (p === "/admin/marketplace") return route.fulfill({ contentType: "text/html", body: '<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/fixture.css"></head><body><main style="padding:16px"><div id="root"></div></main><script src="/fixture.js"></script></body></html>' });
    if (p === "/api/v1/capital/admin/listings/reconcile-funding") {
      expect(request.method()).toBe("POST");
      writes.push({ path: p, body: request.postData() });
      if (failFirst && writes.length === 1) return route.fulfill({ status: 503, json: { detail: "Funding synchronization is temporarily unavailable." } });
      synced = true;
      return route.fulfill({ json: { updated: 1, review_required: 2 } });
    }
    if (p === "/api/v1/capital/admin/listings") {
      reads++;
      const common = { vertical: "business", program_label: "Term loan", note_rate_pct: "8", term_months: 12, offered_amount: "100000", committed_amount: "100000", pct_committed: 100, published_at: "2026-11-01", funded_at: null, products: [] };
      return route.fulfill({ json: [
        { ...common, id: "initial", ref: "QC-001", name: "Initial loan offer", status: synced ? "funded" : "open", servicing_facility_id: synced ? "facility-a" : null },
        { ...common, id: "resale", ref: "QC-002", name: "Funded loan resale", status: "draft", offering_type: "resale", servicing_facility_id: "facility-a" },
        { ...common, id: "review", ref: "QC-003", name: "Funding match review", status: "open", funding_review_required: true },
        { ...common, id: "legacy-review", ref: "QC-004", name: "Legacy funding review", status: "open", source_snapshot: { funding_lifecycle: { state: "review_required" } } },
      ] });
    }
    throw new Error("Unexpected request " + p);
  });
  return { writes, errors, get reads() { return reads; } };
}

test("funding sync refreshes listing status while keeping the separate resale draft", async ({ page }, info) => {
  const fixture = await setup(page);
  await page.goto(origin + "/admin/marketplace");
  await page.getByRole("group", { name: "Filter by status" }).getByRole("button", { name: /^All/ }).click();
  const initial = page.getByRole("row").filter({ hasText: "Initial loan offer" });
  const resale = page.getByRole("row").filter({ hasText: "Funded loan resale" });
  await expect(initial.getByText("Initial funding", { exact: true })).toBeVisible();
  await expect(resale.getByText("Resale", { exact: true })).toBeVisible();
  expect(fixture.writes).toHaveLength(0);
  await page.getByRole("button", { name: "Sync funding status", exact: true }).click();
  await expect(page.getByRole("status")).toContainText("1 listing updated. 2 listings need manual funding review.");
  await expect(initial.getByText("funded", { exact: true })).toBeVisible();
  await expect(initial.getByText("Initial funding", { exact: true })).toBeVisible();
  await expect(resale.getByText("draft", { exact: true })).toBeVisible();
  expect(fixture.writes).toEqual([{ path: "/api/v1/capital/admin/listings/reconcile-funding", body: null }]);
  expect(fixture.reads).toBeGreaterThanOrEqual(2);
  expect(await page.evaluate(() => (window as unknown as { fixtureClient: { getQueryState: (key: string[]) => { isInvalidated: boolean } } }).fixtureClient.getQueryState(["cp-listing", "initial"]).isInvalidated)).toBeTruthy();
  expect(fixture.errors).toEqual([]);
  await expect(page.getByRole("button", { name: "Sync funding status", exact: true })).toBeInViewport();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBeTruthy();
  await page.screenshot({ path: info.outputPath("marketplace-funding-types.png"), fullPage: true });
});

test("funding sync errors remain visible and the manual action can be retried", async ({ page }) => {
  const fixture = await setup(page, true);
  await page.goto(origin + "/admin/marketplace");
  await page.getByRole("button", { name: "Sync funding status", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("Funding synchronization is temporarily unavailable.");
  await page.getByRole("button", { name: "Sync funding status", exact: true }).click();
  await expect(page.getByRole("status")).toContainText("1 listing updated.");
  expect(fixture.writes).toHaveLength(2);
  expect(fixture.errors).toEqual([]);
});

test("underwriters cannot run marketplace funding synchronization", async ({ page }) => {
  const fixture = await setup(page);
  await page.goto(origin + "/admin/marketplace?underwriter=1");
  await expect(page.getByRole("heading", { name: "Super-admin only" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Sync funding status", exact: true })).toHaveCount(0);
  expect(fixture.reads).toBe(0);
  expect(fixture.writes).toHaveLength(0);
});

test("Live excludes funding-review rows while their recorded Open status remains reviewable", async ({ page }) => {
  const fixture = await setup(page);
  await page.goto(origin + "/admin/marketplace");
  const filters = page.getByRole("group", { name: "Filter by status" });
  await expect(filters.getByRole("button", { name: "Live 1", exact: true })).toBeVisible();
  await expect(page.getByRole("row").filter({ hasText: "Funding match review" })).toHaveCount(0);
  await expect(page.getByRole("row").filter({ hasText: "Legacy funding review" })).toHaveCount(0);
  await filters.getByRole("button", { name: "Funding review 2", exact: true }).click();
  const rows = page.getByRole("row").filter({ hasText: "Funding review required" });
  await expect(rows).toHaveCount(2);
  await expect(rows.first().getByText("open", { exact: true })).toBeVisible();
  await expect(rows.last().getByText("open", { exact: true })).toBeVisible();
  expect(fixture.writes).toHaveLength(0);
});
