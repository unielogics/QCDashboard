import { expect, test, type Locator, type Page } from "@playwright/test";
import { assertRuntimeErrors, fixture } from "./fixtures/financialDecisions";

test.setTimeout(90_000);
test.use({ actionTimeout: 15_000 });

const decisions = (page: Page) => page.getByRole("region", { name: "Client decision and closing", exact: true });
const financialTabs = (page: Page) => page.getByRole("tablist", { name: "Financials views", exact: true });
async function openDecisions(page: Page) {
  const tab = financialTabs(page).getByRole("tab", { name: "Decision & closing", exact: true });
  await tab.click();
  await expect(tab).toHaveAttribute("aria-selected", "true");
  await expect(page.locator("#financials-workspace-panel-decision")).toBeVisible();
  await expect(decisions(page)).toBeVisible();
  return decisions(page);
}
async function selectAction(page: Page, scope: Locator, menu: string, item: string) {
  await scope.getByRole("button", { name: menu, exact: true }).click();
  await page.getByRole("menuitem", { name: item, exact: true }).click();
}

test("Financials separates the overview from its decision tab and keeps the shared editor and research handoffs", async ({ page }, info) => {
  const f = await fixture(page);
  await expect(financialTabs(page).getByRole("tab", { name: "Overview", exact: true })).toHaveAttribute("aria-selected", "true");
  await expect(decisions(page)).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Debt coverage and financial review", exact: true })).toBeVisible();
  await page.screenshot({ path: info.outputPath("financials-overview-subtab.png"), fullPage: true });
  await openDecisions(page);
  await expect(decisions(page).getByRole("button", { name: "Record client approval", exact: true })).toBeEnabled();
  await page.screenshot({ path: info.outputPath("financials-decision-subtab.png"), fullPage: true });
  await decisions(page).getByRole("button", { name: "Decision actions", exact: true }).click();
  await expect(page.getByRole("menuitem", { name: "Record client denial", exact: true })).toBeEnabled();
  await page.screenshot({ path: info.outputPath("financials-decision-actions.png"), fullPage: true });
  await page.keyboard.press("Escape");
  await expect(decisions(page).locator(".uw-terms-preview")).toHaveCount(0);
  await expect(decisions(page).getByRole("tab", { name: /^Client decision/ })).toHaveAttribute("aria-selected", "true");
  await selectAction(page, decisions(page), "Decision actions", "Review saved terms");
  const editor = page.getByRole("dialog", { name: "Client terms editor", exact: true });
  await expect(editor).toHaveCount(1); await expect(editor).toBeVisible();
  await editor.getByRole("button", { name: "Close", exact: true }).last().click();
  await expect(editor).toHaveCount(0);
  await page.getByRole("tab", { name: "Underwriting", exact: true }).click();
  await expect(page.getByText("Extended Research is unavailable for this file.", { exact: false })).toBeVisible();
  await expect(page.getByRole("region", { name: "Middesk sandbox research", exact: true })).toHaveCount(0);
  await expect(decisions(page)).toHaveCount(0);
  await page.getByRole("button", { name: "Open Financials", exact: true }).click();
  await openDecisions(page);
  await decisions(page).getByRole("tab", { name: /^Marketplace/ }).click();
  await expect(decisions(page).getByRole("button", { name: "Prepare investor package", exact: true })).toBeVisible();
  expect(f.writes).toEqual([]); await assertRuntimeErrors(f.errors);
  await page.screenshot({ path: info.outputPath("consolidated-financials.png"), fullPage: true });
});

test("a metrics outage cannot hide saved-term decisions, closing or funded servicing links", async ({ page }, info) => {
  const f = await fixture(page, { metricsFailure: true, funded: true });
  await expect.poll(() => f.reads.filter(path => path.endsWith("/financial-cockpit")).length).toBeGreaterThan(0);
  await openDecisions(page);
  await decisions(page).getByRole("tab", { name: /^Closing/ }).click();
  await expect(decisions(page).getByRole("link", { name: "Open active loan and payments", exact: true })).toHaveAttribute("href", /synthetic-servicing-loan/);
  await expect(decisions(page).getByRole("link", { name: "View funded debt entry", exact: true })).toHaveAttribute("href", /synthetic-funded-debt/);
  await decisions(page).getByRole("button", { name: "Closing actions", exact: true }).click();
  await expect(page.getByRole("menuitem", { name: "Fee collection (ACH)", exact: true })).toBeVisible();
  await page.screenshot({ path: info.outputPath("financials-closing-actions.png"), fullPage: true });
  await page.keyboard.press("Escape");
  await page.screenshot({ path: info.outputPath("financials-funded-closing.png"), fullPage: true });
  expect(f.writes).toEqual([]); await assertRuntimeErrors(f.errors);
});

test("the repeated legacy terms deep link reopens the shared editor and retains its draft", async ({ page }) => {
  const f = await fixture(page, { financialAction: true });
  const editor = page.getByRole("dialog", { name: "Client terms editor", exact: true });
  await expect(editor).toBeVisible();
  await expect(page.getByRole("tab", { name: "Financials", exact: true })).toHaveAttribute("aria-selected", "true");
  await expect(financialTabs(page).getByRole("tab", { name: "Overview", exact: true })).toHaveAttribute("aria-selected", "true");
  await editor.getByLabel("Client note", { exact: true }).fill("Retain this local navigation draft");
  await editor.getByRole("button", { name: "Close", exact: true }).last().click();
  await openDecisions(page);
  await expect.poll(() => new URL(page.url()).searchParams.get("financial_action")).toBeNull();
  await page.evaluate(() => {
    const url = new URL(window.location.href);
    url.searchParams.delete("financial_tab"); url.searchParams.delete("decision_step");
    url.searchParams.set("section", "overview"); url.searchParams.set("financial_action", "terms");
    window.history.pushState(null, "", url);
  });
  await expect(editor).toBeVisible();
  await expect(editor.getByLabel("Client note", { exact: true })).toHaveValue("Retain this local navigation draft");
  await expect(financialTabs(page).getByRole("tab", { name: "Overview", exact: true })).toHaveAttribute("aria-selected", "true");
  expect(f.writes).toEqual([]); await assertRuntimeErrors(f.errors);
});

for (const [step, label] of [["terms", "Client decision"], ["close", "Closing"], ["offer", "Marketplace"]] as const) {
  test(`the decision deep link selects its ${label} step without changing financial records`, async ({ page }) => {
    const f = await fixture(page, { financialTab: "decision", decisionStep: step });
    await expect(financialTabs(page).getByRole("tab", { name: "Decision & closing", exact: true })).toHaveAttribute("aria-selected", "true");
    await expect(decisions(page)).toBeVisible();
    await expect(decisions(page).getByRole("tab", { name: new RegExp(`^${label}`) })).toHaveAttribute("aria-selected", "true");
    expect(f.writes).toEqual([]); await assertRuntimeErrors(f.errors);
  });
}

test("closing dates stay entered across Financials subtabs and the research handoff", async ({ page }) => {
  const f = await fixture(page, { accepted: true, financialTab: "decision", decisionStep: "close", staffRole: "loan_exec" });
  const closingDate = () => decisions(page).getByLabel("Closing date", { exact: true });
  await closingDate().fill("2027-01-15");
  await financialTabs(page).getByRole("tab", { name: "Overview", exact: true }).click();
  await expect(decisions(page)).toHaveCount(0);
  await openDecisions(page);
  await decisions(page).getByRole("tab", { name: /^Closing/ }).click();
  await expect(closingDate()).toHaveValue("2027-01-15");
  // Next's native history integration changes the section without reloading
  // this file. Going back must recover the retained Financials draft.
  await page.evaluate(() => {
    const url = new URL(window.location.href); url.searchParams.set("section", "evidence");
    window.history.pushState(null, "", url);
  });
  await expect(decisions(page)).toHaveCount(0);
  await page.goBack();
  await openDecisions(page);
  await decisions(page).getByRole("tab", { name: /^Closing/ }).click();
  await expect(closingDate()).toHaveValue("2027-01-15");
  await page.getByRole("tab", { name: "Underwriting", exact: true }).click();
  await page.getByRole("button", { name: "Open Financials", exact: true }).click();
  await openDecisions(page);
  await decisions(page).getByRole("tab", { name: /^Closing/ }).click();
  await expect(closingDate()).toHaveValue("2027-01-15");
  expect(f.writes).toEqual([]); await assertRuntimeErrors(f.errors);
});

test("a changed authenticated QA scope cannot inherit the previous closing draft", async ({ page }) => {
  const f = await fixture(page, { accepted: true, financialTab: "decision", decisionStep: "close" });
  const closingDate = () => decisions(page).getByLabel("Closing date", { exact: true });
  await closingDate().fill("2027-01-15");
  const originalReads = f.reads.filter(path => path === "/auth/me").length;
  await page.context().addCookies([{ name: "qc_visual_qa_user", value: "second-financials-qa@example.test", url: test.info().project.use.baseURL as string }]);
  await page.evaluate(() => {
    const url = new URL(window.location.href); url.searchParams.set("auth_check", "changed");
    window.history.pushState(null, "", url);
  });
  await expect.poll(() => f.reads.filter(path => path === "/auth/me").length).toBeGreaterThan(originalReads);
  await expect(closingDate()).toHaveValue("");
  expect(f.writes).toEqual([]); await assertRuntimeErrors(f.errors);
});
