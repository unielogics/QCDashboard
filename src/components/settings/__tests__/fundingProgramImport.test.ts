import { describe, expect, it } from "vitest";
import { parseConfiguration, publishPath, type ImportPreview } from "../fundingProgramImport";

describe("private program configuration import", () => {
  it("preserves the exact configuration values for server preview and publish", () => {
    const value = { format_version: 1, catalog: { name: "Example" }, criteria: { fit: { any: [] } }, commercial_terms: { disclosures: ["Sample"] } };
    expect(parseConfiguration("\uFEFF" + JSON.stringify(value))).toEqual(value);
  });
  it("rejects malformed files and missing sections without posting them", () => {
    for (const file of ["", "broken", "null", "[]", '{"catalog":{}}']) {
      expect(() => parseConfiguration(file)).toThrow();
    }
  });
  it("pins publication to the validated contents and both versions without putting configuration in the URL", () => {
    const preview = { digest: "test-payload-hash", catalog_digest: "test-catalog-hash", criteria_version: 0, terms_version: 0 } as ImportPreview;
    const url = new URL(publishPath(preview), "https://example.test");
    expect(url.pathname).toBe("/admin/funding-programs/private-import");
    expect(Object.fromEntries(url.searchParams)).toEqual({
      publish: "true", create_only: "true", expected_criteria_version: "0", expected_terms_version: "0",
      expected_digest: "test-payload-hash", expected_catalog_digest: "test-catalog-hash",
    });
  });
});
