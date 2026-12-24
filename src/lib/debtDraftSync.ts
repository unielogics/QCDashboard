import type { QueryClient } from "@tanstack/react-query";
import type { FinancialWorkspaceSnapshot } from "./financialWorkspaceApi";

const channels = new WeakMap<QueryClient, BroadcastChannel>();

function refreshDebtViews(client: QueryClient, profileId: string) {
  for (const name of ["financial-cockpit", "financial-metrics", "financial-debt-review", "debt-schedule-review"]) {
    void client.invalidateQueries({ queryKey: [name, profileId] });
  }
}

// A second tab must read through its own permissions. Never send a schedule
// or replace a locally edited worksheet over the channel.
export function listenForDebtSaves(client: QueryClient) {
  if (typeof BroadcastChannel === "undefined") return;
  let channel: BroadcastChannel;
  try {
    channel = new BroadcastChannel("qc-debt-schedule-v1");
  } catch {
    // Browsers that deny cross-tab storage can still update the current tab.
    return;
  }
  channels.set(client, channel);
  channel.onmessage = ({ data }) => {
    if (typeof data !== "string" || !data) return;
    void client.invalidateQueries({ queryKey: ["financial-workspace-summary", data] });
    refreshDebtViews(client, data);
  };
  return () => { channels.delete(client); channel.close(); };
}

export function notifyDebtDraftSaved(client: QueryClient, profileId: string, next: FinancialWorkspaceSnapshot) {
  if (next.kind !== "debt_schedule") return;
  const queryKey = ["financial-workspace-summary", profileId];
  const previous = client.getQueryData<FinancialWorkspaceSnapshot>(queryKey);
  if (previous?.family_id === next.family_id && previous.draft.revision > next.draft.revision) return;
  void client.cancelQueries({ queryKey });
  client.setQueryData(queryKey, next);
  refreshDebtViews(client, profileId);
  channels.get(client)?.postMessage(profileId);
}
