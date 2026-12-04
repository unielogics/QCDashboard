import { describe, expect, it, vi } from "vitest";
import { BackgroundSaveStore, type BackgroundSaveSpec } from "../backgroundSaves";

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}
function spec(overrides: Partial<BackgroundSaveSpec<{ version: number }, { draft: number }>> = {}): BackgroundSaveSpec<{ version: number }, { draft: number }> {
  return { id: "original-uuid", entityKey: "payoff:profile-a:row-a", profileId: "profile-a", label: "Closing payoff", context: { draft: 58000 }, save: async () => ({ version: 2 }), refresh: async () => {}, ...overrides };
}

describe("session background saves", () => {
  it("keeps saving pending until acknowledgement AND critical refresh, without blocking other file work", async () => {
    const store = new BackgroundSaveStore(), saved = deferred<{ version: number }>(), refreshed = deferred<void>();
    const onAcknowledged = vi.fn(), refresh = vi.fn(() => refreshed.promise);
    const handle = store.start(spec({ save: () => saved.promise, refresh, onAcknowledged }));
    expect(store.findLatest("payoff:profile-a:row-a")?.status).toBe("saving");
    expect(store.isPendingProfile("profile-a")).toBe(true);
    expect(store.isPendingProfile("profile-b")).toBe(false);
    expect(onAcknowledged).not.toHaveBeenCalled();
    saved.resolve({ version: 2 });
    await vi.waitFor(() => expect(refresh).toHaveBeenCalledOnce());
    expect(store.findLatest("payoff:profile-a:row-a")?.status).toBe("refreshing");
    expect(store.isPendingProfile("profile-a")).toBe(true);
    expect(onAcknowledged).toHaveBeenCalledWith({ version: 2 }, expect.any(AbortSignal));
    refreshed.resolve();
    expect((await handle.completion).status).toBe("success");
    expect(store.isPendingProfile("profile-a")).toBe(false);
  });

  it("deduplicates the original request without replacing payload, UUID or retained draft", async () => {
    const store = new BackgroundSaveStore(), saved = deferred<{ version: number }>();
    const save = vi.fn(() => saved.promise), replacement = vi.fn(async () => ({ version: 99 }));
    const first = store.start(spec({ save }));
    expect(store.start(spec({ save: replacement, context: { draft: 999 } }))).toBe(first);
    expect(save).toHaveBeenCalledOnce();
    expect(replacement).not.toHaveBeenCalled();
    expect(store.findLatest("payoff:profile-a:row-a")?.context).toEqual({ draft: 58000 });
    saved.resolve({ version: 2 });
    await first.completion;
    expect(store.start(spec({ save: replacement }))).toBe(first);
  });

  it("retains failed write context and explicitly retries the same command", async () => {
    const store = new BackgroundSaveStore();
    const save = vi.fn().mockRejectedValueOnce(Object.assign(new Error("Temporary connection failure"), { status: 503 })).mockResolvedValue({ version: 2 });
    const refresh = vi.fn(async () => {});
    expect((await store.start(spec({ save, refresh })).completion).status).toBe("save_error");
    expect(refresh).not.toHaveBeenCalled();
    expect(store.findLatest("payoff:profile-a:row-a")).toMatchObject({ id: "original-uuid", context: { draft: 58000 }, retryable: true, hasAcknowledgement: false });
    store.dismiss("original-uuid");
    expect(store.findLatest("payoff:profile-a:row-a")?.dismissed).toBe(false);
    expect(store.isPendingProfile("profile-a")).toBe(true);
    expect((await store.retrySave("original-uuid")!.completion).status).toBe("success");
    expect(save).toHaveBeenCalledTimes(2);
    expect(refresh).toHaveBeenCalledOnce();
  });

  it.each([400, 401, 403, 404, 409, 422])("requires review for HTTP %s instead of blindly retrying stale or denied writes", async status => {
    const store = new BackgroundSaveStore(), save = vi.fn(async () => { throw Object.assign(new Error("Review current source"), { status }); });
    await store.start(spec({ save })).completion;
    expect(store.findLatest("payoff:profile-a:row-a")?.retryable).toBe(false);
    expect(store.isPendingProfile("profile-a")).toBe(false);
    expect(store.retrySave("original-uuid")).toBeUndefined();
    expect(save).toHaveBeenCalledOnce();
  });

  it("separates a saved-but-stale view from a failed write and never reposts during refresh recovery", async () => {
    const store = new BackgroundSaveStore(), save = vi.fn(async () => ({ version: 2 })), onAcknowledged = vi.fn();
    const refresh = vi.fn().mockRejectedValueOnce(new Error("Pricing unavailable")).mockResolvedValue(undefined);
    expect(await store.start(spec({ save, refresh, onAcknowledged })).completion).toMatchObject({ status: "saved_needs_refresh", acknowledgement: { version: 2 } });
    expect(store.isPendingProfile("profile-a")).toBe(true);
    store.dismiss("original-uuid");
    expect(store.findLatest("payoff:profile-a:row-a")?.dismissed).toBe(false);
    expect(store.retrySave("original-uuid")).toBeUndefined();
    expect(store.findLatest("payoff:profile-a:row-a")?.acknowledgement).toEqual({ version: 2 });
    expect((await store.retryRefresh("original-uuid")!.completion).status).toBe("success");
    expect(save).toHaveBeenCalledOnce();
    expect(onAcknowledged).toHaveBeenCalledOnce();
    expect(refresh).toHaveBeenCalledTimes(2);
    expect(store.isPendingProfile("profile-a")).toBe(false);
  });

  it("treats acknowledgement callback failure as a saved state, retrying that step without a second write", async () => {
    const store = new BackgroundSaveStore(), save = vi.fn(async () => ({ version: 2 }));
    const onAcknowledged = vi.fn().mockRejectedValueOnce(new Error("Could not seed view")).mockResolvedValue(undefined), refresh = vi.fn(async () => {});
    await store.start(spec({ save, onAcknowledged, refresh })).completion;
    expect(store.findLatest("payoff:profile-a:row-a")?.status).toBe("saved_needs_refresh");
    await store.retryRefresh("original-uuid")!.completion;
    expect(save).toHaveBeenCalledOnce(); expect(onAcknowledged).toHaveBeenCalledTimes(2); expect(refresh).toHaveBeenCalledOnce();
  });

  it("aborts the session controller and suppresses old-session acknowledgements and callbacks", async () => {
    const store = new BackgroundSaveStore(), saved = deferred<{ version: number }>(), onAcknowledged = vi.fn(), refresh = vi.fn(async () => {});
    let signal: AbortSignal | null = null;
    const handle = store.start(spec({ save: requestSignal => { signal = requestSignal; return saved.promise; }, onAcknowledged, refresh }));
    store.deactivate(); store.dispose();
    expect((signal as AbortSignal | null)?.aborted).toBe(true);
    saved.resolve({ version: 2 });
    expect((await handle.completion).status).toBe("cancelled");
    expect(onAcknowledged).not.toHaveBeenCalled(); expect(refresh).not.toHaveBeenCalled();
    expect(store.getSnapshot()).toEqual([]);
    expect(store.findLatest("payoff:profile-a:row-a")).toBeUndefined();
  });

  it("suppresses completion after session change during critical refresh", async () => {
    const store = new BackgroundSaveStore(), refreshed = deferred<void>();
    const refresh = vi.fn(() => refreshed.promise);
    const handle = store.start(spec({ refresh }));
    await vi.waitFor(() => expect(refresh).toHaveBeenCalledOnce());
    store.deactivate(); store.dispose(); refreshed.resolve();
    expect((await handle.completion).status).toBe("cancelled");
    expect(store.getSnapshot()).toEqual([]);
  });

  it("supplies cancellation to asynchronous acknowledgement handlers before cache effects", async () => {
    const store = new BackgroundSaveStore(), cancelledQueries = deferred<void>(), cacheWrite = vi.fn(), refresh = vi.fn(async () => {});
    const onAcknowledged = vi.fn(async (_ack: unknown, signal: AbortSignal) => { await cancelledQueries.promise; if (!signal.aborted) cacheWrite(); });
    const handle = store.start(spec({ onAcknowledged, refresh }));
    await vi.waitFor(() => expect(onAcknowledged).toHaveBeenCalledOnce());
    store.deactivate(); store.dispose(); cancelledQueries.resolve();
    expect((await handle.completion).status).toBe("cancelled");
    expect(cacheWrite).not.toHaveBeenCalled(); expect(refresh).not.toHaveBeenCalled();
  });

  it("supports Strict Mode effect replay without aborting the live session", async () => {
    const store = new BackgroundSaveStore(), saved = deferred<{ version: number }>();
    const handle = store.start(spec({ save: () => saved.promise }));
    store.deactivate(); store.activate(); saved.resolve({ version: 2 });
    expect((await handle.completion).status).toBe("success");
  });

  it("keeps an unresolved original command visible and blocks a different command for the same item", async () => {
    const store = new BackgroundSaveStore();
    await store.start(spec({ save: async () => { throw new Error("Connection lost after submission"); } })).completion;
    expect(() => store.start(spec({ id: "new-uuid" }))).toThrow(/Confirm the pending save/);
    store.dismiss("original-uuid");
    expect(store.getSnapshot()[0].dismissed).toBe(false);
    expect(store.isPendingProfile("profile-a")).toBe(true);
  });

  it("a reviewed new command hides an older rejected notice while retaining its draft", async () => {
    const store = new BackgroundSaveStore();
    await store.start(spec({ save: async () => { throw Object.assign(new Error("New source version"), { status: 409 }); } })).completion;
    await store.start(spec({ id: "reviewed-uuid", context: { draft: 59000 } })).completion;
    expect(store.getSnapshot()[0]).toMatchObject({ dismissed: true, context: { draft: 58000 }, status: "save_error" });
    expect(store.findLatest("payoff:profile-a:row-a")).toMatchObject({ id: "reviewed-uuid", status: "success", context: { draft: 59000 } });
  });
});
