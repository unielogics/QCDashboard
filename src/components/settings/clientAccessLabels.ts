import type { ChipTone } from "@/components/ds";
import type { ClientAccessDirectoryRow } from "@/lib/types";

export const LOGIN_TONE: Record<ClientAccessDirectoryRow["login_state"], ChipTone> = {
  no_login: "mut",
  invited: "warn",
  active: "ok",
  suspended: "bad",
  invite_failed: "bad",
  passcode: "acc",
};

const LOGIN_LABEL: Record<ClientAccessDirectoryRow["login_state"], string> = {
  no_login: "No login",
  invited: "Invited",
  active: "Active",
  suspended: "Suspended",
  invite_failed: "Invite failed",
  passcode: "PIN access",
};

export const HISTORY_LABEL: Record<string, string> = {
  room_pin_signin: "PIN sign-in",
  room_pin_failed: "Wrong PIN entered",
  email_code_signin: "Email code sign-in",
};

type SigninCounts = Pick<ClientAccessDirectoryRow, "passcode_signin_count" | "room_pin_signin_count" | "email_code_signin_count" | "last_passcode_signin_at">;

// The "passcode" state covers two doors: the room PIN and the emailed
// one-time code. Name the door the person actually used.
export function accessLabel(row: Pick<ClientAccessDirectoryRow, "login_state" | "room_pin_signin_count" | "email_code_signin_count">) {
  if (row.login_state !== "passcode") return LOGIN_LABEL[row.login_state];
  const pins = row.room_pin_signin_count ?? 0;
  const codes = row.email_code_signin_count ?? 0;
  if (pins && codes) return "PIN + code access";
  if (codes && !pins) return "Code access";
  return "PIN access";
}

function signinParts(row: SigninCounts) {
  const pins = row.room_pin_signin_count ?? 0;
  const codes = row.email_code_signin_count ?? 0;
  const parts: string[] = [];
  if (pins) parts.push(`${pins} PIN sign-in${pins === 1 ? "" : "s"}`);
  if (codes) parts.push(`${codes} code sign-in${codes === 1 ? "" : "s"}`);
  if (!parts.length && row.passcode_signin_count) parts.push(`${row.passcode_signin_count} sign-in${row.passcode_signin_count === 1 ? "" : "s"}`);
  return parts;
}

// Short form for the table cell; the full sentence goes in the tooltip and the drawer.
export function passcodeSummary(row: SigninCounts, full = false) {
  const parts = signinParts(row);
  if (!parts.length) return null;
  const last = row.last_passcode_signin_at ?? null;
  return full
    ? `${parts.join(" + ")} · last ${formatDate(last)}`
    : `${parts.join(" + ")} · ${formatShortDate(last)}`;
}

export function clientAccessRowId(row: Pick<ClientAccessDirectoryRow, "subject_kind" | "subject_id">) {
  return `${row.subject_kind}:${row.subject_id}`;
}

export function shortId(value: string) { return value.slice(0, 8).toUpperCase(); }
export function labelize(value: string) { return value.replace(/[._-]+/g, " ").replace(/\b\w/g, (char) => char.toUpperCase()); }
function formatShortDate(value: string | null) {
  if (!value) return "never";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "unknown";
  return date.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}
export function formatDate(value: string | null, includeTime = false) {
  if (!value) return "Never";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Unknown";
  return date.toLocaleString(undefined, includeTime
    ? { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" }
    : { month: "short", day: "numeric", year: "numeric" });
}
