const { mkdtempSync, writeFileSync, unlinkSync, rmdirSync } = require("node:fs");
const { tmpdir } = require("node:os");
const path = require("node:path");
const { createRequire } = require("node:module");
const { spawnSync } = require("node:child_process");

// Run the same intercepted browser suite locally and in CI. CI installs only
// Playwright Chromium; the wider visual suite's default is local Google Chrome.
const repo = process.cwd();
const projectRequire = createRequire(path.join(repo, "package.json"));
const directory = mkdtempSync(path.join(tmpdir(), "qc-quidity-runner-"));
const configFile = path.join(directory, "playwright.config.cjs");
const config = {
  testDir: path.join(repo, "tests"),
  testMatch: ["quidity-submission.spec.ts", "quidity-header-status.spec.ts", "ultraflex-staff.spec.ts"],
  outputDir: process.env.QC_QUIDITY_ARTIFACT_DIR || path.join(repo, "test-results", "quidity-submission"),
  timeout: 30_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1,
  reporter: [["list"]],
  use: {
    browserName: "chromium",
    ...(process.env.CI ? {} : { channel: "chrome" }),
    headless: true,
    colorScheme: "light",
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
  },
  projects: [
    { name: "desktop-1440", use: { viewport: { width: 1440, height: 900 } } },
    { name: "mobile-375", use: { viewport: { width: 375, height: 844 }, isMobile: true } },
  ],
};

try {
  writeFileSync(configFile, `module.exports = ${JSON.stringify(config, null, 2)};\n`);
  const cli = path.join(path.dirname(projectRequire.resolve("@playwright/test/package.json")), "cli.js");
  const result = spawnSync(process.execPath, [cli, "test", "--config", configFile, ...process.argv.slice(2)], { cwd: repo, env: process.env, stdio: "inherit" });
  if (result.error) throw result.error;
  process.exitCode = result.status ?? 1;
} finally {
  unlinkSync(configFile);
  rmdirSync(directory);
}
