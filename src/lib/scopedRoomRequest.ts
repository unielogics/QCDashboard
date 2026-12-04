import type { ApiOptions } from "./api";

type Api = <T>(path: string, options?: ApiOptions) => Promise<T>;
export type ScopedRoomRequest = {
  scopeKey: string; profileId: string; channel: "email" | "none";
  signal: AbortSignal; current: () => boolean;
};

/** A room URL is a bearer credential: never mint one after its initiating scope has left. */
export async function requestScopedRoomLink<T>(request: ScopedRoomRequest, options: {
  getToken: () => Promise<string | null>; api: Api; devUser?: string; allowDevIdentity?: boolean;
  purpose: "bank_connect" | "business_banking";
}): Promise<T> {
  const assertCurrent = () => {
    if (request.signal.aborted || !request.current()) throw new DOMException("The active account or file changed.", "AbortError");
  };
  assertCurrent();
  const token = await options.getToken();
  assertCurrent();
  if (!token && !options.allowDevIdentity) throw new Error("Sign in again before sharing this room.");
  const result = await options.api<T>(`/application-profiles/${encodeURIComponent(request.profileId)}/room/reminders`, {
    method: "POST", authToken: token ?? undefined, devUser: options.devUser, signal: request.signal,
    body: JSON.stringify({ purpose: options.purpose, email_room_link: request.channel === "email", sms_reminder: false }),
  });
  assertCurrent();
  return result;
}
