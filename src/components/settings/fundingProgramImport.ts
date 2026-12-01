import { ApiError } from "@/lib/api";

export type ConfigurationEnvelope = Record<string, unknown>;
export type ImportPreview = {
  program_key: string; name: string; exists: boolean; changed: boolean; published: boolean;
  criteria_version: number; terms_version: number; criteria_changed: boolean; commercial_terms_changed: boolean;
  requirement_count: number; rule_count: number; scope_count: number; digest: string; catalog_digest: string;
};
export const previewPath = "/admin/funding-programs/private-import?publish=false";
export function parseConfiguration(text: string): ConfigurationEnvelope {
  let parsed: unknown;
  try { parsed = JSON.parse(text.replace(/^\uFEFF/, "")); }
  catch { throw new Error("Choose a valid JSON configuration file."); }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("The configuration must be a JSON object.");
  const result = parsed as ConfigurationEnvelope;
  for (const key of ["format_version", "catalog", "criteria", "commercial_terms"]) {
    if (!(key in result)) throw new Error("The configuration is missing " + key + ".");
  }
  return result;
}
export function publishPath(preview: ImportPreview) {
  const query = new URLSearchParams({
    publish: "true", create_only: "true", expected_criteria_version: String(preview.criteria_version),
    expected_terms_version: String(preview.terms_version),
    expected_digest: preview.digest, expected_catalog_digest: preview.catalog_digest,
  });
  return "/admin/funding-programs/private-import?" + query;
}
export function messageForImport(error: unknown) {
  if (error instanceof ApiError && error.status === 403) return "Super-admin permission is required to import a program.";
  return error instanceof Error ? error.message : "The configuration could not be imported.";
}
