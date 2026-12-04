import type { QueryClient } from "@tanstack/react-query";
import type { FinancialCockpit } from "./financialCockpit";
import type { BackgroundSaveHandle, BackgroundSaveSpec } from "./backgroundSaves";

export type DebtSaveAcknowledgement = { profile_id: string; row_id: string; cockpit: FinancialCockpit };
export type DebtSaveDraft<R, D> = { kind: "balance" | "payoff"; read: R; draft: D };
export const debtSaveEntityKey = (profileId: string, rowId: string, kind: "balance" | "payoff") => `debt:${profileId}:${rowId}:${kind}`;

type Runner = { start: <T, C>(spec: BackgroundSaveSpec<T, C>) => BackgroundSaveHandle<T> };

/** The committed cockpit is already authoritative; only visible loan pricing must finish before financial actions resume. */
export function startDebtBackgroundSave<T extends DebtSaveAcknowledgement, C>(runner: Runner, client: QueryClient, options: {
  id: string; entityKey: string; profileId: string; rowId: string; label: string; context: C; reviewHref?: string;
  save: (signal: AbortSignal) => Promise<T>;
  onAcknowledged?: (ack: T) => void | Promise<void>;
}) {
  const { profileId } = options;
  return runner.start({ ...options,
    save: async signal => {
      // Discard an older read before the mutation begins. Cancellation is local;
      // the session-owned signal, rather than an editor's lifetime, owns the write.
      await Promise.all([client.cancelQueries({ queryKey: ["financial-cockpit", profileId] }), client.cancelQueries({ queryKey: ["file-deal-budget-preview", profileId] })]);
      signal.throwIfAborted();
      let ack: T;
      try { ack = await options.save(signal); }
      catch (reason) {
        if (reason && typeof reason === "object" && "status" in reason && reason.status === 409) {
          // A conflict means another source version won. Refresh its figures
          // before releasing the gate, while retaining this rejected draft.
          signal.throwIfAborted();
          await client.invalidateQueries({ queryKey: ["financial-cockpit", profileId] });
          signal.throwIfAborted();
          await client.invalidateQueries({ queryKey: ["file-deal-budget-preview", profileId] });
          signal.throwIfAborted();
        }
        throw reason;
      }
      if (ack.profile_id !== profileId || ack.row_id !== options.rowId || ack.cockpit.profile_id !== profileId) throw new Error("The saved response does not match this file and loan. Review the save before retrying.");
      return ack;
    },
    onAcknowledged: async (ack, signal) => {
      await Promise.all([client.cancelQueries({ queryKey: ["financial-cockpit", profileId] }), client.cancelQueries({ queryKey: ["file-deal-budget-preview", profileId] })]);
      signal.throwIfAborted();
      await client.invalidateQueries({ queryKey: ["financial-cockpit", profileId], refetchType: "none" });
      signal.throwIfAborted();
      client.setQueriesData({ queryKey: ["financial-cockpit", profileId], type: "active" }, ack.cockpit);
      // Keep inactive views stale until they are opened. Active supporting views
      // can catch up independently; they do not prolong the save or pricing gate.
      const keys = ["financial-debt-review", "debt-schedule-review", "financial-workspace-summary", "financial-workspace", "debt-balance-dates", "advances", "application-evidence-workspace", "application-collection-tasks"];
      for (const key of keys) void client.invalidateQueries({ queryKey: [key, profileId] }).catch(() => undefined);
      for (const key of ["desk-debt-paydowns", "operator-files", "operator-file"]) void client.invalidateQueries({ queryKey: [key] }).catch(() => undefined);
      void client.invalidateQueries({ predicate: query => ["funding-opportunity", "coverage-plan-packages", "debt-balance-editor", "debt-payoff-editor"].includes(String(query.queryKey[0])) && query.queryKey.includes(profileId), refetchType: "none" }).catch(() => undefined);
      signal.throwIfAborted();
      await options.onAcknowledged?.(ack);
    },
    refresh: async (_ack, signal) => {
      signal.throwIfAborted();
      await client.invalidateQueries({ queryKey: ["file-deal-budget-preview", profileId], refetchType: "active" }, { throwOnError: true });
      signal.throwIfAborted();
    },
  });
}
