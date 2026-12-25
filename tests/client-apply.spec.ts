import { expect, test, type Page } from "@playwright/test";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import path from "node:path";

// Exercise the real application, disclosure, business fields, PIN and HTTP
// serializer. Stand in only for the session, Next navigation and the API.
const origin = "https://client.test";
const apiHost = "https://api.client.test";
const fileId = "b0d91747-ff93-4be1-a184-d6af80079bc3";
const previousId = "85db0066-b6a1-466a-a95e-710bbf239a4b";
type Variant = "main_street" | "dealer" | "real_estate";
let script: string, css: string;

test.beforeAll(async () => {
  const root = process.cwd(), require = createRequire(path.join(root, "package.json"));
  const esbuild = createRequire(createRequire(require.resolve("vitest/package.json")).resolve("vite/package.json"))("esbuild");
  const mocks: Record<string, string> = {
    "next/navigation": "export const useRouter=()=>({replace:url=>history.replaceState(null,'',url)});",
    "next/link": "export default props=><a {...props}/>;",
    "@/hooks/useApi": "import {api} from '@/lib/api';export const useAuthedApi=()=>api;export const useCurrentUser=()=>({data:window.client,authScope:window.client.id});",
  };
  const result = await esbuild.build({
    stdin: { resolveDir: root, loader: "tsx", contents: `
      import {createRoot} from "react-dom/client";
      import ClientApplyPage from "@/app/client/apply/page";
      const root=createRoot(document.getElementById("root"));
      window.switchClient=details=>{
        window.client={id:"first",role:"client",account_status:"active",can_access_funding:true,
          name:"Alex Sample", phone:"4045550199",email:"test@example.com",...details};
        root.render(<ClientApplyPage/>);
      };
      window.switchClient({});
    ` },
    write: false, bundle: true, format: "iife", jsx: "automatic", platform: "browser", outdir: "fixture",
    define: { "process.env.NODE_ENV": '"production"', "process.env.NEXT_PUBLIC_API_URL": JSON.stringify(apiHost), "process.env": "{}" },
    plugins: [{ name: "fixture", setup(build: {
      onResolve: (options: unknown, callback: (args: {path: string}) => unknown) => void;
      onLoad: (options: unknown, callback: (args: {path: string}) => unknown) => void;
    }) {
      build.onResolve({ filter: /.*/ }, ({ path: name }) => mocks[name] ? { path: name, namespace: "test" } : undefined);
      build.onLoad({ filter: /.*/, namespace: "test" }, ({ path: name }) => ({ contents: mocks[name], loader: "tsx", resolveDir: root }));
      build.onLoad({ filter: /\.module\.css$/ }, ({ path }) => ({ contents: readFileSync(path, "utf8"), loader: "local-css" }));
    } }],
  });
  const files: Array<{path: string; text: string}> = result.outputFiles;
  script = files.find(file => file.path.endsWith(".js"))!.text;
  css = ["globals", "app-extras"].map(file => readFileSync(path.join(root, "src/app", file + ".css"), "utf8")).join("\n") +
    files.find(file => file.path.endsWith(".css"))!.text;
});

async function open(page: Page, statuses: number[] = [201], disclosureAvailable = true) {
  const posts: Array<Record<string, unknown>> = [];
  await page.route(origin + "/**", route => route.fulfill(route.request().url().endsWith("/bundle.css")
    ? { contentType: "text/css; charset=utf-8", body: css }
    : route.request().url().endsWith("/bundle.js")
    ? { contentType: "application/javascript", body: script }
    : { contentType: "text/html", body: `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/bundle.css"></head>
      <body><main id="root" class="content"></main><script src="/bundle.js"></script></body></html>` }));
  await page.route(apiHost + "/**", async route => {
    const req = route.request();
    const headers = { "access-control-allow-origin": origin, "access-control-allow-headers": "*" };
    if (req.method() === "OPTIONS") return route.fulfill({ status:204, headers });
    if (req.url().endsWith("/public/sms-disclosure")) return disclosureAvailable
      ? route.fulfill({ headers, json: { transactional:"Test disclosure", marketing:"Test marketing" } })
      : route.fulfill({ headers, status: 404, json: {} });
    expect(req.url()).toBe(apiHost + "/api/v1/buckets/client/intakes/start");
    expect(req.method()).toBe("POST");
    posts.push(req.postDataJSON());
    const status = statuses.shift() ?? 500;
    const json = status === 409 ? { detail: { message: "Existing application", intake_id: previousId } } : { intake_id:fileId, created:true };
    await route.fulfill({ status, headers, json });
  });
  await page.goto(origin + "/client/apply");
  await expect(page.getByRole("heading",{ name:"New application" })).toBeVisible();
  await expect(page.getByRole("link",{ name:"Cancel" })).toHaveAttribute("href","/client/dealer-intakes");
  return posts;
}

async function fits(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
}

async function complete(page: Page, variant: Variant, chooseTexts = true) {
  await fits(page);
  await page.locator('input[value="' + variant + '"]').check();
  await expect(page.getByLabel("Full name")).toHaveValue("Alex Sample");
  await expect(page.getByLabel("Mobile phone")).toHaveValue("4045550199");
  await page.getByLabel("Mobile phone").fill("4045550167");
  await page.getByLabel("Requested amount").fill("$75,000");
  if (variant === "main_street") {
    const purpose = page.getByLabel("Funding need");
    expect(await purpose.locator("option").evaluateAll(options => options.map(option => option.getAttribute("value")))).toEqual(
      ["", "working_capital", "merchant_cash_advance", "equipment", "refinance_debt", "not_sure"],
    );
    await purpose.selectOption("working_capital");
  }
  await page.getByRole("button",{ name:"Continue" }).click();
  await fits(page);
  if (variant === "real_estate") {
    await expect(page.getByLabel("Business phone")).toHaveCount(0);
    await page.getByLabel("Investor name").fill("Test Investor");
    await page.getByLabel("Transaction type").selectOption("Purchase");
    await page.getByLabel("Property address").fill("8 Example Ave, Atlanta GA 30303");
  } else {
    await page.getByLabel("Legal business name").fill("Sample Company");
    await page.getByLabel("Business phone").fill("4045550199");
    await page.getByLabel("Number of employees").fill("0");
    await page.getByLabel("Business street address").fill("1 Example Ave");
    await page.getByLabel("City").fill("Atlanta");
    await page.getByLabel("State").selectOption("GA");
    await page.getByLabel("ZIP code").fill("30303");
    await page.getByLabel("Business industry").selectOption("manufacturing");
    await page.getByLabel("Business website").fill("N/A");
    await page.getByLabel("What does your business do?").fill("We make test fixtures.");
  }
  await page.getByRole("button",{ name:"Review application" }).click();
  await expect(page.getByText("$75,000.00")).toBeVisible();
  await page.getByLabel("Create a 6-digit room PIN").fill("123456");
  await page.getByLabel("Confirm room PIN").fill("123456");
  await page.getByLabel("Terms and privacy").check();
  await page.getByLabel("I agree to receive emails").check();
  if (chooseTexts) await page.getByLabel("Application messages").check();
  await expect(page.getByRole("button",{name:"Create application"})).toBeDisabled();
  await page.getByLabel("Create a 6-digit room PIN").fill("638274");
  await page.getByLabel("Confirm room PIN").fill("638274");
  await fits(page);
}

for (const variant of ["main_street","dealer","real_estate"] as const) test("Start a " + variant + " application after review", async ({page}) => {
  const posts = await open(page);
  await complete(page, variant);
  expect(posts).toHaveLength(0);
  if (variant === "real_estate") await page.getByRole("button",{name:"Español"}).click();
  await page.getByRole("button",{name:variant === "real_estate" ? "Crear solicitud" : "Create application"}).click();
  await expect(page).toHaveURL(origin + "/client/dealer-intakes?intake=" + fileId);
  expect(posts).toHaveLength(1);
  expect(posts[0]).toMatchObject({
    variant, locale: variant === "real_estate" ? "es" : "en", requested_amount:75000, secure_room_pin:"638274",
    full_name:"Alex Sample", phone:"4045550167", terms_accepted:true, privacy_accepted:true,
    sms_transactional_consent:true, application_email_consent:true, sms_marketing_consent:false, email_marketing_consent:false,
    ...(variant === "real_estate" ? { investor_name:"Test Investor", transaction_type:"Purchase" } : { business_name:"Sample Company", employee_count:0 }),
  });
  for (const key of ["email","client_id","notify_client","confirmed_existing_intake_id",variant === "real_estate" ? "business_name" : "investor_name"]) {
    expect(posts[0]).not.toHaveProperty(key);
  }
  if (variant === "main_street") expect(posts[0].intent).toBe("working_capital");
  else expect(posts[0]).not.toHaveProperty("intent");
  expect(await page.evaluate(()=>[sessionStorage.length,localStorage.length])).toEqual([0,0]);
});

test("An unavailable text disclosure still permits an email-only application", async ({ page }) => {
  const posts = await open(page, [201], false);
  await complete(page, "dealer", false);
  await expect(page.getByText(/You can continue by email/)).toBeVisible();
  await expect(page.getByLabel("Application messages")).toHaveCount(0);
  const submit = page.getByRole("button", { name: "Create application" });
  await page.getByLabel("I agree to receive emails").uncheck();
  await expect(submit).toBeDisabled();
  await page.getByLabel("I agree to receive emails").check();
  await page.getByLabel("Terms and privacy").uncheck();
  await expect(submit).toBeDisabled();
  await page.getByLabel("Terms and privacy").check();
  await submit.click();
  await expect(page).toHaveURL(origin + "/client/dealer-intakes?intake=" + fileId);
  expect(posts[0]).toMatchObject({
    application_email_consent: true, email_marketing_consent: false,
    sms_transactional_consent: false, sms_marketing_consent: false,
  });
});

test("Changing the mobile clears both optional text choices", async ({ page }) => {
  const posts = await open(page);
  await complete(page, "dealer");
  const care = page.getByLabel("Application messages");
  const marketing = page.getByLabel("Marketing messages");
  await expect(care).toBeChecked();
  await expect(marketing).not.toBeChecked();
  await marketing.check();
  await page.getByRole("button", { name: "Back" }).click();
  await page.getByRole("button", { name: "Back" }).click();
  await page.getByLabel("Mobile phone").fill("4045550169");
  await page.getByLabel("Mobile phone").fill("4045550167");
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("button", { name: "Review application" }).click();
  await expect(care).not.toBeChecked();
  await expect(marketing).not.toBeChecked();
  await expect(page.getByLabel("I agree to receive emails")).toBeChecked();
  expect(posts).toHaveLength(0);
});

test("Opening an existing file is offered first. Separate creation and retries keep their original key", async ({page}) => {
  const posts = await open(page, [409,503,201]);
  await complete(page, "main_street");
  await page.getByRole("button",{name:"Create application"}).click();
  await expect(page.getByRole("link",{name:"Open existing application"})).toHaveAttribute("href","/client/dealer-intakes?intake=" + previousId);
  const separate = page.getByRole("button",{name:"Create separate application"});
  await expect(separate).toBeDisabled();
  await page.getByLabel("This is a different request").check();
  await separate.click();
  await expect(page.getByText(/Retry with the same details/)).toBeVisible();
  await separate.click();
  await expect(page).toHaveURL(origin + "/client/dealer-intakes?intake=" + fileId);
  expect(posts).toHaveLength(3);
  expect(posts[1]).toEqual({...posts[0],confirmed_existing_intake_id:previousId});
  expect(posts[2]).toEqual(posts[1]);
});

test("Editing a request clears permission to open a second file", async ({page}) => {
  const posts = await open(page, [409,409]);
  await complete(page, "dealer");
  await page.getByRole("button",{name:"Create application"}).click();
  await page.getByLabel("This is a different request").check();
  await page.getByRole("button",{name:"Back"}).click();
  await page.getByLabel("Legal business name").fill("Different Company");
  await page.getByRole("button",{name:"Review application"}).click();
  await page.getByRole("button",{name:"Create application"}).click();
  await expect(page.getByLabel("This is a different request")).not.toBeChecked();
  expect(posts[1]).not.toHaveProperty("confirmed_existing_intake_id");
  expect(posts[1].idempotency_key).not.toBe(posts[0].idempotency_key);
});

test("Changing accounts discards answers. Denied sessions cannot start a file", async ({ page }) => {
  const posts = await open(page);
  await complete(page,"dealer");
  const change = (details: Record<string, unknown>) => page.evaluate(details => {
    (window as unknown as { switchClient: (d: unknown)=>void }).switchClient(details);
  }, details);
  await change({id:"second",name:"Jordan Client"});
  await expect(page.getByLabel("Full name")).toHaveValue("Jordan Client");
  await expect(page.getByLabel("Requested amount")).toHaveValue("");
  await expect(page.getByLabel("Create a 6-digit room PIN")).toHaveCount(0);
  for (const details of [{role:"super_admin"},{account_status:"suspended"},{can_access_funding:false,can_access_audit:true}]) {
    await change(details);
    await expect(page.getByRole("alert")).toBeVisible();
    await expect(page.locator("form")).toHaveCount(0);
  }
  expect(posts).toHaveLength(0);
});
