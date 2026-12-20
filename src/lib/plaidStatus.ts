import type { ChipTone } from "@/components/ds";
import type { ApplicationBankConnection } from "@/lib/applicationProfile";
import type { PlaidMonitoring } from "@/lib/unifiedOperator";

export type BankStatus = PlaidMonitoring["status"] | "not_connected";
export const plaidStatusLabels: Record<BankStatus, { en: string; es: string; tone: ChipTone; priority: number }> = {
  reconnect: { en: "Reconnect", es: "Reconectar", tone: "bad", priority: 0 },
  error: { en: "Sync failed", es: "Error de sincronización", tone: "bad", priority: 1 },
  overdue: { en: "Refresh overdue", es: "Actualización vencida", tone: "warn", priority: 2 },
  disconnected: { en: "Disconnected", es: "Desconectado", tone: "warn", priority: 3 },
  paused: { en: "Paused", es: "En pausa", tone: "warn", priority: 4 },
  pending: { en: "Pending", es: "Pendiente", tone: "acc", priority: 5 },
  active: { en: "Active", es: "Activo", tone: "ok", priority: 6 },
  not_connected: { en: "Not connected", es: "Sin conexión", tone: "mut", priority: 7 },
};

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
