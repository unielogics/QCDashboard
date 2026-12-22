import { APP_ORIGIN } from "@/lib/appUrl";
import type { BankStatus } from "@/lib/plaidStatus";

export type BankFile = {
  owner_kind: "application" | "dealer";
  owner_id: string;
  item_id: string | null;
  business_name: string;
  institution_name: string | null;
  banking_url: string | null;
  reason: string | null;
};

export type BankConnection = BankFile & {
  status: BankStatus;
  auto_refresh: boolean;
  refresh_cadence?: "daily" | "every_3_days" | "every_5_days" | "weekly" | "biweekly" | "monthly" | null;
  next_activity_at?: string | null;
  next_statement_at?: string | null;
  connected_at: string | null;
  last_change_at: string | null;
  last_updated_at: string | null;
  last_sync_at: string | null;
  last_webhook_at: string | null;
  last_evidence_at: string | null;
  next_refresh_at: string | null;
  latest_report_status: string | null;
};

export type BankChange = BankFile & {
  id: string;
  event_type: "connected" | "disconnected" | "reconnect_required" | "reconnected" | "paused" | "resumed" | "revoked";
  occurred_at: string;
  email_state: "pending" | "sending" | "sent" | "retry" | "failed" | "uncertain" | "skipped";
  emailed_at: string | null;
};

export type ConnectionActivityPage = {
  checked_at: string;
  environment: string;
  plaid_enabled: boolean;
  email_recipient: string | null;
  email_ready: boolean;
  connections: BankConnection[];
  events: BankChange[];
  has_more_events: boolean;
};

const auditOrigin = (process.env.NEXT_PUBLIC_AUDIT_APP_URL || "https://audit.qualifiedcommercial.com").replace(/\/+$/, "");

// The application ID isn't an intake ID. Follow only the explicit banking
// destination for this business and never guess a file from its name.
export function bankingLink(file: BankFile): string | null {
  if (!file.banking_url) return null;
  try {
    const url = new URL(file.banking_url);
    if (url.username || url.password) return null;
    if (file.owner_kind === "dealer" && url.origin === auditOrigin &&
        url.pathname === "/dealers/" + encodeURIComponent(file.owner_id) + "/documents" && url.hash === "#plaid") {
      return url.origin + url.pathname + "#plaid";
    }
    if (file.owner_kind === "application" && url.origin === APP_ORIGIN &&
        /^\/files\/[\w-]+$/.test(url.pathname) && url.searchParams.get("section") === "banking") {
      return url.origin + url.pathname + "?section=banking";
    }
  } catch {
    return null;
  }
  return null;
}
