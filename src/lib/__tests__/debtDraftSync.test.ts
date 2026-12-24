import { QueryClient } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import { listenForDebtSaves, notifyDebtDraftSaved } from "../debtDraftSync";
import type { FinancialWorkspaceSnapshot } from "../financialWorkspaceApi";

const summary = (id: string) => ["financial-workspace-summary", id];
const views = (id: string) => [
  ["financial-cockpit", id, "reviewer"],
  ["financial-metrics", id, "reviewer"],
  ["financial-debt-review", id],
  ["debt-schedule-review", id],
];
const draft = (revision: number) => ({
  kind: "debt_schedule", family_id: "schedule", draft: { revision },
} as FinancialWorkspaceSnapshot);

function tab() {
  const client = new QueryClient();
  for (const id of ["target", "other"]) {
    client.setQueryData(summary(id), draft(7));
    for (const key of views(id)) client.setQueryData(key, {});
  }
  return client;
}

function simulateBroadcasts() {
  const sent: unknown[] = [];
  const peers = new Set<Channel>();
  class Channel {
    onmessage?: (event: { data: unknown }) => void;
    constructor(readonly name: string) { peers.add(this); }
    postMessage(data: unknown) {
      sent.push(data);
      for (const peer of peers) {
        if (peer !== this && peer.name === this.name) peer.onmessage?.({ data });
      }
    }
    close() { peers.delete(this); }
  }
  vi.stubGlobal("BroadcastChannel", Channel);
  return sent;
}

afterEach(() => { vi.unstubAllGlobals(); });

describe("debt draft sync", () => {
  it("updates the saving tab, broadcasts only the file ID and refreshes just that file in both tabs", () => {
    const sent = simulateBroadcasts();
    const local = tab(), remote = tab();
    const stopLocal = listenForDebtSaves(local), stopRemote = listenForDebtSaves(remote);
    notifyDebtDraftSaved(local, "target", draft(8));

    expect(sent).toEqual(["target"]);
    expect(local.getQueryState(summary("target"))).toMatchObject({ data: draft(8), isInvalidated: false });
    expect(remote.getQueryState(summary("target"))).toMatchObject({ data: draft(7), isInvalidated: true });
    for (const client of [local, remote]) {
      for (const key of views("target")) expect(client.getQueryState(key)?.isInvalidated).toBe(true);
      expect(client.getQueryState(summary("other"))).toMatchObject({ data: draft(7), isInvalidated: false });
      for (const key of views("other")) expect(client.getQueryState(key)?.isInvalidated).toBe(false);
    }
    stopLocal?.();
    stopRemote?.();
    notifyDebtDraftSaved(local, "target", draft(9));
    expect(sent).toEqual(["target"]);
  });

  it("ignores an older revision of the same schedule and unrelated sheets without a broadcast or refresh", () => {
    const sent = simulateBroadcasts();
    const local = tab();
    const stop = listenForDebtSaves(local);
    notifyDebtDraftSaved(local, "target", draft(6));
    notifyDebtDraftSaved(local, "target", { ...draft(8), kind: "pfs" });
    expect(local.getQueryState(summary("target"))).toMatchObject({ data: draft(7), isInvalidated: false });
    for (const key of views("target")) expect(local.getQueryState(key)?.isInvalidated).toBe(false);
    expect(sent).toEqual([]);
    stop?.();
  });

  it("accepts a new schedule family with its own revision counter even without BroadcastChannel", () => {
    vi.stubGlobal("BroadcastChannel", undefined);
    const local = tab();
    listenForDebtSaves(local);
    const next = { ...draft(1), family_id: "new-schedule" };
    notifyDebtDraftSaved(local, "target", next);
    expect(local.getQueryData(summary("target"))).toEqual(next);
    for (const key of views("target")) expect(local.getQueryState(key)?.isInvalidated).toBe(true);
  });
});
