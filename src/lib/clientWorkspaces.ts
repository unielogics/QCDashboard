import { Role } from "@/lib/enums.generated";
import { pipelineReviewTarget } from "@/lib/pipelineReviews";
import { responseTarget } from "@/lib/leadResponseLinks";
import type { User } from "@/lib/types";

type ClientAccess = Pick<User, "role" | "account_status" | "can_access_funding" | "can_access_audit" | "consoles">
  & Partial<Pick<User, "account_types" | "can_access_loans" | "loan_portal_enabled">>;

export const LOAN_FILES_PATH = "/pipeline";
export const APPLICATIONS_PATH = "/client/dealer-intakes";
export const NEW_APPLICATION_PATH = "/client/apply";
export const LOAN_PORTAL_PATH = "/loan-portal";
const FILE_ID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const LOAN_TABS = new Set(["property", "schedule", "documents", "terms", "conditions", "prequal", "hud"]);

// Only externally entitled accounts get the client menu. Operator consoles
// use the role and grant switcher, even if both product flags are true.
export function clientWorkspaces(user: ClientAccess | undefined) {
  if (!user || user.account_status !== "active" || (user.role !== Role.CLIENT && user.role !== Role.DEALER)) return null;
  const funding = user.role === Role.CLIENT && user.can_access_funding === true
    && (!user.account_types || user.account_types.includes("funding"))
    && (!user.consoles || user.consoles.some(c => c.key === "funding"));
  const audit = user.consoles?.find(c => c.key === "audit");
  let auditUrl: string | null = null;
  if (user.can_access_audit === true && (!user.account_types || user.account_types.includes("audit")) && (audit || !user.consoles)) {
    try {
      const url = new URL(audit?.url ?? (process.env.NEXT_PUBLIC_AUDIT_APP_URL || "https://audit.qualifiedcommercial.com"));
      if ((url.protocol === "https:" || (url.protocol === "http:" && ["localhost", "127.0.0.1"].includes(url.hostname)))
          && !url.username && !url.password) auditUrl = url.origin;
    } catch { /* An invalid destination is unavailable. */ }
  }
  const loans = user.can_access_loans === true && user.loan_portal_enabled === true && user.account_types?.includes("loans") === true;
  return { funding, auditUrl, loans };
}

// Keep an explicit workspace selection if the shared session needs a fresh
// sign-in. Never accept arbitrary return URLs or forward query secrets.
export function clientSignInTarget(value: string | null, origin: string): string | null {
  if (!value) return null;
  try {
    const url = new URL(value, origin);
    if (url.origin !== origin || url.username || url.password) return null;
    // QC notices link directly to a file, contact, Files or personal settings.
    // Preserve only a canonical path. The destination still enforces access.
    const rawPath = value.split(/[?#]/, 1)[0];
    if (rawPath === url.pathname || rawPath === origin + url.pathname) {
      if (url.pathname === "/messages") {
        const loan = url.searchParams.get("loan");
        return loan && FILE_ID.test(loan) ? "/messages?loan=" + loan : responseTarget(url.searchParams);
      }
      if (url.pathname === "/admin/ai-underwriter-leads" || url.pathname === "/profile/notifications") return url.pathname;
      const [, collection, id, ...rest] = url.pathname.split("/");
      if ((collection === "files" || collection === "clients") && !rest.length && id && FILE_ID.test(id)) return url.pathname;
    }
    if (url.pathname === LOAN_PORTAL_PATH) {
      const loan = url.searchParams.get("loan");
      return loan && FILE_ID.test(loan) ? LOAN_PORTAL_PATH + "?loan=" + loan : LOAN_PORTAL_PATH;
    }
    if (url.pathname === APPLICATIONS_PATH) {
      const id = url.searchParams.get("intake");
      return id && FILE_ID.test(id)
        ? APPLICATIONS_PATH + "?intake=" + id : APPLICATIONS_PATH;
    }
    if (url.pathname === "/admin/working-capital") {
      return pipelineReviewTarget(url.searchParams) ?? "/pipeline?working_capital=reviews";
    }
    if (url.pathname === LOAN_FILES_PATH) {
      const review = pipelineReviewTarget(url.searchParams);
      if (review) return review;
      const id = url.searchParams.get("file");
      const tab = url.searchParams.get("tab");
      if (!id || !FILE_ID.test(id)) return LOAN_FILES_PATH;
      return LOAN_FILES_PATH + "?file=" + id + (tab && LOAN_TABS.has(tab) ? "&tab=" + tab : "");
    }
    if (url.pathname === NEW_APPLICATION_PATH) return NEW_APPLICATION_PATH;
    if (url.pathname === "/" && url.searchParams.get("workspace") === "loans") return "/?workspace=loans";
    // Email fragments never reach the sign-in middleware. Preserve only this
    // destination. The desk still verifies the active Super Admin session.
    if (url.pathname === "/" && url.searchParams.get("workspace") === "connection-activity") return "/?workspace=connection-activity";
  } catch { /* Fall through to the default home. */ }
  return null;
}
