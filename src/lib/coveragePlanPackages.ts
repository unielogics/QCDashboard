export type CoveragePlanPackage = {
  id: string; profile_id: string; bucket_id: string; bucket_file_id: string; version: number;
  title: string; file_name: string; created_at: string; created_by_name: string | null;
  pdf_sha256: string; size_bytes: number; source_digest: string; saved_plan_updated_at: string | null;
  is_latest: boolean; source_status: "current" | "stale" | "unavailable";
  download_available: boolean; share_available: boolean; replayed?: boolean;
};
export type CoveragePlanPackageList = {
  profile_id: string; bucket_id: string | null; current_source_digest: string | null;
  saved_plan_updated_at: string | null; can_generate: boolean; unavailable_reason: string | null;
  items: CoveragePlanPackage[];
};
export type CoveragePlanSide = { income_annual: number | null; debt_service_annual: number | null; dscr: number | null; cash_surplus_annual: number | null; cash_shortfall_annual: number | null };
export type CoveragePlanSnapshot = {
  schema_version: number; status: "complete" | "partial" | "needs_review"; signature: string;
  monthly: { before: number | null; removed: number | null; retained: number | null; new_loan: number | null; other: number | null; after: number | null; relief: number | null; relief_pct: number | null; annualized_run_rate_relief: number | null; currency: string | null; complete: boolean; basis: string | null };
  balances: { before: number | null; retired: number | null; payoffs: number | null; retained: number | null; new_principal: number | null; after: number | null; currency: string | null; complete: boolean };
  coverage: { before: CoveragePlanSide; after: CoveragePlanSide; comparison: { has_nonpositive_earnings: boolean; shortfall_reduction_annual: number | null; note?: string | null }; ebitda_annual: number | null; source_earnings_annual: number | null; projected_earnings_annual: number | null; earnings_kind: string | null; earnings_label: string | null; currency: string | null; after_currency?: string | null; months_covered?: number | null; annualization_factor?: number | null; period: unknown; basis: string | null };
  obligations: { retired: unknown[]; retained: unknown[]; unresolved: unknown[] };
  loan: Record<string, unknown>; sources: Array<Record<string, unknown>>; warnings: Array<{ code: string; message: string }>;
};
export type CoveragePlanPackageDetail = CoveragePlanPackage & { snapshot: CoveragePlanSnapshot };
export type CoveragePlanPackageShare = { id: string; url: string; passcode: string; expires_at: string; package_id: string; version: number; bucket_file_id: string; can_download: boolean };

export const coveragePlanPackagesPath = (profileId: string, packageId?: string) => `/application-profiles/${encodeURIComponent(profileId)}/coverage-plan/packages${packageId ? `/${encodeURIComponent(packageId)}` : ""}`;
export const coveragePlanPackageStaff = (role?: string | null) => role === "super_admin" || role === "loan_exec";

export function checkedCoveragePlanPackage<T extends CoveragePlanPackage>(value: T, profileId: string, id?: string): T {
  if (!value || value.profile_id !== profileId || id && value.id !== id || !value.id || !Number.isInteger(value.version) || value.version < 1 || !["current", "stale", "unavailable"].includes(value.source_status)) throw new Error("The PDF response does not match this file and saved version. Reload the version history.");
  return value;
}
export function checkedCoveragePlanPackages(value: CoveragePlanPackageList, profileId: string): CoveragePlanPackageList {
  if (!value || value.profile_id !== profileId || !Array.isArray(value.items)) throw new Error("The PDF history does not match this file.");
  value.items.forEach(item => checkedCoveragePlanPackage(item, profileId));
  return { ...value, items: [...value.items].sort((a, b) => b.version - a.version) };
}
export function checkedCoveragePlanDetail(value: CoveragePlanPackageDetail, selected: CoveragePlanPackage): CoveragePlanPackageDetail {
  checkedCoveragePlanPackage(value, selected.profile_id, selected.id);
  if (value.version !== selected.version || value.bucket_file_id !== selected.bucket_file_id || value.pdf_sha256 !== selected.pdf_sha256 || !value.snapshot || value.snapshot.schema_version !== 1 || !value.snapshot.monthly || !value.snapshot.balances || !value.snapshot.coverage?.before || !value.snapshot.coverage?.after || !value.snapshot.coverage?.comparison || !Array.isArray(value.snapshot.sources) || !Array.isArray(value.snapshot.warnings)) throw new Error("The PDF snapshot does not match the selected saved version. Reload the version history.");
  return value;
}
export function checkedCoveragePlanShare(value: CoveragePlanPackageShare, selected: CoveragePlanPackage, origin: string): CoveragePlanPackageShare {
  if (value.package_id !== selected.id || value.version !== selected.version || value.bucket_file_id !== selected.bucket_file_id || !value.passcode) throw new Error("The share does not match the selected saved PDF. Try again.");
  const url = new URL(value.url, origin);
  if (url.protocol !== "https:" && !(url.protocol === "http:" && url.origin === origin) || !/^\/buckets\/share\/[^/]+\/?$/.test(url.pathname) || url.username || url.password) throw new Error("The document service returned an invalid secure share link.");
  return { ...value, url: url.href };
}
export function coveragePlanMoney(value: number | null | undefined, currency?: string | null): string {
  if (value == null || !Number.isFinite(value)) return "—";
  if (currency && /^[A-Z]{3}$/.test(currency)) {
    try { return new Intl.NumberFormat("en-US", { style: "currency", currency, maximumFractionDigits: 0 }).format(value); } catch { /* display an explicit unconfirmed currency */ }
  }
  return `${value.toLocaleString("en-US", { maximumFractionDigits: 0 })} (currency not confirmed)`;
}
export const coveragePlanRatio = (value: number | null | undefined) => value == null || !Number.isFinite(value) ? "—" : `${value.toFixed(2)}×`;
export function coveragePlanPdfName(row: CoveragePlanPackage): string {
  const clean = row.file_name.replace(/[<>:"/\\|?*\u0000-\u001f]/g, "_").trim().slice(0, 170);
  return clean.toLowerCase().endsWith(".pdf") ? clean : `Coverage-plan-v${row.version}.pdf`;
}
