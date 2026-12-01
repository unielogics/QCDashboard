import { describe, expect, it } from "vitest";
import { alertPath } from "@/lib/alertLinks";

// Where the bell sends a person. The addresses are made up.

const APP = "https://app.example.com";

describe("where an alert leads", () => {
  it("follows a path inside the app as it is", () => {
    expect(alertPath("/files/abc?section=financials", APP)).toBe("/files/abc?section=financials");
    expect(alertPath("/#debt-paydowns", APP)).toBe("/#debt-paydowns");
    expect(alertPath("/calendar?appointment=7", APP)).toBe("/calendar?appointment=7");
  });

  it("follows the app's own full address as a path", () => {
    // A file's timeline writes the full address, because the same link goes into emails.
    expect(alertPath("https://app.example.com/admin/ai-underwriter-leads?lead=abc&view=communications", APP)).toBe(
      "/admin/ai-underwriter-leads?lead=abc&view=communications",
    );
    expect(alertPath("https://app.example.com", APP)).toBe("/");
    expect(alertPath("HTTPS://APP.EXAMPLE.COM/loans/9#notes", APP)).toBe("/loans/9#notes");
  });

  it("goes nowhere for another site", () => {
    expect(alertPath("https://rep.example.com/applications/1", APP)).toBeNull();
    expect(alertPath("http://app.example.com/files/abc", APP)).toBeNull();
    expect(alertPath("https://app.example.com.evil.test/files/abc", APP)).toBeNull();
    expect(alertPath("https://app.example.com@evil.test/files/abc", APP)).toBeNull();
  });

  it("goes nowhere for an address that only looks like a path", () => {
    expect(alertPath("//evil.test/files/abc", APP)).toBeNull();
    // A browser reads a backslash after the first slash as a second slash.
    expect(alertPath("/\\evil.test/files/abc", APP)).toBeNull();
  });

  it("goes nowhere for anything that is not an address", () => {
    expect(alertPath(null, APP)).toBeNull();
    expect(alertPath(undefined, APP)).toBeNull();
    expect(alertPath("", APP)).toBeNull();
    expect(alertPath("files/abc", APP)).toBeNull();
    expect(alertPath("javascript:alert(1)", APP)).toBeNull();
    expect(alertPath("mailto:someone@example.com", APP)).toBeNull();
    expect(alertPath("/files/abc", "")).toBeNull();
  });
});
