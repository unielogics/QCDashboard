import { describe, expect, it, vi } from "vitest";
import { requestScopedRoomLink, type ScopedRoomRequest } from "@/lib/scopedRoomRequest";

const deferred = <T>() => { let resolve!: (value: T) => void; const promise = new Promise<T>(done => { resolve = done; }); return { promise, resolve }; };
const request = (extra: Partial<ScopedRoomRequest> = {}): ScopedRoomRequest => ({ scopeKey: "staff:profile", profileId: "profile", channel: "none", signal: new AbortController().signal, current: () => true, ...extra });

describe("scope-bound banking room requests", () => {
  it("posts only the captured file/purpose after authentication, without sending for a copy link", async () => {
    const api = vi.fn().mockResolvedValue({ room_url: "https://example.test/secure" });
    const result = await requestScopedRoomLink(request(), { getToken: async () => "token", api, purpose: "bank_connect" });
    expect(result).toEqual({ room_url: "https://example.test/secure" });
    expect(api).toHaveBeenCalledOnce();
    expect(api.mock.calls[0][0]).toBe("/application-profiles/profile/room/reminders");
    expect(api.mock.calls[0][1]).toMatchObject({ method: "POST", authToken: "token", signal: expect.any(AbortSignal) });
    expect(JSON.parse(api.mock.calls[0][1].body)).toEqual({ purpose: "bank_connect", email_room_link: false, sms_reminder: false });
  });
  it("does not post after the account/file changes while its token is pending", async () => {
    const token = deferred<string>(); let current = true;
    const api = vi.fn();
    const pending = requestScopedRoomLink(request({ current: () => current }), { getToken: () => token.promise, api, purpose: "business_banking" });
    current = false; token.resolve("old-token");
    await expect(pending).rejects.toMatchObject({ name: "AbortError" });
    expect(api).not.toHaveBeenCalled();
  });
  it("does not post after unmount aborts pending authentication", async () => {
    const token = deferred<string>(), controller = new AbortController(), api = vi.fn();
    const pending = requestScopedRoomLink(request({ signal: controller.signal }), { getToken: () => token.promise, api, purpose: "business_banking" });
    controller.abort(); token.resolve("old-token");
    await expect(pending).rejects.toMatchObject({ name: "AbortError" });
    expect(api).not.toHaveBeenCalled();
  });
  it("discards an acknowledged old-scope bearer link without a retry or second post", async () => {
    const response = deferred<object>(); let current = true;
    const api = vi.fn().mockImplementation(() => response.promise);
    const pending = requestScopedRoomLink(request({ current: () => current, channel: "email" }), { getToken: async () => "token", api, purpose: "business_banking" });
    await vi.waitFor(() => expect(api).toHaveBeenCalledOnce());
    current = false; response.resolve({ room_url: "https://example.test/old-private-link" });
    await expect(pending).rejects.toMatchObject({ name: "AbortError" });
    expect(api).toHaveBeenCalledOnce();
  });
  it("does not resurrect an aborted generation when the same account and file return", async () => {
    const response = deferred<object>(), controller = new AbortController();
    // The string scope can be A again, but the original generation's signal stays aborted.
    const api = vi.fn().mockImplementation(() => response.promise);
    const pending = requestScopedRoomLink(request({ signal: controller.signal, current: () => true }), { getToken: async () => "token", api, purpose: "bank_connect" });
    await vi.waitFor(() => expect(api).toHaveBeenCalledOnce());
    controller.abort(); response.resolve({ room_url: "https://example.test/obsolete-generation" });
    await expect(pending).rejects.toMatchObject({ name: "AbortError" });
    expect(api).toHaveBeenCalledOnce();
  });
  it("requires a current session token unless the explicit visual QA identity is enabled", async () => {
    const api = vi.fn().mockResolvedValue({});
    await expect(requestScopedRoomLink(request(), { getToken: async () => null, api, purpose: "bank_connect" })).rejects.toThrow("Sign in again");
    expect(api).not.toHaveBeenCalled();
    await requestScopedRoomLink(request(), { getToken: async () => null, api, purpose: "bank_connect", allowDevIdentity: true, devUser: "qa@example.test" });
    expect(api).toHaveBeenCalledOnce();
    expect(api.mock.calls[0][1].devUser).toBe("qa@example.test");
  });
});
