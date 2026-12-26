import { expect, test } from "@playwright/test";
import { createRequire } from "node:module";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

const origin = "https://history.example.test";
let script: Buffer, css: Buffer;
test.beforeAll(async () => {
  const root = process.cwd();
  const require = createRequire(path.join(root, "package.json"));
  const esbuild = createRequire(createRequire(require.resolve("vitest/package.json")).resolve("vite/package.json"))("esbuild");
  const directory = await mkdtemp(path.join(os.tmpdir(), "qc-message-history-"));
  const hooks = path.join(directory, "api.ts");
  await writeFile(hooks, `
    const row = {id:"demo",to:"owner@example.test",status:"delivered",channel:"email",context:"pipeline_follow_up",
      subject:"Your file",occurred_at:"2026-12-25T14:00:00Z",attachments:[],cc:[],caused_by:[],has_body:true,
      secrets_masked:true,body_text:"Archived plain text",body_html:location.search ? null :
        '<h1>Archived design</h1><a href="https://tracker.example.test/open">Open</a>' +
        '<img src="https://api.qualifiedcommercial.com/api/v1/public/mail-assets/v1/qc.png" width="42" alt="QC">' +
        '<img src="https://tracker.example.test/id"><iframe src="https://tracker.example.test/other"></iframe>'};
    export const useCurrentUser = () => ({data:{role:"super_admin",id:"operator"}});
    export const useCommsMessages = () => ({data:{rows:[row],total:1}});
    export const useCommsActivity = () => ({data:undefined});
    export const useCommsMessage = id => ({data:id ? row : undefined});
  `);
  await esbuild.build({
    stdin: { resolveDir: root, loader: "tsx", contents: `
      import {createRoot} from 'react-dom/client';
      import '@/app/globals.css';
      import '@/app/app-extras.css';
      import Page from '@/app/admin/communications/page';
      createRoot(document.getElementById('root')).render(<Page />);
    ` },
    outfile: path.join(directory, "app.js"), bundle: true, platform: "browser", jsx: "automatic",
    alias: { "@/hooks/useApi": hooks, "@": path.join(root, "src") },
    loader: { ".module.css": "local-css" }, define: { "process.env.NODE_ENV": '"production"' },
  });
  [script, css] = await Promise.all([readFile(path.join(directory, "app.js")), readFile(path.join(directory, "app.css"))]);
});

test("history preserves redaction and safely previews the saved HTML or legacy plain text", async ({page}) => {
  const unexpected: string[] = [];
  await page.route("**/*", async route => {
    const url = new URL(route.request().url());
    if (url.origin === origin) {
      if (url.pathname === "/app.js") return route.fulfill({contentType:"application/javascript", body:script});
      if (url.pathname === "/app.css") return route.fulfill({contentType:"text/css", body:css});
      if (url.pathname === "/") return route.fulfill({contentType:"text/html", body:'<meta name="viewport" content="width=device-width"><link rel="stylesheet" href="/app.css"><div id="root"></div><script src="/app.js"></script>'});
    }
    unexpected.push(url.href);
    return route.abort();
  });
  for (const legacy of [false,true]) {
    await page.goto(origin + (legacy ? "/?legacy" : "/"));
    await page.getByRole("button", {name:"Open message to owner@example.test"}).click();
    const drawer = page.getByRole("dialog");
    await expect(drawer.getByText(/one-time link or code removed/)).toBeVisible();
    if (legacy) {
      await expect(drawer.locator("iframe")).toHaveCount(0);
      await expect(drawer.getByRole("button", {name:"View design"})).toHaveCount(0);
    } else {
      const frame = drawer.frameLocator('iframe[title="Message body"]');
      await expect(frame.getByRole("heading", {name:"Archived design"})).toBeVisible();
      await expect(frame.getByAltText("QC")).toHaveAttribute("src", /^data:image\/png;base64,/);
      await expect(frame.locator("img")).toHaveCount(1);
      await expect(frame.locator("a[href],iframe")).toHaveCount(0);
      await expect(drawer.locator("iframe")).toHaveAttribute("sandbox", "");
      await drawer.getByRole("button", {name:"Text",exact:true}).click();
    }
    await expect(drawer.getByText("Archived plain text")).toBeVisible();
  }
  expect(unexpected).toEqual([]);
});
