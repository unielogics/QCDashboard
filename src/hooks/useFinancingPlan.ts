"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuthedApi, useCurrentUser } from "./useApi";
import type { FinancingDecisionWrite, FinancingPlan, FinancingRecord } from "@/lib/financingPlan";
import type { FinancialCockpit } from "@/lib/financialCockpit";
import type { PublicFundingProgram } from "@/lib/fundingPrograms";
import { importFilePlan } from "@/lib/financingModel";
import { ApiError } from "@/lib/api";

function checked(record: FinancingRecord, profileId: string) {
  if (record?.profile_id !== profileId || !Number.isInteger(record.revision) || !record.versions || !record.decisions ||
    (record.plan !== null && !Array.isArray(record.plan?.loans))) throw new Error("Could not verify this file’s financing plan.");
  return record;
}

export function useFinancingPlan(cockpit: FinancialCockpit, selectingPayoffs = false) {
  const profileId = cockpit.profile_id;
  const api = useAuthedApi();
  const cache = useQueryClient();
  const { authScope, data: user } = useCurrentUser();
  const key = ["financing-plan", profileId, authScope];
  const path = "/application-profiles/" + encodeURIComponent(profileId) + "/financing-plan";
  const query = useQuery({
    queryKey: key, staleTime: 15_000, retry: false,
    queryFn: async ({ signal }) => checked(await api<FinancingRecord>(path, { signal }), profileId),
  });
  const catalog = useQuery({
    queryKey: ["published-financing-programs", authScope], staleTime: 0, retry: false, refetchOnWindowFocus: true,
    queryFn: ({ signal }) => api<PublicFundingProgram[]>("/public/funding-programs", { signal }),
  });
  const [draft, setDraft] = useState<{ base: FinancingRecord; plan: FinancingPlan } | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const writing = useRef(false);
  const record = draft?.base ?? query.data;
  const imported = useMemo(() => importFilePlan(cockpit), [cockpit]);
  const saved = record?.plan ?? imported;
  const plan = draft?.plan ?? saved;
  const dirty = draft != null;
  const stale = !!draft && query.data?.revision !== draft.base.revision;
  const edit = (next: FinancingPlan) => {
    if (!record || writing.current) return;
    setError("");
    setDraft(record.plan && JSON.stringify(next) === JSON.stringify(record.plan) ? null : { base: record, plan: next });
  };
  const discard = () => { setDraft(null); setError(""); };
  const warn = useCallback((event: BeforeUnloadEvent) => {
    event.preventDefault();
    event.returnValue = "";
  }, []);
  useEffect(() => {
    if (!dirty && !selectingPayoffs) return;
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty, selectingPayoffs, warn]);

  async function persist(updates?: FinancingDecisionWrite[]) {
    if (writing.current || !record || stale || (updates && dirty)) throw new Error("Review and save the current plan before recording decisions.");
    setBusy(true);
    writing.current = true;
    setError("");
    try {
      await cache.cancelQueries({ queryKey: key });
      const result = checked(await api<FinancingRecord>(path + (updates ? "/decisions" : ""), {
        method: updates ? "POST" : "PUT",
        body: JSON.stringify({ expected_revision: record.revision, ...(updates ? { updates } : { plan }) }),
      }), profileId);
      await cache.cancelQueries({ queryKey: key });
      cache.setQueryData(key, result);
      void cache.invalidateQueries({ queryKey: ["ucc-tracking", authScope, profileId] });
      setDraft(null);
      void cache.invalidateQueries({ queryKey: ["application-profile-audit", profileId] });
    } catch (exception) {
      if (exception instanceof ApiError && exception.status === 409) void query.refetch();
      setError(exception instanceof Error ? exception.message : "The changes could not be saved. Your draft is still here.");
      throw exception;
    } finally {
      setBusy(false);
      writing.current = false;
    }
  }
  return { plan, saved, record, dirty, busy, stale, error, query, edit, discard, persist, importable: !!imported.loans.length,
    catalog, canPublish: user?.role === "super_admin" };
}
