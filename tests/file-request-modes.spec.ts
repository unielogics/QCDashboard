import { expect, test, type Page } from "@playwright/test";
import { createRequire } from "node:module";
import { mkdtemp, readFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type { FileRequestItem } from "../src/lib/fileRequestsApi";
import { syntheticFileRequest } from "./fixtures/fileRequestReceipts";

const ORIGIN = "https://file-request-modes.test", PROFILE = "96000000-0000-4000-8000-000000000001";
let script: Buffer, css: Buffer;
test.beforeAll(async () => {
  const root = process.cwd(), require = createRequire(path.join(root, "package.json"));
  const esbuild = createRequire(createRequire(require.resolve("vitest/package.json")).resolve("vite/package.json"))("esbuild");
  const directory = await mkdtemp(path.join(os.tmpdir(), "qc-file-request-modes-"));
  await esbuild.build({
    stdin: { resolveDir: root, loader: "tsx", contents: `import React from'react';import{createRoot}from'react-dom/client';import{RequestFilesDialog}from'@/components/application/RequestFilesDialog';import{RoomCollectionTasks}from'@/components/room/RoomCollectionTasks';import'@/app/globals.css';import'@/app/app-extras.css';const params=new URLSearchParams(location.search),kind=params.get('kind'),mode=params.get('mode');const prefill=kind?{document_type:kind,name:'Current financial results',quantity:1,unit:'files',subject:'Example Studio',period:'current',instructions:'Complete the online form.',...(mode?{collection_mode:mode}:{})}:undefined;createRoot(document.getElementById('root')).render(params.has('room')?<RoomCollectionTasks token='room-token' passcode='123456'/>:<RequestFilesDialog profileId='${PROFILE}' open onClose={()=>{}} prefill={prefill}/>);` },
    outfile: path.join(directory, "app.js"), bundle: true, format: "iife", platform: "browser", jsx: "automatic", nodePaths: [path.join(root, "node_modules")], alias: { "@": path.join(root, "src") },
    define: { "process.env": "{}", "process.env.NODE_ENV": '"development"', "process.env.NEXT_PUBLIC_API_URL": JSON.stringify(ORIGIN) }, loader: { ".module.css": "local-css" }, logLevel: "silent",
    plugins: [{ name: "staff-auth", setup(build: { onResolve: (options: { filter: RegExp }, callback: (args: { path: string }) => unknown) => void; onLoad: (options: { filter: RegExp; namespace: string }, callback: () => unknown) => void }) {
      build.onResolve({ filter: /^@\/hooks\/useApi$/ }, args => ({ path: args.path, namespace: "staff-auth" }));
      build.onLoad({ filter: /.*/, namespace: "staff-auth" }, () => ({ loader: "js", resolveDir: root, contents: `const call=async(path,options={})=>{const response=await fetch('${ORIGIN}/api/v1'+path,{...options,headers:{'Content-Type':'application/json',Authorization:'Bearer synthetic-staff-token'}});const data=await response.json();if(!response.ok)throw Error(data.detail||'Synthetic failure');return data};export const useAuthedApi=()=>call;` }));
    } }],
  });
  [script, css] = await Promise.all([readFile(path.join(directory, "app.js")), readFile(path.join(directory, "app.css"))]);
});

type Create = { request_id: string; items: FileRequestItem[]; notify: boolean };
async function fixture(page: Page, query = "", options: { failFirst?: boolean } = {}) {
  const creates: Create[] = [], errors: string[] = [], formCalls: Array<{ path: string; body: unknown }> = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.route(`${ORIGIN}/**`, async route => {
    const request = route.request(), pathname = new URL(request.url()).pathname;
    if (pathname === `/api/v1/application-profiles/${PROFILE}/file-requests`) {
      expect(request.headers().authorization).toBe("Bearer synthetic-staff-token");
      if (request.method() === "GET") return route.fulfill({ json: { requests: [] } });
      const payload = request.postDataJSON() as Create; creates.push(payload);
      // Every write is intercepted locally. No notification or real email is sent.
      expect(payload.notify).toBe(false);
      if (options.failFirst && creates.length === 1) return route.fulfill({ status: 500, json: { detail: "Synthetic save failure" } });
      return route.fulfill({ json: { requests: [syntheticFileRequest(payload.request_id, payload.items, null)] } });
    }
    if (pathname === "/api/v1/application-rooms/room-token/collection-tasks") {
      expect(request.postDataJSON()).toEqual({ passcode: "123456" });
      return route.fulfill({ json: { tasks: [{ id: "re-task", label: "Real estate schedule", description: "Complete the requested property schedule", action_type: "complete_form", status: "requested", assignee: "borrower", state_reason: null, config: { form_kind: "real_estate_schedule", requirement_kind: "form" } }] } });
    }
    if (pathname === "/api/v1/application-rooms/room-token/collection-tasks/re-task/form-link") {
      formCalls.push({ path: pathname, body: request.postDataJSON() });
      return route.fulfill({ json: { url: `${ORIGIN}/forms/real_estate_schedule/synthetic-token` } });
    }
    if (pathname === "/forms/real_estate_schedule/synthetic-token") return route.fulfill({ contentType: "text/html", body: "<h1>Secure property schedule</h1>" });
    if (pathname === "/app.js") return route.fulfill({ contentType: "text/javascript", body: script });
    if (pathname === "/app.css") return route.fulfill({ contentType: "text/css", body: css });
    return route.fulfill({ contentType: "text/html", body: '<html><head><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="/app.css"></head><body><div id="root"></div><script src="/app.js"></script></body></html>' });
  });
  await page.goto(`${ORIGIN}/${query}`);
  const dialog = page.getByRole("dialog", { name: "Request files", exact: true });
  if (!query.includes("room")) { await expect(dialog).toBeVisible(); await dialog.getByRole("checkbox", { name: "Email the client one message with every requested item" }).uncheck(); }
  return { creates, errors, formCalls, dialog };
}

test("explicit online P&L prefill stays a form and preserves identity after failure", async ({ page }, info) => {
  const state = await fixture(page, "?kind=p_and_l&mode=form", { failFirst: true });
  await expect(state.dialog.getByLabel("Document 1 type", { exact: true })).toHaveValue("profit_and_loss");
  await expect(state.dialog.getByLabel("Document 1 client response", { exact: true })).toHaveValue("form");
  await expect(state.dialog.getByText("Online form 1", { exact: true })).toBeVisible();
  await expect(state.dialog.getByLabel("Document 1 quantity", { exact: true })).toHaveCount(0);
  await expect(state.dialog.getByText("An uploaded PDF is not required.", { exact: false })).toBeVisible();
  await state.dialog.getByRole("button", { name: "Save request", exact: true }).click();
  await expect(state.dialog).toContainText("Synthetic save failure");
  await state.dialog.getByRole("button", { name: "Save request", exact: true }).click();
  await expect(state.dialog).toContainText("Requests saved in the client’s secure room.");
  expect(state.creates).toHaveLength(2); expect(state.creates[1]).toEqual(state.creates[0]);
  expect(state.creates[0].items[0]).toMatchObject({ document_type: "p_and_l", collection_mode: "form", quantity: 1, unit: "files" });
  expect(state.errors).toEqual([]);
  await page.screenshot({ path: info.outputPath("online-form-request.png"), animations: "disabled" });
});

test("online choice fixes one form and unsupported bank type restores document quantities", async ({ page }) => {
  const state = await fixture(page);
  await state.dialog.getByLabel("Document 1 type", { exact: true }).selectOption("profit_and_loss");
  await state.dialog.getByLabel("Document 1 quantity", { exact: true }).fill("3");
  await state.dialog.getByLabel("Document 1 client response", { exact: true }).selectOption("form");
  await expect(state.dialog.getByLabel("Document 1 quantity", { exact: true })).toHaveCount(0);
  await state.dialog.getByLabel("Document 1 type", { exact: true }).selectOption("bank_statement");
  await expect(state.dialog.getByLabel("Document 1 client response", { exact: true })).toHaveCount(0);
  await expect(state.dialog.getByLabel("Document 1 quantity", { exact: true })).toHaveValue("6");
  await expect(state.dialog.getByLabel("Document 1 unit", { exact: true })).toHaveValue("months");
  await state.dialog.getByRole("button", { name: "Save request", exact: true }).click();
  await expect.poll(() => state.creates.length).toBe(1);
  expect(state.creates[0].items[0]).toMatchObject({ document_type: "bank_statement", quantity: 6, unit: "months" });
  expect(state.creates[0].items[0]).not.toHaveProperty("collection_mode");
  expect(state.errors).toEqual([]);
});

test("omitted legacy operating mode is retained while explicit document is respected", async ({ page }) => {
  const state = await fixture(page, "?kind=operating_plan");
  await expect(state.dialog.getByLabel("Document 1 client response", { exact: true })).toHaveValue("form");
  await state.dialog.getByRole("button", { name: "Save request", exact: true }).click();
  await expect.poll(() => state.creates.length).toBe(1);
  expect(state.creates[0].items[0]).not.toHaveProperty("collection_mode");
  await page.reload();
  await state.dialog.getByRole("checkbox", { name: "Email the client one message with every requested item" }).uncheck();
  await state.dialog.getByLabel("Document 1 client response", { exact: true }).selectOption("document");
  await expect(state.dialog.getByLabel("Document 1 quantity", { exact: true })).toBeVisible();
  await state.dialog.getByRole("button", { name: "Save request", exact: true }).click();
  await expect.poll(() => state.creates.length).toBe(2);
  expect(state.creates[1].items[0].collection_mode).toBe("document");
});

test("PFS stays in the document flow with private owner sharing explained", async ({ page }) => {
  const state = await fixture(page, "?kind=personal_financial_statement");
  await expect(state.dialog.getByLabel("Document 1 type", { exact: true })).toHaveValue("pfs");
  await expect(state.dialog.getByLabel("Document 1 client response", { exact: true })).toHaveCount(0);
  await expect(state.dialog).toContainText("owner-specific share action");
  await expect(state.dialog.getByLabel("Document 1 quantity", { exact: true })).toBeVisible();
  await state.dialog.getByRole("button", { name: "Save request", exact: true }).click();
  await expect.poll(() => state.creates.length).toBe(1);
  expect(state.creates[0].items[0]).not.toHaveProperty("collection_mode");
  expect(state.errors).toEqual([]);
});

test("real-estate client task opens its exact online form with room passcode", async ({ page }) => {
  const state = await fixture(page, "?room");
  await page.getByRole("button", { name: "Complete form online", exact: true }).click();
  await expect(page).toHaveURL(`${ORIGIN}/forms/real_estate_schedule/synthetic-token`);
  await expect(page.getByRole("heading", { name: "Secure property schedule" })).toBeVisible();
  expect(state.formCalls).toEqual([{ path: "/api/v1/application-rooms/room-token/collection-tasks/re-task/form-link", body: { passcode: "123456" } }]);
  expect(state.creates).toEqual([]); expect(state.errors).toEqual([]);
});
