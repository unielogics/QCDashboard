import { describe, expect, it } from "vitest";
import { FILE_SECTIONS, SECTION_DEFINITIONS, activitySection, fileHref, parseFileSection, sectionFromLegacyParams } from "@/lib/fileRoutes";

// The addresses of one file's sections. Nothing here is a real file.

describe("a file's sections", () => {
  it("gives every section a definition under its own key", () => {
    for (const section of FILE_SECTIONS) expect(SECTION_DEFINITIONS[section].key).toBe(section);
  });

  it("opens the overview for an address it does not know", () => {
    expect(parseFileSection("evidence")).toBe("evidence");
    expect(parseFileSection("nothing-like-this")).toBe("overview");
    expect(parseFileSection(null)).toBe("overview");
    expect(fileHref("abc")).toBe("/files/abc");
    expect(fileHref("abc", "documents")).toBe("/files/abc?section=documents");
  });

  it("has an address for the Financials tab", () => {
    // The notice about a file's paydowns opens the file here: the coverage plan comes first on the tab.
    expect(parseFileSection("financials")).toBe("financials");
    expect(fileHref("abc", "financials")).toBe("/files/abc?section=financials");
    expect(SECTION_DEFINITIONS.financials.view).toBe("financials");
  });

  it("opens the workspace for bank connections and evidence instead of extended research", () => {
    expect(fileHref("abc", "banking")).toBe("/files/abc?section=banking");
    expect(SECTION_DEFINITIONS.banking).toMatchObject({ view: "workspace", submissionStep: 2, evidenceTab: "banking" });
    expect(SECTION_DEFINITIONS.evidence).toMatchObject({ view: "workspace", submissionStep: 2, evidenceTab: "requirements" });
  });

  it("still reads the older list-page addresses", () => {
    expect(sectionFromLegacyParams({ view: "communications" })).toBe("communications");
    expect(sectionFromLegacyParams({ view: "underwriting" })).toBe("evidence");
    expect(sectionFromLegacyParams({})).toBe("overview");
  });
});

describe("where a line of activity opens its file", () => {
  it("opens the part of the file the line is about", () => {
    expect(activitySection({ kind: "message.sent", group: "messages" })).toBe("communications");
    expect(activitySection({ kind: "document.received", group: "documents" })).toBe("documents");
    expect(activitySection({ kind: "status.changed", group: "status" })).toBe("timeline");
    expect(activitySection({ kind: "review.completed", group: "status" })).toBe("timeline");
    expect(activitySection({ kind: "something.else", group: "other" })).toBe("timeline");
  });

  it("opens Financials for a line about the debts", () => {
    expect(activitySection({ kind: "debt.paydowns_stand_out", group: "status" })).toBe("financials");
    // An older backend files the kind under "other"; the line still knows where it belongs.
    expect(activitySection({ kind: "debt.paydowns_stand_out", group: "other" })).toBe("financials");
  });
});
