const { mkdtempSync, writeFileSync, unlinkSync, rmdirSync } = require("node:fs");
const { tmpdir } = require("node:os");
const path = require("node:path");
const { createRequire } = require("node:module");
const { spawnSync } = require("node:child_process");

const repo = process.cwd();
const projectRequire = createRequire(path.join(repo, "package.json"));
const directory = mkdtempSync(path.join(tmpdir(), "qc-financial-decisions-"));
const configFile = path.join(directory, "playwright.config.cjs");
const config = {
  testDir: path.join(repo, "tests"), testMatch: ["underwriting-workspace.spec.ts", "desk-decision.spec.ts", "saved-terms-download.spec.ts"],
  outputDir: process.env.QC_FINANCIAL_DECISIONS_ARTIFACT_DIR || path.join(repo, "test-results", "financial-decisions"),
  timeout: 30_000, expect: { timeout: 10_000 }, fullyParallel: false, workers: 1, reporter: [["list"]],
  use: { browserName: "chromium", ...(process.env.CI ? {} : { channel: "chrome" }), headless: true,
    screenshot: "only-on-failure", trace: "retain-on-failure" },
  projects: [
    { name: "desktop-1440", use: { viewport: { width: 1440, height: 900 } } },
    { name: "mobile-390", use: { viewport: { width: 390, height: 844 }, isMobile: true } },
  ],
};
try {
  const cli = path.join(path.dirname(projectRequire.resolve("@playwright/test/package.json")), "cli.js");
  const suites = [
    { testMatch: config.testMatch, output: "decisions" },
    { testMatch: ["page-action-menu.spec.ts"], output: "grouped-menus", grep: /grouped financial actions/ },
    { testMatch: ["coverage-plan-card.spec.ts"], output: "retained-editors", grep: /a repeated .* financial action/ },
  ];
  for (const suite of suites) {
    const suiteConfig = { ...config, testMatch: suite.testMatch, outputDir: path.join(config.outputDir, suite.output) };
    writeFileSync(configFile, `module.exports = ${JSON.stringify(suiteConfig, null, 2)};\n${suite.grep ? `module.exports.grep = ${suite.grep};\n` : ""}`);
    const result = spawnSync(process.execPath, [cli, "test", "--config", configFile, ...process.argv.slice(2)], { cwd: repo, env: process.env, stdio: "inherit" });
    if (result.error) throw result.error;
    if (result.status !== 0) { process.exitCode = result.status ?? 1; break; }
  }
} finally { unlinkSync(configFile); rmdirSync(directory); }
