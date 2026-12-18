import type { ChipTone } from "@/components/ds";
import type { ApplicationBankConnection } from "@/lib/applicationProfile";

// An institution that lacks statement PDFs may still provide Assets.
export function requiresBankUpdate(item: Pick<ApplicationBankConnection, "status" | "update_mode_reason">) {
  return item.status === "revoked" || !!item.update_mode_reason && item.update_mode_reason !== "statements_unavailable";
}

// Plaid's ready notification precedes local ingestion. Only ingestion means
// the report has actually been retained as evidence on the file.
export function assetReportStatus(status: string, locale: "en" | "es" = "en"): { label: string; tone: ChipTone } {
  const es = locale === "es";
  switch (status) {
    case "ingested": return { label: es ? "Guardado" : "Saved", tone: "ok" };
    case "ready": return { label: es ? "Importando" : "Importing", tone: "acc" };
    case "pending": return { label: es ? "Pendiente" : "Pending", tone: "acc" };
    case "ingest_error": return { label: es ? "Error al importar" : "Import failed", tone: "bad" };
    case "error": return { label: es ? "Error" : "Failed", tone: "bad" };
    default: return { label: status.replaceAll("_", " "), tone: "mut" };
  }
}
