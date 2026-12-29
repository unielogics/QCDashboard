"use client";

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Icon } from "@/components/design-system/Icon";
import { useAuthedApi } from "@/hooks/useApi";
import { loanPath, type PortalDetail, type TransferInstructions, type TransferMethod } from "@/lib/loanPortal";
import { SupportLinks } from "./LoanRecords";
import { AchLocked, LoanSummary } from "./PortalControls";
import s from "./portal.module.css";
import styles from "./bank.module.css";

const methods = ["wire", "ach"] as const;
const labels = { wire: "Wire", ach: "Bank ACH" };

export function BankText({ value }: { value: string }) {
  const [status, setStatus] = useState("");
  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setStatus("Copied");
    } catch {
      setStatus("Select the details above to copy them manually.");
    }
  }
  return <div className={s.tight}>
    <div className={styles.bankText} translate="no" dir="ltr">{value}</div>
    <div className={s.actions}>
      <button className={s.textButton} type="button" onClick={copy}>Copy instructions</button>
      {status && <span className={s.caption} role="status">{status}</span>}
    </div>
  </div>;
}

export function BankDirections({ loan, userId, onBack, onReport }: {
  loan: PortalDetail; userId: string; onBack: () => void; onReport: (method: TransferMethod) => void;
}) {
  const api = useAuthedApi();
  const cache = useQueryClient();
  const [choice, setChoice] = useState<TransferMethod>(loan.wire_available ? "wire" : "ach");
  const query = useQuery({
    queryKey: ["loan-instructions", userId, loan.id, loan.instruction_version],
    queryFn: async ({ signal }) => {
      const data = await api<TransferInstructions>(loanPath(loan.id) + "/instructions", { signal });
      if (data.version !== loan.instruction_version) {
        void cache.invalidateQueries({ queryKey: ["loan-portal-detail", userId, loan.id] });
      }
      return data;
    },
    enabled: loan.can_report, retry: false, gcTime: 0, refetchInterval: 30_000, refetchOnWindowFocus: "always",
  });
  const data = query.data;
  const paused = !loan.can_report || data?.reporting_enabled === false;
  const available = methods.filter(key => data?.[key]);
  const method = available.includes(choice) ? choice : available[0];
  return <div className={s.stack}>
    <div><button type="button" className={s.textButton} onClick={onBack}><Icon name="arrowL" />Loan overview</button></div>
    <header className={s.heading}>
      <h1>Transfer instructions</h1>
      <p>Use these details only for this loan. Your bank sends the funds.</p>
    </header>
    <div className={s.split}>
      <section className={s.card}>
        {paused ? <p className={s.warning}>Payment reporting is paused. Contact servicing before sending money.</p>
          : query.error ? <div className={s.tight}>
            <p className={s.warning} role="alert">We couldn’t verify the current instructions. Contact servicing before sending money.</p>
            <div><button className={s.secondary} onClick={() => void query.refetch()}>Retry</button></div>
          </div> : !data ? <p role="status">Checking transfer instructions…</p>
          : !method ? <p className={s.notice}>No instructions are published for this loan. Contact servicing for verified bank details before you send money.</p>
          : <>
            <h2 className={s.stepTitle}><span>1</span>{available.length > 1 ? "Choose your transfer method" : labels[method] + " instructions"}</h2>
            {available.length > 1 && <nav className={s.tabs} aria-label="Transfer method">
              {available.map(key => <button key={key} type="button" aria-pressed={key === method}
                onClick={() => setChoice(key)}>{labels[key]}</button>)}
            </nav>}
            <p className={s.caption}>{method === "wire" ? "For a wire transfer only." : "For an ACH transfer you send from your bank."}
              {data.updated_at && " Updated " + new Date(data.updated_at).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) + "."}</p>
            <BankText key={method + data.version} value={data[method]!} />
            <div className={s.divider}>
              <h2 className={s.stepTitle}><span>2</span>Send from your bank</h2>
              <p className={s.muted}>Check the recipient, routing number, account number and memo before you send. Save the bank confirmation.</p>
              <p className={s.warning}>If any details have changed, call servicing at a number you already know before sending funds.</p>
            </div>
            <div className={s.divider}>
              <h2 className={s.stepTitle}><span>3</span>Report your transfer</h2>
              <p className={s.muted}>Enter the amount, date and bank reference. Attach a PDF or image of your confirmation. We’ll update your loan after review.</p>
            </div>
            <div><button type="button" className={s.primary} onClick={() => onReport(method)}>Report this transfer <Icon name="arrowR" /></button></div>
          </>}
      </section>
      <aside className={s.stack}><LoanSummary loan={loan} /><SupportLinks loan={loan} /><AchLocked /></aside>
    </div>
  </div>;
}
