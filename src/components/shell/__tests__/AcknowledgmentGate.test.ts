import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { DISCLOSURE_VERSION, PRIVACY_VERSION, TERMS_VERSION } from "@/lib/legal";
import type { AcknowledgmentRead } from "@/lib/types";
import { AcknowledgmentGate } from "../AcknowledgmentGate";

const query = vi.hoisted(() => vi.fn());
vi.mock("@clerk/nextjs", () => ({ useClerk: () => ({}) }));
vi.mock("@/hooks/useApi", () => ({
  useAcknowledgment: query,
  useAcceptLegal: () => ({ isPending: false }),
}));

const current = {
  terms_version: TERMS_VERSION,
  privacy_version: PRIVACY_VERSION,
  disclosure_version: DISCLOSURE_VERSION,
};
const documents = [
  { key: "terms", title: "Terms", version: TERMS_VERSION, url: "/terms" },
  { key: "privacy", title: "Privacy", version: PRIVACY_VERSION, url: "/privacy" },
  { key: "disclosure", title: "Disclosure", version: DISCLOSURE_VERSION, url: "/disclosures" },
];
const response: AcknowledgmentRead = {
  status: "missing", current, documents, latest: null, company_agreement: null,
};

function render(overrides: Partial<AcknowledgmentRead> = {}, error?: Error) {
  query.mockReturnValue({ data: { ...response, ...overrides }, error });
  return renderToStaticMarkup(createElement(AcknowledgmentGate));
}

function expectRetry(html: string) {
  expect(html).toContain("Try again");
  expect(html).toContain("Sign out");
  expect(html).not.toContain("I have read them");
  expect(html).not.toContain("href=");
}

describe("platform document acknowledgment", () => {
  it("accepts all three matching versions in any order, with calendar dates in UTC", () => {
    const dates = vi.spyOn(Date.prototype, "toLocaleDateString");
    try {
      const html = render({ documents: [...documents].reverse() });
      expect(html).toContain("I have read them");
      for (const { url } of documents) expect(html).toContain(`href="${url}"`);
      expect(html.match(/December 25, 2026/g)).toHaveLength(3);
      expect(dates).toHaveBeenCalledTimes(3);
      for (const [, options] of dates.mock.calls) expect(options?.timeZone).toBe("UTC");
    } finally {
      dates.mockRestore();
    }
  });

  it.each(documents)("blocks stale IDs or linked versions for $key", ({ key }) => {
    expectRetry(render({ current: { ...current, [`${key}_version`]: "2026-01-01" } }));
    expectRetry(render({
      documents: documents.map((doc) => doc.key === key ? { ...doc, version: "2026-01-01" } : doc),
    }));
  });

  it("requires acknowledgment of a new revision even on the same date", () => {
    expectRetry(render({ current: { ...current, terms_version: "2026-12-25" } }));
  });

  it("requires three distinct documents and a complete server response", () => {
    expectRetry(render({ current: undefined }));
    expectRetry(render({ documents: documents.slice(1) }));
    expectRetry(render({ documents: [documents[0], documents[1], documents[1]] }));
    expectRetry(render({ documents: [...documents, documents[0]] }));
    expectRetry(render({ documents: [{ ...documents[0], url: "" }, ...documents.slice(1)] }));
  });

  it("does not offer cached versions after a failed reload", () => {
    expectRetry(render({}, new Error("Could not refresh")));
  });
});
