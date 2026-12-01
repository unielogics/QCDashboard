import type { SavedTermsKind } from "./savedTermsDownload";

export const termsDocumentTitles = {
  collateral_schedule: "Collateral schedule",
  investment_closing_costs: "Investment and closing costs",
} as const;

export type TermsDocumentKind = keyof typeof termsDocumentTitles;

export interface TermsDocumentRecord {
  kind: TermsDocumentKind;
  version: number;
  title: string;
  term_kind: SavedTermsKind;
  term_sheet_id: string;
  saved_at?: string | null;
  filename: string;
  download_path: string;
}

export interface TermsDocumentPage {
  items: TermsDocumentRecord[];
  has_more?: boolean;
}

export const fileTermsDocumentsPath = (profileId: string) =>
  "/application-profiles/" + encodeURIComponent(profileId) + "/terms-documents";

export const sheetTermsDocumentsPath = (profileId: string, kind: SavedTermsKind, sheetId: string) =>
  fileTermsDocumentsPath(profileId) + "/" + kind + "/" + encodeURIComponent(sheetId);
