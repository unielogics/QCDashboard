import { PASSWORD_PROTECTED_PDF_UPLOAD_MESSAGE, isPasswordProtectedPdfUploadError } from "@/lib/documentUpload";

// Typed fetcher for the qcbackend API.
//
// In dev mode, the backend doesn't enforce Clerk auth; we send X-Dev-User to
// switch which seeded user we appear as (drives role-aware UI gating).

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";

export class ApiError extends Error {
  constructor(public status: number, message: string, public body?: unknown) {
    super(message);
  }
}

export interface ApiOptions extends RequestInit {
  responseType?: "json" | "blob";
  devUser?: string;
  authToken?: string;
  /** Waits between transparent retries of an idempotent request; tests pass zeros. */
  retryDelaysMs?: number[];
}

// A read that fails for a reason the next attempt may not share — the
// connection dropped, or the API answered 5xx (an edge 502/503/504, or a 500
// or 503 from a transaction Postgres aborted for a deadlock) — is sent again
// before anyone sees an error. Only idempotent methods, only server-side
// failures, at most two more tries: a 4xx is an answer, not an outage.
const RETRY_DELAYS_MS = [350, 1000];
const RETRYABLE_STATUSES = new Set([500, 502, 503, 504]);
const IDEMPOTENT_METHODS = new Set(["GET", "HEAD"]);

const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

async function fetchWithRetry(url: string, init: RequestInit, delays: number[]): Promise<Response> {
  const method = String(init.method ?? "GET").toUpperCase();
  const retries = IDEMPOTENT_METHODS.has(method) ? delays : [];
  for (let attempt = 0; ; attempt += 1) {
    const canRetry = attempt < retries.length && !init.signal?.aborted;
    let res: Response;
    try {
      res = await fetch(url, init);
    } catch (error) {
      if (!canRetry) throw error;
      await pause(retries[attempt]);
      continue;
    }
    if (canRetry && RETRYABLE_STATUSES.has(res.status)) {
      await pause(retries[attempt]);
      continue;
    }
    return res;
  }
}

export async function api<T>(path: string, opts: ApiOptions = {}): Promise<T> {
  const { devUser, authToken, headers, cache, retryDelaysMs, responseType, ...rest } = opts;
  // Sanitize X-Dev-User: HTTP header values can't contain `[]`/`()` or other
  // separators. If a stored user.email or display string ever leaks through
  // with markdown-link formatting like `[a@b.com](mailto:a@b.com)`, extract
  // the actual email so we don't blow up Chrome's header validator.
  const safeDevUser = sanitizeDevUser(devUser);
  const method = String(rest.method ?? "GET").toUpperCase();
  const res = await fetchWithRetry(`${API_URL}/api/v1${path}`, {
    ...rest,
    // Authenticated API reads are mutable application state. Browser or edge
    // caching here makes a live thread look frozen until a hard refresh even
    // when its query is polling correctly.
    cache: cache ?? (method === "GET" ? "no-store" : undefined),
    headers: {
      // A multipart upload needs the browser's generated boundary.
      ...(typeof FormData !== "undefined" && rest.body instanceof FormData
        ? {} : { "Content-Type": "application/json" }),
      ...(safeDevUser ? { "X-Dev-User": safeDevUser } : {}),
      ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
      ...headers,
    },
  }, retryDelaysMs ?? RETRY_DELAYS_MS);
  if (!res.ok) {
    let body: unknown = null;
    try { body = await res.json(); } catch { /* ignore */ }
    const detail = body && typeof body === "object" && "detail" in body
      ? (body as { detail?: unknown }).detail
      : null;
    const nestedMessage = detail && typeof detail === "object" && "message" in detail
      ? (detail as { message?: unknown }).message
      : null;
    // A 422 carries its reasons as a list of {loc, msg}, not a string. Without
    // this branch a field the server refused reads as "422 Unprocessable
    // Entity" and the sentence explaining what to type is thrown away.
    const fieldMessage = Array.isArray(detail) ? validationMessage(detail) : "";
    const message = typeof detail === "string" && detail.trim()
      ? detail
      : typeof nestedMessage === "string" && nestedMessage.trim()
        ? nestedMessage
        : fieldMessage || `${res.status} ${res.statusText}`;
    const error = new ApiError(res.status, message, body);
    if (isPasswordProtectedPdfUploadError(error)) {
      throw new ApiError(res.status, PASSWORD_PROTECTED_PDF_UPLOAD_MESSAGE, body);
    }
    throw error;
  }
  if (res.status === 204) return undefined as T;
  if (responseType === "blob") return (await res.blob()) as T;
  return (await res.json()) as T;
}

export const apiBase = API_URL;

// Flatten FastAPI's 422 list into one sentence. Pydantic prefixes a validator's
// own ValueError with "Value error, " — machinery, not something to show the
// person who typed the value, so it comes off here.
function validationMessage(detail: unknown[]): string {
  return detail
    .map((item) => {
      const msg = item && typeof item === "object" ? (item as { msg?: unknown }).msg : null;
      return typeof msg === "string" ? msg.replace(/^Value error,\s*/, "").trim() : "";
    })
    .filter(Boolean)
    .join("; ");
}

// Pull a usable email address out of a possibly-decorated string. Handles:
//   - "user@example.com"                                  → "user@example.com"
//   - "[user@example.com](mailto:user@example.com)"       → "user@example.com"
//   - "<user@example.com>"                                → "user@example.com"
//   - "Marcus Holloway <mh@example.com>"                  → "mh@example.com"
// Returns undefined for empty/missing input or when no email is detectable.
function sanitizeDevUser(raw: string | undefined): string | undefined {
  if (!raw) return undefined;
  const match = raw.match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/);
  if (!match) return undefined;
  return match[0];
}
