import { describe, expect, it } from "vitest";
import { quidityDocumentReceiptConfirmed, chooseQuidityDocuments, initialQuidityDocumentSelection, latestQuidityStatementIds, mergeQuidityDocumentSelection,
  quidityDocumentAccount, quidityDocumentMonth, quidityDocumentSelectable, quidityDocumentSelectionInput, quiditySelectedToSend, sortQuidityDocuments } from "../quidityDocuments";
import { documentsFixture, documentTransfer } from "./fixtures/quidityDocumentsFixture";

describe("Quidity document review choices", () => {
  it("sorts newest first and selects latest three complete recognized months per account, never missing calendar months", () => {
    const docs = documentsFixture();
    expect(sortQuidityDocuments(docs.items).slice(0, 4).map(item => item.item_id)).toEqual(["item-a-09", "item-b-09", "item-a-08", "item-b-08"]);
    expect(latestQuidityStatementIds(docs.items, 3)).toEqual(["item-a-09", "item-b-09", "item-a-08", "item-b-08", "item-a-07", "item-b-07"]);
    expect(initialQuidityDocumentSelection(docs).selected).toHaveLength(6);
    expect(docs.coverage.accounts[0].missing_months).toEqual(["2026-10", "2026-11"]);
  });
  it("formats calendar months without shifting September and clearly labels bank last four", () => {
    expect(quidityDocumentMonth("2026-09")).toBe("September 2026");
    expect(quidityDocumentMonth("2026-09", true)).toBe("Sep 2026");
    expect(quidityDocumentMonth(null)).toBe("Month needs review");
    expect(quidityDocumentMonth("2026-13")).toBe("Month needs review");
    expect(quidityDocumentAccount("1111")).toBe("Bank account ••1111");
    expect(quidityDocumentAccount("123456789")).toBe("Bank account needs review");
  });
  it("does not guess unknown accounts, incomplete periods, duplicate source versions or multi-month PDFs", () => {
    const docs = documentsFixture();
    docs.items = docs.items.filter(item => item.account_key === "account-a");
    docs.items.find(item => item.item_id === "item-a-09")!.account_last_four = null;
    docs.items.find(item => item.item_id === "item-a-08")!.complete = false;
    docs.items.find(item => item.item_id === "item-a-07")!.duplicate_of = "another-exact-version";
    docs.items.find(item => item.item_id === "item-a-06")!.statement_month = null;
    expect(latestQuidityStatementIds(docs.items, 3)).toEqual(["item-a-05", "item-a-04"]);
    expect(quidityDocumentSelectable(docs.items.find(item => item.item_id === "item-a-09")!)).toBe(false);
  });
  it("preserves a deselection and new-file exclusion through refresh and a saved empty selection through later defaults", () => {
    const docs = documentsFixture();
    const chosen = chooseQuidityDocuments(initialQuidityDocumentSelection(docs), docs, ["item-a-09"]);
    const refreshed = documentsFixture({ revision: 2 });
    const kept = mergeQuidityDocumentSelection(chosen, refreshed);
    expect(kept.selected).toEqual(["item-a-09"]);
    const cleared = chooseQuidityDocuments(kept, refreshed, []);
    const saved = { ...refreshed, mode: "manual" as const, items: refreshed.items.map(item => ({ ...item, selected: false })) };
    const accepted = mergeQuidityDocumentSelection(cleared, saved, true);
    expect(accepted.dirty).toBe(false); expect(accepted.hasIntent).toBe(true);
    expect(mergeQuidityDocumentSelection(accepted, documentsFixture({ revision: 3 })).selected).toEqual([]);
    expect(quidityDocumentSelectionInput(saved, accepted)).toEqual({ expected_revision: 2, items: [] });
  });
  it("never silently attaches a selected choice to changed content or a replacement file", () => {
    const docs = documentsFixture(), chosen = chooseQuidityDocuments(initialQuidityDocumentSelection(docs), docs, ["item-a-09"]);
    const changed = documentsFixture({ revision: 2 }); changed.items[5].content_version = "new-exact-bytes";
    const kept = mergeQuidityDocumentSelection(chosen, changed);
    expect(kept.selected).toEqual([]); expect(kept.changed).toBe(true);
  });
  it.each(["received", "queued", "sending", "retry_pending", "uncertain"] as const)("locks %s rows and keeps existing receipts when clearing unsent choices", status => {
    const docs = documentsFixture(); docs.items[5].transfer = documentTransfer({ status }); docs.items[5].locked = true;
    const cleared = chooseQuidityDocuments(initialQuidityDocumentSelection(docs), docs, []);
    expect(cleared.selected).toEqual(["item-a-09"]);
    expect(quiditySelectedToSend(docs, cleared)).toEqual([]);
    expect(quidityDocumentSelectionInput(docs, cleared).items).toEqual([]);
  });
  it("requires review when a selected exact file is reclassified into a different account or month", () => {
    const docs = documentsFixture(), chosen = chooseQuidityDocuments(initialQuidityDocumentSelection(docs), docs, ["item-a-09"]);
    const changed = documentsFixture({ revision: 2 }); changed.items[5].account_key = "replacement-account"; changed.items[5].account_last_four = "3333";
    const kept = mergeQuidityDocumentSelection(chosen, changed);
    expect(kept.selected).toEqual([]); expect(kept.changed).toBe(true);
  });
  it("accepts saving empty mutable choices while immutable receipts stay checked", () => {
    const docs = documentsFixture(); docs.items[5].transfer = documentTransfer(); docs.items[5].locked = true;
    const cleared = chooseQuidityDocuments(initialQuidityDocumentSelection(docs), docs, []);
    const saved = { ...docs, mode: "manual" as const, items: docs.items.map(item => ({ ...item, selected: item.locked })) };
    const accepted = mergeQuidityDocumentSelection(cleared, saved, true);
    expect(accepted.selected).toEqual(["item-a-09"]); expect(accepted.dirty).toBe(false);
    expect(quidityDocumentSelectionInput(saved, accepted).items).toEqual([]);
  });
  it("counts already received recent months without filling them with an older fourth month", () => {
    const docs = documentsFixture(); docs.items[5].transfer = documentTransfer(); docs.items[5].locked = true;
    const picked = latestQuidityStatementIds(docs.items, 3);
    expect(picked).not.toContain("item-a-06"); expect(picked).not.toContain("item-a-09");
    expect(picked).toEqual(["item-b-09", "item-a-08", "item-b-08", "item-a-07", "item-b-07"]);
  });
  it("keeps an explicit default confirmation as manual intent after saving", () => {
    const docs = documentsFixture(), initial = initialQuidityDocumentSelection(docs);
    expect(mergeQuidityDocumentSelection(initial, { ...docs, mode: "manual" }, true).hasIntent).toBe(true);
  });
});


it("does not apply an older ledger receipt to the current reclassified source", () => {
  const item = documentsFixture().items[0]; item.transfer = documentTransfer({ status: "received", receipt_confirmed: true });
  item.matches_captured_source = true; item.receipt_confirmed = true;
  expect(quidityDocumentReceiptConfirmed(item)).toBe(true);
  item.receipt_confirmed = false; item.matches_captured_source = false;
  expect(quidityDocumentReceiptConfirmed(item)).toBe(false);
  item.receipt_confirmed = true;
  expect(quidityDocumentReceiptConfirmed(item)).toBe(false);
});


it("requires explicit current-source matching and a confirmed receipt for green", () => {
  const item = documentsFixture().items[0]; item.transfer = documentTransfer({ status: "received", receipt_confirmed: true });
  expect(quidityDocumentReceiptConfirmed(item)).toBe(false);
  item.matches_captured_source = true; expect(quidityDocumentReceiptConfirmed(item)).toBe(true);
  item.transfer.receipt_confirmed = false; expect(quidityDocumentReceiptConfirmed(item)).toBe(false);
});
