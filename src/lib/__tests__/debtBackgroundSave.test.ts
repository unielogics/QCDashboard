import { afterEach, describe, expect, it, vi } from "vitest";
import { QueryClient, QueryObserver } from "@tanstack/react-query";
import { BackgroundSaveStore } from "../backgroundSaves";
import { debtSaveEntityKey, startDebtBackgroundSave, type DebtSaveAcknowledgement } from "../debtBackgroundSave";
import type { FinancialCockpit } from "../financialCockpit";

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}
const clients: QueryClient[] = [], stores: BackgroundSaveStore[] = [], unsubscribe: Array<() => void> = [];
afterEach(() => {
  stores.splice(0).forEach(store => store.dispose());
  unsubscribe.splice(0).forEach(stop => stop());
  clients.splice(0).forEach(client => client.clear());
  vi.restoreAllMocks();
});
const cockpit = (profile = "profile-a", revision = 2) => ({ profile_id: profile, fixture_revision: revision } as unknown as FinancialCockpit);
const acknowledgement = (): DebtSaveAcknowledgement => ({ profile_id: "profile-a", row_id: "row-a", cockpit: cockpit() });
function setup() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 30_000, gcTime: Infinity } } });
  const store = new BackgroundSaveStore();
  clients.push(client); stores.push(store);
  return { client, store };
}
function options(save = vi.fn(async () => acknowledgement())) {
  return { id: "original-idempotency-uuid", entityKey: debtSaveEntityKey("profile-a", "row-a", "balance"),
    profileId: "profile-a", rowId: "row-a", label: "Loan balance",
    context: { readVersion: 1, draft: { amount: "58000", date: "2026-12-03" } }, save };
}
function observe(client: QueryClient, key: readonly unknown[], queryFn: () => Promise<unknown>) {
  const observer = new QueryObserver(client, { queryKey: key, queryFn, staleTime: 30_000, retry: false });
  unsubscribe.push(observer.subscribe(() => {}));
  return observer;
}

describe("debt background save integration", () => {
  it("marks an inactive cockpit stale so returning within staleTime fetches current saved figures", async () => {
    const { client, store } = setup(), key = ["financial-cockpit", "profile-a", "scope-a"];
    const original = cockpit("profile-a", 1), ack = acknowledgement(), saved = deferred<DebtSaveAcknowledgement>();
    client.setQueryData(key, original);
    expect(client.getQueryState(key)?.isInvalidated).toBe(false);
    const save = vi.fn(() => saved.promise);
    const handle = startDebtBackgroundSave(store, client, options(save));
    saved.resolve(ack);
    expect((await handle.completion).status).toBe("success");
    expect(client.getQueryData(key)).toBe(original);
    expect(client.getQueryState(key)?.isInvalidated).toBe(true);
    const readCurrent = vi.fn(async () => ack.cockpit);
    const observer = observe(client, key, readCurrent);
    await vi.waitFor(() => expect(observer.getCurrentResult().data).toEqual(ack.cockpit));
    expect(readCurrent).toHaveBeenCalledOnce();
    expect(save).toHaveBeenCalledOnce();
  });

  it("suppresses cache writes and caller callbacks when session ends during acknowledgement cancellation", async () => {
    const { client, store } = setup(), gate = deferred<void>(), key = ["financial-cockpit", "profile-a"];
    client.setQueryData(key, cockpit("profile-a", 1));
    let cancellations = 0;
    const cancel = vi.spyOn(client, "cancelQueries").mockImplementation(() => ++cancellations <= 2 ? Promise.resolve() : gate.promise);
    const seed = vi.spyOn(client, "setQueriesData"), invalidation = vi.spyOn(client, "invalidateQueries"), external = vi.fn();
    const handle = startDebtBackgroundSave(store, client, { ...options(), onAcknowledged: external });
    await vi.waitFor(() => expect(cancel).toHaveBeenCalledTimes(4));
    expect(store.findLatest(options().entityKey)?.hasAcknowledgement).toBe(true);
    store.deactivate(); store.dispose(); gate.resolve();
    expect((await handle.completion).status).toBe("cancelled");
    expect(seed).not.toHaveBeenCalled(); expect(invalidation).not.toHaveBeenCalled(); expect(external).not.toHaveBeenCalled();
    expect(client.getQueryState(key)?.isInvalidated).toBe(false);
  });

  it("rechecks the session after awaited cockpit invalidation before seeding or invoking external callbacks", async () => {
    const { client, store } = setup(), gate = deferred<void>();
    const invalidate = vi.spyOn(client, "invalidateQueries").mockImplementation(() => gate.promise);
    const seed = vi.spyOn(client, "setQueriesData"), external = vi.fn();
    const handle = startDebtBackgroundSave(store, client, { ...options(), onAcknowledged: external });
    await vi.waitFor(() => expect(invalidate).toHaveBeenCalledOnce());
    store.dispose(); gate.resolve();
    expect((await handle.completion).status).toBe("cancelled");
    expect(seed).not.toHaveBeenCalled(); expect(external).not.toHaveBeenCalled();
    expect(invalidate).toHaveBeenCalledTimes(1);
  });

  it("seeds active cockpit immediately, awaits critical pricing, and lets supporting views refresh independently", async () => {
    const { client, store } = setup(), support = deferred<unknown>(), price = deferred<unknown>();
    const mainKey = ["financial-cockpit", "profile-a"], supportKey = ["financial-workspace", "profile-a"], priceKey = ["file-deal-budget-preview", "profile-a", "working-plan"];
    client.setQueryData(mainKey, cockpit("profile-a", 1)); client.setQueryData(supportKey, {}); client.setQueryData(priceKey, {});
    observe(client, mainKey, async () => cockpit());
    const supporting = vi.fn(() => support.promise), pricing = vi.fn(() => price.promise);
    observe(client, supportKey, supporting); observe(client, priceKey, pricing);
    const write = vi.fn(async () => acknowledgement());
    const handle = startDebtBackgroundSave(store, client, options(write));
    await vi.waitFor(() => expect(pricing).toHaveBeenCalledOnce());
    expect(supporting).toHaveBeenCalledOnce();
    expect(client.getQueryData(mainKey)).toEqual(acknowledgement().cockpit);
    expect(store.isPendingProfile("profile-a")).toBe(true);
    expect(store.findLatest(options().entityKey)?.status).toBe("refreshing");
    price.resolve({ refreshed: true });
    expect((await handle.completion).status).toBe("success");
    expect(store.isPendingProfile("profile-a")).toBe(false);
    expect(client.getQueryState(supportKey)?.fetchStatus).toBe("fetching");
    support.resolve({ refreshed: true });
    expect(write).toHaveBeenCalledOnce();
  });

  it("retains the server acknowledgement after failed pricing and retries refresh without posting the mutation", async () => {
    const { client, store } = setup(), key = ["file-deal-budget-preview", "profile-a", "working-plan"];
    client.setQueryData(key, {});
    const pricing = vi.fn().mockRejectedValueOnce(new Error("Pricing unavailable")).mockResolvedValue({ refreshed: true });
    observe(client, key, pricing);
    const write = vi.fn(async () => acknowledgement()), external = vi.fn();
    const handle = startDebtBackgroundSave(store, client, { ...options(write), onAcknowledged: external });
    expect(await handle.completion).toMatchObject({ status: "saved_needs_refresh", acknowledgement: acknowledgement() });
    expect(store.isPendingProfile("profile-a")).toBe(true);
    expect(store.retrySave(handle.id)).toBeUndefined();
    expect((await store.retryRefresh(handle.id)!.completion).status).toBe("success");
    expect(pricing).toHaveBeenCalledTimes(2);
    expect(write).toHaveBeenCalledOnce(); expect(external).toHaveBeenCalledOnce();
  });

  it.each(["profile", "row", "cockpit"] as const)("rejects a mismatched %s acknowledgement before cache or callback effects", async field => {
    const { client, store } = setup(), invalid = acknowledgement();
    if (field === "profile") invalid.profile_id = "profile-b";
    if (field === "row") invalid.row_id = "row-b";
    if (field === "cockpit") invalid.cockpit = cockpit("profile-b");
    const write = vi.fn(async () => invalid), seed = vi.spyOn(client, "setQueriesData"), external = vi.fn();
    const handle = startDebtBackgroundSave(store, client, { ...options(write), onAcknowledged: external });
    expect((await handle.completion).status).toBe("save_error");
    expect(store.findLatest(options().entityKey)).toMatchObject({ hasAcknowledgement: false, retryable: true });
    expect(store.isPendingProfile("profile-a")).toBe(true);
    expect(seed).not.toHaveBeenCalled(); expect(external).not.toHaveBeenCalled();
  });

  it("keeps the original request closure, UUID and retained draft when confirming an uncertain write", async () => {
    const { client, store } = setup(), bodies: unknown[] = [], body = { idempotency_key: "original-idempotency-uuid", amount: "58000" };
    let first = true;
    const write = vi.fn(async () => {
      bodies.push(JSON.parse(JSON.stringify(body)));
      if (first) { first = false; throw Object.assign(new Error("Response lost"), { status: 503 }); }
      return acknowledgement();
    });
    const handle = startDebtBackgroundSave(store, client, options(write));
    expect((await handle.completion).status).toBe("save_error");
    expect(store.findLatest(options().entityKey)?.context).toEqual(options().context);
    expect((await store.retrySave(handle.id)!.completion).status).toBe("success");
    expect(bodies).toEqual([body, body]);
    expect(write).toHaveBeenCalledTimes(2);
  });

  it("refreshes a conflicting current cockpit and pricing before releasing the gate, retaining the rejected draft without reposting", async () => {
    const { client, store } = setup(), current = deferred<unknown>(), price = deferred<unknown>();
    const mainKey = ["financial-cockpit", "profile-a", "active"], inactiveKey = ["financial-cockpit", "profile-a", "inactive"], priceKey = ["file-deal-budget-preview", "profile-a"];
    client.setQueryData(mainKey, cockpit("profile-a", 1)); client.setQueryData(inactiveKey, cockpit("profile-a", 1)); client.setQueryData(priceKey, {});
    const readCurrent = vi.fn(() => current.promise), readPrice = vi.fn(() => price.promise);
    observe(client, mainKey, readCurrent); observe(client, priceKey, readPrice);
    const conflict = Object.assign(new Error("A newer accepted source version won"), { status: 409 });
    const write = vi.fn(async () => { throw conflict; }), external = vi.fn(), retained = options(write);
    const handle = startDebtBackgroundSave(store, client, { ...retained, onAcknowledged: external });
    await vi.waitFor(() => expect(readCurrent).toHaveBeenCalledOnce());
    expect(store.isPendingProfile("profile-a")).toBe(true);
    expect(store.findLatest(retained.entityKey)).toMatchObject({ status: "saving", context: retained.context, hasAcknowledgement: false });
    expect(client.getQueryState(inactiveKey)?.isInvalidated).toBe(true);
    expect(readPrice).not.toHaveBeenCalled();
    current.resolve(cockpit("profile-a", 3));
    await vi.waitFor(() => expect(readPrice).toHaveBeenCalledOnce());
    expect(store.isPendingProfile("profile-a")).toBe(true);
    price.resolve({ source_version: 3 });
    expect(await handle.completion).toEqual({ status: "save_error", error: conflict });
    expect(store.findLatest(retained.entityKey)).toMatchObject({ status: "save_error", retryable: false, hasAcknowledgement: false, context: retained.context });
    expect(client.getQueryData(mainKey)).toEqual(cockpit("profile-a", 3));
    expect(store.isPendingProfile("profile-a")).toBe(false);
    expect(store.retrySave(handle.id)).toBeUndefined();
    expect(external).not.toHaveBeenCalled(); expect(write).toHaveBeenCalledOnce();
    expect(store.getSnapshot().some(task => task.status === "success")).toBe(false);
  });

  it("does not mark success if the session ends while the critical pricing read is pending", async () => {
    const { client, store } = setup(), price = deferred<unknown>(), key = ["file-deal-budget-preview", "profile-a"];
    client.setQueryData(key, {});
    const pricing = vi.fn(() => price.promise);
    observe(client, key, pricing);
    const handle = startDebtBackgroundSave(store, client, options());
    await vi.waitFor(() => expect(pricing).toHaveBeenCalledOnce());
    store.dispose(); price.resolve({});
    expect((await handle.completion).status).toBe("cancelled");
    expect(store.getSnapshot()).toEqual([]);
  });
});
